package com.devpulse.analytics.controller;

import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Category filters and openings of the public activity and comparison, read
 * by guests through the full security filter chain on the migrated schema.
 */
@MigratedSchemaTest
@Transactional
class PublicAnalyticsFilterApiTest {

    private static final String ACTIVITY = "/analytics/public/activity";
    private static final String COMPARISON = "/analytics/public/comparison";

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);
    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    private MockMvc mockMvc;
    private long author;
    private long topic;
    private long quiet;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        jdbc.update("UPDATE posts SET status = 'DELETED'");
        author = jdbc.queryForObject(
                "INSERT INTO users (username, email, password_hash) VALUES (?, ?, 'hash') RETURNING id",
                Long.class, "filter-" + run, "filter-" + run + "@example.com");
        topic = category("topic", true);
        quiet = category("quiet", true);
        collectedFrom(today.minusDays(60).atStartOfDay().atOffset(ZoneOffset.UTC));
    }

    @Test
    void activityOfACategoryOfThePostsWithoutOneAndOfAllPosts() throws Exception {
        long inTopic = post(topic, today.minusDays(2));
        long without = post(null, today.minusDays(1));
        comment(inTopic, today.minusDays(1));
        comment(without, today.minusDays(1));
        opening(inTopic, today.minusDays(1));
        opening(inTopic, today.minusDays(1));
        opening(without, today.minusDays(2));

        mockMvc.perform(get(ACTIVITY).param("categoryId", String.valueOf(topic)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryId").value(topic))
                .andExpect(jsonPath("$.uncategorized").value(false))
                .andExpect(jsonPath("$.totalPosts").value(1))
                .andExpect(jsonPath("$.totalComments").value(1))
                .andExpect(jsonPath("$.totalOpenings").value(2))
                .andExpect(jsonPath("$.days.length()").value(7))
                .andExpect(jsonPath("$.days[4].posts").value(1))
                .andExpect(jsonPath("$.days[4].openings").value(0))
                .andExpect(jsonPath("$.days[5].comments").value(1))
                .andExpect(jsonPath("$.days[5].openingsMeasured").value(true))
                .andExpect(jsonPath("$.days[5].openings").value(2));
        mockMvc.perform(get(ACTIVITY).param("uncategorized", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryId").value((Object) null))
                .andExpect(jsonPath("$.uncategorized").value(true))
                .andExpect(jsonPath("$.totalPosts").value(1))
                .andExpect(jsonPath("$.totalComments").value(1))
                .andExpect(jsonPath("$.totalOpenings").value(1));
        mockMvc.perform(get(ACTIVITY).param("period", "30d"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryId").value((Object) null))
                .andExpect(jsonPath("$.uncategorized").value(false))
                .andExpect(jsonPath("$.totalPosts").value(2))
                .andExpect(jsonPath("$.totalComments").value(2))
                .andExpect(jsonPath("$.totalOpenings").value(3));
    }

    @Test
    void anEmptyCategoryHasMeasuredZerosAndNoPercentages() throws Exception {
        opening(post(topic, today.minusDays(1)), today);

        mockMvc.perform(get(ACTIVITY).param("categoryId", String.valueOf(quiet)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPosts").value(0))
                .andExpect(jsonPath("$.totalOpenings").value(0))
                .andExpect(jsonPath("$.days[0].openingsMeasured").value(true))
                .andExpect(jsonPath("$.days[0].openings").value(0));
        mockMvc.perform(get(COMPARISON).param("categoryId", String.valueOf(quiet)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.changePercent").value((Object) null))
                .andExpect(jsonPath("$.openings.comparable").value(true))
                .andExpect(jsonPath("$.openings.current").value(0))
                .andExpect(jsonPath("$.openings.previous").value(0))
                .andExpect(jsonPath("$.openings.change").value(0))
                .andExpect(jsonPath("$.openings.changePercent").value((Object) null));
    }

    @Test
    void daysBeforeCollectionHaveNoOpeningsButKeepTheirPostsAndComments() throws Exception {
        collectedFrom(today.minusDays(3).atTime(10, 15).atOffset(ZoneOffset.UTC));
        long post = post(topic, today.minusDays(5));
        opening(post, today.minusDays(3));

        mockMvc.perform(get(ACTIVITY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openingsCollectedFrom").value(today.minusDays(3) + "T10:15:00Z"))
                .andExpect(jsonPath("$.totalOpenings").value(1))
                .andExpect(jsonPath("$.days[1].posts").value(1))
                .andExpect(jsonPath("$.days[2].openingsMeasured").value(false))
                .andExpect(jsonPath("$.days[2].openings").value((Object) null))
                .andExpect(jsonPath("$.days[3].openingsMeasured").value(true))
                .andExpect(jsonPath("$.days[3].openings").value(1))
                .andExpect(jsonPath("$.days[4].openings").value(0));
    }

    @Test
    void theComparisonFollowsTheFilterAndEqualsTheActivityTotals() throws Exception {
        long inTopic = post(topic, today.minusDays(3));
        long earlier = post(topic, today.minusDays(8));
        long without = post(null, today.minusDays(3));
        comment(inTopic, today.minusDays(2));
        opening(inTopic, today.minusDays(2));
        opening(inTopic, today.minusDays(1));
        opening(inTopic, today.minusDays(1));
        opening(earlier, today.minusDays(7));
        opening(earlier, today.minusDays(7));
        opening(without, today.minusDays(1));

        String filter = String.valueOf(topic);
        String activity = mockMvc.perform(get(ACTIVITY).param("categoryId", filter))
                .andReturn().getResponse().getContentAsString();
        String body = mockMvc.perform(get(COMPARISON).param("categoryId", filter))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryId").value(topic))
                .andExpect(jsonPath("$.uncategorized").value(false))
                .andExpect(jsonPath("$.current.posts").value(1))
                .andExpect(jsonPath("$.previous.posts").value(1))
                .andExpect(jsonPath("$.current.openingsCoverage").value("FULL"))
                .andExpect(jsonPath("$.previous.openingsCoverage").value("FULL"))
                .andExpect(jsonPath("$.current.openings").value(3))
                .andExpect(jsonPath("$.previous.openings").value(2))
                .andExpect(jsonPath("$.openings.comparable").value(true))
                .andExpect(jsonPath("$.openings.change").value(1))
                .andExpect(jsonPath("$.openings.changePercent").value(50.0))
                .andReturn().getResponse().getContentAsString();

        for (var figure : Map.of("posts", "totalPosts", "comments", "totalComments",
                "openings", "totalOpenings").entrySet()) {
            assertThat(JsonPath.<Integer>read(body, "$.current." + figure.getKey())).as(figure.getKey())
                    .isEqualTo(JsonPath.<Integer>read(activity, "$." + figure.getValue()));
        }
        mockMvc.perform(get(COMPARISON).param("uncategorized", "true"))
                .andExpect(jsonPath("$.uncategorized").value(true))
                .andExpect(jsonPath("$.current.posts").value(1))
                .andExpect(jsonPath("$.current.openings").value(1))
                .andExpect(jsonPath("$.openings.changePercent").value((Object) null));
    }

    @Test
    void openingsAreNotComparedWithAWindowTheyWereNotCollectedIn() throws Exception {
        collectedFrom(today.minusDays(3).atTime(10, 15).atOffset(ZoneOffset.UTC));
        opening(post(topic, today.minusDays(5)), today.minusDays(2));

        mockMvc.perform(get(COMPARISON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openingsCollectedFrom").value(today.minusDays(3) + "T10:15:00Z"))
                .andExpect(jsonPath("$.current.openingsCoverage").value("PARTIAL"))
                .andExpect(jsonPath("$.current.openings").value(1))
                .andExpect(jsonPath("$.previous.openingsCoverage").value("NONE"))
                .andExpect(jsonPath("$.previous.openings").value((Object) null))
                .andExpect(jsonPath("$.openings.comparable").value(false))
                .andExpect(jsonPath("$.openings.current").value(1))
                .andExpect(jsonPath("$.openings.previous").value((Object) null))
                .andExpect(jsonPath("$.openings.change").value((Object) null))
                .andExpect(jsonPath("$.openings.changePercent").value((Object) null))
                .andExpect(jsonPath("$.posts.current").value(1));
    }

    @Test
    void conflictingMalformedAndUnknownFiltersAreRejectedByBothEndpoints() throws Exception {
        long hidden = category("hidden", false);
        for (String path : List.of(ACTIVITY, COMPARISON)) {
            mockMvc.perform(get(path).param("categoryId", String.valueOf(topic)).param("uncategorized", "true"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.detail").value("uncategorized cannot be combined with categoryId"));
            mockMvc.perform(get(path).param("categoryId", "abc")).andExpect(status().isBadRequest());
            mockMvc.perform(get(path).param("uncategorized", "maybe")).andExpect(status().isBadRequest());
            mockMvc.perform(get(path).param("categoryId", String.valueOf(topic)).param("period", "90d"))
                    .andExpect(status().isBadRequest());
            for (long unknown : new long[] {Long.MAX_VALUE, hidden}) {
                mockMvc.perform(get(path).param("categoryId", String.valueOf(unknown)))
                        .andExpect(status().isNotFound())
                        .andExpect(jsonPath("$.detail").value("Category not found"));
            }
            mockMvc.perform(get(path).param("categoryId", String.valueOf(topic)).param("uncategorized", "false"))
                    .andExpect(status().isOk());
        }
        post(hidden, today);
        mockMvc.perform(get(ACTIVITY).param("categoryId", String.valueOf(hidden)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPosts").value(1));
    }

    @Test
    void responsesNameNoPostsOrReaders() throws Exception {
        long post = post(topic, today);
        jdbc.update("""
                INSERT INTO activity_events (user_id, event_type, entity_type, entity_id, ip_address)
                VALUES (?, 'POST_VIEWED', 'POST', ?, '192.0.2.7')
                """, author, post);
        for (String path : List.of(ACTIVITY, COMPARISON)) {
            String body = mockMvc.perform(get(path)).andReturn().getResponse().getContentAsString();
            assertThat(body).doesNotContain("192.0.2.7", "filter-" + run, "userId", "postId", "unique", "reader");
        }
        Map<String, Object> day = JsonPath.read(mockMvc.perform(get(ACTIVITY))
                .andReturn().getResponse().getContentAsString(), "$.days[6]");
        assertThat(day).containsOnlyKeys("date", "posts", "comments", "openingsMeasured", "openings");
    }

    private void collectedFrom(OffsetDateTime start) {
        jdbc.update("UPDATE analytics_collection_starts SET collected_from = ? WHERE event_type = 'POST_VIEWED'", start);
    }

    private long category(String name, boolean visible) {
        return jdbc.queryForObject(
                "INSERT INTO categories (name, slug, is_visible) VALUES (?, ?, ?) RETURNING id",
                Long.class, name + "-" + run, name + "-" + run, visible);
    }

    /** A published post created at 00:00 UTC of {@code day}, so it is never in the future. */
    private long post(Long category, LocalDate day) {
        return jdbc.queryForObject("""
                INSERT INTO posts (user_id, category_id, title, slug, content, created_at)
                VALUES (?, ?, 'Title', ?, 'Body', ?) RETURNING id
                """, Long.class, author, category, "filter-" + UUID.randomUUID(), startOf(day));
    }

    private void comment(long post, LocalDate day) {
        jdbc.update("INSERT INTO comments (post_id, user_id, content, created_at) VALUES (?, ?, 'Comment', ?)",
                post, author, startOf(day));
    }

    /** One guest opening; 12:00 UTC on past days, 00:00 today. */
    private void opening(long post, LocalDate day) {
        OffsetDateTime at = day.isBefore(today) ? startOf(day).plusHours(12) : startOf(day);
        jdbc.update("""
                INSERT INTO activity_events (event_type, entity_type, entity_id, opening_id, created_at)
                VALUES ('POST_VIEWED', 'POST', ?, ?, ?)
                """, post, UUID.randomUUID(), at);
    }

    private static OffsetDateTime startOf(LocalDate day) {
        return day.atStartOfDay().atOffset(ZoneOffset.UTC);
    }
}

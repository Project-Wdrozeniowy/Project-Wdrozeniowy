package com.devpulse.analytics.controller;

import com.devpulse.auth.entity.Role;
import com.devpulse.auth.entity.User;
import com.devpulse.auth.repository.UserRepository;
import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@code GET /analytics/me/activity} through the full security filter chain,
 * against the real schema: the caller's own daily posts and comments, days
 * before their history apart from quiet days, and nobody else's series.
 */
@MigratedSchemaTest
@Transactional
class UserActivitySeriesApiTest {

    private static final String PATH = "/analytics/me/activity";

    @Autowired private WebApplicationContext context;
    @Autowired private UserRepository userRepository;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);
    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    private MockMvc mockMvc;
    private User member;
    private User other;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        member = saveUser("member", Role.USER);
        other = saveUser("other", Role.USER);
    }

    @Test
    void aMemberGetsTheirDailyPostsAndCommentsWithDaysBeforeTheirHistoryApartFromQuietOnes() throws Exception {
        registeredAt(member, today.minusDays(3).atTime(10, 15));
        long post = postOn(member, "PUBLISHED", today.minusDays(3), 12);
        postOn(member, "LOCKED", today.minusDays(1), 0);
        commentOn(post, member, "VISIBLE", today.minusDays(3), 23);
        commentOn(post, member, "VISIBLE", today.minusDays(1), 8);
        commentOn(post, member, "VISIBLE", today, 0);
        commentOn(post, other, "VISIBLE", today.minusDays(2), 12);

        mockMvc.perform(get(PATH).with(as(member)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("7d"))
                .andExpect(jsonPath("$.windowStart").value(today.minusDays(6) + "T00:00:00Z"))
                .andExpect(jsonPath("$.windowEnd").value(today.plusDays(1) + "T00:00:00Z"))
                .andExpect(jsonPath("$.generatedAt").isNotEmpty())
                .andExpect(jsonPath("$.collectedFrom").value(today.minusDays(3) + "T10:15:00Z"))
                .andExpect(jsonPath("$.postsInWindow").value(2))
                .andExpect(jsonPath("$.commentsInWindow").value(3))
                .andExpect(jsonPath("$.days.length()").value(7))
                .andExpect(jsonPath("$.days[0].date").value(today.minusDays(6).toString()))
                .andExpect(jsonPath("$.days[0].measured").value(false))
                .andExpect(jsonPath("$.days[0].posts").value((Object) null))
                .andExpect(jsonPath("$.days[0].comments").value((Object) null))
                .andExpect(jsonPath("$.days[2].date").value(today.minusDays(4).toString()))
                .andExpect(jsonPath("$.days[2].measured").value(false))
                .andExpect(jsonPath("$.days[3].date").value(today.minusDays(3).toString()))
                .andExpect(jsonPath("$.days[3].measured").value(true))
                .andExpect(jsonPath("$.days[3].posts").value(1))
                .andExpect(jsonPath("$.days[3].comments").value(1))
                .andExpect(jsonPath("$.days[4].measured").value(true))
                .andExpect(jsonPath("$.days[4].posts").value(0))
                .andExpect(jsonPath("$.days[4].comments").value(0))
                .andExpect(jsonPath("$.days[5].posts").value(1))
                .andExpect(jsonPath("$.days[5].comments").value(1))
                .andExpect(jsonPath("$.days[6].date").value(today.toString()))
                .andExpect(jsonPath("$.days[6].measured").value(true))
                .andExpect(jsonPath("$.days[6].posts").value(0))
                .andExpect(jsonPath("$.days[6].comments").value(1));
    }

    @Test
    void thirtyDaysGiveThirtyRowsAndAnyOtherPeriodIsRejected() throws Exception {
        registeredAt(member, today.minusDays(100).atTime(0, 0));

        mockMvc.perform(get(PATH).param("period", "30d").with(as(member)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("30d"))
                .andExpect(jsonPath("$.windowStart").value(today.minusDays(29) + "T00:00:00Z"))
                .andExpect(jsonPath("$.days.length()").value(30))
                .andExpect(jsonPath("$.postsInWindow").value(0))
                .andExpect(jsonPath("$.commentsInWindow").value(0))
                .andExpect(jsonPath("$.days[*].measured", everyItem(is(true))))
                .andExpect(jsonPath("$.days[*].posts", everyItem(is(0))))
                .andExpect(jsonPath("$.days[*].comments", everyItem(is(0))));
        for (String period : List.of("24h", "90d", "7", "abc")) {
            mockMvc.perform(get(PATH).param("period", period).with(as(member)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.detail").value("period must be one of [30d, 7d]"));
        }
    }

    @Test
    void draftsDeletedPostsAndHiddenOrDeletedCommentsAreLeftOutAndTakingOneOutChangesItsPastDay() throws Exception {
        registeredAt(member, today.minusDays(30).atTime(0, 0));
        LocalDate day = today.minusDays(2);
        long published = postOn(member, "PUBLISHED", day, 9);
        long draft = postOn(member, "DRAFT", day, 10);
        postOn(member, "DELETED", day, 11);
        long visible = commentOn(published, member, "VISIBLE", day, 12);
        commentOn(published, member, "HIDDEN", day, 13);
        commentOn(published, member, "DELETED", day, 14);
        commentOn(draft, member, "VISIBLE", day, 15);

        mockMvc.perform(get(PATH).with(as(member)))
                .andExpect(jsonPath("$.days[4].date").value(day.toString()))
                .andExpect(jsonPath("$.days[4].posts").value(1))
                .andExpect(jsonPath("$.days[4].comments").value(2));

        jdbc.update("UPDATE comments SET status = 'HIDDEN' WHERE id = ?", visible);
        jdbc.update("UPDATE posts SET status = 'DRAFT' WHERE id = ?", published);

        mockMvc.perform(get(PATH).with(as(member)))
                .andExpect(jsonPath("$.days[4].measured").value(true))
                .andExpect(jsonPath("$.days[4].posts").value(0))
                .andExpect(jsonPath("$.days[4].comments").value(1))
                .andExpect(jsonPath("$.postsInWindow").value(0))
                .andExpect(jsonPath("$.commentsInWindow").value(1));
    }

    @Test
    void theWindowSumsAreTheMemberTotalsWhenAllTheirContributionsAreInTheWindow() throws Exception {
        registeredAt(member, today.minusDays(5).atTime(9, 0));
        long post = postOn(member, "PUBLISHED", today.minusDays(5), 10);
        postOn(member, "PUBLISHED", today.minusDays(2), 10);
        commentOn(post, member, "VISIBLE", today.minusDays(4), 10);
        commentOn(post, member, "VISIBLE", today, 0);

        String series = mockMvc.perform(get(PATH).with(as(member)))
                .andReturn().getResponse().getContentAsString();
        String totals = mockMvc.perform(get("/analytics/me").with(as(member)))
                .andReturn().getResponse().getContentAsString();

        assertThat(number(series, "$.postsInWindow")).isEqualTo(number(totals, "$.totalPosts")).isEqualTo(2);
        assertThat(number(series, "$.commentsInWindow")).isEqualTo(number(totals, "$.totalComments")).isEqualTo(2);
    }

    @Test
    void guestsGet401AndNoParameterNamesAnotherMember() throws Exception {
        registeredAt(other, today.minusDays(30).atTime(0, 0));
        postOn(other, "PUBLISHED", today, 0);

        mockMvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(PATH).param("userId", String.valueOf(other.getId())).param("username", other.getUsername()))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get(PATH).with(as(member))
                        .param("userId", String.valueOf(other.getId()))
                        .param("username", other.getUsername()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.postsInWindow").value(0))
                .andExpect(jsonPath("$.userId").doesNotExist())
                .andExpect(jsonPath("$.username").doesNotExist());
        mockMvc.perform(get(PATH).with(as(other)))
                .andExpect(jsonPath("$.postsInWindow").value(1));
    }

    @Test
    void theOwnerKeepsTheirSeriesWhateverThePublicSummaryPreference() throws Exception {
        registeredAt(member, today.minusDays(30).atTime(0, 0));
        postOn(member, "PUBLISHED", today, 0);

        for (boolean published : List.of(false, true, false)) {
            jdbc.update("UPDATE users SET analytics_summary_public = ? WHERE id = ?", published, member.getId());
            mockMvc.perform(get(PATH).with(as(member)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.postsInWindow").value(1))
                    .andExpect(jsonPath("$.days[6].posts").value(1));
        }
    }

    @Test
    void theSeriesIsReadOnly() throws Exception {
        mockMvc.perform(post(PATH).with(as(member)))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(PATH).with(as(member)).with(csrf()))
                .andExpect(status().isMethodNotAllowed());
        mockMvc.perform(get(PATH).with(as(member)))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"));
    }

    private void registeredAt(User user, LocalDateTime utc) {
        jdbc.update("UPDATE users SET created_at = ? WHERE id = ?", utc.atOffset(ZoneOffset.UTC), user.getId());
    }

    private long postOn(User author, String status, LocalDate day, int hour) {
        return jdbc.queryForObject("""
                INSERT INTO posts (user_id, title, slug, content, status, created_at)
                VALUES (?, 'Title', ?, 'Body', CAST(? AS post_status), ?) RETURNING id
                """, Long.class, author.getId(), "series-" + UUID.randomUUID(), status,
                day.atTime(hour, 0).atOffset(ZoneOffset.UTC));
    }

    private long commentOn(long post, User author, String status, LocalDate day, int hour) {
        return jdbc.queryForObject("""
                INSERT INTO comments (post_id, user_id, content, status, created_at)
                VALUES (?, ?, 'Comment', CAST(? AS comment_status), ?) RETURNING id
                """, Long.class, post, author.getId(), status, day.atTime(hour, 0).atOffset(ZoneOffset.UTC));
    }

    private static long number(String json, String path) {
        return ((Number) JsonPath.read(json, path)).longValue();
    }

    private User saveUser(String name, Role role) {
        String username = name + "-" + run;
        return userRepository.saveAndFlush(User.builder()
                .username(username)
                .email(username + "@example.com")
                .passwordHash("hash")
                .role(role)
                .build());
    }

    private static RequestPostProcessor as(User user) {
        return user(user.getUsername()).roles(user.getRole().name());
    }
}

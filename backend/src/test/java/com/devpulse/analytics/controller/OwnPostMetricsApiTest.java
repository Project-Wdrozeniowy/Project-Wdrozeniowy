package com.devpulse.analytics.controller;

import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The author's post metrics through the full security filter chain, against
 * the real schema: figures per window, paging, order, coverage and ownership.
 */
@MigratedSchemaTest
@Transactional
class OwnPostMetricsApiTest {

    private static final String PATH = "/analytics/me/posts";

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);
    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    private MockMvc mockMvc;
    private long author;
    private long reader;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        author = saveUser("author");
        reader = saveUser("reader");
        collectedFrom(startOf(today.minusDays(60)));
    }

    @Test
    void anOlderPostCountsWhatHappenedInTheWindowApartFromVotesAndAllTimeTotals() throws Exception {
        long post = post(author, "older", "PUBLISHED", today.minusDays(50));
        opening(post, startOf(today.minusDays(40)));
        opening(post, startOf(today.minusDays(29)));
        opening(post, startOf(today.minusDays(7)).plusHours(23));
        opening(post, startOf(today.minusDays(6)));
        opening(post, startOf(today));
        comment(post, null, "VISIBLE", startOf(today.minusDays(40)));
        comment(post, null, "VISIBLE", startOf(today.minusDays(20)));
        comment(post, null, "VISIBLE", startOf(today.minusDays(6)));
        vote(post, reader, "UP");
        vote(post, author, "DOWN");

        perform(own()).andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("7d"))
                .andExpect(jsonPath("$.windowStart").value(today.minusDays(6) + "T00:00:00Z"))
                .andExpect(jsonPath("$.windowEnd").value(today.plusDays(1) + "T00:00:00Z"))
                .andExpect(jsonPath("$.generatedAt").isNotEmpty())
                .andExpect(jsonPath("$.openingsCoverage").value("FULL"))
                .andExpect(jsonPath("$.posts.totalElements").value(1))
                .andExpect(jsonPath("$.posts.content[0].postId").value(post))
                .andExpect(jsonPath("$.posts.content[0].title").value("Title older"))
                .andExpect(jsonPath("$.posts.content[0].slug").value("older-" + run))
                .andExpect(jsonPath("$.posts.content[0].status").value("PUBLISHED"))
                .andExpect(jsonPath("$.posts.content[0].openingsInWindow").value(2))
                .andExpect(jsonPath("$.posts.content[0].commentsInWindow").value(1))
                .andExpect(jsonPath("$.posts.content[0].currentUpvotes").value(1))
                .andExpect(jsonPath("$.posts.content[0].currentDownvotes").value(1))
                .andExpect(jsonPath("$.posts.content[0].currentVoteScore").value(0))
                .andExpect(jsonPath("$.posts.content[0].totalOpenings").value(5))
                .andExpect(jsonPath("$.posts.content[0].totalComments").value(3));
        perform(own().param("period", "30d"))
                .andExpect(jsonPath("$.posts.content[0].openingsInWindow").value(4))
                .andExpect(jsonPath("$.posts.content[0].commentsInWindow").value(2))
                .andExpect(jsonPath("$.posts.content[0].totalOpenings").value(5));
    }

    @Test
    void figuresAreThoseOfTheSinglePostSummaryAndOpeningSeries() throws Exception {
        long post = post(author, "single", "LOCKED", today.minusDays(3));
        opening(post, startOf(today.minusDays(2)));
        long hidden = comment(post, null, "HIDDEN", startOf(today.minusDays(2)));
        comment(post, hidden, "VISIBLE", startOf(today.minusDays(2)));
        long deleted = comment(post, null, "DELETED", startOf(today.minusDays(2)));
        comment(post, deleted, "VISIBLE", startOf(today.minusDays(1)));

        String body = body(own());
        String summary = body(get(PATH + "/{id}", post).with(as("author")));
        String series = body(get(PATH + "/{id}/openings", post).with(as("author")));
        assertThat(number(body, "commentsInWindow")).isEqualTo(1);
        assertThat(number(body, "totalComments")).isEqualTo(JsonPath.<Integer>read(summary, "$.commentCount"));
        assertThat(number(body, "totalOpenings")).isEqualTo(JsonPath.<Integer>read(summary, "$.viewCount"));
        assertThat(number(body, "openingsInWindow")).isEqualTo(JsonPath.<Integer>read(series, "$.totalOpenings"));
    }

    @Test
    void ownDraftsAreListedDeletedPostsAreNotAndAPostWithoutResponseHasZeros() throws Exception {
        post(author, "deleted", "DELETED", today);
        long draft = post(author, "draft", "DRAFT", today.minusDays(1));

        perform(own()).andExpect(jsonPath("$.posts.totalElements").value(1))
                .andExpect(jsonPath("$.posts.content[0].postId").value(draft))
                .andExpect(jsonPath("$.posts.content[0].status").value("DRAFT"))
                .andExpect(jsonPath("$.posts.content[0].openingsInWindow").value(0))
                .andExpect(jsonPath("$.posts.content[0].commentsInWindow").value(0))
                .andExpect(jsonPath("$.posts.content[0].currentVoteScore").value(0));
        mockMvc.perform(get("/forum/posts/{slug}", "draft-" + run).with(as("author"))).andExpect(status().isOk());
        mockMvc.perform(get("/forum/posts/{slug}", "draft-" + run)).andExpect(status().isNotFound());
    }

    @Test
    void everySortIsReproducibleAcrossPagesAndTiesGoToTheNewerPostThenTheHigherId() throws Exception {
        long oldest = post(author, "a", "PUBLISHED", today.minusDays(5));
        long tied = post(author, "b", "PUBLISHED", today.minusDays(4));
        long tiedHigherId = post(author, "c", "PUBLISHED", today.minusDays(4));
        long newest = post(author, "d", "PUBLISHED", today.minusDays(1));
        opening(oldest, startOf(today));
        opening(oldest, startOf(today));
        opening(newest, startOf(today));
        comment(tied, null, "VISIBLE", startOf(today));
        vote(oldest, reader, "DOWN");
        vote(tiedHigherId, reader, "UP");

        assertThat(order("createdAt", "desc")).containsExactly(newest, tiedHigherId, tied, oldest);
        assertThat(order("createdAt", "asc")).containsExactly(oldest, tiedHigherId, tied, newest);
        assertThat(order("openings", "desc")).containsExactly(oldest, newest, tiedHigherId, tied);
        assertThat(order("openings", "asc")).containsExactly(tiedHigherId, tied, newest, oldest);
        assertThat(order("comments", "desc")).containsExactly(tied, newest, tiedHigherId, oldest);
        assertThat(order("voteScore", "desc")).containsExactly(tiedHigherId, newest, tied, oldest);
        assertThat(order("voteScore", "asc")).containsExactly(oldest, newest, tied, tiedHigherId);
    }

    @Test
    void pagesHaveTruthfulTotalsAlsoPastTheLastOneAndForAnAuthorWithoutPosts() throws Exception {
        for (String name : List.of("a", "b", "c")) {
            post(author, name, "PUBLISHED", today);
        }
        perform(own().param("size", "2").param("page", "1"))
                .andExpect(jsonPath("$.posts.content.length()").value(1))
                .andExpect(jsonPath("$.posts.page").value(1))
                .andExpect(jsonPath("$.posts.totalPages").value(2))
                .andExpect(jsonPath("$.posts.last").value(true));
        perform(own().param("size", "2").param("page", "5"))
                .andExpect(jsonPath("$.posts.content.length()").value(0))
                .andExpect(jsonPath("$.posts.totalElements").value(3));
        perform(get(PATH).with(as("reader"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.content.length()").value(0))
                .andExpect(jsonPath("$.posts.totalElements").value(0));
    }

    @Test
    void partlyCollectedOpeningsAreMarkedAndUncollectedOnesAreNull() throws Exception {
        long post = post(author, "covered", "PUBLISHED", today.minusDays(5));
        opening(post, startOf(today.minusDays(1)));
        collectedFrom(startOf(today.minusDays(2)));
        perform(own()).andExpect(jsonPath("$.openingsCoverage").value("PARTIAL"))
                .andExpect(jsonPath("$.openingsCollectedFrom").value(today.minusDays(2) + "T00:00:00Z"))
                .andExpect(jsonPath("$.posts.content[0].openingsInWindow").value(1));

        collectedFrom(startOf(today.plusDays(1)));
        perform(own()).andExpect(jsonPath("$.openingsCoverage").value("NONE"))
                .andExpect(jsonPath("$.posts.content[0].openingsInWindow").value((Object) null))
                .andExpect(jsonPath("$.posts.content[0].commentsInWindow").value(0));
    }

    @Test
    void onlyTheCallersPostsAreListedWhateverTheRoleOrParameters() throws Exception {
        long mine = post(author, "mine", "PUBLISHED", today);
        post(reader, "theirs", "PUBLISHED", today);

        mockMvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        String body = body(own().param("userId", String.valueOf(reader)).param("author", "reader-" + run)
                .param("username", "reader-" + run));
        assertThat(ids(body)).containsExactly(mine);
        String staff = body(get(PATH).with(user("author-" + run).roles("ADMIN")));
        assertThat(ids(staff)).containsExactly(mine);
    }

    @Test
    void invalidInputsAreRejected() throws Exception {
        for (String[] input : new String[][] {{"period", "90d"}, {"sort", "title"}, {"direction", "up"},
                {"page", "-1"}, {"page", "x"}, {"size", "0"}, {"size", "51"}}) {
            perform(own().param(input[0], input[1])).andExpect(status().isBadRequest());
        }
        perform(own().param("sort", "title"))
                .andExpect(jsonPath("$.detail").value("sort must be one of [comments, createdAt, openings, voteScore]"));
        perform(own().param("direction", "up"))
                .andExpect(jsonPath("$.detail").value("direction must be one of [asc, desc]"));
    }

    private MockHttpServletRequestBuilder own() {
        return get(PATH).with(as("author"));
    }

    private org.springframework.test.web.servlet.ResultActions perform(MockHttpServletRequestBuilder request)
            throws Exception {
        return mockMvc.perform(request);
    }

    private String body(MockHttpServletRequestBuilder request) throws Exception {
        return mockMvc.perform(request).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    /** Post ids in the given order, read in pages of one. */
    private List<Long> order(String sort, String direction) throws Exception {
        List<Long> ids = new ArrayList<>();
        for (int page = 0; page < 4; page++) {
            ids.addAll(ids(body(own().param("sort", sort).param("direction", direction)
                    .param("size", "1").param("page", String.valueOf(page)))));
        }
        return ids;
    }

    private static List<Long> ids(String body) {
        return JsonPath.<List<Number>>read(body, "$.posts.content[*].postId").stream().map(Number::longValue).toList();
    }

    private static int number(String body, String field) {
        return JsonPath.<Integer>read(body, "$.posts.content[0]." + field);
    }

    private RequestPostProcessor as(String name) {
        return user(name + "-" + run).roles("USER");
    }

    private static OffsetDateTime startOf(LocalDate day) {
        return day.atStartOfDay().atOffset(ZoneOffset.UTC);
    }

    private void collectedFrom(OffsetDateTime start) {
        jdbc.update("UPDATE analytics_collection_starts SET collected_from = ? WHERE event_type = 'POST_VIEWED'", start);
    }

    private long saveUser(String name) {
        return jdbc.queryForObject(
                "INSERT INTO users (username, email, password_hash) VALUES (?, ?, 'hash') RETURNING id",
                Long.class, name + "-" + run, name + "-" + run + "@example.com");
    }

    private long post(long by, String name, String status, LocalDate day) {
        return jdbc.queryForObject("""
                INSERT INTO posts (user_id, title, slug, content, status, created_at)
                VALUES (?, ?, ?, 'Body', CAST(? AS post_status), ?) RETURNING id
                """, Long.class, by, "Title " + name, name + "-" + run, status, startOf(day));
    }

    private long comment(long post, Long parent, String status, OffsetDateTime at) {
        return jdbc.queryForObject("""
                INSERT INTO comments (post_id, user_id, parent_id, depth, content, status, created_at)
                VALUES (?, ?, ?, coalesce((SELECT depth + 1 FROM comments WHERE id = ?), 0), 'Comment',
                        CAST(? AS comment_status), ?) RETURNING id
                """, Long.class, post, reader, parent, parent, status, at);
    }

    private void opening(long post, OffsetDateTime at) {
        jdbc.update("""
                INSERT INTO activity_events (event_type, entity_type, entity_id, opening_id, created_at)
                VALUES ('POST_VIEWED', 'POST', ?, ?, ?)
                """, post, UUID.randomUUID(), at);
        jdbc.update("UPDATE posts SET view_count = view_count + 1 WHERE id = ?", post);
    }

    private void vote(long post, long by, String type) {
        jdbc.update("INSERT INTO votes (user_id, post_id, vote_type) VALUES (?, ?, CAST(? AS vote_type))",
                by, post, type);
        jdbc.update("UPDATE posts SET vote_score = vote_score + ? WHERE id = ?", "UP".equals(type) ? 1 : -1, post);
    }
}

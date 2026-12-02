package com.devpulse.forum.controller;

import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The caller's own comments through the full security filter chain, against
 * the real schema: paging and order, ownership, and where each comment leads.
 */
@MigratedSchemaTest
@Transactional
class OwnCommentApiTest {

    private static final String PATH = "/users/me/comments";

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);

    private MockMvc mockMvc;
    private long author;
    private long other;
    private long discussion;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        author = saveUser("author");
        other = saveUser("other");
        discussion = savePost(other, "discussion", "PUBLISHED");
    }

    @Test
    void everyCommentAppearsOnceAcrossPagesNewestFirstAndTheHigherIdFirstOnATie() throws Exception {
        long oldest = comment(author, discussion, null, "VISIBLE", "2026-01-01T00:00:00Z");
        long tiedFirst = comment(author, discussion, null, "VISIBLE", "2026-01-02T00:00:00Z");
        long tiedSecond = comment(author, discussion, null, "VISIBLE", "2026-01-02T00:00:00Z");
        long tiedThird = comment(author, discussion, null, "VISIBLE", "2026-01-02T00:00:00Z");
        long newest = comment(author, discussion, null, "VISIBLE", "2026-01-03T00:00:00Z");

        List<Long> seen = new ArrayList<>();
        for (int page = 0; page < 3; page++) {
            String body = own(page, 2)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.page").value(page))
                    .andExpect(jsonPath("$.size").value(2))
                    .andExpect(jsonPath("$.totalElements").value(5))
                    .andExpect(jsonPath("$.totalPages").value(3))
                    .andExpect(jsonPath("$.first").value(page == 0))
                    .andExpect(jsonPath("$.last").value(page == 2))
                    .andReturn().getResponse().getContentAsString();
            seen.addAll(ids(body));
        }
        assertThat(seen).containsExactly(newest, tiedThird, tiedSecond, tiedFirst, oldest);

        own(3, 2).andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(0)))
                .andExpect(jsonPath("$.totalElements").value(5));
    }

    @Test
    void aMemberWithoutCommentsGetsAnEmptyPage() throws Exception {
        own(0, 20).andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(0)))
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.last").value(true));
    }

    @Test
    void aReadableDiscussionIsNamedWithItsCommentAnchor() throws Exception {
        long root = comment(other, discussion, null, "DELETED", "2026-01-01T00:00:00Z");
        long reply = comment(author, discussion, root, "VISIBLE", "2026-01-02T00:00:00Z");
        long locked = comment(author, savePost(other, "locked", "LOCKED"), null, "VISIBLE", "2026-01-01T00:00:00Z");

        own(0, 20).andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(reply))
                .andExpect(jsonPath("$.content[0].content").value("Comment"))
                .andExpect(jsonPath("$.content[0].createdAt").isNotEmpty())
                .andExpect(jsonPath("$.content[0].updatedAt").isNotEmpty())
                .andExpect(jsonPath("$.content[0].destination.available").value(true))
                .andExpect(jsonPath("$.content[0].destination.postTitle").value("Title discussion"))
                .andExpect(jsonPath("$.content[0].destination.postSlug").value("discussion-" + run))
                .andExpect(jsonPath("$.content[0].destination.commentId").value(reply))
                .andExpect(jsonPath("$.content[0].destination.unavailableReason").value((Object) null))
                .andExpect(jsonPath("$.content[1].id").value(locked))
                .andExpect(jsonPath("$.content[1].destination.postSlug").value("locked-" + run));
    }

    @Test
    void commentsOnUnreadablePostsStayListedWithoutAnythingOfThePost() throws Exception {
        comment(author, savePost(other, "secret-deleted", "DELETED"), null, "VISIBLE", "2026-01-03T00:00:00Z");
        comment(author, savePost(other, "secret-draft", "DRAFT"), null, "VISIBLE", "2026-01-02T00:00:00Z");
        comment(author, savePost(author, "own-draft", "DRAFT"), null, "VISIBLE", "2026-01-01T00:00:00Z");

        String body = own(0, 20).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.content[2].destination.available").value(true))
                .andExpect(jsonPath("$.content[2].destination.postSlug").value("own-draft-" + run))
                .andReturn().getResponse().getContentAsString();
        for (int index : new int[] {0, 1}) {
            assertUnavailable(body, index, "POST_UNAVAILABLE");
        }
        assertThat(body).doesNotContain("secret");
    }

    @Test
    void aCommentBelowAHiddenOneIsNotShownInTheThreadSoItHasNoDestination() throws Exception {
        long hidden = comment(other, discussion, null, "HIDDEN", "2026-01-01T00:00:00Z");
        long deleted = comment(other, discussion, hidden, "DELETED", "2026-01-02T00:00:00Z");
        long below = comment(author, discussion, deleted, "VISIBLE", "2026-01-03T00:00:00Z");

        String body = own(0, 20).andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(below))
                .andReturn().getResponse().getContentAsString();
        assertUnavailable(body, 0, "THREAD_UNAVAILABLE");
        mockMvc.perform(get("/forum/posts/{slug}/comments", "discussion-" + run).with(as("author")))
                .andExpect(jsonPath("$.content", hasSize(0)));
    }

    @Test
    void deletedAndHiddenCommentsAreLeftOutAndTheTotalIsTheMembersCommentTotal() throws Exception {
        long visible = comment(author, discussion, null, "VISIBLE", "2026-01-01T00:00:00Z");
        comment(author, discussion, null, "DELETED", "2026-01-02T00:00:00Z");
        comment(author, discussion, null, "HIDDEN", "2026-01-03T00:00:00Z");
        comment(author, savePost(other, "gone", "DELETED"), null, "VISIBLE", "2025-01-01T00:00:00Z");

        String body = own(0, 20).andExpect(jsonPath("$.content[0].id").value(visible))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andReturn().getResponse().getContentAsString();
        assertThat(ids(body)).hasSize(2);
        mockMvc.perform(get("/analytics/me").with(as("author"))).andExpect(jsonPath("$.totalComments").value(2));
    }

    @Test
    void guestsAreDeniedAndNoParameterOrPathGivesAnotherMembersComments() throws Exception {
        long mine = comment(author, discussion, null, "VISIBLE", "2026-01-01T00:00:00Z");
        comment(other, discussion, null, "VISIBLE", "2026-01-02T00:00:00Z");

        mockMvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        String body = mockMvc.perform(get(PATH).param("userId", String.valueOf(other))
                        .param("username", "other-" + run).param("author", "other-" + run).with(as("author")))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(ids(body)).containsExactly(mine);
        mockMvc.perform(get("/users/{name}/comments", "other-" + run).with(as("author")))
                .andExpect(status().isNotFound());
        mockMvc.perform(post(PATH).with(as("author"))).andExpect(status().isForbidden());
        mockMvc.perform(post(PATH).with(as("author")).with(csrf())).andExpect(status().isMethodNotAllowed());
    }

    @Test
    void invalidBoundsAreRejected() throws Exception {
        for (String[] bounds : new String[][] {{"-1", "20"}, {"0", "0"}, {"0", "51"}, {"x", "20"}, {"0", "x"}}) {
            mockMvc.perform(get(PATH).param("page", bounds[0]).param("size", bounds[1]).with(as("author")))
                    .andExpect(status().isBadRequest());
        }
        own(0, 50).andExpect(status().isOk());
    }

    private ResultActions own(int page, int size) throws Exception {
        return mockMvc.perform(get(PATH).param("page", String.valueOf(page)).param("size", String.valueOf(size))
                .with(as("author")));
    }

    private static List<Long> ids(String body) {
        return JsonPath.<List<Number>>read(body, "$.content[*].id").stream().map(Number::longValue).toList();
    }

    private static void assertUnavailable(String body, int index, String reason) {
        String destination = "$.content[" + index + "].destination.";
        assertThat(JsonPath.<Boolean>read(body, destination + "available")).isFalse();
        assertThat(JsonPath.<String>read(body, destination + "unavailableReason")).isEqualTo(reason);
        for (String field : List.of("postTitle", "postSlug", "commentId")) {
            assertThat(JsonPath.<Object>read(body, destination + field)).as(field).isNull();
        }
        assertThat(JsonPath.<String>read(body, "$.content[" + index + "].content")).isEqualTo("Comment");
    }

    private RequestPostProcessor as(String name) {
        return user(name + "-" + run).roles("USER");
    }

    private long saveUser(String name) {
        return jdbc.queryForObject(
                "INSERT INTO users (username, email, password_hash) VALUES (?, ?, 'hash') RETURNING id",
                Long.class, name + "-" + run, name + "-" + run + "@example.com");
    }

    private long savePost(long by, String name, String status) {
        return jdbc.queryForObject("""
                INSERT INTO posts (user_id, title, slug, content, status)
                VALUES (?, ?, ?, 'Body', CAST(? AS post_status)) RETURNING id
                """, Long.class, by, "Title " + name, name + "-" + run, status);
    }

    private long comment(long by, long post, Long parent, String status, String createdAt) {
        return jdbc.queryForObject("""
                INSERT INTO comments (post_id, user_id, parent_id, depth, content, status, created_at)
                VALUES (?, ?, ?, coalesce((SELECT depth + 1 FROM comments WHERE id = ?), 0), 'Comment',
                        CAST(? AS comment_status), ?) RETURNING id
                """, Long.class, post, by, parent, parent, status, OffsetDateTime.parse(createdAt));
    }
}

package com.devpulse.analytics.repository;

import com.devpulse.analytics.repository.AnalyticsRepository.PostScope;
import com.devpulse.analytics.repository.AnalyticsRepository.PublicDay;
import com.devpulse.analytics.repository.AnalyticsRepository.PublicTotals;
import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.entry;

/**
 * The public figures of one category, of the posts without one and of all
 * posts on the migrated schema, in a past window no other test writes to.
 */
@MigratedSchemaTest
@Transactional
class AnalyticsRepositoryPostScopeTest {

    private static final LocalDate FIRST_DAY = LocalDate.of(2020, 2, 28);
    private static final LocalDate LEAP_DAY = LocalDate.of(2020, 2, 29);
    private static final LocalDate LAST_DAY = LocalDate.of(2020, 3, 1);

    private static final OffsetDateTime PREVIOUS_START = OffsetDateTime.parse("2020-02-27T00:00:00Z");
    private static final OffsetDateTime START = OffsetDateTime.parse("2020-02-29T00:00:00Z");
    private static final OffsetDateTime END = OffsetDateTime.parse("2020-03-02T00:00:00Z");

    @Autowired private AnalyticsRepository repository;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);

    private long author;
    private long topic;
    private long other;

    @BeforeEach
    void setUp() {
        author = jdbc.queryForObject(
                "INSERT INTO users (username, email, password_hash) VALUES (?, ?, 'hash') RETURNING id",
                Long.class, "scope-" + run, "scope-" + run + "@example.com");
        topic = category("topic", true);
        other = category("other", true);
    }

    @Test
    void postsAndCommentsCountInTheirPostsCategoryPerDay() {
        long inTopic = post(topic, "PUBLISHED", "2020-02-28T00:00:00Z");
        long inOther = post(other, "LOCKED", "2020-02-29T12:00:00Z");
        long without = post(null, "PUBLISHED", "2020-03-01T23:59:59.999999Z");
        comment(inTopic, "VISIBLE", "2020-02-29T12:00:00Z");
        comment(inTopic, "HIDDEN", "2020-02-29T12:00:00Z");
        comment(inOther, "VISIBLE", "2020-02-29T12:00:00Z");
        comment(without, "VISIBLE", "2020-03-01T12:00:00Z");

        assertThat(repository.publicDailyActivity(PostScope.category(topic), FIRST_DAY, LAST_DAY)).containsExactly(
                new PublicDay(FIRST_DAY, 1, 0), new PublicDay(LEAP_DAY, 0, 1), new PublicDay(LAST_DAY, 0, 0));
        assertThat(repository.publicDailyActivity(PostScope.UNCATEGORIZED, FIRST_DAY, LAST_DAY)).containsExactly(
                new PublicDay(FIRST_DAY, 0, 0), new PublicDay(LEAP_DAY, 0, 0), new PublicDay(LAST_DAY, 1, 1));
        assertThat(repository.publicDailyActivity(PostScope.ALL, FIRST_DAY, LAST_DAY)).containsExactly(
                new PublicDay(FIRST_DAY, 1, 0), new PublicDay(LEAP_DAY, 1, 2), new PublicDay(LAST_DAY, 1, 1));
    }

    @Test
    void openingsOfPublicPostsCountInTheirPostsCategoryPerUtcDay() {
        long inTopic = post(topic, "PUBLISHED", "2019-01-01T00:00:00Z");
        long inOther = post(other, "LOCKED", "2019-01-01T00:00:00Z");
        long without = post(null, "PUBLISHED", "2019-01-01T00:00:00Z");
        long draft = post(topic, "DRAFT", "2019-01-01T00:00:00Z");
        long deleted = post(topic, "DELETED", "2019-01-01T00:00:00Z");
        opening(inTopic, "POST_VIEWED", "2020-02-27T23:59:59.999999Z");
        opening(inTopic, "POST_VIEWED", "2020-02-28T00:00:00Z");
        opening(inTopic, "POST_VIEWED", "2020-02-29T00:30:00+02:00");
        opening(inTopic, "POST_VIEWED", "2020-03-01T23:59:59.999999Z");
        opening(inTopic, "POST_VIEWED", "2020-03-02T00:00:00Z");
        opening(inTopic, "POST_READ_LEGACY", "2020-02-29T12:00:00Z");
        opening(inOther, "POST_VIEWED", "2020-02-29T12:00:00Z");
        opening(without, "POST_VIEWED", "2020-03-01T12:00:00Z");
        opening(draft, "POST_VIEWED", "2020-02-29T12:00:00Z");
        opening(deleted, "POST_VIEWED", "2020-02-29T12:00:00Z");

        assertThat(repository.publicDailyOpenings(PostScope.category(topic), FIRST_DAY, LAST_DAY))
                .containsExactly(entry(FIRST_DAY, 2L), entry(LEAP_DAY, 0L), entry(LAST_DAY, 1L));
        assertThat(repository.publicDailyOpenings(PostScope.UNCATEGORIZED, FIRST_DAY, LAST_DAY))
                .containsExactly(entry(FIRST_DAY, 0L), entry(LEAP_DAY, 0L), entry(LAST_DAY, 1L));
        assertThat(repository.publicDailyOpenings(PostScope.ALL, FIRST_DAY, LAST_DAY))
                .containsExactly(entry(FIRST_DAY, 2L), entry(LEAP_DAY, 1L), entry(LAST_DAY, 2L));
    }

    @Test
    void windowTotalsFollowTheScopeAndGiveTheSharedBoundaryToTheCurrentWindow() {
        long inTopic = post(topic, "PUBLISHED", "2020-02-28T12:00:00Z");
        long inOther = post(other, "PUBLISHED", "2020-02-29T00:00:00Z");
        long without = post(null, "PUBLISHED", "2020-03-01T12:00:00Z");
        long draft = post(topic, "DRAFT", "2020-02-29T12:00:00Z");
        comment(inTopic, "VISIBLE", "2020-02-29T00:00:00Z");
        comment(without, "VISIBLE", "2020-03-01T13:00:00Z");
        opening(inTopic, "POST_VIEWED", "2020-02-26T23:59:59.999999Z");
        opening(inTopic, "POST_VIEWED", "2020-02-27T00:00:00Z");
        opening(inTopic, "POST_VIEWED", "2020-02-28T23:59:59.999999Z");
        opening(inTopic, "POST_VIEWED", "2020-02-29T00:00:00Z");
        opening(inTopic, "POST_VIEWED", "2020-03-02T00:00:00Z");
        opening(inOther, "POST_VIEWED", "2020-03-01T12:00:00Z");
        opening(draft, "POST_VIEWED", "2020-03-01T12:00:00Z");

        assertThat(repository.publicTotals(PostScope.category(topic), PREVIOUS_START, START, END))
                .containsExactly(new PublicTotals(1, 0, 2), new PublicTotals(0, 1, 1));
        assertThat(repository.publicTotals(PostScope.UNCATEGORIZED, PREVIOUS_START, START, END))
                .containsExactly(new PublicTotals(0, 0, 0), new PublicTotals(1, 1, 0));
        assertThat(repository.publicTotals(PostScope.ALL, PREVIOUS_START, START, END))
                .containsExactly(new PublicTotals(1, 0, 2), new PublicTotals(2, 2, 2));
    }

    @Test
    void movingOrHidingAPostMovesItsPastFiguresAndDeletingItsCategoryLeavesItWithoutOne() {
        long post = post(topic, "PUBLISHED", "2020-02-28T12:00:00Z");
        comment(post, "VISIBLE", "2020-02-28T13:00:00Z");
        opening(post, "POST_VIEWED", "2020-02-28T14:00:00Z");
        PublicTotals counted = new PublicTotals(1, 1, 1);
        PublicTotals none = new PublicTotals(0, 0, 0);
        assertThat(previous(PostScope.category(topic))).isEqualTo(counted);

        jdbc.update("UPDATE posts SET category_id = ? WHERE id = ?", other, post);
        assertThat(previous(PostScope.category(topic))).isEqualTo(none);
        assertThat(previous(PostScope.category(other))).isEqualTo(counted);

        jdbc.update("DELETE FROM categories WHERE id = ?", other);
        assertThat(previous(PostScope.UNCATEGORIZED)).isEqualTo(counted);

        jdbc.update("UPDATE posts SET status = 'DELETED' WHERE id = ?", post);
        assertThat(previous(PostScope.UNCATEGORIZED)).isEqualTo(none);
        assertThat(repository.publicDailyOpenings(PostScope.ALL, FIRST_DAY, FIRST_DAY))
                .containsExactly(entry(FIRST_DAY, 0L));
    }

    @Test
    void aCategoryIsPublicWhileVisibleOrWhileItHasPublicPosts() {
        long hidden = category("hidden", false);
        assertThat(repository.isPublicCategory(topic)).isTrue();
        assertThat(repository.isPublicCategory(hidden)).isFalse();
        assertThat(repository.isPublicCategory(Long.MAX_VALUE)).isFalse();

        long post = post(hidden, "DRAFT", "2020-02-28T12:00:00Z");
        assertThat(repository.isPublicCategory(hidden)).isFalse();
        jdbc.update("UPDATE posts SET status = 'LOCKED' WHERE id = ?", post);
        assertThat(repository.isPublicCategory(hidden)).isTrue();
    }

    private PublicTotals previous(PostScope scope) {
        return repository.publicTotals(scope, PREVIOUS_START, START, END).get(0);
    }

    private long category(String name, boolean visible) {
        return jdbc.queryForObject(
                "INSERT INTO categories (name, slug, is_visible) VALUES (?, ?, ?) RETURNING id",
                Long.class, name + "-" + run, name + "-" + run, visible);
    }

    private long post(Long category, String status, String createdAt) {
        return jdbc.queryForObject("""
                INSERT INTO posts (user_id, category_id, title, slug, content, status, created_at)
                VALUES (?, ?, 'Title', ?, 'Body', CAST(? AS post_status), ?) RETURNING id
                """, Long.class, author, category, "scope-" + UUID.randomUUID(), status,
                OffsetDateTime.parse(createdAt));
    }

    private void comment(long post, String status, String createdAt) {
        jdbc.update("""
                INSERT INTO comments (post_id, user_id, content, status, created_at)
                VALUES (?, ?, 'Comment', CAST(? AS comment_status), ?)
                """, post, author, status, OffsetDateTime.parse(createdAt));
    }

    private void opening(long post, String eventType, String createdAt) {
        jdbc.update("""
                INSERT INTO activity_events (event_type, entity_type, entity_id, created_at)
                VALUES (?, 'POST', ?, ?)
                """, eventType, post, OffsetDateTime.parse(createdAt));
    }
}

package com.devpulse.analytics.repository;

import com.devpulse.analytics.repository.AnalyticsRepository.UserDay;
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

/**
 * One user's daily posts and comments and the start of their history on the
 * migrated schema, in a past window no other test writes to, so the dates
 * are fixed.
 */
@MigratedSchemaTest
@Transactional
class AnalyticsRepositoryUserActivityTest {

    private static final LocalDate FIRST_DAY = LocalDate.of(2020, 2, 28);
    private static final LocalDate LEAP_DAY = LocalDate.of(2020, 2, 29);
    private static final LocalDate LAST_DAY = LocalDate.of(2020, 3, 1);

    @Autowired private AnalyticsRepository repository;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);

    private long member;
    private long other;

    @BeforeEach
    void setUp() {
        member = user("member", "2020-01-01T00:00:00Z");
        other = user("other", "2020-01-01T00:00:00Z");
    }

    @Test
    void aMemberWithoutContributionsGetsAZeroRowForEveryDay() {
        assertThat(repository.userDailyActivity(member, FIRST_DAY, LAST_DAY)).containsExactly(
                new UserDay(FIRST_DAY, 0, 0),
                new UserDay(LEAP_DAY, 0, 0),
                new UserDay(LAST_DAY, 0, 0));
    }

    @Test
    void theStartOfTheFirstDayCountsAndTheStartOfTheNextWindowDoesNot() {
        long post = post(member, "PUBLISHED", "2020-02-27T23:59:59.999999Z");
        post(member, "PUBLISHED", "2020-02-28T00:00:00Z");
        post(member, "PUBLISHED", "2020-03-01T23:59:59.999999Z");
        post(member, "PUBLISHED", "2020-03-02T00:00:00Z");
        comment(post, member, "VISIBLE", "2020-02-27T23:59:59.999999Z");
        comment(post, member, "VISIBLE", "2020-02-28T00:00:00Z");
        comment(post, member, "VISIBLE", "2020-03-02T00:00:00Z");

        assertThat(repository.userDailyActivity(member, FIRST_DAY, LAST_DAY)).containsExactly(
                new UserDay(FIRST_DAY, 1, 1),
                new UserDay(LEAP_DAY, 0, 0),
                new UserDay(LAST_DAY, 1, 0));
    }

    @Test
    void contributionsBelongToTheirUtcDayWhateverOffsetTheyWereWrittenIn() {
        post(member, "PUBLISHED", "2020-02-29T00:30:00+02:00");
        long post = post(member, "PUBLISHED", "2020-02-29T23:30:00-02:00");
        comment(post, member, "VISIBLE", "2020-02-28T23:59:59Z");
        comment(post, member, "VISIBLE", "2020-02-29T00:00:00Z");

        assertThat(repository.userDailyActivity(member, FIRST_DAY, LAST_DAY)).containsExactly(
                new UserDay(FIRST_DAY, 1, 1),
                new UserDay(LEAP_DAY, 0, 1),
                new UserDay(LAST_DAY, 1, 0));
    }

    @Test
    void publicPostsAndVisibleCommentsCountAsTheyDoInTheMemberTotals() {
        long published = post(member, "PUBLISHED", "2020-02-29T08:00:00Z");
        post(member, "LOCKED", "2020-02-29T09:00:00Z");
        long draft = post(member, "DRAFT", "2020-02-29T10:00:00Z");
        long deleted = post(member, "DELETED", "2020-02-29T11:00:00Z");
        comment(published, member, "VISIBLE", "2020-02-29T12:00:00Z");
        comment(published, member, "HIDDEN", "2020-02-29T12:00:00Z");
        comment(published, member, "DELETED", "2020-02-29T12:00:00Z");
        comment(draft, member, "VISIBLE", "2020-02-29T13:00:00Z");
        comment(deleted, member, "VISIBLE", "2020-02-29T14:00:00Z");

        assertThat(repository.userDailyActivity(member, LEAP_DAY, LEAP_DAY))
                .containsExactly(new UserDay(LEAP_DAY, 2, 3));
        assertThat(repository.userActivity(member).posts()).isEqualTo(2);
        assertThat(repository.userActivity(member).comments()).isEqualTo(3);
    }

    @Test
    void onlyTheMembersOwnContributionsCount() {
        long theirs = post(other, "PUBLISHED", "2020-02-29T08:00:00Z");
        comment(theirs, other, "VISIBLE", "2020-02-29T09:00:00Z");
        comment(theirs, member, "VISIBLE", "2020-02-29T10:00:00Z");

        assertThat(repository.userDailyActivity(member, LEAP_DAY, LEAP_DAY))
                .containsExactly(new UserDay(LEAP_DAY, 0, 1));
        assertThat(repository.userDailyActivity(other, LEAP_DAY, LEAP_DAY))
                .containsExactly(new UserDay(LEAP_DAY, 1, 1));
    }

    @Test
    void theSeriesIsRetrospectiveSoAContributionTakenOutLeavesItsPastDay() {
        long post = post(member, "PUBLISHED", "2020-02-29T08:00:00Z");
        long comment = comment(post, member, "VISIBLE", "2020-02-29T09:00:00Z");

        jdbc.update("UPDATE comments SET status = 'HIDDEN' WHERE id = ?", comment);
        assertThat(repository.userDailyActivity(member, LEAP_DAY, LEAP_DAY))
                .containsExactly(new UserDay(LEAP_DAY, 1, 0));

        jdbc.update("UPDATE posts SET status = 'DELETED' WHERE id = ?", post);
        assertThat(repository.userDailyActivity(member, LEAP_DAY, LEAP_DAY))
                .containsExactly(new UserDay(LEAP_DAY, 0, 0));
    }

    @Test
    void historyStartsWhenTheAccountWasCreated() {
        long member = user("newcomer", "2020-02-29T10:15:00Z");
        post(member, "PUBLISHED", "2020-02-29T11:00:00Z");

        assertThat(repository.userHistoryStart(member)).isEqualTo(OffsetDateTime.parse("2020-02-29T10:15:00Z"));
    }

    @Test
    void anOlderCountedContributionMovesTheStartOfHistoryBackButAnUncountedOneDoesNot() {
        long member = user("imported", "2020-03-01T00:00:00Z");
        long draft = post(member, "DRAFT", "2020-02-27T09:00:00Z");
        comment(draft, member, "HIDDEN", "2020-02-27T10:00:00Z");
        assertThat(repository.userHistoryStart(member)).isEqualTo(OffsetDateTime.parse("2020-03-01T00:00:00Z"));

        long post = post(member, "PUBLISHED", "2020-02-29T12:00:00Z");
        assertThat(repository.userHistoryStart(member)).isEqualTo(OffsetDateTime.parse("2020-02-29T12:00:00Z"));

        comment(post, member, "VISIBLE", "2020-02-28T06:30:00Z");
        assertThat(repository.userHistoryStart(member)).isEqualTo(OffsetDateTime.parse("2020-02-28T06:30:00Z"));
    }

    private long user(String name, String createdAt) {
        String username = name + "-" + run;
        return jdbc.queryForObject("""
                INSERT INTO users (username, email, password_hash, created_at)
                VALUES (?, ?, 'hash', ?) RETURNING id
                """, Long.class, username, username + "@example.com", OffsetDateTime.parse(createdAt));
    }

    private long post(long author, String status, String createdAt) {
        return jdbc.queryForObject("""
                INSERT INTO posts (user_id, title, slug, content, status, created_at)
                VALUES (?, 'Title', ?, 'Body', CAST(? AS post_status), ?) RETURNING id
                """, Long.class, author, "user-activity-" + UUID.randomUUID(), status, OffsetDateTime.parse(createdAt));
    }

    private long comment(long post, long author, String status, String createdAt) {
        return jdbc.queryForObject("""
                INSERT INTO comments (post_id, user_id, content, status, created_at)
                VALUES (?, ?, 'Comment', CAST(? AS comment_status), ?) RETURNING id
                """, Long.class, post, author, status, OffsetDateTime.parse(createdAt));
    }
}

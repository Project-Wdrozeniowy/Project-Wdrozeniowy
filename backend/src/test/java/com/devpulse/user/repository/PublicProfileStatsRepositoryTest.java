package com.devpulse.user.repository;

import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@MigratedSchemaTest
@Transactional
class PublicProfileStatsRepositoryTest {
    @Autowired private PublicProfileStatsRepository repository;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void visibilityTransitionsExcludePrivateTreesAndPreserveTheirRecords() {
        String name = "visibility-" + UUID.randomUUID().toString().substring(0, 8);
        long author = jdbc.queryForObject("INSERT INTO users (username,email,password_hash) "
                + "VALUES (?,?,'hash') RETURNING id", Long.class, name, name + "@example.test");
        long post = post(author, name, "PUBLISHED");
        long locked = post(author, name + "-locked", "LOCKED");
        long draft = post(author, name + "-draft", "DRAFT");
        long deleted = post(author, name + "-deleted", "DELETED");
        comment(author, post, null, "VISIBLE", 0);
        long placeholder = comment(author, post, null, "DELETED", 0);
        comment(author, post, placeholder, "VISIBLE", 1);
        long hidden = comment(author, post, null, "HIDDEN", 0);
        comment(author, post, hidden, "VISIBLE", 1);
        comment(author, locked, null, "VISIBLE", 0);
        comment(author, draft, null, "VISIBLE", 0);
        comment(author, deleted, null, "VISIBLE", 0);

        assertThat(repository.counts(author)).isEqualTo(new PublicProfileStatsRepository.Counts(2, 3));
        jdbc.update("UPDATE posts SET status='DRAFT' WHERE id=?", post);
        assertThat(repository.counts(author)).isEqualTo(new PublicProfileStatsRepository.Counts(1, 1));
        jdbc.update("UPDATE posts SET status='PUBLISHED' WHERE id=?", post);
        assertThat(repository.counts(author)).isEqualTo(new PublicProfileStatsRepository.Counts(2, 3));
        jdbc.update("UPDATE posts SET status='DELETED' WHERE id=?", post);
        assertThat(repository.counts(author)).isEqualTo(new PublicProfileStatsRepository.Counts(1, 1));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM comments WHERE post_id=?", Long.class, post))
                .isEqualTo(5);
        assertThat(repository.counts(Long.MAX_VALUE)).isEqualTo(new PublicProfileStatsRepository.Counts(0, 0));
    }

    @Test
    void summaryGatesBothCountsAndAppliesTheWindowToTheAuthoredContribution() {
        String name = "summary-" + UUID.randomUUID().toString().substring(0, 8);
        long author = account(name);
        long other = account(name + "-other");
        var start = OffsetDateTime.parse("2026-11-23T00:00:00Z");
        var end = OffsetDateTime.parse("2026-11-29T15:00:00Z");
        long publicPost = post(author, name, "PUBLISHED");
        long lockedPost = post(author, name + "-locked", "LOCKED");
        long atEnd = post(author, name + "-end", "PUBLISHED");
        long draft = post(author, name + "-draft", "DRAFT");
        long deleted = post(author, name + "-deleted", "DELETED");
        long otherPost = post(other, name + "-foreign", "PUBLISHED");
        jdbc.update("UPDATE posts SET created_at = ? WHERE id IN (?, ?, ?, ?, ?)",
                start, publicPost, lockedPost, draft, deleted, otherPost);
        jdbc.update("UPDATE posts SET created_at = ? WHERE id = ?", end, atEnd);

        long oldParent = comment(other, otherPost, null, "DELETED", 0);
        long hiddenParent = comment(other, otherPost, null, "HIDDEN", 0);
        long visibleReply = comment(author, otherPost, oldParent, "VISIBLE", 1);
        long hiddenReply = comment(author, otherPost, hiddenParent, "VISIBLE", 1);
        long privateComment = comment(author, draft, null, "VISIBLE", 0);
        long deletedComment = comment(author, deleted, null, "VISIBLE", 0);
        long commentAtEnd = comment(author, publicPost, null, "VISIBLE", 0);
        jdbc.update("UPDATE comments SET created_at = ? WHERE id IN (?, ?, ?, ?)",
                start, visibleReply, hiddenReply, privateComment, deletedComment);
        jdbc.update("UPDATE comments SET created_at = ? WHERE id = ?", start.minusDays(1), oldParent);
        jdbc.update("UPDATE comments SET created_at = ? WHERE id = ?", end, commentAtEnd);

        assertThat(repository.publishedCounts(name, start, end)).isEmpty();
        assertThat(repository.publishedCounts(name + "-missing", start, end)).isEmpty();
        jdbc.update("UPDATE users SET analytics_summary_public = true WHERE id = ?", author);
        assertThat(repository.publishedCounts(name, start, end))
                .contains(new PublicProfileStatsRepository.Counts(2, 1));
        jdbc.update("UPDATE comments SET status = 'HIDDEN' WHERE id = ?", oldParent);
        jdbc.update("UPDATE posts SET status = 'DELETED' WHERE id = ?", publicPost);
        assertThat(repository.publishedCounts(name, start, end))
                .contains(new PublicProfileStatsRepository.Counts(1, 0));
        jdbc.update("UPDATE users SET status = 'BANNED' WHERE id = ?", author);
        assertThat(repository.publishedCounts(name, start, end)).isEmpty();
        jdbc.update("UPDATE users SET status = 'DEACTIVATED' WHERE id = ?", author);
        assertThat(repository.publishedCounts(name, start, end)).isEmpty();
        jdbc.update("UPDATE users SET status = 'ACTIVE', analytics_summary_public = false WHERE id = ?", author);
        assertThat(repository.publishedCounts(name, start, end)).isEmpty();
    }

    private long account(String username) {
        return jdbc.queryForObject("INSERT INTO users (username,email,password_hash) "
                + "VALUES (?,?,'hash') RETURNING id", Long.class, username, username + "@example.test");
    }

    private long post(long author, String slug, String status) {
        return jdbc.queryForObject("INSERT INTO posts (user_id,title,slug,content,status) "
                + "VALUES (?,'Synthetic',?,'Body',CAST(? AS post_status)) RETURNING id",
                Long.class, author, slug, status);
    }

    private long comment(long author, long post, Long parent, String status, int depth) {
        return jdbc.queryForObject("INSERT INTO comments (user_id,post_id,parent_id,content,status,depth) "
                + "VALUES (?,?,?,'Synthetic',CAST(? AS comment_status),?) RETURNING id",
                Long.class, author, post, parent, status, depth);
    }
}

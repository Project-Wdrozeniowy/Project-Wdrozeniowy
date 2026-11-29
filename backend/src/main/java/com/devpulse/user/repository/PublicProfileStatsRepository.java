package com.devpulse.user.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.Optional;

/** Public counters exclude content that the reader cannot access. */
@Repository
@RequiredArgsConstructor
public class PublicProfileStatsRepository {
    private final JdbcTemplate jdbc;

    private static final String READABLE_COMMENTS = """
            readable AS (
              SELECT c.id, c.post_id, c.user_id, c.status, c.created_at, 0 AS level
              FROM comments c JOIN posts p ON p.id = c.post_id
              WHERE c.parent_id IS NULL AND c.status IN ('VISIBLE', 'DELETED')
                AND p.status IN ('PUBLISHED', 'LOCKED')
                %s
              UNION ALL
              SELECT c.id, c.post_id, c.user_id, c.status, c.created_at, r.level + 1
              FROM comments c JOIN readable r ON c.parent_id = r.id AND c.post_id = r.post_id
              WHERE c.status IN ('VISIBLE', 'DELETED') AND r.level < 5
            )
            """;

    public record Counts(int posts, int comments) {}

    /** Checks publication and current visibility in the same database snapshot. */
    public Optional<Counts> publishedCounts(String username, OffsetDateTime start, OffsetDateTime end) {
        return jdbc.query("""
                WITH RECURSIVE target AS (
                  SELECT id FROM users WHERE username = ? AND status = 'ACTIVE' AND analytics_summary_public
                ),
                candidate_posts AS (
                  SELECT DISTINCT c.post_id FROM comments c JOIN target t ON t.id = c.user_id
                  WHERE c.status = 'VISIBLE' AND c.created_at >= ? AND c.created_at < ?
                ),
                """ + READABLE_COMMENTS.formatted("AND p.id IN (SELECT post_id FROM candidate_posts)") + """
                SELECT
                  (SELECT count(*) FROM posts WHERE user_id = t.id AND status IN ('PUBLISHED', 'LOCKED')
                    AND created_at >= ? AND created_at < ?) AS posts,
                  (SELECT count(*) FROM readable WHERE user_id = t.id AND status = 'VISIBLE'
                    AND created_at >= ? AND created_at < ?) AS comments
                FROM target t
                """, rs -> rs.next() ? Optional.of(readCounts(rs)) : Optional.empty(),
                username, start, end, start, end, start, end);
    }

    public Counts counts(long userId) {
        return jdbc.queryForObject("WITH RECURSIVE " + READABLE_COMMENTS.formatted("") + """
                SELECT
                  (SELECT count(*) FROM posts WHERE user_id = ?
                    AND status IN ('PUBLISHED', 'LOCKED')) AS posts,
                  (SELECT count(*) FROM readable WHERE user_id = ? AND status = 'VISIBLE') AS comments
                """, (rs, row) -> readCounts(rs), userId, userId);
    }

    private static Counts readCounts(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Counts(Math.toIntExact(rs.getLong("posts")), Math.toIntExact(rs.getLong("comments")));
    }
}

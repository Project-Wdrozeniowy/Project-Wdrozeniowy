package com.devpulse.analytics.repository;

import com.devpulse.forum.entity.PostStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Aggregate queries for analytics, written in SQL because they count across
 * several tables at once. {@code analytics_collection_starts} (V11) records
 * when each event type started to be collected, so that days before it can
 * be told apart from days without events.
 *
 * <p>Posts count when they are public ({@code PUBLISHED} or {@code LOCKED}) and
 * comments when they are {@code VISIBLE}, the same rules the forum uses.
 * A post's total views are {@code posts.view_count}, the figure the forum shows;
 * the {@code POST_VIEWED} rows of {@code activity_events} are the individual
 * openings behind it, used for time windows and signed-in readers (V10).
 * A row keeps its reader only for the retention of opening details; after it
 * the row stays and still counts, without anyone named in it (V12, see
 * {@link #anonymizeOpeningDetails}).
 */
@Repository
@RequiredArgsConstructor
public class AnalyticsRepository {

    /** {@code event_type} of a recorded post opening. */
    public static final String POST_VIEWED = "POST_VIEWED";

    private static final String PUBLIC_POST = "status IN ('PUBLISHED', 'LOCKED')";

    private static final String VISIBLE_COMMENT = "status = 'VISIBLE'";

    /**
     * Opening rows that still identify someone: openings and the GET-based
     * reads V10 kept, with a reader, an address or metadata. Matches the
     * predicate of the V12 partial index, which these queries use.
     */
    private static final String IDENTIFIABLE_OPENING = """
            event_type IN ('POST_VIEWED', 'POST_READ_LEGACY')
            AND (user_id IS NOT NULL OR ip_address IS NOT NULL OR metadata IS NOT NULL)""";

    /** Table whose {@code created_at} each trend metric counts. */
    private static final Map<String, String> TREND_TABLES = Map.of(
            "posts", "posts",
            "comments", "comments",
            "votes", "votes",
            "users", "users");

    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate namedJdbc;

    /** Counters of one user's own activity and of the votes their posts and comments received. */
    public record UserActivity(long posts, long comments, long votesCast,
                               long upvotesReceived, long downvotesReceived, OffsetDateTime lastActivityAt) {
    }

    /** Engagement of one post. */
    public record PostEngagement(String title, long views, long uniqueViewers, long comments,
                                 int voteScore, long upvotes, long downvotes, long subscriptions) {
    }

    /** Platform-wide totals. */
    public record PlatformTotals(long users, long activeUsers, long posts, long comments,
                                 long votes, long categories, long tags) {
    }

    /** Public posts and visible comments on them created on one UTC day. */
    public record PublicDay(LocalDate date, long posts, long comments) {
    }

    /** One user's public posts and visible comments created on one UTC day. */
    public record UserDay(LocalDate date, long posts, long comments) {
    }

    /**
     * Public posts of one category created in a window; {@code categoryId},
     * {@code slug} and {@code name} are null for the posts without a category.
     */
    public record CategoryPosts(Long categoryId, String slug, String name, boolean visible, long posts) {
    }

    /** Public posts and visible comments on them created in a window, and openings of public posts in it. */
    public record PublicTotals(long posts, long comments, long openings) {
    }

    /**
     * The posts public figures are limited to, by their current category: all
     * posts, those of {@code categoryId}, or those without a category.
     */
    public record PostScope(Long categoryId, boolean uncategorized) {

        public static final PostScope ALL = new PostScope(null, false);
        public static final PostScope UNCATEGORIZED = new PostScope(null, true);

        public static PostScope category(long categoryId) {
            return new PostScope(categoryId, false);
        }

        /** Condition on {@code posts p}; {@code :categoryId} is bound by {@link #parameters}. */
        private String condition() {
            if (uncategorized) {
                return "p.category_id IS NULL";
            }
            return categoryId == null ? "TRUE" : "p.category_id = :categoryId";
        }

        private MapSqlParameterSource parameters() {
            return new MapSqlParameterSource("categoryId", categoryId);
        }
    }

    /** One of an author's posts with the response to it in a window, the current votes and the all-time totals. */
    public record OwnPost(long id, String title, String slug, PostStatus status, OffsetDateTime createdAt,
                          long openings, long comments, int voteScore, long upvotes, long downvotes,
                          long totalOpenings, long totalComments) {
    }

    /** What the list of an author's posts can be ordered by; openings and comments are those in the window. */
    public enum OwnPostSort {
        CREATED_AT("own.created_at"),
        OPENINGS("openings"),
        COMMENTS("comments"),
        VOTE_SCORE("own.vote_score");

        private final String expression;

        OwnPostSort(String expression) {
            this.expression = expression;
        }
    }

    /** The instant at which {@code day} starts in UTC. */
    public static OffsetDateTime startOfUtcDay(LocalDate day) {
        return day.atStartOfDay().atOffset(ZoneOffset.UTC);
    }

    public UserActivity userActivity(long userId) {
        return jdbc.queryForObject("""
                SELECT
                  (SELECT count(*) FROM posts WHERE user_id = ? AND %1$s) AS posts,
                  (SELECT count(*) FROM comments WHERE user_id = ? AND %2$s) AS comments,
                  (SELECT count(*) FROM votes WHERE user_id = ?) AS votes_cast,
                  (SELECT count(*) FROM votes v
                     LEFT JOIN posts p ON p.id = v.post_id
                     LEFT JOIN comments c ON c.id = v.comment_id
                   WHERE (p.user_id = ? OR c.user_id = ?) AND v.vote_type = 'UP') AS upvotes,
                  (SELECT count(*) FROM votes v
                     LEFT JOIN posts p ON p.id = v.post_id
                     LEFT JOIN comments c ON c.id = v.comment_id
                   WHERE (p.user_id = ? OR c.user_id = ?) AND v.vote_type = 'DOWN') AS downvotes,
                  GREATEST((SELECT max(created_at) FROM posts WHERE user_id = ?),
                           (SELECT max(created_at) FROM comments WHERE user_id = ?),
                           (SELECT max(updated_at) FROM votes WHERE user_id = ?)) AS last_activity
                """.formatted(PUBLIC_POST, VISIBLE_COMMENT),
                (rs, row) -> new UserActivity(rs.getLong("posts"), rs.getLong("comments"), rs.getLong("votes_cast"),
                        rs.getLong("upvotes"), rs.getLong("downvotes"),
                        rs.getObject("last_activity", OffsetDateTime.class)),
                userId, userId, userId, userId, userId, userId, userId, userId, userId, userId);
    }

    /**
     * One row per UTC day from {@code firstDay} to {@code lastDay}, both
     * included, oldest first; days without records count 0. Counts the
     * user's records that count in {@link #userActivity} now, by creation
     * time: public posts and visible comments.
     */
    public List<UserDay> userDailyActivity(long userId, LocalDate firstDay, LocalDate lastDay) {
        Timestamp start = Timestamp.from(startOfUtcDay(firstDay).toInstant());
        Timestamp end = Timestamp.from(startOfUtcDay(lastDay.plusDays(1)).toInstant());
        return jdbc.query("""
                WITH post_days AS (
                  SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                  FROM posts
                  WHERE user_id = ? AND %1$s AND created_at >= ? AND created_at < ?
                  GROUP BY 1
                ), comment_days AS (
                  SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                  FROM comments
                  WHERE user_id = ? AND %2$s AND created_at >= ? AND created_at < ?
                  GROUP BY 1
                )
                SELECT d.day::date AS day, coalesce(p.n, 0) AS posts, coalesce(c.n, 0) AS comments
                FROM generate_series(?::date, ?::date, interval '1 day') AS d(day)
                LEFT JOIN post_days p ON p.day = d.day::date
                LEFT JOIN comment_days c ON c.day = d.day::date
                ORDER BY d.day
                """.formatted(PUBLIC_POST, VISIBLE_COMMENT),
                (rs, row) -> new UserDay(rs.getObject("day", LocalDate.class),
                        rs.getLong("posts"), rs.getLong("comments")),
                userId, start, end, userId, start, end, Date.valueOf(firstDay), Date.valueOf(lastDay));
    }

    /**
     * When the user's history starts: the creation of the account, or the
     * creation of their oldest record that counts in {@link #userActivity}
     * if that is older, so that no counted record falls before it.
     */
    public OffsetDateTime userHistoryStart(long userId) {
        return jdbc.queryForObject("""
                SELECT LEAST(u.created_at,
                             (SELECT min(created_at) FROM posts WHERE user_id = u.id AND %1$s),
                             (SELECT min(created_at) FROM comments WHERE user_id = u.id AND %2$s))
                FROM users u WHERE u.id = ?
                """.formatted(PUBLIC_POST, VISIBLE_COMMENT), OffsetDateTime.class, userId);
    }

    /**
     * Engagement of the post, or empty if it does not exist. Unique viewers
     * are the signed-in readers who opened it from {@code readersSince} on;
     * views are all openings ever counted.
     */
    public Optional<PostEngagement> postEngagement(long postId, OffsetDateTime readersSince) {
        return jdbc.query("""
                SELECT p.title, p.vote_score, p.view_count AS views,
                  (SELECT count(DISTINCT user_id) FROM activity_events
                   WHERE event_type = ? AND entity_type = 'POST' AND entity_id = p.id
                     AND created_at >= ?) AS unique_viewers,
                  (SELECT count(*) FROM comments WHERE post_id = p.id AND status = 'VISIBLE') AS comments,
                  (SELECT count(*) FROM votes WHERE post_id = p.id AND vote_type = 'UP') AS upvotes,
                  (SELECT count(*) FROM votes WHERE post_id = p.id AND vote_type = 'DOWN') AS downvotes,
                  (SELECT count(*) FROM post_subscriptions WHERE post_id = p.id AND NOT muted) AS subscriptions
                FROM posts p WHERE p.id = ?
                """, (rs, row) -> new PostEngagement(rs.getString("title"), rs.getLong("views"),
                        rs.getLong("unique_viewers"), rs.getLong("comments"), rs.getInt("vote_score"),
                        rs.getLong("upvotes"), rs.getLong("downvotes"), rs.getLong("subscriptions")),
                POST_VIEWED, Timestamp.from(readersSince.toInstant()), postId).stream().findFirst();
    }

    public PlatformTotals platformTotals() {
        return jdbc.queryForObject("""
                SELECT
                  (SELECT count(*) FROM users) AS users,
                  (SELECT count(*) FROM users WHERE status = 'ACTIVE') AS active_users,
                  (SELECT count(*) FROM posts WHERE %1$s) AS posts,
                  (SELECT count(*) FROM comments WHERE status = 'VISIBLE') AS comments,
                  (SELECT count(*) FROM votes) AS votes,
                  (SELECT count(*) FROM categories) AS categories,
                  (SELECT count(*) FROM tags) AS tags
                """.formatted(PUBLIC_POST),
                (rs, row) -> new PlatformTotals(rs.getLong("users"), rs.getLong("active_users"), rs.getLong("posts"),
                        rs.getLong("comments"), rs.getLong("votes"), rs.getLong("categories"), rs.getLong("tags")));
    }

    /**
     * Rows of {@code metric} created since {@code from}, per UTC day from the
     * day of {@code from} to the day of {@code to}; days without rows count 0.
     *
     * @param metric one of {@code posts}, {@code comments}, {@code votes}, {@code users}
     */
    public Map<LocalDate, Long> dailyCounts(String metric, OffsetDateTime from, OffsetDateTime to) {
        String table = TREND_TABLES.get(metric);
        if (table == null) {
            throw new IllegalArgumentException("Unknown metric " + metric);
        }
        Map<LocalDate, Long> counts = new LinkedHashMap<>();
        jdbc.query("""
                SELECT day::date AS day, count(t.created_at) AS n
                FROM generate_series((?::timestamptz AT TIME ZONE 'UTC')::date,
                                     (?::timestamptz AT TIME ZONE 'UTC')::date,
                                     interval '1 day') AS day
                LEFT JOIN %s t ON (t.created_at AT TIME ZONE 'UTC')::date = day::date AND t.created_at >= ?
                GROUP BY day ORDER BY day
                """.formatted(table),
                rs -> {
                    counts.put(rs.getObject("day", LocalDate.class), rs.getLong("n"));
                },
                Timestamp.from(from.toInstant()), Timestamp.from(to.toInstant()), Timestamp.from(from.toInstant()));
        return counts;
    }

    /**
     * One row per UTC day from {@code firstDay} to {@code lastDay}, both
     * included, oldest first; days without records count 0. Counts the posts
     * of {@code scope} that are public now and the visible comments on them,
     * by creation time.
     */
    public List<PublicDay> publicDailyActivity(PostScope scope, LocalDate firstDay, LocalDate lastDay) {
        return namedJdbc.query("""
                WITH post_days AS (
                  SELECT (p.created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                  FROM posts p
                  WHERE p.%1$s AND %2$s AND p.created_at >= :start AND p.created_at < :end
                  GROUP BY 1
                ), comment_days AS (
                  SELECT (c.created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                  FROM comments c
                  JOIN posts p ON p.id = c.post_id
                  WHERE c.%3$s AND p.%1$s AND %2$s AND c.created_at >= :start AND c.created_at < :end
                  GROUP BY 1
                )
                SELECT d.day::date AS day, coalesce(p.n, 0) AS posts, coalesce(c.n, 0) AS comments
                FROM generate_series(:firstDay::date, :lastDay::date, interval '1 day') AS d(day)
                LEFT JOIN post_days p ON p.day = d.day::date
                LEFT JOIN comment_days c ON c.day = d.day::date
                ORDER BY d.day
                """.formatted(PUBLIC_POST, scope.condition(), VISIBLE_COMMENT),
                days(scope, firstDay, lastDay),
                (rs, row) -> new PublicDay(rs.getObject("day", LocalDate.class),
                        rs.getLong("posts"), rs.getLong("comments")));
    }

    /**
     * Openings per UTC day from {@code firstDay} to {@code lastDay}, both
     * included, oldest first, of the posts of {@code scope} that are public
     * now, whenever they were created; days without openings count 0.
     */
    public Map<LocalDate, Long> publicDailyOpenings(PostScope scope, LocalDate firstDay, LocalDate lastDay) {
        Map<LocalDate, Long> openings = new LinkedHashMap<>();
        namedJdbc.query("""
                WITH opened AS (
                  SELECT (e.created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                  FROM activity_events e
                  JOIN posts p ON p.id = e.entity_id
                  WHERE e.event_type = :opened AND e.entity_type = 'POST' AND p.%1$s AND %2$s
                    AND e.created_at >= :start AND e.created_at < :end
                  GROUP BY 1
                )
                SELECT d.day::date AS day, coalesce(o.n, 0) AS n
                FROM generate_series(:firstDay::date, :lastDay::date, interval '1 day') AS d(day)
                LEFT JOIN opened o ON o.day = d.day::date
                ORDER BY d.day
                """.formatted(PUBLIC_POST, scope.condition()),
                days(scope, firstDay, lastDay).addValue("opened", POST_VIEWED),
                rs -> {
                    openings.put(rs.getObject("day", LocalDate.class), rs.getLong("n"));
                });
        return openings;
    }

    private static MapSqlParameterSource days(PostScope scope, LocalDate firstDay, LocalDate lastDay) {
        return scope.parameters()
                .addValue("start", Timestamp.from(startOfUtcDay(firstDay).toInstant()))
                .addValue("end", Timestamp.from(startOfUtcDay(lastDay.plusDays(1)).toInstant()))
                .addValue("firstDay", Date.valueOf(firstDay))
                .addValue("lastDay", Date.valueOf(lastDay));
    }

    /**
     * Public posts of {@code scope} and the visible comments on them created
     * in each of two adjacent windows, {@code [previousStart, start)} and
     * {@code [start, end)}, and the openings of those public posts in them,
     * read in one statement so both see the same data.
     *
     * @return the previous window's totals, then the current one's
     */
    public List<PublicTotals> publicTotals(PostScope scope, OffsetDateTime previousStart, OffsetDateTime start,
                                           OffsetDateTime end) {
        return namedJdbc.query("""
                SELECT
                  (SELECT count(*) FROM posts p
                   WHERE p.%1$s AND %2$s AND p.created_at >= w.start AND p.created_at < w.finish) AS posts,
                  (SELECT count(*) FROM comments c JOIN posts p ON p.id = c.post_id
                   WHERE c.%3$s AND p.%1$s AND %2$s
                     AND c.created_at >= w.start AND c.created_at < w.finish) AS comments,
                  (SELECT count(*) FROM activity_events e JOIN posts p ON p.id = e.entity_id
                   WHERE e.event_type = :opened AND e.entity_type = 'POST' AND p.%1$s AND %2$s
                     AND e.created_at >= w.start AND e.created_at < w.finish) AS openings
                FROM (VALUES (:previousStart::timestamptz, :start::timestamptz),
                             (:start::timestamptz, :end::timestamptz)) AS w(start, finish)
                ORDER BY w.start
                """.formatted(PUBLIC_POST, scope.condition(), VISIBLE_COMMENT),
                scope.parameters()
                        .addValue("opened", POST_VIEWED)
                        .addValue("previousStart", Timestamp.from(previousStart.toInstant()))
                        .addValue("start", Timestamp.from(start.toInstant()))
                        .addValue("end", Timestamp.from(end.toInstant())),
                (rs, row) -> new PublicTotals(rs.getLong("posts"), rs.getLong("comments"), rs.getLong("openings")));
    }

    /**
     * Whether readers can know the category: it exists and is visible, or is
     * hidden but still has public posts, which name it.
     */
    public boolean isPublicCategory(long categoryId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                  SELECT 1 FROM categories c
                  WHERE c.id = ?
                    AND (c.is_visible OR EXISTS (SELECT 1 FROM posts p WHERE p.category_id = c.id AND p.%s)))
                """.formatted(PUBLIC_POST), Boolean.class, categoryId));
    }

    /**
     * Public posts created from the start of {@code firstDay} to the end of
     * {@code lastDay} (UTC) by category: every visible category in display
     * order, then by name, with 0 when it has none; a hidden category only
     * when it has some; and last, always, the posts without a category.
     */
    public List<CategoryPosts> publicPostsByCategory(LocalDate firstDay, LocalDate lastDay) {
        Timestamp start = Timestamp.from(startOfUtcDay(firstDay).toInstant());
        Timestamp end = Timestamp.from(startOfUtcDay(lastDay.plusDays(1)).toInstant());
        return jdbc.query("""
                WITH counted AS (
                  SELECT category_id, count(*) AS n
                  FROM posts
                  WHERE %s AND created_at >= ? AND created_at < ?
                  GROUP BY category_id
                )
                SELECT id, slug, name, visible, posts FROM (
                  SELECT c.id, c.slug, c.name, c.is_visible AS visible, coalesce(n.n, 0) AS posts,
                         0 AS grp, c.display_order AS ord
                  FROM categories c
                  LEFT JOIN counted n ON n.category_id = c.id
                  WHERE c.is_visible OR n.n > 0
                  UNION ALL
                  SELECT NULL::bigint, NULL::varchar, NULL::varchar, true,
                         coalesce((SELECT n FROM counted WHERE category_id IS NULL), 0), 1, 0
                ) AS rows
                ORDER BY grp, ord, name
                """.formatted(PUBLIC_POST),
                (rs, row) -> new CategoryPosts(rs.getObject("id", Long.class), rs.getString("slug"),
                        rs.getString("name"), rs.getBoolean("visible"), rs.getLong("posts")),
                start, end);
    }

    /** The instant from which events of {@code eventType} are collected (V11). */
    public OffsetDateTime collectedFrom(String eventType) {
        return jdbc.queryForObject("SELECT collected_from FROM analytics_collection_starts WHERE event_type = ?",
                OffsetDateTime.class, eventType);
    }

    /**
     * Openings of the post per UTC day from {@code firstDay} to
     * {@code lastDay}, both included, oldest first; days without openings
     * count 0.
     */
    public Map<LocalDate, Long> dailyPostOpenings(long postId, LocalDate firstDay, LocalDate lastDay) {
        Timestamp start = Timestamp.from(startOfUtcDay(firstDay).toInstant());
        Timestamp end = Timestamp.from(startOfUtcDay(lastDay.plusDays(1)).toInstant());
        Map<LocalDate, Long> openings = new LinkedHashMap<>();
        jdbc.query("""
                WITH opened AS (
                  SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n
                  FROM activity_events
                  WHERE event_type = ? AND entity_type = 'POST' AND entity_id = ?
                    AND created_at >= ? AND created_at < ?
                  GROUP BY 1
                )
                SELECT d.day::date AS day, coalesce(o.n, 0) AS n
                FROM generate_series(?::date, ?::date, interval '1 day') AS d(day)
                LEFT JOIN opened o ON o.day = d.day::date
                ORDER BY d.day
                """,
                rs -> {
                    openings.put(rs.getObject("day", LocalDate.class), rs.getLong("n"));
                },
                POST_VIEWED, postId, start, end, Date.valueOf(firstDay), Date.valueOf(lastDay));
        return openings;
    }

    /**
     * One page of the author's posts that are not deleted, with the openings
     * and comments from the start of {@code firstDay} to the end of
     * {@code lastDay} (UTC), the current votes and the all-time totals, in one
     * statement. Comments count as in {@link PostEngagementRepository}:
     * visible ones the thread shows, so not those below a hidden one. Ties go
     * to the newer post, then to the higher id.
     */
    public Page<OwnPost> ownPosts(long authorId, LocalDate firstDay, LocalDate lastDay, OwnPostSort sort,
                                  boolean ascending, Pageable page) {
        MapSqlParameterSource parameters = days(PostScope.ALL, firstDay, lastDay)
                .addValue("authorId", authorId)
                .addValue("opened", POST_VIEWED)
                .addValue("limit", page.getPageSize())
                .addValue("offset", page.getOffset());
        Long total = namedJdbc.queryForObject(
                "SELECT count(*) FROM posts WHERE user_id = :authorId AND status <> 'DELETED'", parameters, Long.class);
        List<OwnPost> posts = namedJdbc.query("""
                WITH RECURSIVE own AS (
                  SELECT id, title, slug, status, created_at, view_count, vote_score
                  FROM posts WHERE user_id = :authorId AND status <> 'DELETED'
                ), shown AS (
                  SELECT c.id, c.post_id, c.status, c.created_at
                  FROM comments c JOIN own ON own.id = c.post_id
                  WHERE c.parent_id IS NULL AND c.status IN ('VISIBLE', 'DELETED')
                  UNION ALL
                  SELECT c.id, c.post_id, c.status, c.created_at
                  FROM comments c JOIN shown s ON c.parent_id = s.id AND c.post_id = s.post_id
                  WHERE c.status IN ('VISIBLE', 'DELETED')
                ), commented AS (
                  SELECT post_id, count(*) AS total,
                         count(*) FILTER (WHERE created_at >= :start AND created_at < :end) AS n
                  FROM shown WHERE status = 'VISIBLE' GROUP BY post_id
                ), opened AS (
                  SELECT e.entity_id AS post_id, count(*) AS n
                  FROM activity_events e JOIN own ON own.id = e.entity_id
                  WHERE e.event_type = :opened AND e.entity_type = 'POST'
                    AND e.created_at >= :start AND e.created_at < :end
                  GROUP BY e.entity_id
                ), voted AS (
                  SELECT v.post_id, count(*) FILTER (WHERE v.vote_type = 'UP') AS up,
                         count(*) FILTER (WHERE v.vote_type = 'DOWN') AS down
                  FROM votes v JOIN own ON own.id = v.post_id GROUP BY v.post_id
                )
                SELECT own.*, coalesce(o.n, 0) AS openings, coalesce(c.n, 0) AS comments,
                       coalesce(c.total, 0) AS total_comments, coalesce(v.up, 0) AS up, coalesce(v.down, 0) AS down
                FROM own
                LEFT JOIN opened o ON o.post_id = own.id
                LEFT JOIN commented c ON c.post_id = own.id
                LEFT JOIN voted v ON v.post_id = own.id
                ORDER BY %s %s, own.created_at DESC, own.id DESC
                LIMIT :limit OFFSET :offset
                """.formatted(sort.expression, ascending ? "ASC" : "DESC"), parameters,
                (rs, row) -> new OwnPost(rs.getLong("id"), rs.getString("title"), rs.getString("slug"),
                        PostStatus.valueOf(rs.getString("status")), rs.getObject("created_at", OffsetDateTime.class),
                        rs.getLong("openings"), rs.getLong("comments"), rs.getInt("vote_score"),
                        rs.getLong("up"), rs.getLong("down"), rs.getLong("view_count"), rs.getLong("total_comments")));
        return new PageImpl<>(posts, page, total);
    }

    /**
     * Ids of public posts with activity since {@code from}, most active first.
     * Activity is views + 2 × votes cast + 3 × visible comments within the
     * window; ties go to the higher vote score, then the more recent activity,
     * then the higher id. Posts without activity in the window are left out.
     */
    public List<Long> trendingPostIds(OffsetDateTime from, int limit) {
        Timestamp since = Timestamp.from(from.toInstant());
        return jdbc.queryForList("""
                SELECT p.id FROM posts p
                LEFT JOIN (SELECT entity_id AS post_id, count(*) AS n FROM activity_events
                           WHERE event_type = ? AND entity_type = 'POST' AND created_at >= ?
                           GROUP BY entity_id) v ON v.post_id = p.id
                LEFT JOIN (SELECT post_id, count(*) AS n FROM votes
                           WHERE post_id IS NOT NULL AND created_at >= ? GROUP BY post_id) vt ON vt.post_id = p.id
                LEFT JOIN (SELECT post_id, count(*) AS n FROM comments
                           WHERE status = 'VISIBLE' AND created_at >= ? GROUP BY post_id) c ON c.post_id = p.id
                WHERE p.%s
                  AND coalesce(v.n, 0) + coalesce(vt.n, 0) + coalesce(c.n, 0) > 0
                ORDER BY coalesce(v.n, 0) + 2 * coalesce(vt.n, 0) + 3 * coalesce(c.n, 0) DESC,
                         p.vote_score DESC, p.last_activity_at DESC, p.id DESC
                LIMIT ?
                """.formatted(PUBLIC_POST), Long.class, POST_VIEWED, since, since, since, limit);
    }

    /**
     * Records an opening of a post by the user with {@code username}, or by a
     * guest when it is {@code null}, and adds it to {@code posts.view_count},
     * in one statement. An {@code openingId} already recorded changes nothing,
     * also when delivered concurrently.
     */
    public void recordPostOpening(long postId, String username, UUID openingId) {
        jdbc.update("""
                WITH opening AS (
                  INSERT INTO activity_events (user_id, event_type, entity_type, entity_id, opening_id)
                  VALUES ((SELECT id FROM users WHERE username = ?), ?, 'POST', ?, ?)
                  ON CONFLICT (opening_id) WHERE opening_id IS NOT NULL DO NOTHING
                  RETURNING entity_id
                )
                UPDATE posts SET view_count = view_count + 1 WHERE id IN (SELECT entity_id FROM opening)
                """, username, POST_VIEWED, postId, openingId);
    }

    /**
     * Clears who opened a post, the reader and any address or metadata, on
     * up to {@code limit} of the oldest opening rows created before
     * {@code before}, in one statement. The rows stay, with their post, time
     * and {@code opening_id}, so every count and the idempotency of openings
     * are unchanged. Rows locked by another transaction are skipped, not
     * waited for; a later call takes them.
     *
     * @return the number of rows cleared, 0 when none is left
     */
    public int anonymizeOpeningDetails(OffsetDateTime before, int limit) {
        return jdbc.update("""
                UPDATE activity_events SET user_id = NULL, ip_address = NULL, metadata = NULL
                WHERE id IN (SELECT id FROM activity_events
                             WHERE %s AND created_at < ?
                             ORDER BY created_at LIMIT ? FOR UPDATE SKIP LOCKED)
                """.formatted(IDENTIFIABLE_OPENING), Timestamp.from(before.toInstant()), limit);
    }
}

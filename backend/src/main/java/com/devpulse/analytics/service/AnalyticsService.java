package com.devpulse.analytics.service;

import com.devpulse.analytics.dto.ActivityChangeDto;
import com.devpulse.analytics.dto.ActivityTrendDto;
import com.devpulse.analytics.dto.OpeningsCoverage;
import com.devpulse.analytics.dto.OwnPostMetricsDto;
import com.devpulse.analytics.dto.OwnPostMetricsPageDto;
import com.devpulse.analytics.dto.PlatformSummaryDto;
import com.devpulse.analytics.dto.PostOpeningDayDto;
import com.devpulse.analytics.dto.PostOpeningTrendDto;
import com.devpulse.analytics.dto.PostAnalyticsDto;
import com.devpulse.analytics.dto.PublicActivityComparisonDto;
import com.devpulse.analytics.dto.PublicActivityDayDto;
import com.devpulse.analytics.dto.PublicActivityDto;
import com.devpulse.analytics.dto.PublicActivityWindowDto;
import com.devpulse.analytics.dto.PublicCategoryDistributionDto;
import com.devpulse.analytics.dto.PublicCategoryDto;
import com.devpulse.analytics.dto.PublicCategoryShareDto;
import com.devpulse.analytics.dto.PublicOpeningsChangeDto;
import com.devpulse.analytics.dto.TrendDataPointDto;
import com.devpulse.analytics.dto.UserActivityDayDto;
import com.devpulse.analytics.dto.UserActivitySummaryDto;
import com.devpulse.analytics.dto.UserActivityTrendDto;
import com.devpulse.analytics.repository.AnalyticsRepository;
import com.devpulse.analytics.repository.AnalyticsRepository.OwnPostSort;
import com.devpulse.analytics.repository.AnalyticsRepository.PostScope;
import com.devpulse.auth.entity.User;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.common.dto.PagedResponse;
import com.devpulse.exception.AppException;
import com.devpulse.forum.dto.PostSummaryDto;
import com.devpulse.forum.entity.Post;
import com.devpulse.forum.entity.PostStatus;
import com.devpulse.forum.repository.PostRepository;
import com.devpulse.forum.service.PostService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Activity and engagement figures.
 *
 * <ul>
 *   <li>Posts count while public (published or locked), comments while visible.</li>
 *   <li>Votes received are the votes on the user's posts and comments.</li>
 *   <li>Views are intentional openings reported by the client, the same
 *       figure the forum shows; reading a post through the API counts nothing.
 *       Openings are collected from migration V10 on. Unique viewers count
 *       signed-in readers only, since guests cannot be told apart, and only
 *       since {@code uniqueViewCountSince}: openings keep their reader for the
 *       retention of {@link OpeningDetailRetention}, so there is no all-time
 *       figure.</li>
 *   <li>Trends count the rows created in the window per UTC day, with 0 for
 *       quiet days; the first day only counts from the window start.</li>
 *   <li>Trending posts rank public posts by views + 2 × votes + 3 × comments
 *       within the window (see {@link AnalyticsRepository#trendingPostIds}).</li>
 *   <li>Public activity covers whole UTC days: the window starts at 00:00 UTC
 *       of the first day (inclusive) and ends at 00:00 UTC after the last
 *       (exclusive). The last day is the current one, so it is partial, and
 *       every day gets a row, 0 when quiet. It counts records that are public
 *       now and were created in the window: public posts, and visible comments
 *       on public posts.</li>
 *   <li>The public category distribution splits the public posts of the same
 *       window by their current category, so its rows add up to the public
 *       activity's posts. Posts without a category, also those whose category
 *       was deleted, form the last row; shares are null for an empty window.</li>
 *   <li>The public comparison sets the public activity window, up to now,
 *       against the window of the same length that ends where it starts:
 *       no gap, no overlap, and the partial current day is matched by an
 *       equal span. Both count the records that are public now, so hiding a
 *       post lowers past figures too. A change from 0 has no percentage.</li>
 *   <li>The public activity and comparison can be limited to one category or
 *       to the posts without one. Comments and openings count in the current
 *       category of their post, so moving a post moves its past figures. The
 *       category distribution and the trending posts always cover all
 *       categories.</li>
 *   <li>Public openings are those of posts that are public now. Days that
 *       ended before they were collected have no figure, and two windows are
 *       compared only when collection covers both fully.</li>
 *   <li>A post's daily openings are for its author only, over the window of
 *       the public activity. Days that ended before openings were collected
 *       ({@code analytics_collection_starts}) are not measured and have no
 *       figure, unlike a measured day without openings, which counts 0.</li>
 *   <li>The caller's daily activity is for the caller only, over the window
 *       of the public activity. It counts the caller's records that count in
 *       their activity summary now, by creation time: public posts and visible
 *       comments, so taking one out removes it from its day too. History
 *       starts at the creation of the account, or at an older counted record;
 *       days that ended before it are not measured and have no figures. It
 *       does not depend on the public profile summary preference.</li>
 *   <li>The metrics of the caller's posts are for their author only and cover
 *       every post that is not deleted, drafts included. Openings and comments
 *       count when they happened in the window of the public activity, also on
 *       older posts; votes are the current ones, since past votes are not
 *       kept; all-time totals are separate.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class AnalyticsService {

    public static final int MAX_TRENDING_LIMIT = 50;

    /** Trend windows by name. */
    static final Map<String, Duration> TREND_PERIODS = Map.of(
            "24h", Duration.ofHours(24),
            "7d", Duration.ofDays(7),
            "30d", Duration.ofDays(30),
            "90d", Duration.ofDays(90));

    /** Windows offered for trending posts. */
    static final Map<String, Duration> TRENDING_PERIODS = Map.of(
            "24h", Duration.ofHours(24),
            "7d", Duration.ofDays(7),
            "30d", Duration.ofDays(30));

    /** Windows offered for the public activity; each is a number of whole UTC days. */
    static final Map<String, Duration> PUBLIC_ACTIVITY_PERIODS = Map.of(
            "7d", Duration.ofDays(7),
            "30d", Duration.ofDays(30));

    public static final int MAX_POSTS_PAGE_SIZE = 50;

    /** What the metrics of the caller's posts can be ordered by. */
    static final Map<String, OwnPostSort> OWN_POST_SORTS = Map.of(
            "createdAt", OwnPostSort.CREATED_AT,
            "openings", OwnPostSort.OPENINGS,
            "comments", OwnPostSort.COMMENTS,
            "voteScore", OwnPostSort.VOTE_SCORE);

    private static final Map<String, Boolean> ASCENDING = Map.of("asc", true, "desc", false);

    private static final List<String> METRICS = List.of("posts", "comments", "votes", "users");

    private final AnalyticsRepository analyticsRepository;
    private final PostRepository postRepository;
    private final PostService postService;
    private final AuthenticatedUserResolver currentUser;
    private final OpeningDetailRetention openingDetailRetention;

    /** The caller's own activity. */
    @Transactional(readOnly = true)
    public UserActivitySummaryDto myActivity() {
        User user = currentUser.currentUser();
        AnalyticsRepository.UserActivity activity = analyticsRepository.userActivity(user.getId());
        return UserActivitySummaryDto.builder()
                .userId(user.getId())
                .username(user.getUsername())
                .totalPosts(Math.toIntExact(activity.posts()))
                .totalComments(Math.toIntExact(activity.comments()))
                .totalVotesCast(Math.toIntExact(activity.votesCast()))
                .totalUpvotesReceived(Math.toIntExact(activity.upvotesReceived()))
                .totalDownvotesReceived(Math.toIntExact(activity.downvotesReceived()))
                .lastActivityAt(activity.lastActivityAt())
                .build();
    }

    /**
     * The caller's own posts and comments per UTC day over the last
     * {@code period} UTC days. Days that ended before the caller's history
     * started are not measured.
     *
     * @throws AppException HTTP 400 for an unknown period
     */
    @Transactional(readOnly = true)
    public UserActivityTrendDto myActivityTrend(String period) {
        PublicWindow window = publicWindow(period);
        User caller = currentUser.currentUser();
        OffsetDateTime historyStart = analyticsRepository.userHistoryStart(caller.getId());
        List<UserActivityDayDto> days = analyticsRepository
                .userDailyActivity(caller.getId(), window.firstDay(), window.lastDay())
                .stream()
                .map(day -> {
                    boolean measured = measured(day.date(), historyStart);
                    return new UserActivityDayDto(day.date(), measured,
                            measured ? day.posts() : null, measured ? day.comments() : null);
                })
                .toList();
        List<UserActivityDayDto> measuredDays = days.stream().filter(UserActivityDayDto::isMeasured).toList();
        return UserActivityTrendDto.builder()
                .period(period)
                .windowStart(window.start())
                .windowEnd(window.end())
                .generatedAt(window.now())
                .collectedFrom(historyStart.withOffsetSameInstant(ZoneOffset.UTC).truncatedTo(ChronoUnit.MILLIS))
                .postsInWindow(measuredDays.stream().mapToLong(UserActivityDayDto::getPosts).sum())
                .commentsInWindow(measuredDays.stream().mapToLong(UserActivityDayDto::getComments).sum())
                .days(days)
                .build();
    }

    /**
     * Engagement of any post, including drafts and deleted ones, for staff.
     *
     * @throws AppException HTTP 404 if the post does not exist
     */
    @Transactional(readOnly = true)
    public PostAnalyticsDto postAnalytics(Long postId) {
        OffsetDateTime cutoff = openingDetailRetention.cutoff();
        OffsetDateTime collectedFrom = analyticsRepository.collectedFrom(AnalyticsRepository.POST_VIEWED);
        OffsetDateTime readersSince = collectedFrom.isAfter(cutoff) ? collectedFrom : cutoff;
        AnalyticsRepository.PostEngagement engagement = analyticsRepository.postEngagement(postId, readersSince)
                .orElseThrow(() -> new AppException("Post not found", HttpStatus.NOT_FOUND));
        return PostAnalyticsDto.builder()
                .postId(postId)
                .postTitle(engagement.title())
                .viewCount(Math.toIntExact(engagement.views()))
                .uniqueViewCount(Math.toIntExact(engagement.uniqueViewers()))
                .uniqueViewCountSince(readersSince.withOffsetSameInstant(ZoneOffset.UTC))
                .commentCount(Math.toIntExact(engagement.comments()))
                .voteScore(engagement.voteScore())
                .upvoteCount(Math.toIntExact(engagement.upvotes()))
                .downvoteCount(Math.toIntExact(engagement.downvotes()))
                .subscriptionCount(Math.toIntExact(engagement.subscriptions()))
                .build();
    }

    @Transactional(readOnly = true)
    public PlatformSummaryDto platformSummary() {
        AnalyticsRepository.PlatformTotals totals = analyticsRepository.platformTotals();
        return PlatformSummaryDto.builder()
                .totalUsers(totals.users())
                .activeUsers(totals.activeUsers())
                .totalPosts(totals.posts())
                .totalComments(totals.comments())
                .totalVotes(totals.votes())
                .totalCategories(totals.categories())
                .totalTags(totals.tags())
                .build();
    }

    /**
     * Daily counts of {@code metric} over {@code period}.
     *
     * @throws AppException HTTP 400 for an unknown metric or period
     */
    @Transactional(readOnly = true)
    public ActivityTrendDto trend(String metric, String period) {
        if (!METRICS.contains(metric)) {
            throw new AppException("metric must be one of " + METRICS, HttpStatus.BAD_REQUEST);
        }
        Duration window = window(TREND_PERIODS, period);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        List<TrendDataPointDto> data = analyticsRepository.dailyCounts(metric, now.minus(window), now)
                .entrySet().stream()
                .map(day -> new TrendDataPointDto(day.getKey(), day.getValue()))
                .toList();
        return ActivityTrendDto.builder()
                .metric(metric)
                .period(period)
                .total(data.stream().mapToLong(TrendDataPointDto::getCount).sum())
                .data(data)
                .build();
    }

    /**
     * The most active public posts in {@code period}, with the caller's votes.
     *
     * @throws AppException HTTP 400 for an unknown period or a limit outside 1–50
     */
    @Transactional(readOnly = true)
    public List<PostSummaryDto> trendingPosts(String period, int limit) {
        Duration window = window(TRENDING_PERIODS, period);
        if (limit < 1 || limit > MAX_TRENDING_LIMIT) {
            throw new AppException("limit must be between 1 and " + MAX_TRENDING_LIMIT, HttpStatus.BAD_REQUEST);
        }
        List<Long> ids = analyticsRepository.trendingPostIds(OffsetDateTime.now(ZoneOffset.UTC).minus(window), limit);
        Map<Long, Integer> rank = ids.stream().collect(Collectors.toMap(Function.identity(), ids::indexOf));
        List<Post> posts = postRepository.findAllById(ids).stream()
                .sorted(Comparator.comparing(post -> rank.get(post.getId())))
                .toList();
        return postService.summaries(new PageImpl<>(posts)).getContent();
    }

    /**
     * Daily public posts, comments and openings over the last {@code period}
     * UTC days, of all posts, of {@code categoryId} or of the posts without a
     * category.
     *
     * @throws AppException HTTP 400 for an unknown period or both filters at
     *                      once; HTTP 404 if readers cannot see the category
     */
    @Transactional(readOnly = true)
    public PublicActivityDto publicActivity(String period, Long categoryId, boolean uncategorized) {
        PublicWindow window = publicWindow(period);
        PostScope scope = postScope(categoryId, uncategorized);
        OffsetDateTime collectedFrom = analyticsRepository.collectedFrom(AnalyticsRepository.POST_VIEWED);
        Map<LocalDate, Long> openings =
                analyticsRepository.publicDailyOpenings(scope, window.firstDay(), window.lastDay());
        List<PublicActivityDayDto> rows = analyticsRepository
                .publicDailyActivity(scope, window.firstDay(), window.lastDay())
                .stream()
                .map(day -> {
                    boolean measured = measured(day.date(), collectedFrom);
                    return new PublicActivityDayDto(day.date(), day.posts(), day.comments(),
                            measured, measured ? openings.get(day.date()) : null);
                })
                .toList();
        return PublicActivityDto.builder()
                .period(period)
                .categoryId(scope.categoryId())
                .uncategorized(scope.uncategorized())
                .openingsCollectedFrom(collectedFrom)
                .windowStart(window.start())
                .windowEnd(window.end())
                .generatedAt(window.now())
                .totalPosts(rows.stream().mapToLong(PublicActivityDayDto::getPosts).sum())
                .totalComments(rows.stream().mapToLong(PublicActivityDayDto::getComments).sum())
                .totalOpenings(rows.stream().filter(PublicActivityDayDto::isOpeningsMeasured)
                        .mapToLong(PublicActivityDayDto::getOpenings).sum())
                .days(rows)
                .build();
    }

    /**
     * Public posts created over the last {@code period} UTC days by category,
     * with each category's share of them.
     *
     * @throws AppException HTTP 400 for an unknown period
     */
    @Transactional(readOnly = true)
    public PublicCategoryDistributionDto publicCategoryDistribution(String period) {
        PublicWindow window = publicWindow(period);
        List<AnalyticsRepository.CategoryPosts> rows =
                analyticsRepository.publicPostsByCategory(window.firstDay(), window.lastDay());
        long total = rows.stream().mapToLong(AnalyticsRepository.CategoryPosts::posts).sum();
        return PublicCategoryDistributionDto.builder()
                .period(period)
                .windowStart(window.start())
                .windowEnd(window.end())
                .generatedAt(window.now())
                .totalPosts(total)
                .categories(rows.stream().map(row -> PublicCategoryShareDto.builder()
                        .category(row.categoryId() == null ? null : PublicCategoryDto.builder()
                                .id(row.categoryId())
                                .slug(row.slug())
                                .name(row.name())
                                .visible(row.visible())
                                .build())
                        .posts(row.posts())
                        .share(share(row.posts(), total))
                        .build()).toList())
                .build();
    }

    /**
     * Public posts, comments and openings of the current {@code period}
     * window, up to now, against the equally long window right before it, of
     * all posts, of {@code categoryId} or of the posts without a category.
     *
     * @throws AppException HTTP 400 for an unknown period or both filters at
     *                      once; HTTP 404 if readers cannot see the category
     */
    @Transactional(readOnly = true)
    public PublicActivityComparisonDto publicActivityComparison(String period, Long categoryId,
                                                                boolean uncategorized) {
        PublicWindow window = publicWindow(period);
        PostScope scope = postScope(categoryId, uncategorized);
        OffsetDateTime collectedFrom = analyticsRepository.collectedFrom(AnalyticsRepository.POST_VIEWED);
        OffsetDateTime start = window.start();
        OffsetDateTime previousStart = start.minus(Duration.between(start, window.now()));
        List<AnalyticsRepository.PublicTotals> totals =
                analyticsRepository.publicTotals(scope, previousStart, start, window.now());
        PublicActivityWindowDto previous = activityWindow(previousStart, start, totals.get(0), collectedFrom);
        PublicActivityWindowDto current = activityWindow(start, window.now(), totals.get(1), collectedFrom);
        return PublicActivityComparisonDto.builder()
                .period(period)
                .categoryId(scope.categoryId())
                .uncategorized(scope.uncategorized())
                .openingsCollectedFrom(collectedFrom)
                .generatedAt(window.now())
                .current(current)
                .previous(previous)
                .posts(change(current.getPosts(), previous.getPosts()))
                .comments(change(current.getComments(), previous.getComments()))
                .openings(openingsChange(current, previous))
                .build();
    }

    /**
     * Daily openings over the last {@code period} UTC days of a post the
     * caller wrote. Days that ended before openings were collected are not
     * measured.
     *
     * @throws AppException HTTP 400 for an unknown period; HTTP 404 if the post
     *                      does not exist, is deleted, or was written by
     *                      someone else, staff included
     */
    @Transactional(readOnly = true)
    public PostOpeningTrendDto myPostOpenings(Long postId, String period) {
        PublicWindow window = publicWindow(period);
        User caller = currentUser.currentUser();
        Post post = postRepository.findById(postId)
                .filter(found -> found.getStatus() != PostStatus.DELETED)
                .filter(found -> found.getAuthor().getId().equals(caller.getId()))
                .orElseThrow(() -> new AppException("Post not found", HttpStatus.NOT_FOUND));
        OffsetDateTime collectedFrom = analyticsRepository.collectedFrom(AnalyticsRepository.POST_VIEWED);
        List<PostOpeningDayDto> days = analyticsRepository
                .dailyPostOpenings(post.getId(), window.firstDay(), window.lastDay())
                .entrySet().stream()
                .map(day -> {
                    boolean measured = measured(day.getKey(), collectedFrom);
                    return new PostOpeningDayDto(day.getKey(), measured, measured ? day.getValue() : null);
                })
                .toList();
        return PostOpeningTrendDto.builder()
                .postId(post.getId())
                .period(period)
                .windowStart(window.start())
                .windowEnd(window.end())
                .generatedAt(window.now())
                .collectedFrom(collectedFrom)
                .totalOpenings(days.stream().filter(PostOpeningDayDto::isMeasured)
                        .mapToLong(PostOpeningDayDto::getOpenings).sum())
                .days(days)
                .build();
    }

    /**
     * One page of the caller's posts with the response to each in the last
     * {@code period} UTC days, the current votes and the all-time totals.
     *
     * @throws AppException HTTP 400 for an unknown period, sort or direction,
     *                      or a page or size out of range
     */
    @Transactional(readOnly = true)
    public OwnPostMetricsPageDto myPosts(String period, String sort, String direction, int page, int size) {
        PublicWindow window = publicWindow(period);
        OwnPostSort order = oneOf(OWN_POST_SORTS, "sort", sort);
        boolean ascending = oneOf(ASCENDING, "direction", direction);
        if (page < 0 || size < 1 || size > MAX_POSTS_PAGE_SIZE) {
            throw new AppException("page must be >= 0 and size between 1 and " + MAX_POSTS_PAGE_SIZE,
                    HttpStatus.BAD_REQUEST);
        }
        User caller = currentUser.currentUser();
        OffsetDateTime collectedFrom = analyticsRepository.collectedFrom(AnalyticsRepository.POST_VIEWED);
        OpeningsCoverage coverage = OpeningsCoverage.of(window.start(), window.now(), collectedFrom);
        Page<AnalyticsRepository.OwnPost> posts = analyticsRepository.ownPosts(caller.getId(),
                window.firstDay(), window.lastDay(), order, ascending, PageRequest.of(page, size));
        return OwnPostMetricsPageDto.builder()
                .period(period)
                .windowStart(window.start())
                .windowEnd(window.end())
                .generatedAt(window.now())
                .openingsCollectedFrom(collectedFrom)
                .openingsCoverage(coverage)
                .posts(PagedResponse.from(posts, post -> OwnPostMetricsDto.builder()
                        .postId(post.id())
                        .title(post.title())
                        .slug(post.slug())
                        .status(post.status())
                        .createdAt(post.createdAt())
                        .openingsInWindow(coverage == OpeningsCoverage.NONE ? null : post.openings())
                        .commentsInWindow(post.comments())
                        .currentVoteScore(post.voteScore())
                        .currentUpvotes(post.upvotes())
                        .currentDownvotes(post.downvotes())
                        .totalOpenings(post.totalOpenings())
                        .totalComments(post.totalComments())
                        .build()))
                .build();
    }

    /**
     * Whether {@code day} is measured for figures available from
     * {@code availableFrom} on: it is when it ends after that instant, so the
     * day they become available counts from then.
     */
    static boolean measured(LocalDate day, OffsetDateTime availableFrom) {
        return AnalyticsRepository.startOfUtcDay(day.plusDays(1)).isAfter(availableFrom);
    }

    /**
     * The posts {@code categoryId} and {@code uncategorized} select: all of
     * them without a filter.
     */
    private PostScope postScope(Long categoryId, boolean uncategorized) {
        if (categoryId == null) {
            return uncategorized ? PostScope.UNCATEGORIZED : PostScope.ALL;
        }
        if (uncategorized) {
            throw new AppException("uncategorized cannot be combined with categoryId", HttpStatus.BAD_REQUEST);
        }
        if (!analyticsRepository.isPublicCategory(categoryId)) {
            throw new AppException("Category not found", HttpStatus.NOT_FOUND);
        }
        return PostScope.category(categoryId);
    }

    private static PublicActivityWindowDto activityWindow(OffsetDateTime start, OffsetDateTime end,
                                                          AnalyticsRepository.PublicTotals totals,
                                                          OffsetDateTime collectedFrom) {
        OpeningsCoverage coverage = OpeningsCoverage.of(start, end, collectedFrom);
        return new PublicActivityWindowDto(start, end, totals.posts(), totals.comments(),
                coverage, coverage == OpeningsCoverage.NONE ? null : totals.openings());
    }

    /** Openings of both windows; they are compared only when collection covers both fully. */
    static PublicOpeningsChangeDto openingsChange(PublicActivityWindowDto current, PublicActivityWindowDto previous) {
        boolean comparable = current.getOpeningsCoverage() == OpeningsCoverage.FULL
                && previous.getOpeningsCoverage() == OpeningsCoverage.FULL;
        ActivityChangeDto change = comparable ? change(current.getOpenings(), previous.getOpenings()) : null;
        return PublicOpeningsChangeDto.builder()
                .comparable(comparable)
                .current(current.getOpenings())
                .previous(previous.getOpenings())
                .change(comparable ? change.getChange() : null)
                .changePercent(comparable ? change.getChangePercent() : null)
                .build();
    }

    /** {@code current} against {@code previous}; the percentage is null when {@code previous} is 0. */
    static ActivityChangeDto change(long current, long previous) {
        long change = current - previous;
        return ActivityChangeDto.builder()
                .current(current)
                .previous(previous)
                .change(change)
                .changePercent(previous == 0 ? null : BigDecimal.valueOf(change * 100)
                        .divide(BigDecimal.valueOf(previous), 1, RoundingMode.HALF_UP))
                .build();
    }

    /** {@code part / total} rounded half up to 4 decimals, or null when {@code total} is 0. */
    static BigDecimal share(long part, long total) {
        return total == 0 ? null : BigDecimal.valueOf(part).divide(BigDecimal.valueOf(total), 4, RoundingMode.HALF_UP);
    }

    /**
     * The public window of {@code period}: whole UTC days from
     * {@code firstDay} to {@code lastDay}, the current one, read at {@code now}.
     */
    private record PublicWindow(LocalDate firstDay, LocalDate lastDay, OffsetDateTime now) {

        OffsetDateTime start() {
            return AnalyticsRepository.startOfUtcDay(firstDay);
        }

        OffsetDateTime end() {
            return AnalyticsRepository.startOfUtcDay(lastDay.plusDays(1));
        }
    }

    /**
     * The window of {@code period} read now. Now is cut to whole milliseconds,
     * the precision clients parse, so window lengths derived from it are exact
     * for them too.
     */
    private static PublicWindow publicWindow(String period) {
        long days = window(PUBLIC_ACTIVITY_PERIODS, period).toDays();
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MILLIS);
        LocalDate lastDay = now.toLocalDate();
        return new PublicWindow(lastDay.minusDays(days - 1), lastDay, now);
    }

    private static Duration window(Map<String, Duration> periods, String period) {
        return oneOf(periods, "period", period);
    }

    private static <T> T oneOf(Map<String, T> values, String parameter, String name) {
        T value = values.get(name);
        if (value == null) {
            throw new AppException(parameter + " must be one of " + values.keySet().stream().sorted().toList(),
                    HttpStatus.BAD_REQUEST);
        }
        return value;
    }
}

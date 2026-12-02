package com.devpulse.analytics.controller;

import com.devpulse.analytics.dto.ActivityTrendDto;
import com.devpulse.analytics.dto.OwnPostMetricsPageDto;
import com.devpulse.analytics.dto.PostAnalyticsDto;
import com.devpulse.analytics.dto.PlatformSummaryDto;
import com.devpulse.analytics.dto.PostOpeningTrendDto;
import com.devpulse.analytics.dto.PublicActivityComparisonDto;
import com.devpulse.analytics.dto.PublicActivityDto;
import com.devpulse.analytics.dto.PublicCategoryDistributionDto;
import com.devpulse.analytics.dto.UserActivitySummaryDto;
import com.devpulse.analytics.dto.UserActivityTrendDto;
import com.devpulse.analytics.service.AnalyticsService;
import com.devpulse.forum.dto.PostSummaryDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * REST controller for activity and engagement analytics; how each figure is
 * counted is documented on {@link AnalyticsService}. Trending posts and the
 * public figures are open to guests, everything else needs authentication.
 */
@Tag(name = "Analytics", description = "Activity and engagement analytics")
@RestController
@RequestMapping("/analytics")
@RequiredArgsConstructor
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    @Operation(summary = "Get own activity summary", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Summary returned"),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/me")
    public UserActivitySummaryDto getMyActivitySummary() {
        return analyticsService.myActivity();
    }

    @Operation(summary = "Get my daily posts and comments",
            description = "The caller's own published or locked posts and visible comments, per UTC day, for the "
                    + "last 7 or 30 UTC days ending with the current, still partial day. Records count as they are "
                    + "now, by creation time, with the rules of GET /analytics/me: drafts, deleted posts and hidden "
                    + "or deleted comments are left out, also from the days they were created on. Days that ended "
                    + "before the caller's history started (collectedFrom) have measured false and null counts; a "
                    + "measured quiet day has 0. Window sums are not all-time totals, and votes are not part of the "
                    + "series. The series is always the caller's, whatever their public profile summary setting; "
                    + "no parameter selects another member.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Series returned",
                content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                        schema = @Schema(implementation = UserActivityTrendDto.class),
                        examples = @ExampleObject(name = "Member who joined three days ago", value = """
                                {"period":"7d","windowStart":"2026-11-20T00:00:00Z","windowEnd":"2026-11-27T00:00:00Z",
                                 "generatedAt":"2026-11-26T14:30:00.000Z","collectedFrom":"2026-11-23T10:15:00.000Z",
                                 "postsInWindow":2,"commentsInWindow":3,"days":[
                                 {"date":"2026-11-20","measured":false,"posts":null,"comments":null},
                                 {"date":"2026-11-21","measured":false,"posts":null,"comments":null},
                                 {"date":"2026-11-22","measured":false,"posts":null,"comments":null},
                                 {"date":"2026-11-23","measured":true,"posts":1,"comments":1},
                                 {"date":"2026-11-24","measured":true,"posts":0,"comments":0},
                                 {"date":"2026-11-25","measured":true,"posts":1,"comments":1},
                                 {"date":"2026-11-26","measured":true,"posts":0,"comments":1}]}
                                """))),
        @ApiResponse(responseCode = "400", description = "Invalid period"),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/me/activity")
    public UserActivityTrendDto getMyActivityTrend(
            @Parameter(description = "Number of UTC days", example = "7d",
                    schema = @Schema(allowableValues = {"7d", "30d"}))
            @RequestParam(defaultValue = "7d") String period) {
        return analyticsService.myActivityTrend(period);
    }

    @Operation(summary = "Compare my posts",
            description = "The caller's own published, locked and draft posts with the response to each; deleted posts "
                    + "are left out. Openings and comments are those made in the last 7 or 30 UTC days ending with the "
                    + "current, still partial day, also on older posts. Votes are the current ones and totals are "
                    + "all-time, in separate fields. Comments are the visible ones the thread shows, as in "
                    + "GET /analytics/me/posts/{id}. openingsCoverage says how far openings were collected during the "
                    + "window; without any coverage openingsInWindow is null, not 0. Posts with the same sort value are "
                    + "ordered by the newer one, then by the higher id, in both directions. The list is always the "
                    + "caller's, staff included: no parameter selects another author. For the platform beside it use "
                    + "GET /analytics/public/activity and /analytics/public/comparison with the same period.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Posts returned",
                content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                        schema = @Schema(implementation = OwnPostMetricsPageDto.class),
                        examples = @ExampleObject(name = "Openings collected inside the window", value = """
                                {"period":"7d","windowStart":"2026-11-20T00:00:00Z","windowEnd":"2026-11-27T00:00:00Z",
                                 "generatedAt":"2026-11-26T14:30:00.000Z","openingsCollectedFrom":"2026-11-23T10:15:00Z",
                                 "openingsCoverage":"PARTIAL","posts":{"content":[
                                 {"postId":140,"title":"A new draft","slug":"a-new-draft","status":"DRAFT",
                                  "createdAt":"2026-11-25T09:00:00Z","openingsInWindow":0,"commentsInWindow":0,
                                  "currentVoteScore":0,"currentUpvotes":0,"currentDownvotes":0,
                                  "totalOpenings":0,"totalComments":0},
                                 {"postId":101,"title":"How to use Spring Boot","slug":"how-to-use-spring-boot",
                                  "status":"PUBLISHED","createdAt":"2026-10-02T08:30:00Z","openingsInWindow":24,
                                  "commentsInWindow":5,"currentVoteScore":7,"currentUpvotes":9,"currentDownvotes":2,
                                  "totalOpenings":24,"totalComments":31}],
                                 "page":0,"size":20,"totalElements":2,"totalPages":1,"first":true,"last":true}}
                                """))),
        @ApiResponse(responseCode = "400", description = "Invalid period, sort, direction or pagination"),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/me/posts")
    public OwnPostMetricsPageDto getMyPosts(
            @Parameter(description = "Number of UTC days", example = "7d",
                    schema = @Schema(allowableValues = {"7d", "30d"}))
            @RequestParam(defaultValue = "7d") String period,
            @Parameter(description = "Order by creation, by openings or comments in the window, or by the current "
                    + "vote score",
                    schema = @Schema(allowableValues = {"createdAt", "openings", "comments", "voteScore"}))
            @RequestParam(defaultValue = "createdAt") String sort,
            @Parameter(description = "Sort direction", schema = @Schema(allowableValues = {"desc", "asc"}))
            @RequestParam(defaultValue = "desc") String direction,
            @Parameter(description = "Page number (0-based)", example = "0") @RequestParam(defaultValue = "0") int page,
            @Parameter(description = "Page size, 1 to 50", example = "20") @RequestParam(defaultValue = "20") int size) {
        return analyticsService.myPosts(period, sort, direction, page, size);
    }

    @Operation(summary = "Get daily openings of one of my posts",
            description = "Intentional openings of a post the caller wrote, per UTC day, for the last 7 or 30 UTC "
                    + "days ending with the current, still partial day. Days that ended before openings were "
                    + "collected have measured false and openings null; a measured day without openings has 0. "
                    + "Only the author gets the series: anyone else, staff included, gets 404.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Openings returned"),
        @ApiResponse(responseCode = "400", description = "Invalid period"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "404", description = "No post of the caller with this ID")
    })
    @GetMapping("/me/posts/{id}/openings")
    public PostOpeningTrendDto getMyPostOpenings(
            @Parameter(description = "Post ID", example = "101") @PathVariable Long id,
            @Parameter(description = "Number of UTC days", example = "7d",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"7d", "30d"}))
            @RequestParam(defaultValue = "7d") String period) {
        return analyticsService.myPostOpenings(id, period);
    }

    @Operation(summary = "Get analytics for a specific post", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Post analytics returned"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "403", description = "Admin or Moderator role required"),
        @ApiResponse(responseCode = "404", description = "Post not found")
    })
    @GetMapping("/posts/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','MODERATOR')")
    public PostAnalyticsDto getPostAnalytics(
            @Parameter(description = "Post ID", example = "101") @PathVariable Long id) {
        return analyticsService.postAnalytics(id);
    }

    @Operation(summary = "Get platform-wide summary", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Summary returned"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "403", description = "Admin role required")
    })
    @GetMapping("/summary")
    @PreAuthorize("hasRole('ADMIN')")
    public PlatformSummaryDto getPlatformSummary() {
        return analyticsService.platformSummary();
    }

    @Operation(summary = "Get activity trend for a metric over a period",
            description = "Daily counts (UTC) of the rows created for the chosen metric within the period; "
                    + "days without rows count 0.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Trend data returned"),
        @ApiResponse(responseCode = "400", description = "Invalid metric or period"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "403", description = "Admin role required")
    })
    @GetMapping("/trends")
    @PreAuthorize("hasRole('ADMIN')")
    public ActivityTrendDto getActivityTrend(
            @Parameter(description = "Metric to track", example = "posts",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"posts", "comments", "votes", "users"}))
            @RequestParam(defaultValue = "posts") String metric,
            @Parameter(description = "Time period", example = "7d",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"24h", "7d", "30d", "90d"}))
            @RequestParam(defaultValue = "7d") String period) {
        return analyticsService.trend(metric, period);
    }

    @Operation(summary = "Get trending posts for a time window",
            description = "Public. The most active published or locked posts within the window, ranked by "
                    + "views + 2 x votes + 3 x comments in the window; posts without activity are left out. Always "
                    + "covers all categories: it has no category filter.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Trending posts returned"),
        @ApiResponse(responseCode = "400", description = "Invalid period or limit")
    })
    @GetMapping("/trending-posts")
    public List<PostSummaryDto> getTrendingPosts(
            @Parameter(description = "Time window", example = "24h",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"24h", "7d", "30d"}))
            @RequestParam(defaultValue = "24h") String period,
            @Parameter(description = "Maximum number of results (1–50)", example = "10")
            @RequestParam(defaultValue = "10") int limit) {
        return analyticsService.trendingPosts(period, limit);
    }

    @Operation(summary = "Get daily public platform activity",
            description = "Public. Published or locked posts and visible comments on them, per UTC day, for the "
                    + "last 7 or 30 UTC days ending with the current, still partial day. Quiet days are returned "
                    + "with 0. Figures count the records that are public now and were created in the window. "
                    + "Daily openings are the intentional openings of public posts, whenever those were created; "
                    + "days that ended before openings were collected have openingsMeasured false and openings "
                    + "null. Counts only: no post or reader is named and readers are not told apart. "
                    + "categoryId or uncategorized=true limits all figures to those posts, by their current "
                    + "category; without either, all categories count. Comments and openings belong to the "
                    + "category of their post, so hiding or moving a post changes past figures too.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Activity returned",
                content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                        schema = @Schema(implementation = PublicActivityDto.class),
                        examples = {
                                @ExampleObject(name = "Category with openings collected inside the window",
                                        value = PublicAnalyticsExamples.ACTIVITY_PARTIAL_TODAY),
                                @ExampleObject(name = "Same category after a post was hidden or moved",
                                        value = PublicAnalyticsExamples.ACTIVITY_AFTER_HIDING),
                                @ExampleObject(name = "Empty category",
                                        value = PublicAnalyticsExamples.ACTIVITY_EMPTY_CATEGORY)
                        })),
        @ApiResponse(responseCode = "400", description = "Invalid period, a malformed filter, or categoryId "
                + "combined with uncategorized=true"),
        @ApiResponse(responseCode = "404", description = "No such category, or a hidden one without public "
                + "posts")
    })
    @GetMapping("/public/activity")
    public PublicActivityDto getPublicActivity(
            @Parameter(description = "Number of UTC days", example = "7d",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"7d", "30d"}))
            @RequestParam(defaultValue = "7d") String period,
            @Parameter(description = "Only posts currently in this category, with their comments and openings; "
                    + "cannot be combined with uncategorized=true", example = "3")
            @RequestParam(required = false) Long categoryId,
            @Parameter(description = "true limits the figures to posts without a category, including those whose "
                    + "category was deleted")
            @RequestParam(defaultValue = "false") boolean uncategorized) {
        return analyticsService.publicActivity(period, categoryId, uncategorized);
    }

    @Operation(summary = "Get public posts by category",
            description = "Public. The published or locked posts created in the window of the public activity, by "
                    + "their current category, with each category's share. Rows add up to totalPosts; posts "
                    + "without a category, also those whose category was deleted, are the last row. Always covers all "
                    + "categories: it has no category filter.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Distribution returned"),
        @ApiResponse(responseCode = "400", description = "Invalid period")
    })
    @GetMapping("/public/categories")
    public PublicCategoryDistributionDto getPublicCategoryDistribution(
            @Parameter(description = "Number of UTC days", example = "7d",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"7d", "30d"}))
            @RequestParam(defaultValue = "7d") String period) {
        return analyticsService.publicCategoryDistribution(period);
    }

    @Operation(summary = "Compare public activity with the previous window",
            description = "Public. Published or locked posts and visible comments on them in the window of the "
                    + "public activity up to now, against the window of the same length that ends where it starts. "
                    + "Gives counts, absolute changes and percentages; the percentage is null when the previous "
                    + "value is 0. Openings of public posts are compared only when they were collected during "
                    + "both whole windows (openingsCoverage FULL); otherwise their change and percentage are "
                    + "null, and so is the count of a window with coverage NONE. "
                    + "categoryId or uncategorized=true limits all figures to those posts, by their current "
                    + "category; without either, all categories count. Comments and openings belong to the "
                    + "category of their post, so hiding or moving a post changes past figures too.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Comparison returned",
                content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                        schema = @Schema(implementation = PublicActivityComparisonDto.class),
                        examples = {
                                @ExampleObject(name = "Openings collected during both windows",
                                        value = PublicAnalyticsExamples.COMPARISON_MEASURED),
                                @ExampleObject(name = "Zero baseline",
                                        value = PublicAnalyticsExamples.COMPARISON_ZERO_BASELINE),
                                @ExampleObject(name = "Openings collected inside the current window",
                                        value = PublicAnalyticsExamples.COMPARISON_NOT_COLLECTED)
                        })),
        @ApiResponse(responseCode = "400", description = "Invalid period, a malformed filter, or categoryId "
                + "combined with uncategorized=true"),
        @ApiResponse(responseCode = "404", description = "No such category, or a hidden one without public "
                + "posts")
    })
    @GetMapping("/public/comparison")
    public PublicActivityComparisonDto getPublicActivityComparison(
            @Parameter(description = "Number of UTC days in the current window", example = "7d",
                    schema = @io.swagger.v3.oas.annotations.media.Schema(allowableValues = {"7d", "30d"}))
            @RequestParam(defaultValue = "7d") String period,
            @Parameter(description = "Only posts currently in this category, with their comments and openings; "
                    + "cannot be combined with uncategorized=true", example = "3")
            @RequestParam(required = false) Long categoryId,
            @Parameter(description = "true limits the figures to posts without a category, including those whose "
                    + "category was deleted")
            @RequestParam(defaultValue = "false") boolean uncategorized) {
        return analyticsService.publicActivityComparison(period, categoryId, uncategorized);
    }
}

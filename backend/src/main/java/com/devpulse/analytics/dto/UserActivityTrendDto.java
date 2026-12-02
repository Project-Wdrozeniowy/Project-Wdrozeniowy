package com.devpulse.analytics.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;

@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "The caller's own posts and comments per UTC day, over the window of the public activity. "
        + "Counts the records that count now, by creation time, with the rules of the caller's activity summary: "
        + "published or locked posts and visible comments. Drafts, deleted posts and hidden or deleted comments "
        + "are left out, also from the days they were created on. Votes are not part of the series.")
public class UserActivityTrendDto {

    @Schema(description = "Requested window", example = "7d", allowableValues = {"7d", "30d"})
    private String period;

    @Schema(description = "Start of the first UTC day, inclusive", example = "2026-11-20T00:00:00Z")
    private OffsetDateTime windowStart;

    @Schema(description = "Start of the UTC day after the last one, exclusive", example = "2026-11-27T00:00:00Z")
    private OffsetDateTime windowEnd;

    @Schema(description = "When these figures were read; the current UTC day counts up to this moment",
            example = "2026-11-26T14:30:00Z")
    private OffsetDateTime generatedAt;

    @Schema(description = "The caller's history starts at this instant: the creation of the account, or an older "
            + "counted post or comment. Days that ended before it are not measured.",
            example = "2026-11-23T10:15:00Z")
    private OffsetDateTime collectedFrom;

    @Schema(description = "Posts on the measured days of the window; not the caller's all-time total", example = "2")
    private long postsInWindow;

    @Schema(description = "Comments on the measured days of the window; not the caller's all-time total",
            example = "5")
    private long commentsInWindow;

    @Schema(description = "One row per UTC day, oldest first and ending with the current day; "
            + "as many rows as the window has days")
    private List<UserActivityDayDto> days;
}

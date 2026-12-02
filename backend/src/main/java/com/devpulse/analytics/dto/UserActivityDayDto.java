package com.devpulse.analytics.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDate;

@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "The caller's posts and comments created on one UTC day, as they count now. A measured day "
        + "without any has 0 for both; a day that ended before the caller's history started is not measured and "
        + "has null for both.")
public class UserActivityDayDto {

    @Schema(description = "UTC day", example = "2026-11-25")
    private LocalDate date;

    @Schema(description = "Whether the day is covered by the caller's history; the day it starts counts from "
            + "collectedFrom")
    private boolean measured;

    @Schema(description = "Published or locked posts of the caller created on this day; null when the day is "
            + "not measured", example = "1", nullable = true)
    private Long posts;

    @Schema(description = "Visible comments of the caller created on this day; null when the day is not measured",
            example = "3", nullable = true)
    private Long comments;
}

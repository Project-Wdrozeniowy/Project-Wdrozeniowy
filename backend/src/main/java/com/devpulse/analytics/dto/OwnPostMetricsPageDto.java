package com.devpulse.analytics.dto;

import com.devpulse.common.dto.PagedResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "One page of the response to the caller's own posts, over the window of the public activity. "
        + "Counts only: no reader, visitor or demographic data.")
public class OwnPostMetricsPageDto {

    @Schema(description = "Requested window", example = "7d", allowableValues = {"7d", "30d"})
    private String period;

    @Schema(description = "Start of the first UTC day, inclusive", example = "2026-11-20T00:00:00Z")
    private OffsetDateTime windowStart;

    @Schema(description = "Start of the UTC day after the last one, exclusive", example = "2026-11-27T00:00:00Z")
    private OffsetDateTime windowEnd;

    @Schema(description = "When these figures were read; the current UTC day counts up to this moment",
            example = "2026-11-26T14:30:00Z")
    private OffsetDateTime generatedAt;

    @Schema(description = "Openings are collected from this instant on", example = "2026-11-01T10:15:00Z")
    private OffsetDateTime openingsCollectedFrom;

    private OpeningsCoverage openingsCoverage;

    private PagedResponse<OwnPostMetricsDto> posts;
}

package com.devpulse.analytics.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Openings in the current window against the previous one. They are compared only when both "
        + "windows are fully covered by the collection of openings.")
public class PublicOpeningsChangeDto {

    @Schema(description = "Whether both windows have openingsCoverage FULL", example = "true")
    private boolean comparable;

    @Schema(description = "Openings in the current window; null when its coverage is NONE", example = "240",
            nullable = true)
    private Long current;

    @Schema(description = "Openings in the previous window; null when its coverage is NONE", example = "200",
            nullable = true)
    private Long previous;

    @Schema(description = "current - previous; negative for a decrease, null when not comparable", example = "40",
            nullable = true)
    private Long change;

    @Schema(description = "change / previous × 100, rounded half up to 1 decimal; null when not comparable or when "
            + "previous is 0", example = "20.0", nullable = true)
    private BigDecimal changePercent;
}

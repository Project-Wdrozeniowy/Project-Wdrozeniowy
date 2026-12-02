package com.devpulse.analytics.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.OffsetDateTime;

@Schema(description = "How far a window is covered by the collection of openings: FULL when collection started by "
        + "its start, PARTIAL when it started inside the window, NONE when it started at its end or later")
public enum OpeningsCoverage {
    FULL,
    PARTIAL,
    NONE;

    /** Coverage of {@code [start, end)} by openings collected from {@code collectedFrom} on. */
    public static OpeningsCoverage of(OffsetDateTime start, OffsetDateTime end, OffsetDateTime collectedFrom) {
        if (!collectedFrom.isAfter(start)) {
            return FULL;
        }
        return collectedFrom.isBefore(end) ? PARTIAL : NONE;
    }
}

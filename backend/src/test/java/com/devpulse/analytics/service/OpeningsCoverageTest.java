package com.devpulse.analytics.service;

import com.devpulse.analytics.dto.OpeningsCoverage;
import com.devpulse.analytics.dto.PublicActivityWindowDto;
import com.devpulse.analytics.dto.PublicOpeningsChangeDto;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

import static org.assertj.core.api.Assertions.assertThat;

/** How far openings cover a window, and when two windows may be compared. */
class OpeningsCoverageTest {

    private static final OffsetDateTime START = OffsetDateTime.parse("2026-11-05T00:00:00Z");
    private static final OffsetDateTime END = OffsetDateTime.parse("2026-11-11T14:30:00Z");

    @Test
    void aWindowIsFullyCoveredWhenCollectionStartedByItsStart() {
        assertThat(OpeningsCoverage.of(START, END, START.minusDays(1))).isEqualTo(OpeningsCoverage.FULL);
        assertThat(OpeningsCoverage.of(START, END, START)).isEqualTo(OpeningsCoverage.FULL);
    }

    @Test
    void aWindowIsPartlyCoveredWhenCollectionStartedInsideIt() {
        assertThat(OpeningsCoverage.of(START, END, START.plusNanos(1000))).isEqualTo(OpeningsCoverage.PARTIAL);
        assertThat(OpeningsCoverage.of(START, END, END.minusNanos(1000))).isEqualTo(OpeningsCoverage.PARTIAL);
    }

    @Test
    void aWindowIsNotCoveredWhenCollectionStartedAtItsEndOrLater() {
        assertThat(OpeningsCoverage.of(START, END, END)).isEqualTo(OpeningsCoverage.NONE);
        assertThat(OpeningsCoverage.of(START, END, END.plusDays(1))).isEqualTo(OpeningsCoverage.NONE);
    }

    @Test
    void fullyCoveredWindowsAreComparedLikePostsAndComments() {
        PublicOpeningsChangeDto change = AnalyticsService.openingsChange(
                window(OpeningsCoverage.FULL, 3L), window(OpeningsCoverage.FULL, 2L));

        assertThat(change.isComparable()).isTrue();
        assertThat(change.getChange()).isEqualTo(1);
        assertThat(change.getChangePercent()).isEqualByComparingTo(new BigDecimal("50.0"));
    }

    @Test
    void aMeasuredZeroBaselineGivesAChangeButNoPercentage() {
        PublicOpeningsChangeDto change = AnalyticsService.openingsChange(
                window(OpeningsCoverage.FULL, 3L), window(OpeningsCoverage.FULL, 0L));

        assertThat(change.isComparable()).isTrue();
        assertThat(change.getPrevious()).isZero();
        assertThat(change.getChange()).isEqualTo(3);
        assertThat(change.getChangePercent()).isNull();
    }

    @Test
    void aPartlyCoveredBaselineKeepsItsCountButIsNotCompared() {
        PublicOpeningsChangeDto change = AnalyticsService.openingsChange(
                window(OpeningsCoverage.FULL, 3L), window(OpeningsCoverage.PARTIAL, 1L));

        assertThat(change.isComparable()).isFalse();
        assertThat(change.getCurrent()).isEqualTo(3);
        assertThat(change.getPrevious()).isEqualTo(1);
        assertThat(change.getChange()).isNull();
        assertThat(change.getChangePercent()).isNull();
    }

    private static PublicActivityWindowDto window(OpeningsCoverage coverage, Long openings) {
        return PublicActivityWindowDto.builder().start(START).end(END)
                .openingsCoverage(coverage).openings(openings).build();
    }
}

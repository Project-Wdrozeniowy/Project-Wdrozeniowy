package com.devpulse.analytics.service;

import com.devpulse.exception.AppException;
import com.devpulse.user.repository.PublicProfileStatsRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PublicProfileAnalyticsServiceTest {
    private static final OffsetDateTime NOW = OffsetDateTime.parse("2026-11-29T15:00:00Z");

    @Mock private PublicProfileStatsRepository stats;

    @ParameterizedTest
    @CsvSource({"7d,2026-11-23T00:00:00Z", "30d,2026-10-31T00:00:00Z"})
    void countsFromTheFirstUtcMidnightThroughTheCurrentPartialDay(String period, String start) {
        OffsetDateTime windowStart = OffsetDateTime.parse(start);
        when(stats.publishedCounts("alice", windowStart, NOW))
                .thenReturn(Optional.of(new PublicProfileStatsRepository.Counts(2, 0)));

        var summary = service().summary("alice", period).orElseThrow();

        assertThat(summary.period()).isEqualTo(period);
        assertThat(summary.windowStart()).isEqualTo(windowStart);
        assertThat(summary.windowEnd()).isEqualTo(NOW);
        assertThat(summary.generatedAt()).isEqualTo(NOW);
        assertThat(summary.postCount()).isEqualTo(2);
        assertThat(summary.commentCount()).isZero();
    }

    @Test
    void returnsNoSummaryWhenTheRepositoryCannotPublishIt() {
        when(stats.publishedCounts("alice", NOW.toLocalDate().minusDays(6).atStartOfDay().atOffset(ZoneOffset.UTC), NOW))
                .thenReturn(Optional.empty());

        assertThat(service().summary("alice", "7d")).isEmpty();
    }

    @Test
    void rejectsAnUnsupportedPeriodBeforeReadingCounts() {
        assertThatThrownBy(() -> service().summary("alice", "24h"))
                .isInstanceOfSatisfying(AppException.class,
                        error -> assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        verifyNoInteractions(stats);
    }

    private PublicProfileAnalyticsService service() {
        return new PublicProfileAnalyticsService(stats, Clock.fixed(NOW.toInstant(), ZoneOffset.UTC));
    }
}

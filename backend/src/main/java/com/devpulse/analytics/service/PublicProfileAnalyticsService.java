package com.devpulse.analytics.service;

import com.devpulse.analytics.dto.PublicProfileAnalyticsDto;
import com.devpulse.exception.AppException;
import com.devpulse.user.repository.PublicProfileStatsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class PublicProfileAnalyticsService {
    private final PublicProfileStatsRepository stats;
    private final Clock clock;

    public Optional<PublicProfileAnalyticsDto> summary(String username, String period) {
        int days = switch (period) {
            case "7d" -> 7;
            case "30d" -> 30;
            default -> throw new AppException("period must be one of [7d, 30d]", HttpStatus.BAD_REQUEST);
        };
        OffsetDateTime end = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS).atOffset(ZoneOffset.UTC);
        OffsetDateTime start = end.toLocalDate().minusDays(days - 1L).atStartOfDay().atOffset(ZoneOffset.UTC);
        return stats.publishedCounts(username, start, end)
                .map(counts -> new PublicProfileAnalyticsDto(period, start, end, end, counts.posts(), counts.comments()));
    }
}

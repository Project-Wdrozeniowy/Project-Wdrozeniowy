package com.devpulse.analytics.dto;

import java.time.OffsetDateTime;

public record PublicProfileAnalyticsDto(String period, OffsetDateTime windowStart, OffsetDateTime windowEnd,
                                        OffsetDateTime generatedAt, int postCount, int commentCount) {}

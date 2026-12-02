package com.devpulse.analytics.service;

import com.devpulse.analytics.dto.UserActivityDayDto;
import com.devpulse.analytics.dto.UserActivityTrendDto;
import com.devpulse.analytics.repository.AnalyticsRepository;
import com.devpulse.analytics.repository.AnalyticsRepository.UserDay;
import com.devpulse.auth.entity.User;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.exception.AppException;
import com.devpulse.forum.repository.PostRepository;
import com.devpulse.forum.service.PostService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.function.Function;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** How the caller's daily rows become the series: coverage, nulls and window sums. */
@ExtendWith(MockitoExtension.class)
class UserActivitySeriesServiceTest {

    private static final long CALLER = 42L;

    @Mock private AnalyticsRepository analyticsRepository;
    @Mock private PostRepository postRepository;
    @Mock private PostService postService;
    @Mock private AuthenticatedUserResolver currentUser;
    @Mock private OpeningDetailRetention openingDetailRetention;
    @InjectMocks private AnalyticsService service;

    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    @BeforeEach
    void caller() {
        User user = new User();
        user.setId(CALLER);
        user.setUsername("member");
        lenient().when(currentUser.currentUser()).thenReturn(user);
    }

    @Test
    void aDayEndingWhenHistoryStartsIsNotMeasuredAndTheDayItStartsIs() {
        OffsetDateTime historyStart = today.minusDays(3).atStartOfDay().atOffset(ZoneOffset.UTC);
        rows(day -> new UserDay(day, 1, 2));
        when(analyticsRepository.userHistoryStart(CALLER)).thenReturn(historyStart);

        UserActivityTrendDto series = service.myActivityTrend("7d");

        assertThat(series.getDays()).extracting(UserActivityDayDto::isMeasured)
                .containsExactly(false, false, false, true, true, true, true);
        assertThat(series.getDays().get(2).getPosts()).isNull();
        assertThat(series.getDays().get(2).getComments()).isNull();
        assertThat(series.getDays().get(3).getPosts()).isEqualTo(1);
        assertThat(series.getDays().get(3).getComments()).isEqualTo(2);
        assertThat(series.getPostsInWindow()).isEqualTo(4);
        assertThat(series.getCommentsInWindow()).isEqualTo(8);
    }

    @Test
    void historyStartingJustBeforeMidnightMakesThatDayMeasured() {
        OffsetDateTime historyStart = today.minusDays(4).atTime(23, 59, 59, 999_999_000).atOffset(ZoneOffset.UTC);
        rows(day -> new UserDay(day, 0, 0));
        when(analyticsRepository.userHistoryStart(CALLER)).thenReturn(historyStart);

        UserActivityTrendDto series = service.myActivityTrend("7d");

        assertThat(series.getDays()).extracting(UserActivityDayDto::isMeasured)
                .containsExactly(false, false, true, true, true, true, true);
        assertThat(series.getDays().get(2).getPosts()).isZero();
    }

    @Test
    void theStartOfHistoryIsGivenInUtcToTheMillisecond() {
        rows(day -> new UserDay(day, 0, 0));
        when(analyticsRepository.userHistoryStart(CALLER))
                .thenReturn(OffsetDateTime.parse("2020-01-01T12:00:00.123456+02:00"));

        UserActivityTrendDto series = service.myActivityTrend("7d");

        assertThat(series.getCollectedFrom()).isEqualTo(OffsetDateTime.parse("2020-01-01T10:00:00.123Z"));
        assertThat(series.getCollectedFrom().getOffset()).isEqualTo(ZoneOffset.UTC);
        assertThat(series.getDays()).allMatch(UserActivityDayDto::isMeasured);
    }

    @Test
    void anUnknownPeriodIsRejectedBeforeAnythingIsRead() {
        assertThatThrownBy(() -> service.myActivityTrend("90d"))
                .isInstanceOfSatisfying(AppException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST))
                .hasMessage("period must be one of [30d, 7d]");
        verifyNoInteractions(analyticsRepository);
    }

    /** The repository's rows for the caller over the 7d window ending today. */
    private void rows(Function<LocalDate, UserDay> row) {
        LocalDate first = today.minusDays(6);
        List<UserDay> days = IntStream.range(0, 7).mapToObj(i -> row.apply(first.plusDays(i))).toList();
        when(analyticsRepository.userDailyActivity(CALLER, first, today)).thenReturn(days);
    }
}

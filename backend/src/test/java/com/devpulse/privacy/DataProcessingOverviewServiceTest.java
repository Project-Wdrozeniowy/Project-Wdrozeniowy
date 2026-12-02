package com.devpulse.privacy;

import com.devpulse.ai.client.AiTagClient;
import com.devpulse.analytics.repository.AnalyticsRepository;
import com.devpulse.analytics.service.OpeningDetailRetention;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DataProcessingOverviewServiceTest {

    private final AiTagClient tagClient = mock(AiTagClient.class);

    @Test
    void publishesCatalogVersionAndTheConfiguredOpeningRetention() {
        var overview = overview(Duration.ofHours(36), "0 0 * * * *");

        assertThat(overview.schemaVersion()).isEqualTo(1);
        assertThat(overview.openingDetails().detailRetention()).isEqualTo("PT36H");
        assertThat(overview.openingDetails().scheduledCleanupEnabled()).isTrue();
        assertThat(overview.categories()).extracting(DataProcessingOverviewDto.Category::id)
                .containsExactly("account", "content", "interactions", "post-openings", "analytics-visibility",
                        "browser-storage", "http-operations", "tag-suggestions");
        assertThat(category(overview, "post-openings").retentionStages()).anySatisfy(stage ->
                assertThat(stage).contains("updated_at", "opening_id", "view counts"));
        assertThat(category(overview, "post-openings").unavailable()).anySatisfy(item ->
                assertThat(item).contains("IP address", "metadata"));
    }

    @Test
    void reportsWhenOpeningCleanupAndProviderAreDisabled() {
        var overview = overview(Duration.ofDays(30), "-");

        assertThat(overview.openingDetails().scheduledCleanupEnabled()).isFalse();
        assertThat(category(overview, "post-openings").retentionStages()).anySatisfy(stage ->
                assertThat(stage).contains("Scheduled cleanup is disabled"));
        assertThat(overview.tagProviderConfigured()).isFalse();
        assertThat(category(overview, "tag-suggestions").audiences()).containsExactly("Orbita server");
    }

    @Test
    void reportsTheConditionalProviderAudienceWithoutMakingAProviderCall() {
        when(tagClient.isConfigured()).thenReturn(true);

        var overview = overview(Duration.ofDays(30), "0 0 * * * *");

        assertThat(overview.tagProviderConfigured()).isTrue();
        var tags = category(overview, "tag-suggestions");
        assertThat(tags.audiences()).contains("Configured tag suggestion provider");
        assertThat(tags.fields()).anySatisfy(field -> assertThat(field).contains("4,000"));
        assertThat(tags.retentionStages()).anySatisfy(stage -> assertThat(stage).contains("Provider retention"));
        org.mockito.Mockito.verify(tagClient).isConfigured();
        org.mockito.Mockito.verifyNoMoreInteractions(tagClient);
    }

    private DataProcessingOverviewDto overview(Duration duration, String cron) {
        var retention = new OpeningDetailRetention(mock(AnalyticsRepository.class), Clock.systemUTC(), duration, 1, cron);
        return new DataProcessingOverviewService(retention, tagClient).overview();
    }

    private static DataProcessingOverviewDto.Category category(DataProcessingOverviewDto overview, String id) {
        return overview.categories().stream().filter(category -> category.id().equals(id)).findFirst().orElseThrow();
    }
}

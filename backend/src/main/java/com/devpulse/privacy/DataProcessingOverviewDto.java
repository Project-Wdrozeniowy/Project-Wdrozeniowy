package com.devpulse.privacy;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

@Schema(description = "General processing metadata for this instance. Contains no account values or event records.",
        requiredProperties = {"schemaVersion", "categories", "openingDetails", "tagProviderConfigured"})
public record DataProcessingOverviewDto(
        @Schema(description = "Version of this response contract", example = "1") int schemaVersion,
        List<Category> categories,
        OpeningDetails openingDetails,
        @Schema(description = "Whether a tag provider is configured. Does not indicate provider availability.")
        boolean tagProviderConfigured) {

    @Schema(requiredProperties = {"id", "purpose", "fields", "audiences", "retentionStages", "ownerControls", "unavailable"})
    public record Category(
            @Schema(description = "Stable category identifier", example = "post-openings") String id,
            String purpose,
            @Schema(description = "Data types, without values") List<String> fields,
            List<String> audiences,
            List<String> retentionStages,
            List<String> ownerControls,
            @Schema(description = "Fields that are not collected or views that are not available")
            List<String> unavailable) {}

    @Schema(requiredProperties = {"detailRetention", "scheduledCleanupEnabled"})
    public record OpeningDetails(
            @Schema(description = "Configured ISO 8601 age threshold for clearing identifying details. "
                    + "Older records are eligible when cleanup runs.", example = "PT36H", format = "duration")
            String detailRetention,
            @Schema(description = "Whether scheduled opening-detail cleanup is enabled")
            boolean scheduledCleanupEnabled) {}
}

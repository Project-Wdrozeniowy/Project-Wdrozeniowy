package com.devpulse.user.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import tools.jackson.databind.JsonNode;

/** The JSON node preserves the submitted type so strings and numbers cannot opt the owner in. */
public record UpdateAnalyticsVisibilityRequest(
        @Schema(implementation = Boolean.class, requiredMode = Schema.RequiredMode.REQUIRED, example = "true")
        JsonNode enabled) {}

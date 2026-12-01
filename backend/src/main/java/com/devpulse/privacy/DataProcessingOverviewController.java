package com.devpulse.privacy;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Privacy", description = "Public data-processing information")
@RequiredArgsConstructor
public class DataProcessingOverviewController {

    private final DataProcessingOverviewService service;

    @GetMapping("/privacy/data-processing")
    @Operation(summary = "Get the public data-processing overview",
            description = "Versioned processing metadata for the running instance, independent of the caller's session.")
    @ApiResponse(responseCode = "200", description = "General processing purposes, audiences, retention and available controls",
            headers = @Header(name = HttpHeaders.CACHE_CONTROL, schema = @Schema(type = "string", example = "no-store")))
    public ResponseEntity<DataProcessingOverviewDto> getDataProcessingOverview() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.overview());
    }
}

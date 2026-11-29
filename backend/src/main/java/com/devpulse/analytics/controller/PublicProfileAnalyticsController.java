package com.devpulse.analytics.controller;

import com.devpulse.analytics.dto.PublicProfileAnalyticsDto;
import com.devpulse.analytics.service.PublicProfileAnalyticsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

@RestController
@RequestMapping("/analytics/public/profiles")
@Tag(name = "Analytics")
@RequiredArgsConstructor
public class PublicProfileAnalyticsController {
    private static final String UNAVAILABLE = "Public profile analytics summary unavailable";
    private final PublicProfileAnalyticsService service;

    @GetMapping("/{username}/summary")
    @Operation(summary = "Get a published profile analytics summary", description = "For an active profile with "
            + "publication enabled. Retrospective counts by creation time of currently public authored posts and "
            + "reachable visible authored comments. The period starts at UTC midnight of its first calendar day "
            + "(inclusive), includes today's partial day, and ends at generatedAt (exclusive).")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Published summary. Zero counts are valid",
                headers = @Header(name = HttpHeaders.CACHE_CONTROL, schema = @Schema(type = "string", example = "no-store")),
                content = @Content(mediaType = "application/json", schema = @Schema(implementation = PublicProfileAnalyticsDto.class),
                        examples = @ExampleObject(name = "Published summary with no contributions", value = """
                                {"period":"7d","windowStart":"2026-11-23T00:00:00Z","windowEnd":"2026-11-29T15:00:00Z",
                                 "generatedAt":"2026-11-29T15:00:00Z","postCount":0,"commentCount":0}
                                """))),
        @ApiResponse(responseCode = "400", description = "Unsupported period"),
        @ApiResponse(responseCode = "404", description = "Summary unavailable. Missing, private and inactive "
                + "profiles return the same response",
                headers = @Header(name = HttpHeaders.CACHE_CONTROL, schema = @Schema(type = "string", example = "no-store")),
                content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                        examples = @ExampleObject(name = "Unavailable summary", value = """
                                {"type":"about:blank","title":"Not Found","status":404,
                                 "detail":"Public profile analytics summary unavailable",
                                 "instance":"/api/analytics/public/profiles"}
                                """)))
    })
    public ResponseEntity<?> getPublicProfileAnalytics(@PathVariable String username,
            @Parameter(schema = @Schema(allowableValues = {"7d", "30d"}, defaultValue = "7d"))
            @RequestParam(defaultValue = "7d") String period) {
        var summary = service.summary(username, period);
        if (summary.isPresent()) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(summary.get());
        }
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, UNAVAILABLE);
        problem.setInstance(URI.create("/api/analytics/public/profiles"));
        return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_PROBLEM_JSON).body(problem);
    }
}

package com.devpulse.forum.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "One of the caller's own visible comments and where it can be opened")
public class OwnCommentDto {

    @Schema(description = "Comment ID", example = "55")
    private Long id;

    @Schema(description = "Comment content (Markdown)", example = "Thanks, this helped.")
    private String content;

    @Schema(description = "Creation timestamp", example = "2026-11-25T09:12:00Z")
    private OffsetDateTime createdAt;

    @Schema(description = "Last update timestamp", example = "2026-11-25T09:12:00Z")
    private OffsetDateTime updatedAt;

    private OwnCommentDestinationDto destination;
}

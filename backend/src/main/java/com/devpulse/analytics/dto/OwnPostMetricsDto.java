package com.devpulse.analytics.dto;

import com.devpulse.forum.entity.PostStatus;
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
@Schema(description = "Response to one of the caller's posts. Fields ending in InWindow count what happened in the "
        + "window, whenever the post was created; fields starting with current are the votes as they are now; fields "
        + "starting with total are all-time. The three are not comparable with each other.")
public class OwnPostMetricsDto {

    @Schema(description = "Post ID", example = "101")
    private Long postId;

    @Schema(description = "Post title", example = "How to use Spring Boot")
    private String title;

    @Schema(description = "Slug of the post, GET /forum/posts/{slug}; its author can always open it",
            example = "how-to-use-spring-boot")
    private String slug;

    @Schema(description = "PUBLISHED, LOCKED or DRAFT. A draft, also a withdrawn post, is readable for its author and "
            + "admins only", example = "PUBLISHED")
    private PostStatus status;

    @Schema(description = "Creation timestamp", example = "2026-10-02T08:30:00Z")
    private OffsetDateTime createdAt;

    @Schema(description = "Intentional openings in the window, from openingsCollectedFrom on when the coverage is "
            + "PARTIAL; null when it is NONE", example = "24", nullable = true)
    private Long openingsInWindow;

    @Schema(description = "Comments created in the window that the thread shows now", example = "5")
    private long commentsInWindow;

    @Schema(description = "Current vote score, not limited to the window", example = "7")
    private int currentVoteScore;

    @Schema(description = "Current upvotes on the post, not limited to the window", example = "9")
    private long currentUpvotes;

    @Schema(description = "Current downvotes on the post, not limited to the window", example = "2")
    private long currentDownvotes;

    @Schema(description = "All intentional openings since they are collected", example = "180")
    private long totalOpenings;

    @Schema(description = "All comments the thread shows now", example = "31")
    private long totalComments;
}

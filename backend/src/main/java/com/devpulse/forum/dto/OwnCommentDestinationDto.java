package com.devpulse.forum.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * Where one of the caller's comments can be opened, checked against what the
 * caller may read now.
 */
@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "The discussion the comment belongs to, as its author may read it now. When it is not available, "
        + "postTitle, postSlug and commentId are null and unavailableReason says why.")
public class OwnCommentDestinationDto {

    /** Why the comment cannot be opened in its discussion. */
    public enum UnavailableReason {
        /** The post was deleted, or is a draft the caller may not read. */
        POST_UNAVAILABLE,
        /** The comment is below one hidden by a moderator, so the thread does not show it. */
        THREAD_UNAVAILABLE
    }

    @Schema(description = "Whether the caller can open the comment in its discussion now", example = "true")
    private boolean available;

    @Schema(description = "Title of the post; null when unavailable", example = "How to use Spring Boot",
            nullable = true)
    private String postTitle;

    @Schema(description = "Slug of the post to open, GET /forum/posts/{slug}; null when unavailable",
            example = "how-to-use-spring-boot", nullable = true)
    private String postSlug;

    @Schema(description = "ID of the comment to scroll to on that post; null when unavailable", example = "55",
            nullable = true)
    private Long commentId;

    @Schema(description = "POST_UNAVAILABLE: the post was deleted, or is a draft the caller may not read. "
            + "THREAD_UNAVAILABLE: the comment is below one hidden by a moderator. Null when available",
            nullable = true)
    private UnavailableReason unavailableReason;

    /** A discussion the caller can open. */
    public static OwnCommentDestinationDto at(String postTitle, String postSlug, Long commentId) {
        return new OwnCommentDestinationDto(true, postTitle, postSlug, commentId, null);
    }

    /** A discussion the caller cannot open, without any detail of it. */
    public static OwnCommentDestinationDto unavailable(UnavailableReason reason) {
        return new OwnCommentDestinationDto(false, null, null, null, reason);
    }
}

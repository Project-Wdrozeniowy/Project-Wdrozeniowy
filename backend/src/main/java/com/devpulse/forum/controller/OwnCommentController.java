package com.devpulse.forum.controller;

import com.devpulse.common.dto.PagedResponse;
import com.devpulse.forum.dto.OwnCommentDto;
import com.devpulse.forum.service.CommentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The caller's own comments. There is no such list of another user's
 * comments; the rules are documented on {@link CommentService}.
 */
@Tag(name = "Forum – Comments", description = "Read and manage comments on forum posts")
@RestController
@RequiredArgsConstructor
public class OwnCommentController {

    private final CommentService commentService;

    /** Lists the caller's visible comments. */
    @Operation(summary = "List my comments",
            description = "The caller's own visible comments, newest first; comments of the same time are ordered by "
                    + "the higher id, so consecutive pages neither overlap nor skip comments. Comments the caller "
                    + "deleted or a moderator hid are left out, so totalElements is totalComments of "
                    + "GET /analytics/me. A page past the last one is empty with the same totals. destination names "
                    + "the post and comment to open only while the caller may read them; otherwise the comment stays "
                    + "listed and nothing of the post is returned. The list is always the caller's: no parameter "
                    + "selects another member.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Comments returned"),
        @ApiResponse(responseCode = "400", description = "Invalid pagination"),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/users/me/comments")
    public PagedResponse<OwnCommentDto> listMyComments(
            @Parameter(description = "Page number (0-based)", example = "0") @RequestParam(defaultValue = "0") int page,
            @Parameter(description = "Page size, 1 to 50", example = "20") @RequestParam(defaultValue = "20") int size) {
        return commentService.listOwn(page, size);
    }
}

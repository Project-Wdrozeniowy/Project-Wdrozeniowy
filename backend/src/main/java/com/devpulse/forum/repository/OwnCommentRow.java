package com.devpulse.forum.repository;

import com.devpulse.forum.entity.PostStatus;

import java.time.OffsetDateTime;

/** A user's comment with its post's title, slug, status and author, for the list of their own comments. */
public record OwnCommentRow(Long id, String content, OffsetDateTime createdAt, OffsetDateTime updatedAt,
                            String postTitle, String postSlug, PostStatus postStatus, String postAuthor) {
}

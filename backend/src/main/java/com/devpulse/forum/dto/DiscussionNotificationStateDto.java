package com.devpulse.forum.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "The signed-in caller's notification preference for a discussion")
public record DiscussionNotificationStateDto(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) State state) {

    public enum State {
        NOT_WATCHING,
        WATCHING,
        MUTED
    }
}

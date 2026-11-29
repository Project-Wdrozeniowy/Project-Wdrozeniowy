package com.devpulse.user.controller;

import com.devpulse.exception.AppException;
import com.devpulse.user.dto.AnalyticsVisibilityDto;
import com.devpulse.user.dto.ChangePasswordRequest;
import com.devpulse.user.dto.MyProfileDto;
import com.devpulse.user.dto.UpdateAnalyticsVisibilityRequest;
import com.devpulse.user.dto.UpdateProfileRequest;
import com.devpulse.user.dto.UserProfileDto;
import com.devpulse.user.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

/**
 * REST controller exposing user profile endpoints.
 *
 * <p>All {@code /users/me} routes require an authenticated principal —
 * authorization is enforced by the session security filter chain in
 * {@link com.devpulse.config.SecurityConfig}. The lookup-by-username
 * route ({@code GET /users/{username}}) is publicly accessible — no authentication required.
 */
@Tag(name = "Users", description = "User profile endpoints")
@RestController
@RequestMapping("/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final com.devpulse.auth.session.SessionLifecycle sessions;

    /**
     * Returns the caller's full profile.
     *
     * @return {@link MyProfileDto}; HTTP 200
     */
    @Operation(summary = "Get own profile", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized")
    })
    @GetMapping("/me")
    public MyProfileDto currentProfile() {
        return userService.getCurrentProfile();
    }

    /**
     * Updates the caller's profile fields (PATCH semantics).
     *
     * @param request validated profile updates
     * @return the updated profile; HTTP 200
     */
    @Operation(summary = "Update own profile", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile updated"),
        @ApiResponse(responseCode = "400", description = "Validation error; `errors` has a message for each rejected field"),
        @ApiResponse(responseCode = "401", description = "Unauthorized"),
        @ApiResponse(responseCode = "409", description = "Email already registered; `errors.email` says so")
    })
    @PatchMapping("/me")
    public MyProfileDto updateProfile(@Valid @RequestBody UpdateProfileRequest request) {
        return userService.updateProfile(request);
    }

    @GetMapping("/me/analytics-visibility")
    @Operation(summary = "Get own public analytics visibility", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Saved preference. Defaults to false for all accounts",
                content = @Content(mediaType = "application/json", schema = @Schema(implementation = AnalyticsVisibilityDto.class),
                        examples = {
                            @ExampleObject(name = "Private by default", value = "{\"enabled\":false}"),
                            @ExampleObject(name = "Published", value = "{\"enabled\":true}")
                        })),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    public AnalyticsVisibilityDto getAnalyticsVisibility() {
        return userService.getAnalyticsVisibility();
    }

    @PutMapping("/me/analytics-visibility")
    @Operation(summary = "Set own public analytics visibility", security = @SecurityRequirement(name = "sessionAuth"),
            description = "Changes only the caller's saved preference. Setting false revokes access to the public "
                    + "summary for subsequent requests. Own analytics is independent of this preference.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Saved preference"),
        @ApiResponse(responseCode = "400", description = "A boolean enabled field is required"),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    public AnalyticsVisibilityDto updateAnalyticsVisibility(@RequestBody UpdateAnalyticsVisibilityRequest request) {
        if (request.enabled() == null || !request.enabled().isBoolean()) {
            throw new AppException("Validation failed", HttpStatus.BAD_REQUEST,
                    java.util.Map.of("enabled", "A boolean value is required"));
        }
        return userService.updateAnalyticsVisibility(request.enabled().asBoolean());
    }

    /**
     * Changes the caller's password. On success all prior server sessions
     * for the user are invalidated, forcing re-login on every device.
     *
     * @param request current and new password
     */
    @Operation(summary = "Change own password", security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Password changed"),
        @ApiResponse(responseCode = "400", description = "Validation error or wrong current password"),
        @ApiResponse(responseCode = "401", description = "Unauthorized")
    })
    @PostMapping("/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@Valid @RequestBody ChangePasswordRequest request,
                               jakarta.servlet.http.HttpServletRequest httpRequest,
                               jakarta.servlet.http.HttpServletResponse response) {
        userService.changePassword(request);
        sessions.logout(httpRequest, response);
    }

    /**
     * Returns the publicly visible profile for the given username.
     *
     * @param username the username to look up
     * @return {@link UserProfileDto}; HTTP 200
     */
    @Operation(summary = "Get public profile by username")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile found"),
        @ApiResponse(responseCode = "404", description = "User not found")
    })
    @GetMapping("/{username}")
    public UserProfileDto publicProfile(
            @Parameter(description = "Username", example = "johndoe") @PathVariable String username) {
        return userService.getPublicProfile(username);
    }
}

package com.devpulse.privacy;

import com.devpulse.ai.client.AiTagClient;
import com.devpulse.analytics.service.OpeningDetailRetention;
import com.devpulse.privacy.DataProcessingOverviewDto.Category;
import com.devpulse.privacy.DataProcessingOverviewDto.OpeningDetails;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
class DataProcessingOverviewService {

    private static final String NO_AUTOMATIC_EXPIRY = "Orbita has no configured automatic expiry for these records.";

    private static final Category ACCOUNT = new Category("account", "Create, secure and display the account.",
            List.of("Username, display name, avatar link, bio, role, account status and registration date",
                    "Email, password hash and session data"),
            List.of("Public profile fields", "Email available to the account owner", "Authentication data used internally"),
            List.of(NO_AUTOMATIC_EXPIRY,
                    "Signed-in sessions expire after 60 minutes idle or 12 hours from sign-in. Logout revokes the current session."),
            List.of("Edit the profile and email, change the password or sign out."),
            List.of("Password hashes and session secrets have no user-facing view."));

    // Revisit own-comment availability when PWDRZ-213 delivers its owner-only list.
    private static final Category CONTENT = new Category("content", "Publish and discuss forum content.",
            List.of("Post titles and bodies, comments, categories, tags, authorship, timestamps and visibility states"),
            List.of("Public for published and locked posts and accessible comments",
                    "Draft posts are available to their authors and administrators"),
            List.of(NO_AUTOMATIC_EXPIRY, "Removing forum content can hide it while a record remains stored."),
            List.of("Review your publications and use the forum's author controls where available."),
            List.of("A list of your own comments is currently unavailable. Activity counts are available."));

    private static final Category INTERACTIONS = new Category("interactions",
            "Support voting, discussion subscriptions, notifications and activity summaries.",
            List.of("Votes and their targets, post subscriptions, notifications and read status",
                    "Counts and timestamps derived from forum activity"),
            List.of("Public scores and eligible activity aggregates", "Own activity and subscriptions for the account owner",
                    "Notifications for their recipients", "Aggregate statistics for authorized staff"),
            List.of(NO_AUTOMATIC_EXPIRY, "Removing a vote or unsubscribing removes the corresponding active record."),
            List.of("Change or retract your vote, subscribe or unsubscribe, and manage your notifications."),
            List.of("A full account-level voting history is unavailable."));

    private static final Category ANALYTICS_VISIBILITY = new Category("analytics-visibility",
            "Let the owner choose whether to publish a limited analytics summary.",
            List.of("Saved visibility preference", "Counts of eligible public posts and comments over 7 or 30 UTC days"),
            List.of("Preference for the account owner", "Summary available publicly only while publication is enabled"),
            List.of("The preference remains saved until changed. Counts are calculated from current visibility for each request."),
            List.of("Enable or disable publication. Disabling it stops new public requests from retrieving the summary."),
            List.of());

    private static final Category BROWSER_STORAGE = new Category("browser-storage",
            "Remember local storage choices and navigation, and optionally keep a theme and recent searches.",
            List.of("Storage permission choices, navigation position, theme and up to five recent searches"),
            List.of("Current browser and site origin"),
            List.of("The explicit choice lasts 180 days. Theme and recent searches are kept only while allowed. "
                            + "Expiry is applied when the app can run.",
                    "Scroll positions are kept in the current tab session."),
            List.of("Use Storage settings to change or withdraw theme and recent-search permissions independently."),
            List.of("Storage choices are unavailable through the account API."));

    private static final Category HTTP_OPERATIONS = new Category("http-operations",
            "Route requests, limit traffic and diagnose HTTP errors.",
            List.of("Network address for rate limiting and forwarding", "Request method, path, status, size and timing in gateway logs"),
            List.of("Used internally by Orbita"),
            List.of("Log retention depends on the deployment."),
            List.of(), List.of("An account-level view of HTTP operations is unavailable."));

    private final OpeningDetailRetention openingRetention;
    private final AiTagClient tagClient;

    DataProcessingOverviewDto overview() {
        boolean scheduledCleanup = openingRetention.scheduledCleanupEnabled();
        boolean tagProviderConfigured = tagClient.isConfigured();
        return new DataProcessingOverviewDto(1,
                List.of(ACCOUNT, CONTENT, INTERACTIONS, openings(scheduledCleanup), ANALYTICS_VISIBILITY,
                        BROWSER_STORAGE, HTTP_OPERATIONS, tagSuggestions(tagProviderConfigured)),
                new OpeningDetails(openingRetention.detailRetention().toString(), scheduledCleanup),
                tagProviderConfigured);
    }

    private static Category openings(boolean scheduledCleanup) {
        String cleanupTiming = scheduledCleanup
                ? "Details strictly older than the configured threshold are eligible when scheduled cleanup runs."
                : "Scheduled cleanup is disabled. The configured threshold alone does not clear details.";
        return new Category("post-openings", "Measure intentional openings and support engagement statistics and ranking.",
                List.of("Post reference, event type, time, a retry ID for the opening, and account ID when signed in"),
                List.of("Opening records used internally", "Eligible aggregate engagement figures are public",
                        "Daily opening counts for the post author", "Limited unique signed-in reader counts for authorized staff"),
                List.of(cleanupTiming,
                        "Cleanup clears account ID and any legacy IP address or metadata. Remaining rows have a row ID, event type, "
                                + "post reference, creation time, an updated_at audit timestamp, and opening_id where present. "
                                + "The remaining rows preserve view counts and retry deduplication.",
                        "Orbita has no configured automatic expiry for the remaining opening rows or counts."),
                List.of("Authors can inspect aggregate openings and the measured period for their own posts."),
                List.of("New opening records do not populate IP address or metadata fields. Legacy reads may contain them.",
                        "A raw event or personal reading-history view is unavailable."));
    }

    private static Category tagSuggestions(boolean configured) {
        return new Category("tag-suggestions", "Suggest tags from content when a signed-in user requests them.",
                List.of("Submitted title and content for local suggestions",
                        String.format(Locale.ROOT,
                                "The configured provider may receive the title, the first %,d characters of content and candidate tags",
                                AiTagClient.MAX_CONTENT_CHARS)),
                configured ? List.of("Orbita server", "Configured tag suggestion provider") : List.of("Orbita server"),
                configured
                        ? List.of("Orbita processes the text for the request.", "Provider retention is not specified by Orbita.")
                        : List.of("Orbita processes the text locally for the request."),
                List.of("Text is processed for suggestions when the tag-suggestion operation is requested."),
                configured ? List.of() : List.of("Provider processing is unavailable in this configuration."));
    }
}

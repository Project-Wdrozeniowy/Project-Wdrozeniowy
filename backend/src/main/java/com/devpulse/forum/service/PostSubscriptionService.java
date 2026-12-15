package com.devpulse.forum.service;

import com.devpulse.auth.entity.User;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.common.dto.PagedResponse;
import com.devpulse.exception.AppException;
import com.devpulse.forum.dto.DiscussionNotificationStateDto.State;
import com.devpulse.forum.dto.PostSummaryDto;
import com.devpulse.forum.entity.PostStatus;
import com.devpulse.forum.entity.PostSubscription;
import com.devpulse.forum.repository.PostSubscriptionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * Subscriptions to post threads.
 *
 * <p>A user may subscribe to any post they can read ({@link PostService#loadReadable(String)}):
 * published and locked posts, and their own drafts. Explicit choices are
 * idempotent and a mute survives automatic watching. The list shows readable
 * watched threads, most recently activated first.
 *
 * <p>Notifications: when a comment is created (PWDRZ-142), the comment service
 * asks {@link #discussionRecipients} whom to notify and stores one notification
 * per recipient (PWDRZ-144); real-time delivery is PWDRZ-104. This class only
 * decides eligibility and sends nothing itself.
 */
@Service
@RequiredArgsConstructor
public class PostSubscriptionService {

    public static final int MAX_PAGE_SIZE = 50;

    /** Statuses of other users' posts that stay in a subscriber's list. */
    private static final Set<PostStatus> PUBLIC_STATUSES = EnumSet.of(PostStatus.PUBLISHED, PostStatus.LOCKED);

    /** Statuses of the caller's own posts that stay in their list as well. */
    private static final Set<PostStatus> OWN_STATUSES = EnumSet.of(PostStatus.DRAFT);

    private final PostSubscriptionRepository subscriptionRepository;
    private final PostService postService;
    private final AuthenticatedUserResolver currentUser;

    @Transactional(propagation = Propagation.MANDATORY)
    public void watchAfterInteraction(Long userId, Long postId) {
        subscriptionRepository.watchIfAbsent(userId, postId);
    }

    @Transactional(readOnly = true)
    public State notificationState(String slug) {
        Long userId = currentUser.currentUser().getId();
        Long postId = postService.loadReadable(slug).getId();
        return subscriptionRepository.findMuted(userId, postId)
                .map(muted -> muted ? State.MUTED : State.WATCHING)
                .orElse(State.NOT_WATCHING);
    }

    /**
     * Enables notifications explicitly, including for a muted thread.
     *
     * @throws AppException HTTP 404 if the post does not exist or the caller may not read it
     */
    @Transactional
    public void subscribe(String slug) {
        setMuted(slug, false);
    }

    /**
     * Mutes the thread until the caller explicitly enables notifications.
     *
     * @throws AppException HTTP 404 if the post does not exist or the caller may not read it
     */
    @Transactional
    public void unsubscribe(String slug) {
        setMuted(slug, true);
    }

    private void setMuted(String slug, boolean muted) {
        User user = currentUser.currentUser();
        subscriptionRepository.setMuted(user.getId(), postService.loadReadable(slug).getId(), muted);
    }

    /**
     * The caller's subscriptions, most recent first.
     *
     * @throws AppException HTTP 400 if the page or size is out of range
     */
    @Transactional(readOnly = true)
    public PagedResponse<PostSummaryDto> mySubscriptions(int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new AppException("page must be >= 0 and size between 1 and " + MAX_PAGE_SIZE,
                    HttpStatus.BAD_REQUEST);
        }
        User user = currentUser.currentUser();
        Sort order = Sort.by(Sort.Order.desc("updatedAt"), Sort.Order.desc("postId"));
        return PagedResponse.from(postService.summaries(subscriptionRepository
                .findReadableOf(user.getId(), PUBLIC_STATUSES, OWN_STATUSES, PageRequest.of(page, size, order))
                .map(PostSubscription::getPost)));
    }

    /**
     * Users eligible for a new comment or reply, including the parent author
     * for a direct reply unless muted. The actor is always excluded.
     */
    @Transactional(readOnly = true)
    public List<Long> discussionRecipients(Long postId, Long actorId, Long parentAuthorId) {
        return subscriptionRepository.findDiscussionRecipientIds(postId, actorId, parentAuthorId);
    }
}

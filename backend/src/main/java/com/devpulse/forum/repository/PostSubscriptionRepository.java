package com.devpulse.forum.repository;

import com.devpulse.forum.entity.PostStatus;
import com.devpulse.forum.entity.PostSubscription;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Discussion notification preferences. Each write is a single statement on the
 * existing user/post key.
 */
public interface PostSubscriptionRepository extends JpaRepository<PostSubscription, PostSubscription.Key> {

    /** Whether the user with {@code username} is subscribed to the post. */
    @Query("SELECT count(s) > 0 FROM PostSubscription s, com.devpulse.auth.entity.User u "
            + "WHERE u.id = s.userId AND s.postId = :postId AND u.username = :username AND s.muted = false")
    boolean isSubscribed(@Param("username") String username, @Param("postId") Long postId);

    @Query("SELECT s.muted FROM PostSubscription s WHERE s.userId = :userId AND s.postId = :postId")
    Optional<Boolean> findMuted(@Param("userId") Long userId, @Param("postId") Long postId);

    /** Starts watching after an interaction and preserves any explicit preference. */
    @Modifying(flushAutomatically = true)
    @Query(value = "INSERT INTO post_subscriptions (user_id, post_id) VALUES (:userId, :postId) ON CONFLICT DO NOTHING",
            nativeQuery = true)
    int watchIfAbsent(@Param("userId") Long userId, @Param("postId") Long postId);

    /** Records an explicit preference, including muting a thread before the first interaction. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            INSERT INTO post_subscriptions (user_id, post_id, muted) VALUES (:userId, :postId, :muted)
            ON CONFLICT (user_id, post_id) DO UPDATE SET muted = EXCLUDED.muted
            WHERE post_subscriptions.muted <> EXCLUDED.muted
            """, nativeQuery = true)
    int setMuted(@Param("userId") Long userId, @Param("postId") Long postId, @Param("muted") boolean muted);

    /**
     * The user's subscriptions to posts in one of {@code statuses}, or to
     * their own posts in {@code ownStatuses}; the caller passes the paging and
     * sort.
     */
    @Query(value = "SELECT s FROM PostSubscription s JOIN FETCH s.post p JOIN FETCH p.author LEFT JOIN FETCH p.category "
            + "WHERE s.userId = :userId AND s.muted = false "
            + "AND (p.status IN :statuses OR (p.status IN :ownStatuses AND p.author.id = :userId))",
            countQuery = "SELECT count(s) FROM PostSubscription s JOIN s.post p WHERE s.userId = :userId "
                    + "AND s.muted = false AND (p.status IN :statuses OR (p.status IN :ownStatuses AND p.author.id = :userId))")
    Page<PostSubscription> findReadableOf(@Param("userId") Long userId,
                                          @Param("statuses") Collection<PostStatus> statuses,
                                          @Param("ownStatuses") Collection<PostStatus> ownStatuses,
                                          Pageable pageable);

    /** Active watchers and the unmuted parent author, evaluated in the same snapshot. */
    @Query(value = """
            SELECT u.id
            FROM (
                SELECT s.user_id FROM post_subscriptions s WHERE s.post_id = :postId AND NOT s.muted
                UNION
                SELECT CAST(:parentAuthorId AS bigint)
                WHERE NOT EXISTS (
                    SELECT 1 FROM post_subscriptions s
                    WHERE s.post_id = :postId AND s.user_id = CAST(:parentAuthorId AS bigint) AND s.muted
                )
            ) recipient
            JOIN users u ON u.id = recipient.user_id
            JOIN posts p ON p.id = :postId
            WHERE u.id <> :actorId AND u.status = 'ACTIVE' AND p.status IN ('PUBLISHED', 'LOCKED')
            ORDER BY u.id
            """, nativeQuery = true)
    List<Long> findDiscussionRecipientIds(@Param("postId") Long postId,
                                          @Param("actorId") Long actorId,
                                          @Param("parentAuthorId") Long parentAuthorId);
}

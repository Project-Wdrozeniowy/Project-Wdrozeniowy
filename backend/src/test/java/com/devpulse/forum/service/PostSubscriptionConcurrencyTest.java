package com.devpulse.forum.service;

import com.devpulse.auth.entity.Role;
import com.devpulse.auth.entity.User;
import com.devpulse.auth.repository.UserRepository;
import com.devpulse.forum.dto.CreateCommentRequest;
import com.devpulse.forum.entity.Post;
import com.devpulse.forum.entity.PostStatus;
import com.devpulse.forum.repository.PostRepository;
import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Concurrent subscribe requests of one user, each in a transaction of its
 * own, against the real schema: all succeed and leave a single row.
 */
@MigratedSchemaTest
class PostSubscriptionConcurrencyTest {

    private static final int THREADS = 8;

    @Autowired private PostSubscriptionService subscriptionService;
    @Autowired private CommentService commentService;
    @Autowired private UserRepository userRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transactions;

    private final String run = UUID.randomUUID().toString().substring(0, 8);
    private User user;
    private Post post;

    @BeforeEach
    void setUp() {
        user = userRepository.save(User.builder()
                .username("subscriber-" + run)
                .email("subscriber-" + run + "@example.com")
                .passwordHash("hash")
                .role(Role.USER)
                .build());
        post = postRepository.save(Post.builder()
                .author(user)
                .title("Concurrent subscriptions")
                .slug("concurrent-subscriptions-" + run)
                .content("Body")
                .status(PostStatus.PUBLISHED)
                .lastActivityAt(OffsetDateTime.now())
                .build());
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM posts WHERE id = ?", post.getId());
        jdbc.update("DELETE FROM users WHERE id = ?", user.getId());
    }

    @Test
    void simultaneousSubscriptionsOfOneUserLeaveOneRow() throws Exception {
        ExecutorService executor = Executors.newFixedThreadPool(THREADS);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<?>> futures = new ArrayList<>();
            for (int i = 0; i < THREADS; i++) {
                futures.add(executor.submit(() -> {
                    start.await();
                    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                            user.getUsername(), null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
                    try {
                        subscriptionService.subscribe(post.getSlug());
                    } finally {
                        SecurityContextHolder.clearContext();
                    }
                    return null;
                }));
            }
            start.countDown();
            for (Future<?> future : futures) {
                future.get(30, TimeUnit.SECONDS);
            }
        } finally {
            executor.shutdownNow();
        }

        assertThat(jdbc.queryForObject("SELECT count(*) FROM post_subscriptions WHERE post_id = ?",
                Integer.class, post.getId())).isOne();
    }

    @Test
    void automaticWatchingRacesWithMuteInEitherOrderAndLeavesOneMutedRow() throws Exception {
        raceWrites(this::watch, this::mute);
        assertMutedRow();

        jdbc.update("DELETE FROM post_subscriptions WHERE post_id = ?", post.getId());

        raceWrites(this::mute, this::watch);
        assertMutedRow();
    }

    @Test
    void rollingBackACommentAlsoRollsBackItsNewWatch() {
        CreateCommentRequest request = new CreateCommentRequest();
        ReflectionTestUtils.setField(request, "content", "This transaction will roll back");
        asMember(() -> transactions.executeWithoutResult(status -> {
            commentService.create(post.getSlug(), request);
            status.setRollbackOnly();
        }));

        assertThat(jdbc.queryForObject("SELECT comment_count FROM posts WHERE id = ?", Integer.class,
                post.getId())).isZero();
        assertThat(jdbc.queryForList("SELECT muted FROM post_subscriptions WHERE post_id = ?",
                Boolean.class, post.getId())).isEmpty();
    }

    private void raceWrites(Runnable first, Runnable second) throws Exception {
        CountDownLatch firstWrote = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> firstWrite = executor.submit(() -> transactions.executeWithoutResult(status -> {
                first.run();
                firstWrote.countDown();
                await(secondStarted);
            }));
            Future<?> secondWrite = executor.submit(() -> transactions.executeWithoutResult(status -> {
                await(firstWrote);
                secondStarted.countDown();
                second.run();
            }));
            firstWrite.get(10, TimeUnit.SECONDS);
            secondWrite.get(10, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            assertThat(latch.await(5, TimeUnit.SECONDS)).isTrue();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new AssertionError(interrupted);
        }
    }

    private void watch() {
        subscriptionService.watchAfterInteraction(user.getId(), post.getId());
    }

    private void mute() {
        asMember(() -> subscriptionService.unsubscribe(post.getSlug()));
    }

    private void asMember(Runnable action) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user.getUsername(), null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        try {
            action.run();
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private void assertMutedRow() {
        assertThat(jdbc.queryForList("SELECT muted FROM post_subscriptions WHERE post_id = ?",
                Boolean.class, post.getId())).containsExactly(true);
    }
}

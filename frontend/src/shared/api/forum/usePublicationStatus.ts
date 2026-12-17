import { useQueryClient } from '@tanstack/react-query';
import { PUBLICATION_DEPENDENT_KEYS } from '@/shared/api/forum/publicationCache.const';
import {
  getGetMyPostsQueryKey,
  getGetPostQueryKey,
  getUpdatePostMutationKey,
  useUpdatePost,
} from '@/shared/api/generated/orbita.api';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import type { OwnPostMetricsPageDto } from '@/shared/api/generated/models/ownPostMetricsPageDto.dto';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';

/**
 * Withdraws or restores an own post (`PATCH /forum/posts/{slug}` with `{status}`). Server-confirmed:
 * nothing changes on screen until the server says so. Then the post on screen takes the server's
 * status (its engagement may already be newer than the answer), the own list of posts shows it, and
 * everything that depends on what is public is marked out of date and read again where it is shown
 * (`PUBLICATION_DEPENDENT_KEYS`). An answer for a session that has since ended or been replaced is
 * dropped, so it never reaches the next account. The screen words its own errors.
 */
export function useSetPublicationStatus() {
  const client = useQueryClient();
  const accountId = () => client.getQueryData<MyProfileDto>(currentUserQueryKey)?.id;

  return useUpdatePost(
    {
      request: { skipErrorToast: true },
      mutation: {
        mutationKey: [...getUpdatePostMutationKey(), 'status'],
        networkMode: 'always',
        retry: false,
        onMutate: () => ({ generation: sessionEvents.current(), accountId: accountId() }),
        onSuccess: async (saved, variables, context) => {
          const stillCurrent = () =>
            context?.generation === sessionEvents.current() &&
            useStore.getState().isAuthenticated &&
            context.accountId === accountId();
          if (!stillCurrent()) return;
          const detail = getGetPostQueryKey(variables.slug);
          await client.cancelQueries({ queryKey: detail });
          if (!stillCurrent()) return;

          client.setQueryData<PostDto>(detail, (old) =>
            old
              ? {
                  ...old,
                  status: saved.status,
                  updatedAt: saved.updatedAt,
                  lastActivityAt: saved.lastActivityAt,
                }
              : old
          );
          client.setQueriesData<OwnPostMetricsPageDto>(
            { queryKey: getGetMyPostsQueryKey() },
            (old) =>
              old?.posts
                ? {
                    ...old,
                    posts: {
                      ...old.posts,
                      content: old.posts.content.map((row) =>
                        row.slug === variables.slug ? { ...row, status: saved.status } : row
                      ),
                    },
                  }
                : old
          );
          void client.invalidateQueries({
            predicate: ({ queryKey }) =>
              typeof queryKey[0] === 'string' &&
              PUBLICATION_DEPENDENT_KEYS.some((prefix) =>
                (queryKey[0] as string).startsWith(prefix)
              ),
            refetchType: 'active',
          });
        },
      },
    },
    client
  );
}

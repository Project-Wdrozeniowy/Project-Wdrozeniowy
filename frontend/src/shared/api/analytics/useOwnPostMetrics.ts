import { getGetMyPostsQueryKey, useGetMyPosts } from '@/shared/api/generated/orbita.api';
import type { GetMyPostsParams } from '@/shared/api/generated/models/getMyPostsParams.dto';

interface AccountScope {
  accountId: number | undefined;
}

const ownPostMetricsKey = (params: GetMyPostsParams, accountId: number | undefined) =>
  [...getGetMyPostsQueryKey(params), { accountId } satisfies AccountScope] as const;

/**
 * One page of the response to the signed-in author's posts. The account is part of the key, and the
 * previous page or window stays on screen while the next one loads only for that same account.
 */
export function useOwnPostMetrics(params: GetMyPostsParams, accountId: number | undefined) {
  return useGetMyPosts(params, {
    query: {
      queryKey: ownPostMetricsKey(params, accountId),
      enabled: accountId !== undefined,
      staleTime: 0,
      retry: false,
      placeholderData: (previous, previousQuery) => {
        const scope = previousQuery?.queryKey.at(-1) as AccountScope | undefined;
        return scope?.accountId === accountId ? previous : undefined;
      },
    },
    request: { skipErrorToast: true },
  });
}

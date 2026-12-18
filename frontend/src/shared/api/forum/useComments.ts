import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { Comment } from '@/shared/api/forum/comment.dto';
// The published comments API is implemented; full integration acceptance remains PWDRZ-67.
import { commentService } from '@/shared/api/forum/forumClient';
import { COMMENTS_PAGE_SIZE } from '@/shared/api/forum/commentQuery.const';
import { FEED_QUERY_KEY } from '@/shared/api/forum/feedQuery.const';
import {
  getGetPostQueryKey,
  getGetMyActivitySummaryQueryKey,
  getListMyCommentsQueryKey,
} from '@/shared/api/generated/orbita.api';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import { replaceEdited } from '@/shared/api/forum/commentCache';
import { COMMENT_EDIT_GONE } from '@/shared/api/forum/commentQuery.const';
import { toast } from '@/shared/lib/toast';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { invalidatePostEngagement } from '@/shared/api/analytics/postEngagement';
import { invalidateDiscussionState } from '@/shared/api/forum/discussionState';

export function useComments(slug: string, postId: number) {
  const queryClient = useQueryClient();
  const queryKey = ['comments', slug];
  // A comment also changes the count the post page and the feed show for this post.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: getGetPostQueryKey(slug) }),
      queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY }),
      invalidatePostEngagement(queryClient, postId),
      // The author's own list and comment totals, shown on the profile.
      queryClient.invalidateQueries({ queryKey: getListMyCommentsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetMyActivitySummaryQueryKey() }),
      queryClient.invalidateQueries({ queryKey: currentUserQueryKey }),
      // A new comment or reply starts watching the discussion (unless it is muted).
      invalidateDiscussionState(queryClient),
    ]);

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => commentService.list(slug, pageParam, COMMENTS_PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.last ? undefined : lastPage.page + 1),
  });

  const addComment = useMutation({
    mutationFn: ({ content, parentId }: { content: string; parentId?: number }) =>
      commentService.create(slug, { content, parentId }),
    onSuccess: refresh,
  });

  const deleteComment = useMutation({
    mutationFn: (id: number) => commentService.delete(id),
    onSuccess: refresh,
  });

  /**
   * Replaces the text of an own comment (`PATCH /forum/comments/{id}`). The server's answer is
   * written into the loaded thread in place, so the comment keeps its position and nothing is read
   * again; only the profile's own list, which shows the text, is marked old. An edit changes no
   * count, so the totals, the post and the analytics are left alone. A 404 means the comment is
   * gone: then everything is read again, and the thread shows what is there.
   */
  const updateComment = useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) =>
      commentService.update(id, { content }),
    onSuccess: (updated) => {
      queryClient.setQueryData<InfiniteData<PagedResponse<Comment>>>(queryKey, (data) =>
        replaceEdited(data, updated)
      );
      void queryClient.invalidateQueries({ queryKey: getListMyCommentsQueryKey() });
    },
    onError: (error) => {
      if (apiErrorStatus(error) === 404) {
        // The thread is read again and the comment goes, with its editor and the editor's own
        // message: this one stays.
        toast.error(COMMENT_EDIT_GONE);
        void refresh();
      }
    },
  });

  return { query, addComment, deleteComment, updateComment };
}

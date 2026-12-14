import type { InfiniteData } from '@tanstack/react-query';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { PostSummaryDto } from '@/shared/api/generated/models/postSummaryDto.dto';
import { removeSubscribed } from '@/shared/api/forum/subscriptionCache';
import { makePost } from '@/test/fakeAnalyticsServer';

function page(
  ids: number[],
  pageNumber: number,
  totalElements: number,
  last = false
): PagedResponse<PostSummaryDto> {
  return {
    content: ids.map((id) => makePost(id, `Post ${id}`)),
    page: pageNumber,
    size: 2,
    totalElements,
    totalPages: Math.ceil(totalElements / 2),
    first: pageNumber === 0,
    last,
  };
}

const data = (): InfiniteData<PagedResponse<PostSummaryDto>> => ({
  pages: [page([1, 2], 0, 5), page([3, 4], 1, 5), page([5], 2, 5, true)],
  pageParams: [0, 1, 2],
});

describe('removeSubscribed', () => {
  it('takes the post out of whichever page holds it and lowers the total on every page', () => {
    const result = removeSubscribed(data(), 'post-3');

    expect(result.pages.map((entry) => entry.content.map((post) => post.slug))).toEqual([
      ['post-1', 'post-2'],
      ['post-4'],
      ['post-5'],
    ]);
    expect(result.pages.map((entry) => entry.totalElements)).toEqual([4, 4, 4]);
    expect(result.pageParams).toEqual([0, 1, 2]);
  });

  it('leaves the same object when the post is not in the list, so nothing re-renders', () => {
    const before = data();

    expect(removeSubscribed(before, 'post-99')).toBe(before);
  });

  it('never lets a total go below zero', () => {
    const only: InfiniteData<PagedResponse<PostSummaryDto>> = {
      pages: [page([1], 0, 0, true)],
      pageParams: [0],
    };

    expect(removeSubscribed(only, 'post-1').pages[0].totalElements).toBe(0);
  });

  it('does not touch a list that is not loaded', () => {
    expect(removeSubscribed(undefined, 'post-1')).toBeUndefined();
  });
});

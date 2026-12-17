import { useId } from 'react';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { WITHDRAWN_NOTICE_TEXT, WITHDRAWN_NOTICE_TITLE } from './publicationVisibility.const';

interface WithdrawnNoticeProps {
  post: PostDto;
}

/**
 * Tells the author what a withdrawn post is, since the badge "draft" alone does not. Only its
 * author sees it: others cannot open a withdrawn post at all (the API answers 404), and an admin
 * who can read it is not told something that is about the owner's choice.
 */
export default function WithdrawnNotice({ post }: WithdrawnNoticeProps) {
  const titleId = useId();
  const user = useCurrentUser();
  if (post.status !== 'DRAFT' || !user || user.id !== post.author.id) return null;
  return (
    <aside
      role="note"
      aria-labelledby={titleId}
      className="bg-raised border border-line rounded-lg px-4 py-3 flex flex-col gap-1"
    >
      <p id={titleId} className="text-fg font-semibold text-sm">
        {WITHDRAWN_NOTICE_TITLE}
      </p>
      <p className="text-fg-muted text-sm">{WITHDRAWN_NOTICE_TEXT}</p>
    </aside>
  );
}

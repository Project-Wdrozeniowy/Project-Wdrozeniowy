import { apiErrorStatus } from '@/shared/api/client/apiError';
import {
  GONE_TEXT,
  REFUSED_TEXT,
  RESTORE_FAILED,
  WITHDRAW_FAILED,
} from './publicationVisibility.const';

export type VisibilityAction = 'withdraw' | 'restore';

/** The status the backend takes for each action (`PATCH /forum/posts/{slug}`). */
export const TARGET_STATUS = { withdraw: 'DRAFT', restore: 'PUBLISHED' } as const;

/**
 * What an author may do with the visibility of an own post is what the backend allows: PUBLISHED
 * -> DRAFT and DRAFT -> PUBLISHED. LOCKED is the moderators' (a locked post refuses its author
 * everything) and DELETED is gone, so neither offers anything.
 */
export function visibilityAction(status: string | undefined): VisibilityAction | null {
  if (status === 'PUBLISHED') return 'withdraw';
  if (status === 'DRAFT') return 'restore';
  return null;
}

/** A refusal, a post that is gone, or a failure to try again, in fixed words. */
export function visibilityError(error: unknown, action: VisibilityAction): string {
  const status = apiErrorStatus(error);
  if (status === 403) return REFUSED_TEXT;
  if (status === 404) return GONE_TEXT;
  return action === 'withdraw' ? WITHDRAW_FAILED : RESTORE_FAILED;
}

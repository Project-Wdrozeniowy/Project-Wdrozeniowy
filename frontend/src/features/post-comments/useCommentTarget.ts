import { useEffect, useRef, useState } from 'react';
import { commentAnchorId } from '@/shared/lib/commentAnchor';

/** The reader's own input; after it the page is theirs, so neither focus nor scroll is taken. */
const READER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

interface CommentTargetState {
  /** The comment a link asked for, or `null` for an ordinary visit. */
  targetId: number | null;
  found: boolean;
  loaded: boolean;
  hasNextPage: boolean;
  fetching: boolean;
  failed: boolean;
  /** The failure was a further page, not a read of what is already loaded. */
  nextPageFailed: boolean;
  loadNextPage: () => unknown;
  reload: () => Promise<unknown>;
  onFound?: (commentId: number) => void;
}

export type CommentTargetStatus = 'none' | 'searching' | 'found' | 'missing' | 'failed';

/**
 * Looks for the comment a link names. The thread is paged, oldest first, and the API cannot say
 * which page holds a comment, so further pages are loaded until it is there. Before giving up the
 * thread is read once more, as a cached copy may be older than the comment. A failed read stops the
 * search until it is retried. Once found, the comment takes the focus, unless the reader has
 * meanwhile started to use the page.
 */
export function useCommentTarget({
  targetId,
  found,
  loaded,
  hasNextPage,
  fetching,
  failed,
  nextPageFailed,
  loadNextPage,
  reload,
  onFound,
}: CommentTargetState) {
  const shown = useRef<number | null>(null);
  const readerActed = useRef(false);
  const reloadAsked = useRef<number | null>(null);
  const [reloaded, setReloaded] = useState<number | null>(null);

  const open = targetId !== null && !found && loaded && !fetching && !failed;
  const searching = open && hasNextPage;
  const exhausted = open && !hasNextPage;

  useEffect(() => {
    readerActed.current = false;
    if (targetId === null) return;
    const note = () => {
      readerActed.current = true;
    };
    READER_INPUT.forEach((type) => window.addEventListener(type, note, { passive: true }));
    return () => READER_INPUT.forEach((type) => window.removeEventListener(type, note));
  }, [targetId]);

  useEffect(() => {
    if (searching) loadNextPage();
  }, [searching, loadNextPage]);

  useEffect(() => {
    if (!exhausted || reloadAsked.current === targetId) return;
    reloadAsked.current = targetId;
    void reload().finally(() => setReloaded(targetId));
  }, [exhausted, targetId, reload]);

  useEffect(() => {
    if (targetId === null) {
      shown.current = null;
      return;
    }
    if (!found || shown.current === targetId) return;
    shown.current = targetId;
    if (readerActed.current) return;
    document.getElementById(commentAnchorId(targetId))?.focus({ preventScroll: true });
    onFound?.(targetId);
  }, [targetId, found, onFound]);

  /** Asked for by the reader, so the comment may take the focus again when it arrives. */
  const retry = () => {
    readerActed.current = false;
    return nextPageFailed ? loadNextPage() : reload();
  };

  let status: CommentTargetStatus = 'searching';
  if (targetId === null) status = 'none';
  else if (found) status = 'found';
  // The query keeps its error while a retry runs, so the retry button stays where it is.
  else if (failed) status = 'failed';
  else if (exhausted && reloaded === targetId) status = 'missing';

  return { status, retry };
}

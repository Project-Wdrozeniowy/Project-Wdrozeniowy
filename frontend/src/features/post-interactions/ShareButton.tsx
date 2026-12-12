import { useId, useRef, useState } from 'react';
import { ShareIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/lib/toast';
import ActionButton from './ActionButton';
import { postShareUrl } from './postShareUrl';
import {
  SHARE_ACCESS_NOTE,
  SHARE_COPIED_TITLE,
  SHARE_DRAFT_NOTE,
  SHARE_LABEL,
} from './share.const';
import ShareFallback from './ShareFallback';

interface ShareButtonProps {
  slug: string;
  /** The post's title where several posts are listed, so each button has its own name. */
  context?: string;
  /** A draft can be read by its author only, so there is nothing to share yet. */
  draft?: boolean;
}

/**
 * Copies the address of a post. Where the browser refuses or has no clipboard (an insecure origin,
 * a denied permission) the address is shown to be copied by hand; success is only said when the
 * copy happened. Nothing is recorded.
 */
export default function ShareButton({ slug, context, draft = false }: ShareButtonProps) {
  // `attempt` shows the field anew on each refusal, so it is focused and selected again.
  const [manual, setManual] = useState<{ url: string; attempt: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const draftNoteId = useId();

  async function share() {
    const url = postShareUrl(slug);
    try {
      // `clipboard` does not exist on an insecure origin: that throws here as well.
      await navigator.clipboard.writeText(url);
      setManual(null);
      toast.success(SHARE_COPIED_TITLE, { description: SHARE_ACCESS_NOTE });
    } catch {
      setManual((last) => ({ url, attempt: (last?.attempt ?? 0) + 1 }));
    }
  }

  return (
    <>
      <ActionButton
        ref={buttonRef}
        icon={<ShareIcon />}
        label={SHARE_LABEL}
        context={context}
        disabled={draft}
        describedBy={draft ? draftNoteId : undefined}
        onClick={() => void share()}
      />
      {draft && (
        <p id={draftNoteId} className="order-last basis-full text-xs text-fg-subtle">
          {SHARE_DRAFT_NOTE}
        </p>
      )}
      {manual !== null && (
        <div className="order-last basis-full min-w-0">
          <ShareFallback
            key={manual.attempt}
            url={manual.url}
            onClose={() => {
              setManual(null);
              buttonRef.current?.focus();
            }}
          />
        </div>
      )}
    </>
  );
}

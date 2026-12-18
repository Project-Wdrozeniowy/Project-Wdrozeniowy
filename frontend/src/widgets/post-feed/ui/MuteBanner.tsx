import { useSetSubscription } from '@/shared/api/forum/useSetSubscription';
import { CheckIcon } from '@/shared/ui/icons';
import { UNDO_LABEL, mutedBanner } from '@/widgets/post-feed/config/subscriptions.const';

interface MuteBannerProps {
  slug: string;
  title: string;
  /** The discussion is watched again: the banner has done its work. */
  onUndone: () => void;
}

/** "Muted <title>. Undo": the way back after a mute (Undo watches the discussion again). */
export default function MuteBanner({ slug, title, onUndone }: MuteBannerProps) {
  const { mutateAsync, isPending } = useSetSubscription(slug);

  async function undo() {
    if (isPending) return;
    try {
      await mutateAsync(true);
    } catch {
      // The hook has said so, in fixed words: the banner stays, the mute is still on.
      return;
    }
    onUndone();
  }

  return (
    <p className="flex items-center gap-2 rounded-lg bg-accent/10 px-4 py-3 text-sm text-fg">
      <CheckIcon />
      <span>{mutedBanner(title)}</span>
      <button
        type="button"
        onClick={() => void undo()}
        aria-disabled={isPending || undefined}
        className="text-blue-700 dark:text-blue-300 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {UNDO_LABEL}
      </button>
    </p>
  );
}

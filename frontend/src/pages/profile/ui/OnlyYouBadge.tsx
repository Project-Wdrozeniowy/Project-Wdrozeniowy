import { ONLY_YOU_LABEL } from '@/pages/profile/config/profileActivity.const';
import { LockIcon } from '@/shared/ui/icons';

/** Says the card shows the owner's own figures, which nobody else sees. */
export default function OnlyYouBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-raised px-2 py-0.5 text-xs font-semibold text-fg-soft">
      <LockIcon />
      {ONLY_YOU_LABEL}
    </span>
  );
}

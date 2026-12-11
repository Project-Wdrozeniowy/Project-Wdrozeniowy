import { Link } from 'react-router';
import { PROFILE_COMPARE } from '@/pages/profile/config/profileView.const';

export default function ProfileCompareLink() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm text-fg-subtle">{PROFILE_COMPARE.text}</p>
      <Link
        to={PROFILE_COMPARE.to}
        className="rounded-lg border border-line-strong px-4 py-2 text-sm font-semibold text-fg hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      >
        {PROFILE_COMPARE.label}
      </Link>
    </div>
  );
}

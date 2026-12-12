import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ROLE_LABELS } from '@/shared/constants/account.const';
import { DATA_PAGE_PATH, DATA_PAGE_TITLE } from '@/shared/constants/dataPage.const';
import { formatDate } from '@/shared/lib/formatDate';
import { isHttpUrl } from '@/shared/lib/url';
import type { MyProfileDto as MyProfile } from '@/shared/api/generated/models/myProfileDto.dto';

const joinedFormat = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long' });

interface ProfileCardProps {
  profile: MyProfile;
  /** The vote totals, which load on their own, so the card never waits for them. */
  votes?: ReactNode;
}

export default function ProfileCard({ profile, votes }: ProfileCardProps) {
  // The link that failed, not a flag: a new link gets its own chance to load.
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const name = profile.displayName || profile.username;
  const initial = (Array.from(name)[0] ?? '').toUpperCase();
  // Stored values can predate the form's rules, so only http(s) links are shown as images.
  const showAvatar =
    profile.avatarUrl !== null &&
    isHttpUrl(profile.avatarUrl) &&
    profile.avatarUrl !== failedAvatarUrl;
  const joined = formatDate(profile.createdAt, joinedFormat);

  return (
    <section
      aria-label="Profile"
      className="bg-surface rounded-xl p-6 flex flex-col gap-4 border border-line"
    >
      <div className="flex items-center gap-4">
        <div className="w-24 h-24 rounded-full bg-raised flex items-center justify-center text-fg-subtle text-2xl font-bold shrink-0 overflow-hidden">
          {showAvatar ? (
            <img
              src={profile.avatarUrl ?? undefined}
              alt={`Avatar of ${name}`}
              referrerPolicy="no-referrer"
              onError={() => setFailedAvatarUrl(profile.avatarUrl)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span aria-hidden="true">{initial}</span>
          )}
        </div>

        <div className="flex flex-col gap-1 min-w-0">
          <h1 className="text-fg font-bold text-2xl break-words">{name}</h1>
          <p className="text-fg-subtle text-sm break-all">@{profile.username}</p>
          <div className="flex items-center gap-3 flex-wrap text-fg-subtle text-sm mt-1">
            <span className="bg-raised text-fg-soft text-xs font-semibold px-2 py-0.5 rounded">
              {ROLE_LABELS[profile.role]}
            </span>
            {joined && <span>Joined {joined}</span>}
            <span>{profile.postCount} Posts</span>
            <span>{profile.commentCount} Comments</span>
          </div>
        </div>
      </div>

      {profile.bio && (
        <p className="text-fg-soft text-sm whitespace-pre-wrap break-words">{profile.bio}</p>
      )}

      {votes}

      <Link
        to="/settings/profile"
        className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        Edit profile
      </Link>
      <Link
        to={DATA_PAGE_PATH}
        className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        {DATA_PAGE_TITLE}
      </Link>
    </section>
  );
}

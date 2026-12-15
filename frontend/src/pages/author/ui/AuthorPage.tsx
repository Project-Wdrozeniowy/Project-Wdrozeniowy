import { Link, useParams } from 'react-router';
import {
  AUTHOR_LOAD_ERROR_TEXT,
  AUTHOR_POSTS_LOADING_LABEL,
  OWN_PROFILE_LINK,
  OWN_VIEW_NOTE,
  authorPostsEmptyText,
  authorPostsErrorText,
  authorPostsLabel,
  authorPostsRefreshErrorText,
} from '@/pages/author/config/author.const';
import { isUnavailableAuthor } from '@/pages/author/lib/authorView';
import { usePublicAuthor } from '@/shared/api/profile/usePublicAuthor';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { authorName } from '@/shared/lib/author';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import ErrorCard from '@/shared/ui/ErrorCard';
import ProfileHeaderCard from '@/shared/ui/ProfileHeaderCard';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';
import { AuthorPostList } from '@/widgets/post-feed';
import ActivitySummary from './ActivitySummary';
import AuthorSkeleton from './AuthorSkeleton';
import AuthorUnavailable from './AuthorUnavailable';

/**
 * The public page of an author, `/users/:username`: the public profile (`GET /users/{username}`),
 * the author's published activity summary (only if the owner turned it on) and the published posts.
 * Read-only for everyone, the author included: editing lives on the own profile and in the
 * settings. A missing user and an account that is banned or deactivated look the same, and their
 * posts are not even asked for.
 */
export default function AuthorPage() {
  const { username = '' } = useParams();
  const query = usePublicAuthor(username);
  const viewer = useCurrentUser();
  const phase = getLoadPhase(query);

  if (phase === 'failed' || phase === 'retrying') {
    if (isUnavailableAuthor(query.error)) return <AuthorUnavailable />;
    return (
      <ErrorCard
        message={AUTHOR_LOAD_ERROR_TEXT}
        onRetry={() => query.refetch()}
        retrying={phase === 'retrying'}
        className="p-6"
      />
    );
  }
  const profile = query.data;
  if (phase === 'loading' || !profile) return <AuthorSkeleton />;
  if (isUnavailableAuthor(undefined, profile)) return <AuthorUnavailable />;

  const name = authorName(profile);
  const isOwn = viewer?.username === profile.username;

  return (
    <div className="flex flex-col gap-4">
      <ProfileHeaderCard profile={profile}>
        {isOwn && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <p className="text-fg-subtle">{OWN_VIEW_NOTE}</p>
            <Link
              to={OWN_PROFILE_LINK.to}
              className="text-accent hover:text-accent-hover font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              {OWN_PROFILE_LINK.label}
            </Link>
          </div>
        )}
      </ProfileHeaderCard>
      {/* Keyed by the profile: nothing of one author's summary state outlives the navigation. */}
      <ActivitySummary key={profile.username} username={profile.username} isOwn={isOwn} />
      <AuthorPostList
        username={profile.username}
        label={authorPostsLabel(name)}
        emptyText={authorPostsEmptyText(name)}
        errorText={authorPostsErrorText(name)}
        refreshErrorText={authorPostsRefreshErrorText(name)}
        skeleton={
          <SkeletonStatus label={AUTHOR_POSTS_LOADING_LABEL} className="flex flex-col gap-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="h-24 rounded-xl bg-raised animate-pulse" />
            ))}
          </SkeletonStatus>
        }
      />
    </div>
  );
}

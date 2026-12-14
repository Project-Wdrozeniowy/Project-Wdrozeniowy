import {
  PROFILE_POSTS_EMPTY_TEXT,
  PROFILE_POSTS_ERROR_TEXT,
  PROFILE_POSTS_REFRESH_ERROR_TEXT,
  PROFILE_POSTS_TITLE,
} from '@/pages/profile/config/profileView.const';
import { AuthorPostList } from '@/widgets/post-feed';
import PostsSkeleton from './PostsSkeleton';

interface ProfilePostsProps {
  /** Empty while the profile itself is still loading. */
  username: string;
}

/** The published posts of the user, newest first, loaded a page at a time. */
export default function ProfilePosts({ username }: ProfilePostsProps) {
  return (
    <AuthorPostList
      username={username}
      label={PROFILE_POSTS_TITLE}
      emptyText={PROFILE_POSTS_EMPTY_TEXT}
      errorText={PROFILE_POSTS_ERROR_TEXT}
      refreshErrorText={PROFILE_POSTS_REFRESH_ERROR_TEXT}
      skeleton={<PostsSkeleton />}
    />
  );
}

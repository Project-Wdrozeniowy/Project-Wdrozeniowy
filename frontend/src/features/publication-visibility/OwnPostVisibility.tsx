import PublicationVisibilityControl from './PublicationVisibilityControl';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { useCurrentUser } from '@/shared/api/profile/currentUser';

interface OwnPostVisibilityProps {
  post: PostDto;
}

/**
 * The post page's control: shown to the post's own author only (as the editor is). The server still
 * decides, and refuses anyone else.
 */
export default function OwnPostVisibility({ post }: OwnPostVisibilityProps) {
  const user = useCurrentUser();
  if (!user || user.id !== post.author.id) return null;
  return <PublicationVisibilityControl slug={post.slug} status={post.status} />;
}

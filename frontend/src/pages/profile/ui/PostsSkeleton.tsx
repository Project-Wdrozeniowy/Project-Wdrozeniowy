import SkeletonStatus from '@/shared/ui/SkeletonStatus';
import { PROFILE_POSTS_LOADING_LABEL } from '@/pages/profile/config/profileView.const';

interface PostsSkeletonProps {
  /** Names the placeholder when it stands for another list of the profile. */
  label?: string;
}

export default function PostsSkeleton({ label = PROFILE_POSTS_LOADING_LABEL }: PostsSkeletonProps) {
  return (
    <SkeletonStatus label={label} className="flex flex-col gap-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="bg-surface rounded-xl p-5 flex flex-col gap-3 animate-pulse border border-line"
        >
          <div className="h-5 w-3/4 bg-raised rounded" />
          <div className="h-3 w-full bg-raised rounded" />
          <div className="h-3 w-4/5 bg-raised rounded" />
        </div>
      ))}
    </SkeletonStatus>
  );
}

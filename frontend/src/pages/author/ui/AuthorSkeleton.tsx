import { AUTHOR_LOADING_LABEL } from '@/pages/author/config/author.const';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';

/** Stands in for the card of an author while the profile loads. */
export default function AuthorSkeleton() {
  return (
    <SkeletonStatus label={AUTHOR_LOADING_LABEL} className="flex flex-col gap-4">
      <div className="bg-surface rounded-xl p-6 flex items-center gap-4 border border-line">
        <div className="w-24 h-24 rounded-full bg-raised animate-pulse shrink-0" />
        <div className="flex flex-col gap-2">
          <div className="h-6 w-40 bg-raised rounded animate-pulse" />
          <div className="h-4 w-24 bg-raised rounded animate-pulse" />
          <div className="h-4 w-48 bg-raised rounded animate-pulse" />
        </div>
      </div>
    </SkeletonStatus>
  );
}

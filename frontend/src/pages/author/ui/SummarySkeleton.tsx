import { SUMMARY_LOADING_LABEL } from '@/pages/author/config/author.const';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';

/** A stable placeholder with the card's shape, announced politely as one status. */
export default function SummarySkeleton() {
  return (
    <SkeletonStatus label={SUMMARY_LOADING_LABEL} className="flex flex-col gap-4">
      <div className="h-4 w-2/3 rounded bg-raised animate-pulse" />
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
        <div className="h-20 rounded-xl bg-raised animate-pulse" />
        <div className="h-20 rounded-xl bg-raised animate-pulse" />
      </div>
    </SkeletonStatus>
  );
}

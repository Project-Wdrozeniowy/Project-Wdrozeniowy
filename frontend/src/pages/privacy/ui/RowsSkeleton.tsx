import SkeletonStatus from '@/shared/ui/SkeletonStatus';

interface RowsSkeletonProps {
  label: string;
}

export default function RowsSkeleton({ label }: RowsSkeletonProps) {
  return (
    <SkeletonStatus label={label} className="flex flex-col gap-2">
      <div className="h-5 bg-raised rounded animate-pulse" />
      <div className="h-5 bg-raised rounded animate-pulse" />
      <div className="h-5 w-2/3 bg-raised rounded animate-pulse" />
    </SkeletonStatus>
  );
}

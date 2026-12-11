import { LOADING_LABEL } from '@/pages/publications/config/publications.const';

export default function PublicationsSkeleton() {
  return (
    <div role="status" aria-label={LOADING_LABEL} className="divide-y divide-line">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex flex-col gap-2 py-4 animate-pulse">
          <span className="h-4 w-2/3 rounded bg-raised" />
          <span className="h-3 w-1/4 rounded bg-raised" />
          <span className="h-1.5 rounded-full bg-raised" />
        </div>
      ))}
    </div>
  );
}

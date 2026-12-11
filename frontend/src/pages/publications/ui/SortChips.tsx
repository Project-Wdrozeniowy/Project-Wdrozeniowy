import {
  FOCUS_CLASS,
  SORT_LABEL,
  SORT_OPTIONS,
} from '@/pages/publications/config/publications.const';
import type { GetMyPostsSort } from '@/shared/api/generated/models/getMyPostsSort.dto';
import { cn } from '@/shared/lib/cn';

interface SortChipsProps {
  value: GetMyPostsSort;
  onChange: (sort: GetMyPostsSort) => void;
}

export default function SortChips({ value, onChange }: SortChipsProps) {
  return (
    <div role="group" aria-label={SORT_LABEL} className="flex flex-wrap gap-2">
      {SORT_OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
          className={cn(
            'min-h-11 rounded-full border px-4 text-sm font-semibold',
            FOCUS_CLASS,
            option.id === value
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'border-line text-fg hover:bg-raised'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

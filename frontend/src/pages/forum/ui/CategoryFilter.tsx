import { ALL_TOPICS, CATEGORIES } from '@/shared/constants/categories.const';
import { FILTERS_TOPIC_LABEL } from '@/pages/forum/config/forumFilters.const';
import { cn } from '@/shared/lib/cn';

interface CategoryFilterProps {
  active: string | null;
  onSelect: (label: string) => void;
}

/** The topics to choose from, one button each, the chosen one pressed. */
export default function CategoryFilter({ active, onSelect }: CategoryFilterProps) {
  const labels = [ALL_TOPICS, ...CATEGORIES.map((c) => c.label)];

  return (
    <ul aria-label={FILTERS_TOPIC_LABEL} className="flex flex-col gap-1 list-none m-0 p-0">
      {labels.map((label) => (
        <li key={label}>
          <button
            type="button"
            aria-pressed={active === label}
            onClick={() => onSelect(label)}
            className={cn(
              'w-full text-left px-3 py-1.5 rounded text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-500',
              active === label ? 'bg-blue-600 text-white' : 'text-fg hover:bg-raised'
            )}
          >
            {label}
          </button>
        </li>
      ))}
    </ul>
  );
}

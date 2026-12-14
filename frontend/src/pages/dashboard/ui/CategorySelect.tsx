import { useId } from 'react';
import {
  ALL_CATEGORIES_LABEL,
  CATEGORIES_LOAD_ERROR,
  CATEGORY_SELECT_LABEL,
  UNCATEGORIZED_LABEL,
} from '@/pages/dashboard/config/dashboard.const';
import type { CategoryDto } from '@/shared/api/generated/models/categoryDto.dto';
import RetryButton from '@/shared/ui/RetryButton';

interface CategorySelectProps {
  /** `all`, `none` (the posts without a category) or a category id. */
  value: string;
  categories: readonly CategoryDto[] | undefined;
  /** The category of the address when the list is not there: it stays selected, by its number. */
  selectedCategoryId: number | null;
  onChange: (value: string) => void;
  loadFailed: boolean;
  retrying: boolean;
  onRetry: () => unknown;
}

/**
 * The choice of the posts the figures cover: all categories, one category, or the posts without
 * one. A native select, so the keyboard, assistive technology and the phone's own picker all work.
 * The list comes from the categories of the forum; when it cannot be loaded, the selection of a
 * shared link stays and the control says so.
 */
export default function CategorySelect({
  value,
  categories,
  selectedCategoryId,
  onChange,
  loadFailed,
  retrying,
  onRetry,
}: CategorySelectProps) {
  const id = useId();
  const unlisted =
    selectedCategoryId !== null &&
    !categories?.some((category) => category.id === selectedCategoryId);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {CATEGORY_SELECT_LABEL}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-10 w-full max-w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-blue-500 sm:w-64"
      >
        <option value="all">{ALL_CATEGORIES_LABEL}</option>
        {categories?.map((category) => (
          <option key={category.id} value={String(category.id)}>
            {category.name}
          </option>
        ))}
        {unlisted && (
          <option value={String(selectedCategoryId)}>{`Category ${selectedCategoryId}`}</option>
        )}
        <option value="none">{UNCATEGORIZED_LABEL}</option>
      </select>
      {loadFailed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          <span>{CATEGORIES_LOAD_ERROR}</span>
          <RetryButton onRetry={onRetry} retrying={retrying} variant="outline" />
        </div>
      )}
    </div>
  );
}

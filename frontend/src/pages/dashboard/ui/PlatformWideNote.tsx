import { PLATFORM_WIDE_NOTE } from '@/pages/dashboard/config/dashboard.const';

/**
 * Said by a block whose data always covers every category (the category shares, the most active
 * posts) while a category is selected, so it never looks filtered when it is not.
 */
export default function PlatformWideNote() {
  return <p className="text-xs font-medium text-fg-muted">{PLATFORM_WIDE_NOTE}</p>;
}

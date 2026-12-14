import { Link } from 'react-router';
import { DATA_PAGE_PATH, DATA_PAGE_PUBLIC_LABEL } from '@/shared/constants/dataPage.const';

/** The main footer's way to the data page, for guests too. */
export default function DataPageLink() {
  return (
    <Link
      to={DATA_PAGE_PATH}
      className="text-sm text-fg-subtle hover:text-fg underline focus-visible:outline-2 focus-visible:outline-blue-500"
    >
      {DATA_PAGE_PUBLIC_LABEL}
    </Link>
  );
}

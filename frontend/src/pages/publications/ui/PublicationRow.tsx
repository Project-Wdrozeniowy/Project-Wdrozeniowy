import { useId, useState } from 'react';
import { Link } from 'react-router';
import {
  FOCUS_CLASS,
  SORT_UNITS,
  STATUS_LABELS,
} from '@/pages/publications/config/publications.const';
import {
  countText,
  createdText,
  openingsText,
  sortValue,
} from '@/pages/publications/lib/publicationsView';
import type { GetMyPostsSort } from '@/shared/api/generated/models/getMyPostsSort.dto';
import type { OwnPostMetricsDto } from '@/shared/api/generated/models/ownPostMetricsDto.dto';
import type { OwnPostMetricsPageDtoOpeningsCoverage } from '@/shared/api/generated/models/ownPostMetricsPageDtoOpeningsCoverage.dto';
import type { OwnPostMetricsPageDtoPeriod } from '@/shared/api/generated/models/ownPostMetricsPageDtoPeriod.dto';
import { cn } from '@/shared/lib/cn';
import { ChevronDownVoteIcon } from '@/shared/ui/icons';
import PublicationDetails from './PublicationDetails';

interface PublicationRowProps {
  post: OwnPostMetricsDto;
  sort: GetMyPostsSort;
  /** The length of the bar, 0 to 1 of the largest number on the page. */
  share: number;
  /** The window the values on screen belong to. */
  period: OwnPostMetricsPageDtoPeriod;
  windowStart: string;
  coverage: OwnPostMetricsPageDtoOpeningsCoverage;
}

export default function PublicationRow({
  post,
  sort,
  share,
  period,
  windowStart,
  coverage,
}: PublicationRowProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const value = sortValue(post, sort);
  const href = `/forum/${encodeURIComponent(post.slug)}`;

  return (
    <li className="py-4">
      {/* On the narrowest screens the title takes the whole line and the number goes below it. */}
      <div className="flex flex-col gap-2 min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-4">
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <Link
            to={href}
            className={cn(
              'self-start max-w-full rounded font-semibold text-accent wrap-anywhere',
              FOCUS_CLASS
            )}
          >
            {post.title}
          </Link>
          <p className="text-xs text-fg-subtle">
            {STATUS_LABELS[post.status]} · {createdText(post.createdAt, windowStart)}
          </p>
          <div aria-hidden="true" className="h-1.5 rounded-full bg-raised">
            <div className="h-full rounded-full bg-blue-500" style={{ width: `${share * 100}%` }} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 min-[360px]:justify-end">
          <p className="min-[360px]:text-right min-[360px]:min-w-20">
            <span
              className={cn('block font-bold text-fg', value === null ? 'text-sm' : 'text-2xl')}
            >
              {value === null ? openingsText(value) : countText(value)}
            </span>
            <span className="block text-xs text-fg-subtle">{SORT_UNITS[sort]}</span>
          </p>
          <button
            type="button"
            aria-label={`Details for ${post.title}`}
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((shown) => !shown)}
            className={cn(
              'grid size-11 shrink-0 place-items-center rounded-full text-fg hover:bg-raised',
              FOCUS_CLASS
            )}
          >
            <span className={cn(open && 'rotate-180')}>
              <ChevronDownVoteIcon />
            </span>
          </button>
        </div>
      </div>
      <div id={detailsId} hidden={!open}>
        {open && <PublicationDetails post={post} href={href} period={period} coverage={coverage} />}
      </div>
    </li>
  );
}

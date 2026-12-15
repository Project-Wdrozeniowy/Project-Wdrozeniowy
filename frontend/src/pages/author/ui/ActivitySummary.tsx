import { useEffect, useId, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  SUMMARY_BADGE,
  SUMMARY_EMPTY_TEXT,
  SUMMARY_NOTE,
  SUMMARY_OWN_LINK,
  SUMMARY_PERIOD_CHOICES,
  SUMMARY_PERIOD_LEGEND,
  SUMMARY_REFRESH_ERROR_TEXT,
  SUMMARY_TITLE,
  SUMMARY_UNAVAILABLE_TEXT,
  SUMMARY_VISIBILITY_NOTE,
} from '@/pages/author/config/author.const';
import {
  parseSummaryPeriod,
  summaryWindowText,
  withSummaryPeriod,
} from '@/pages/author/lib/summaryView';
import type { AnalyticsPeriod } from '@/shared/api/analytics/analytics.const';
import { usePublicProfileSummary } from '@/shared/api/analytics/usePublicProfileSummary';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import ChoiceSwitch from '@/shared/ui/ChoiceSwitch';
import DividedCard from '@/shared/ui/DividedCard';
import SummaryFailure from './SummaryFailure';
import SummaryFigures from './SummaryFigures';
import SummarySkeleton from './SummarySkeleton';

interface ActivitySummaryProps {
  username: string;
  /** The page is the signed-in user's own: a private summary then points to the settings. */
  isOwn: boolean;
}

/**
 * The profile owner's published summary on the public author page: the number of public posts and
 * visible comments for 7 or 30 UTC days. A visitor cannot tell a private profile from a missing
 * one (the API answers both with the same 404), so every 404, including one that follows a
 * successful read (the owner turned it off), is ONE neutral message and the figures are gone. The
 * badge "Public" is shown only for an answer the API actually gave. Nothing here asks the
 * owner-only endpoints: what is private is never inferred. The period is in the address.
 */
export default function ActivitySummary({ username, isOwn }: ActivitySummaryProps) {
  const headingId = useId();
  const [params, setParams] = useSearchParams();
  const period = parseSummaryPeriod(params);
  const query = usePublicProfileSummary(username, period);
  const control = useRef<HTMLDivElement>(null);
  // Set by Try again: the next figures to arrive are the answer to it (no render depends on it).
  const recovering = useRef(false);

  const data = query.data;
  // After a successful Try again, keyboard and screen reader users land on the loaded control.
  useEffect(() => {
    if (!recovering.current || !data) return;
    recovering.current = false;
    control.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
  }, [data]);

  function choose(next: AnalyticsPeriod) {
    // The period is state of this page, not a place to come back to: it replaces the entry.
    setParams((previous) => withSummaryPeriod(previous, next), {
      replace: true,
      preventScrollReset: true,
    });
  }

  const unavailable = query.isError && apiErrorStatus(query.error) === 404;
  const phase = getLoadPhase(query);

  let body;
  let badge;
  if (unavailable) {
    body = (
      <div className="flex flex-col gap-2">
        <p className="bg-raised rounded-lg px-4 py-3 text-fg text-sm">{SUMMARY_UNAVAILABLE_TEXT}</p>
        {isOwn && (
          <Link
            to={SUMMARY_OWN_LINK.to}
            className="self-start text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
          >
            {SUMMARY_OWN_LINK.label}
          </Link>
        )}
      </div>
    );
  } else if (phase === 'failed' || phase === 'retrying') {
    body = (
      <SummaryFailure
        retrying={phase === 'retrying'}
        onRetry={async () => {
          recovering.current = true;
          const result = await query.refetch();
          // A retry that failed again moves nothing: only the answer to a retry takes focus.
          if (result.isError) recovering.current = false;
        }}
      />
    );
  } else if (phase === 'loading' || !data) {
    body = <SummarySkeleton />;
  } else {
    badge = (
      <span className="border border-line rounded px-1.5 py-0.5 text-xs font-semibold text-fg">
        {SUMMARY_BADGE}
      </span>
    );
    const empty = data.postCount === 0 && data.commentCount === 0;
    body = (
      <div aria-busy={query.isPlaceholderData} className="flex flex-col gap-4">
        <div ref={control}>
          <ChoiceSwitch
            legend={SUMMARY_PERIOD_LEGEND}
            options={[...SUMMARY_PERIOD_CHOICES]}
            value={period}
            onChange={choose}
          />
        </div>
        <p className="text-fg-muted text-sm">{summaryWindowText(data)}</p>
        <SummaryFigures postCount={data.postCount} commentCount={data.commentCount} />
        {empty && <p className="text-fg text-sm">{SUMMARY_EMPTY_TEXT}</p>}
        <div className="flex flex-col gap-1 text-fg-muted text-sm">
          <p>{SUMMARY_NOTE}</p>
          <p>{SUMMARY_VISIBILITY_NOTE}</p>
        </div>
        {query.isRefetchError && (
          <p role="status" className="text-fg-muted text-sm">
            {SUMMARY_REFRESH_ERROR_TEXT}
          </p>
        )}
      </div>
    );
  }

  return (
    <DividedCard headingId={headingId} title={SUMMARY_TITLE} badge={badge}>
      {body}
    </DividedCard>
  );
}

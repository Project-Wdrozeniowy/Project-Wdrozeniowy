import { useId, useRef, useState } from 'react';
import {
  COMPARISON_LOAD_ERROR,
  NOT_COMPARABLE_TEXT,
} from '@/pages/dashboard/config/dashboard.const';
import { openingsComparison } from '@/pages/dashboard/lib/openingsView';
import { exactUtcMoment } from '@/pages/dashboard/lib/utcTime';
import type { PublicActivityComparisonQuery } from '@/shared/api/analytics/usePublicActivityComparison';
import type { PublicActivityComparisonDto } from '@/shared/api/generated/models/publicActivityComparisonDto.dto';
import { cn } from '@/shared/lib/cn';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import { ComparisonDifference, ComparisonPercentage } from './ComparisonChange';
import ComparisonError from './ComparisonError';
import OpeningsWindowValue from './OpeningsWindowValue';

const TITLE = 'Compared with the previous period';
const COLUMNS = ['Current', 'Previous', 'Change', 'Change %'];
const cellClass = 'px-2 py-2 text-right wrap-anywhere tabular-nums';

interface ComparisonValuesProps {
  data: PublicActivityComparisonDto;
}

interface PercentageInformationProps {
  data: PublicActivityComparisonDto;
}

interface OpeningsCoverageNoteProps {
  data: PublicActivityComparisonDto;
}

interface UtcTimeProps {
  value: string;
}

interface ComparisonSectionProps {
  comparison: PublicActivityComparisonQuery;
  /** What the figures cover: "All categories", "Category: Gaming" or "Uncategorized". */
  scopeText: string;
}

function ComparisonValues({ data }: ComparisonValuesProps) {
  const openings = openingsComparison(data);
  const rows = [
    { name: 'Posts', metric: data.posts },
    { name: 'Comments', metric: data.comments },
  ].map(({ name, metric }) => ({
    name,
    values: [
      metric.current.toLocaleString('en-US'),
      metric.previous.toLocaleString('en-US'),
      <ComparisonDifference key="change" value={metric.change} />,
      <ComparisonPercentage key="percentage" value={metric.changePercent} />,
    ],
  }));
  // The openings are compared only when both windows were fully covered; otherwise the counts that
  // exist are shown as they are and nothing is made of them.
  rows.push({
    name: 'Openings',
    values: [
      <OpeningsWindowValue
        key="current"
        openings={openings.current}
        collectedFromDay={openings.collectedFromDay}
      />,
      <OpeningsWindowValue
        key="previous"
        openings={openings.previous}
        collectedFromDay={openings.collectedFromDay}
      />,
      openings.comparable ? (
        <ComparisonDifference key="change" value={openings.change ?? 0} />
      ) : (
        NOT_COMPARABLE_TEXT
      ),
      openings.comparable ? (
        <ComparisonPercentage key="percentage" value={openings.changePercent} />
      ) : (
        NOT_COMPARABLE_TEXT
      ),
    ],
  });

  return (
    <>
      <table className="hidden w-full table-fixed text-sm sm:table">
        <caption className="sr-only">
          Public posts and comments compared with the previous period
        </caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="px-2 py-2 text-left">
              Metric
            </th>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className={cellClass}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, values }) => (
            <tr key={name} className="border-b border-line last:border-b-0">
              <th scope="row" className="px-2 py-2 text-left font-semibold">
                {name}
              </th>
              {values.map((value, index) => (
                <td key={COLUMNS[index]} className={cellClass}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div role="group" aria-label="Comparison values" className="grid gap-3 sm:hidden">
        {rows.map(({ name, values }) => (
          <div key={name} className="rounded-lg border border-line p-4">
            <h3 className="mb-2 text-sm font-semibold">{name}</h3>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2 text-sm">
              {values.map((value, index) => (
                <div key={COLUMNS[index]} className="contents">
                  <dt className="text-fg-muted">{COLUMNS[index]}</dt>
                  <dd className="text-right wrap-anywhere tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}

function PercentageInformation({ data }: PercentageInformationProps) {
  const hasZeroBaseline = data.posts.previous === 0 || data.comments.previous === 0;
  const bothWindowsEmpty =
    data.current.posts + data.current.comments === 0 &&
    data.previous.posts + data.previous.comments === 0;
  const [expanded, setExpanded] = useState<boolean>();
  const open = expanded ?? hasZeroBaseline;
  const explanationId = useId();

  return (
    <div className="rounded-lg border border-line bg-page p-2 text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={explanationId}
        className="flex w-full items-center gap-2 rounded-md p-2 text-left text-xs font-semibold focus-visible:outline-2 focus-visible:outline-accent"
        onClick={() => setExpanded(!open)}
      >
        <span
          aria-hidden="true"
          className="inline-grid size-4 place-items-center rounded-full border border-current text-[10px]"
        >
          i
        </span>
        Percentage information
      </button>
      <div id={explanationId} hidden={!open} className="space-y-2 px-2 pb-2 text-sm text-fg-muted">
        {bothWindowsEmpty && <p>Neither window recorded public posts or comments.</p>}
        {hasZeroBaseline ? (
          <p>
            No percentage when the previous period had 0, because change from zero has no
            percentage. The previous count is a real 0.
          </p>
        ) : (
          <p>
            Divide the change by the previous count and multiply by 100. The result is rounded to
            one decimal place.
          </p>
        )}
      </div>
    </div>
  );
}

function OpeningsCoverageNote({ data }: OpeningsCoverageNoteProps) {
  const openings = openingsComparison(data);
  if (openings.comparable) return null;
  return (
    <p className="rounded-lg bg-page p-3 text-sm text-fg-muted">
      Openings are counted from {openings.collectedFromDay} UTC. A window that began before then is
      only partly covered, and one that ended before then has no count, so they are not compared.
    </p>
  );
}

function UtcTime({ value }: UtcTimeProps) {
  return <time dateTime={value}>{exactUtcMoment(value)}</time>;
}

export default function ComparisonSection({ comparison, scopeText }: ComparisonSectionProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const phase = getLoadPhase(comparison);
  const data = comparison.data;

  return (
    <section
      aria-labelledby={id}
      className="min-w-0 rounded-xl border border-line bg-surface text-fg"
    >
      <h2
        id={id}
        ref={heading}
        tabIndex={-1}
        className="border-b border-line p-5 text-lg/7 font-semibold focus-visible:outline-2 focus-visible:outline-accent"
      >
        {TITLE}
      </h2>
      <div className="grid gap-4 p-5">
        <p className="text-sm font-medium text-fg">{scopeText}</p>
        {(phase === 'failed' || phase === 'retrying') && (
          <ComparisonError
            comparison={comparison}
            heading={heading}
            message={COMPARISON_LOAD_ERROR}
          />
        )}
        {phase === 'loading' && (
          <div
            role="status"
            aria-label="Loading comparison"
            aria-busy="true"
            className="grid gap-3 rounded-lg border border-line p-4"
          >
            <div className="h-5 w-3/4 animate-pulse rounded bg-raised" />
            <div className="h-16 animate-pulse rounded bg-raised" />
            <div className="h-5 w-1/2 animate-pulse rounded bg-raised" />
          </div>
        )}
        {data && (
          <>
            <ComparisonValues data={data} />
            <PercentageInformation key={data.period} data={data} />
            <OpeningsCoverageNote data={data} />
            <section
              aria-label="Comparison windows"
              className="grid gap-2 rounded-lg bg-page p-3 text-sm leading-relaxed wrap-anywhere"
            >
              <p>
                Current: <UtcTime value={data.current.start} /> –{' '}
                <UtcTime value={data.current.end} /> (partial day, end not included)
              </p>
              <p>
                Previous: <UtcTime value={data.previous.start} /> –{' '}
                <UtcTime value={data.previous.end} /> (same length, end not included)
              </p>
              <p>Window starts are inclusive. Window ends are exclusive.</p>
            </section>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
              <p className={cn('font-semibold', comparison.isRefetchError && 'text-danger')}>
                Read at <UtcTime value={data.generatedAt} />
                {comparison.isRefetchError && <span> · Stale</span>}
              </p>
              <span role="status" className="text-fg-muted">
                {comparison.isFetching && !comparison.isRefetchError ? 'Updating…' : ''}
              </span>
            </div>
            {comparison.isRefetchError && (
              <ComparisonError
                comparison={comparison}
                heading={heading}
                stale
                message={`Could not refresh. Showing values read at ${exactUtcMoment(data.generatedAt)}.`}
              />
            )}
            <p className="text-sm leading-relaxed text-fg-muted">
              The current UTC day is still in progress. The previous window covers the same length
              of time. Counts include records that are public now, so they can change later.
            </p>
            <p className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-fg-muted">
              <strong className="text-fg">How to read</strong>
              <span>↑ up = more than before</span>
              <span>↓ down = fewer</span>
              <span>= equals = same</span>
            </p>
          </>
        )}
      </div>
    </section>
  );
}

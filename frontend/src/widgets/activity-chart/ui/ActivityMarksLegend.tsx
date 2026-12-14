import {
  GRID_DASH,
  LEGEND_MARK_TEXT,
  MISSING_VALUE_TEXT,
} from '@/widgets/activity-chart/config/activityChart.const';
import type { ActivityMetric } from '@/widgets/activity-chart/lib/activityView';

interface ActivityMarksLegendProps {
  metric: ActivityMetric;
  color: string;
}

/**
 * Under the graph, the profile's way: one entry for each kind of mark that is drawn (a value, a
 * measured zero, today, a day without a value). Hidden from assistive technology, which has the
 * caption and the table; the legend only explains the marks by sight.
 */
export default function ActivityMarksLegend({ metric, color }: ActivityMarksLegendProps) {
  const last = metric.points.at(-1);
  // A partial day without a value is a missing day: nothing is drawn for it.
  const partial = metric.points.some((point) => point.partial && point.value !== null);
  const partialZero = Boolean(last?.partial) && last?.value === 0;
  const hasZero = metric.points.some((point) => !point.partial && point.value === 0);
  const hasMissing = metric.points.some((point) => point.value === null);

  return (
    <p aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-subtle">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-sm" style={{ backgroundColor: color }} />
        {LEGEND_MARK_TEXT.value}
      </span>
      {hasZero && (
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="4">
            <line x1="0" y1="2" x2="16" y2="2" stroke={color} strokeWidth="2" />
          </svg>
          {LEGEND_MARK_TEXT.zero}
        </span>
      )}
      {partial && (
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-2 w-4 rounded-sm border-2 bg-surface"
            style={{ borderColor: color }}
          />
          {partialZero ? LEGEND_MARK_TEXT.partialZero : LEGEND_MARK_TEXT.partial}
        </span>
      )}
      {hasMissing && (
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="4">
            <line
              x1="0"
              y1="2"
              x2="16"
              y2="2"
              className="stroke-fg-subtle"
              strokeWidth="1.5"
              strokeDasharray={GRID_DASH}
            />
          </svg>
          {MISSING_VALUE_TEXT}
        </span>
      )}
    </p>
  );
}

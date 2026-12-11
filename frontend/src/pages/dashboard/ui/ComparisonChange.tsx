import { comparisonPercent, signedDifference } from '@/pages/dashboard/lib/comparisonNumbers';

interface ComparisonDifferenceProps {
  value: number;
}

interface ComparisonPercentageProps {
  value: number | null;
}

export function ComparisonDifference({ value }: ComparisonDifferenceProps) {
  const direction = value > 0 ? 'Increase' : value < 0 ? 'Decrease' : 'No change';
  return (
    <span className="font-medium">
      <span className="sr-only">{direction} </span>
      <span aria-hidden="true" className="mr-1.5">
        {value > 0 ? '↑' : value < 0 ? '↓' : '='}
      </span>
      {signedDifference(value)}
    </span>
  );
}

export function ComparisonPercentage({ value }: ComparisonPercentageProps) {
  return value === null ? (
    <span>
      <span className="sr-only">Percentage unavailable</span>
      <span aria-hidden="true">n/a</span>
    </span>
  ) : (
    <span className="font-medium">{comparisonPercent(value)}</span>
  );
}

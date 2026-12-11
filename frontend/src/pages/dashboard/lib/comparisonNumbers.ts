const signedCount = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero' });
const signedPercent = new Intl.NumberFormat('en-US', {
  signDisplay: 'exceptZero',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function signedDifference(value: number): string {
  return signedCount.format(value).replace('-', '−');
}

export function comparisonPercent(value: number): string {
  return `${signedPercent.format(value).replace('-', '−')}%`;
}

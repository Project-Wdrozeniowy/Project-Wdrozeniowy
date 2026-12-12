/** `PnDTnHnMnS`, the parts Java's `Duration` writes. */
const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? '' : 's'}`;

/** An ISO 8601 duration in words; anything else is returned as it came. */
export function formatDuration(value: string): string {
  const match = ISO_DURATION.exec(value);
  if (!match || match.slice(1).every((part) => part === undefined)) return value;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  const total = ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
  if (total === 0) return unit(0, 'second');
  // Whole days read better than hundreds of hours.
  if (total % 86400 === 0) return unit(total / 86400, 'day');
  return [
    [Math.floor(total / 3600), 'hour'],
    [Math.floor((total % 3600) / 60), 'minute'],
    [total % 60, 'second'],
  ]
    .filter(([count]) => count !== 0)
    .map(([count, name]) => unit(count as number, name as string))
    .join(' ');
}

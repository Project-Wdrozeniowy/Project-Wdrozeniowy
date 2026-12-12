import { formatDuration } from '@/pages/privacy/lib/formatDuration';

describe('the retention threshold, as the server writes it (ISO 8601)', () => {
  it.each([
    ['PT720H', '30 days'],
    ['PT24H', '1 day'],
    ['P2D', '2 days'],
    ['PT36H', '36 hours'],
    ['PT1H', '1 hour'],
    ['PT90M', '1 hour 30 minutes'],
    ['PT45S', '45 seconds'],
    ['PT0S', '0 seconds'],
  ])('reads %s as %s', (value, text) => expect(formatDuration(value)).toBe(text));

  it.each(['', 'P', 'PT', '30 days', '-PT1H', 'P1Y'])(
    'shows "%s" as it came rather than guessing',
    (value) => expect(formatDuration(value)).toBe(value)
  );
});

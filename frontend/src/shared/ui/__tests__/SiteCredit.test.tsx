import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SiteCredit from '@/shared/ui/SiteCredit';

describe('SiteCredit', () => {
  it('shows the credit line', () => {
    render(<SiteCredit />);
    expect(
      screen.getByText('© 2026 Orbita Project Contributors. All rights reserved.')
    ).toBeInTheDocument();
  });

  it('says what the copyright line of LICENSE says', () => {
    const license = readFileSync(resolve(__dirname, '../../../../../LICENSE'), 'utf8');
    const first = license.match(
      /Copyright \(c\) (\d{4}) (Orbita Project Contributors):[^]*?All rights reserved\./
    );
    expect(first).not.toBeNull();
    render(<SiteCredit />);
    expect(screen.getByText(new RegExp(`© ${first![1]} ${first![2]}\\.`))).toBeInTheDocument();
  });
});

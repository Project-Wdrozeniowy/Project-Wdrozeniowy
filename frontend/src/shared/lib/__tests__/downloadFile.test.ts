import { vi } from 'vitest';
import { downloadFile } from '@/shared/lib/downloadFile';

describe('downloadFile', () => {
  const create = vi.fn(() => 'blob:orbita-file');
  const revoke = vi.fn();
  let clicked: Array<{ href: string; download: string }> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    clicked = [];
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicked.push({ href: this.href, download: this.download });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    create.mockClear();
    revoke.mockClear();
  });

  it('offers the file under the given name by a link the browser downloads', () => {
    const blob = new Blob(['x'], { type: 'text/csv' });

    downloadFile(blob, 'orbita-activity-7d.csv');

    expect(create).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: 'blob:orbita-file', download: 'orbita-activity-7d.csv' }]);
  });

  it('leaves nothing in the page, and frees the file address afterwards', () => {
    downloadFile(new Blob(['x']), 'a.csv');

    expect(document.querySelector('a[download]')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:orbita-file');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGatewayProvider,
  GifProviderError,
  gifMarkdown,
  isPermittedGifUrl,
  parseGifResult,
} from '@/shared/lib/gifProvider';

const RESULT = {
  id: 'abc',
  title: ' Orbit loop ',
  stillUrl: 'https://media2.giphy.com/media/abc/200w_s.gif',
  previewUrl: 'https://media2.giphy.com/media/abc/200w.gif',
  url: 'https://media2.giphy.com/media/abc/giphy.gif',
};

afterEach(() => vi.unstubAllGlobals());

describe('addresses that may be written into a text', () => {
  it.each([
    'https://media.giphy.com/media/a/giphy.gif',
    'https://media4.giphy.com/media/a/giphy.gif',
    'https://i.giphy.com/a.gif',
  ])('allows %s', (url) => expect(isPermittedGifUrl(url)).toBe(true));

  it.each([
    'http://media.giphy.com/a.gif',
    'https://evil.example/a.gif',
    'https://media.giphy.com.evil.example/a.gif',
    'https://giphy.com/gifs/a',
    'https://media.giphy.com/a b.gif',
    'https://media.giphy.com/a).gif',
    'javascript:alert(1)',
    '',
    42,
    null,
  ])('refuses %j', (url) => expect(isPermittedGifUrl(url)).toBe(false));

  it('writes only the description and the address, and keeps brackets out of the description', () => {
    expect(gifMarkdown('a [b]\nc', 'https://media.giphy.com/a.gif')).toBe(
      '![a b c](https://media.giphy.com/a.gif)'
    );
    // A backslash would escape the closing bracket and break the image.
    expect(gifMarkdown('cat\\', 'https://media.giphy.com/a.gif')).toBe(
      '![cat](https://media.giphy.com/a.gif)'
    );
  });
});

describe('a result of the gateway', () => {
  it('is read, and dropped when any address is not one it may write', () => {
    expect(parseGifResult(RESULT)).toEqual({ ...RESULT, title: 'Orbit loop' });
    expect(parseGifResult({ ...RESULT, url: 'https://evil.example/a.gif' })).toBeNull();
    expect(parseGifResult({ ...RESULT, stillUrl: 'http://media.giphy.com/a.gif' })).toBeNull();
    expect(parseGifResult({ ...RESULT, id: 7 })).toBeNull();
    expect(parseGifResult(null)).toBeNull();
    expect(parseGifResult('text')).toBeNull();
    expect(parseGifResult({ ...RESULT, title: undefined })?.title).toBe('');
  });
});

describe('the gateway provider', () => {
  function stub(response: Partial<Response> | Error) {
    const fetchMock = vi.fn(async () => {
      if (response instanceof Error) throw response;
      return response as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }
  const search = (query: string) =>
    createGatewayProvider().search(query, new AbortController().signal);

  it('asks only our own gateway, without cookies, and no key is in the page', async () => {
    const fetchMock = stub({
      ok: true,
      status: 200,
      json: async () => ({ results: [RESULT, { id: 'bad' }] }),
    });

    const results = await search(' orbit ');

    expect(results.map((result) => result.id)).toEqual(['abc']);
    const [address, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(address).toBe('/api/gifs/search?q=orbit');
    expect(init).toMatchObject({ credentials: 'omit' });
    expect(address).not.toMatch(/giphy|api_key/i);
  });

  it('asks for the trending list when nothing is typed', async () => {
    const fetchMock = stub({ ok: true, status: 200, json: async () => ({ results: [] }) });

    await search('  ');

    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('/api/gifs/search?');
  });

  it.each([
    [503, 'unavailable'],
    [429, 'failed'],
    [502, 'failed'],
    [500, 'failed'],
  ])('says %i is %s', async (status, kind) => {
    stub({ ok: false, status });

    await expect(search('a')).rejects.toMatchObject({ kind });
  });

  it('says failed for a lost connection and for an answer that is not a list', async () => {
    stub(new TypeError('network'));
    await expect(search('a')).rejects.toThrow(GifProviderError);

    stub({ ok: true, status: 200, json: async () => ({ results: 'nope' }) });
    await expect(search('a')).rejects.toMatchObject({ kind: 'failed' });

    stub({ ok: true, status: 200, json: async () => Promise.reject(new Error('x')) });
    await expect(search('a')).rejects.toMatchObject({ kind: 'failed' });
  });

  it('lets a cancelled search stay cancelled instead of calling it a failure', async () => {
    const controller = new AbortController();
    const abort = new DOMException('aborted', 'AbortError');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        controller.abort();
        throw abort;
      })
    );

    await expect(createGatewayProvider().search('a', controller.signal)).rejects.toBe(abort);
  });
});

import express from 'express';
import request from 'supertest';
import { createGifsRouter, isPermittedMediaUrl, toGifItem } from '../gifs';

const ITEM = {
  id: 'abc',
  title: ' Orbit loop ',
  images: {
    downsized: { url: 'https://media2.giphy.com/media/abc/giphy.gif' },
    fixed_width: { url: 'https://media2.giphy.com/media/abc/200w.gif' },
    fixed_width_still: { url: 'https://media2.giphy.com/media/abc/200w_s.gif' },
  },
};

function app(apiKey: string | undefined): express.Express {
  const server = express();
  server.use('/api/gifs', createGifsRouter({ apiKey, timeoutMs: 1000 }));
  return server;
}

function upstream(response: Partial<Response> | Error): jest.SpiedFunction<typeof fetch> {
  return jest.spyOn(globalThis, 'fetch').mockImplementation(() => {
    if (response instanceof Error) {
      return Promise.reject(response);
    }
    return Promise.resolve(response as Response);
  });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('media addresses', () => {
  test.each([
    'https://media.giphy.com/media/a/giphy.gif',
    'https://media4.giphy.com/media/a/giphy.gif',
    'https://i.giphy.com/a.gif',
  ])('allows %s', (url) => {
    expect(isPermittedMediaUrl(url)).toBe(true);
  });

  test.each([
    'http://media.giphy.com/a.gif',
    'https://evil.example/a.gif',
    'https://media.giphy.com.evil.example/a.gif',
    'https://giphy.com/gifs/a',
    'https://media.giphy.com/a b.gif',
    'https://media.giphy.com/a).gif',
    'not a url',
    '',
    42,
    null,
  ])('refuses %j', (url) => {
    expect(isPermittedMediaUrl(url)).toBe(false);
  });

  test('a result is read, and one with an address it must not hand out is dropped', () => {
    expect(toGifItem(ITEM)).toEqual({
      id: 'abc',
      title: 'Orbit loop',
      stillUrl: 'https://media2.giphy.com/media/abc/200w_s.gif',
      previewUrl: 'https://media2.giphy.com/media/abc/200w.gif',
      url: 'https://media2.giphy.com/media/abc/giphy.gif',
    });
    expect(toGifItem({ ...ITEM, id: 7 })).toBeNull();
    expect(toGifItem({ id: 'x' })).toBeNull();
    expect(
      toGifItem({
        ...ITEM,
        images: { ...ITEM.images, downsized: { url: 'https://evil.example/a' } },
      })
    ).toBeNull();
    expect(toGifItem({ ...ITEM, title: undefined })?.title).toBe('');
  });
});

describe('config', () => {
  test('says whether a key is configured, and never what it is', async () => {
    const on = await request(app('secret-key')).get('/api/gifs/config');
    const off = await request(app(undefined)).get('/api/gifs/config');

    expect(on.body).toEqual({ enabled: true });
    expect(off.body).toEqual({ enabled: false });
    expect(JSON.stringify(on.body)).not.toContain('secret');
    expect(on.headers['cache-control']).toBe('no-store');
  });
});

describe('search', () => {
  test('is not there while no key is configured, and asks nobody', async () => {
    const fetchMock = upstream(new Error('must not be called'));

    const response = await request(app(undefined)).get('/api/gifs/search?q=a');

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('asks the provider for a family rating with the typed words only', async () => {
    const fetchMock = upstream({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ data: [ITEM, { id: 'bad' }] }),
    });

    const response = await request(app('k1'))
      .get('/api/gifs/search?q=%20orbit%20')
      .set('Cookie', 'SESSION=private')
      .set('Referer', 'http://localhost:3001/forum');

    expect(response.status).toBe(200);
    const body = response.body as { results: { id: string }[] };
    expect(body.results.map((item) => item.id)).toEqual(['abc']);
    expect(response.headers['cache-control']).toBe('no-store');
    const [address, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const url = new URL(address);
    expect(url.pathname).toBe('/v1/gifs/search');
    expect(url.searchParams.get('q')).toBe('orbit');
    expect(url.searchParams.get('rating')).toBe('g');
    expect(url.searchParams.get('api_key')).toBe('k1');
    // Nothing of the reader goes along.
    expect(JSON.stringify(init)).not.toMatch(/SESSION|Referer|localhost:3001/i);
  });

  test('asks for the trending list when nothing is typed, and cuts a very long query', async () => {
    const fetchMock = upstream({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ data: [] }),
    });

    await request(app('k')).get('/api/gifs/search');
    await request(app('k')).get(`/api/gifs/search?q=${'a'.repeat(500)}`);

    const first = new URL((fetchMock.mock.calls[0] as [string])[0]);
    expect(first.pathname).toBe('/v1/gifs/trending');
    expect(first.searchParams.has('q')).toBe(false);
    expect(new URL((fetchMock.mock.calls[1] as [string])[0]).searchParams.get('q')).toHaveLength(
      100
    );
  });

  test.each([401, 403, 429])('says the provider refused when it answers %i', async (status) => {
    upstream({ ok: false, status });

    const response = await request(app('k')).get('/api/gifs/search?q=a');

    expect(response.status).toBe(503);
  });

  test.each([
    ['a server error', { ok: false, status: 500 } as Response],
    ['a lost connection', new Error('network')],
    [
      'an answer that is not JSON',
      { ok: true, status: 200, json: () => Promise.reject(new Error('x')) } as Response,
    ],
    [
      'an answer without a list',
      { ok: true, status: 200, json: () => Promise.resolve({ data: 'nope' }) } as Response,
    ],
  ])('says it is unavailable after %s', async (_, outcome) => {
    upstream(outcome);

    const response = await request(app('k')).get('/api/gifs/search?q=a');

    expect(response.status).toBe(502);
  });
});

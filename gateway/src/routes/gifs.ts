import express from 'express';
import type { Request, Response } from 'express';
import { sendError } from '../middleware/errorHandler';

/** One GIF as the picker needs it. Only references: the gateway never stores or copies a file. */
export interface GifItem {
  id: string;
  title: string;
  stillUrl: string;
  previewUrl: string;
  url: string;
}

export interface GifsSettings {
  /** The provider key. Without it the feature is off: `config` says so and `search` is a 404. */
  apiKey?: string;
  timeoutMs: number;
}

const API = 'https://api.giphy.com/v1/gifs';
const RESULT_LIMIT = 18;
const QUERY_MAX_LENGTH = 100;
/** Only an https address on the provider's own media hosts is ever handed to a browser. */
const MEDIA_HOST = /^(media\d*|i)\.giphy\.com$/;

export function isPermittedMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s()<>"]/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && MEDIA_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

interface ProviderImage {
  url?: unknown;
}
interface ProviderItem {
  id?: unknown;
  title?: unknown;
  images?: Record<string, ProviderImage | undefined>;
}

/** A result with every address checked, or null: one bad item never spoils the list. */
export function toGifItem(item: ProviderItem): GifItem | null {
  const images = item.images ?? {};
  const url = [images.downsized?.url, images.original?.url].find(isPermittedMediaUrl);
  const previewUrl = [images.fixed_width?.url, url].find(isPermittedMediaUrl);
  const stillUrl = [images.fixed_width_still?.url].find(isPermittedMediaUrl);
  if (typeof item.id !== 'string' || !url || !previewUrl || !stillUrl) {
    return null;
  }
  return {
    id: item.id,
    title: typeof item.title === 'string' ? item.title.trim() : '',
    stillUrl,
    previewUrl,
    url,
  };
}

function noStore(res: Response): Response {
  return res.set('Cache-Control', 'no-store');
}

/**
 * The GIF picker's search (PWDRZ-232), so the browser never talks to the provider: the key stays
 * here, and the provider sees the gateway, not the reader's address, cookies or referrer. Only the
 * typed words leave the building. Answers 404 while no key is configured.
 */
export function createGifsRouter(settings: GifsSettings): express.Router {
  const router = express.Router();

  router.get('/config', (_req: Request, res: Response) => {
    noStore(res).json({ enabled: Boolean(settings.apiKey) });
  });

  router.get('/search', async (req: Request, res: Response) => {
    if (!settings.apiKey) {
      sendError(res, req, 404, 'Not found');
      return;
    }
    const raw = req.query.q;
    const query = typeof raw === 'string' ? raw.trim().slice(0, QUERY_MAX_LENGTH) : '';
    const params = new URLSearchParams({
      api_key: settings.apiKey,
      limit: String(RESULT_LIMIT),
      // A family rating only: nothing else is asked for.
      rating: 'g',
      lang: 'en',
    });
    if (query) {
      params.set('q', query);
    }

    let upstream: globalThis.Response;
    try {
      upstream = await fetch(`${API}/${query ? 'search' : 'trending'}?${params.toString()}`, {
        signal: AbortSignal.timeout(settings.timeoutMs),
        headers: { Accept: 'application/json' },
      });
    } catch {
      sendError(res, req, 502, 'GIF provider unavailable');
      return;
    }
    // A refused key or an used-up quota: retrying now does not help.
    if ([401, 403, 429].includes(upstream.status)) {
      sendError(res, req, 503, 'GIF provider refused the request');
      return;
    }
    if (!upstream.ok) {
      sendError(res, req, 502, 'GIF provider unavailable');
      return;
    }
    const body: unknown = await upstream.json().catch(() => null);
    const data = (body as { data?: unknown } | null)?.data;
    if (!Array.isArray(data)) {
      sendError(res, req, 502, 'GIF provider unavailable');
      return;
    }
    noStore(res).json({
      results: data
        .map((item) => toGifItem(item as ProviderItem))
        .filter((item): item is GifItem => item !== null),
    });
  });

  return router;
}

/** One GIF as the picker needs it. Only references: Orbita never copies or stores the file. */
export interface GifResult {
  id: string;
  title: string;
  /** A still image for the grid, so the grid does not move. */
  stillUrl: string;
  /** The animated image of the preview. */
  previewUrl: string;
  /** The address that is written into the text. */
  url: string;
}

export interface GifProvider {
  name: string;
  /** What the provider asks to be shown wherever its results are (placement: the picker's footer). */
  attribution: string;
  /** `query` empty means the provider's trending list. */
  search(query: string, signal: AbortSignal): Promise<GifResult[]>;
}

/** `unavailable`: the provider refuses (key, quota); retrying now does not help. */
export type GifFailureKind = 'failed' | 'unavailable';

export class GifProviderError extends Error {
  readonly kind: GifFailureKind;

  constructor(kind: GifFailureKind) {
    super(kind);
    this.kind = kind;
  }
}

/** Only an https address on the provider's own media hosts is ever put into a text. */
const GIPHY_MEDIA_HOST = /^(media\d*|i)\.giphy\.com$/;

export function isPermittedGifUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s()<>"]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && GIPHY_MEDIA_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

/** `![description](address)`: the whole text of a GIF. Brackets in the description would end it. */
export function gifMarkdown(description: string, url: string): string {
  const alt = description
    .replace(/[\\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `![${alt}](${url})`;
}

/** A result of the gateway's search, every address checked again, or null. */
export function parseGifResult(item: unknown): GifResult | null {
  if (typeof item !== 'object' || item === null) return null;
  const { id, title, stillUrl, previewUrl, url } = item as Record<string, unknown>;
  if (
    typeof id !== 'string' ||
    !isPermittedGifUrl(stillUrl) ||
    !isPermittedGifUrl(previewUrl) ||
    !isPermittedGifUrl(url)
  ) {
    return null;
  }
  return { id, title: typeof title === 'string' ? title.trim() : '', stillUrl, previewUrl, url };
}

/** What the gateway says about the search: its address, and whether it has a provider key. */
export const GIF_SEARCH_PATH = '/api/gifs/search';
export const GIF_CONFIG_PATH = '/api/gifs/config';

/**
 * The picker's provider: the gateway, which asks GIPHY with its own key. The browser never talks to
 * the provider, so no key is in the bundle and the provider sees neither the reader's address nor
 * a cookie nor a referrer.
 */
export function createGatewayProvider(): GifProvider {
  return {
    name: 'giphy',
    attribution: 'Powered by GIPHY',
    async search(query, signal) {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      let response: Response;
      try {
        response = await fetch(`${GIF_SEARCH_PATH}?${params.toString()}`, {
          signal,
          credentials: 'omit',
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw new GifProviderError('failed');
      }
      // 503: the provider refused the gateway (key, quota); retrying now does not help. A 429 is
      // our own limit on searches: waiting a moment and trying again works.
      if (response.status === 503) throw new GifProviderError('unavailable');
      if (!response.ok) throw new GifProviderError('failed');
      const body: unknown = await response.json().catch(() => null);
      const results = (body as { results?: unknown } | null)?.results;
      if (!Array.isArray(results)) throw new GifProviderError('failed');
      return results
        .map((item) => parseGifResult(item))
        .filter((item): item is GifResult => item !== null);
    },
  };
}

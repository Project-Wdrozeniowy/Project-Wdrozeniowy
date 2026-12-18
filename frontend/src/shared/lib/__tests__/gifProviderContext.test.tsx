import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetGifAvailability, useGifProvider } from '@/shared/lib/gifProviderContext';

beforeEach(() => resetGifAvailability());
afterEach(() => vi.unstubAllGlobals());

function gateway(answer: Partial<Response> | Error) {
  const fetchMock = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('whether the gateway has a GIF provider', () => {
  it('offers the provider when the gateway says it is enabled, asking once', async () => {
    const fetchMock = gateway({ ok: true, status: 200, json: async () => ({ enabled: true }) });

    const first = renderHook(() => useGifProvider());
    expect(first.result.current).toBeNull();
    await waitFor(() => expect(first.result.current?.name).toBe('giphy'));
    const second = renderHook(() => useGifProvider());

    expect(second.result.current?.name).toBe('giphy');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/gifs/config', { credentials: 'omit' });
  });

  it('remembers a clear "no" and does not ask again', async () => {
    const fetchMock = gateway({ ok: true, status: 200, json: async () => ({ enabled: false }) });

    const first = renderHook(() => useGifProvider());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    renderHook(() => useGifProvider());

    expect(first.result.current).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['answers with an error', { ok: false, status: 429 }],
    ['answers with nonsense', { ok: true, status: 200, json: async () => ({}) }],
    ['cannot be reached', new Error('network')],
  ])(
    'offers no button now but asks again at the next editor when the gateway %s',
    async (_, answer) => {
      gateway(answer as Partial<Response> | Error);
      const first = renderHook(() => useGifProvider());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(first.result.current).toBeNull();

      const second = gateway({ ok: true, status: 200, json: async () => ({ enabled: true }) });
      const next = renderHook(() => useGifProvider());

      await waitFor(() => expect(next.result.current?.name).toBe('giphy'));
      expect(second).toHaveBeenCalledTimes(1);
    }
  );
});

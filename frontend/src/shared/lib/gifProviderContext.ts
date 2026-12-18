import { createContext, useContext, useSyncExternalStore } from 'react';
import { createGatewayProvider, GIF_CONFIG_PATH } from '@/shared/lib/gifProvider';
import type { GifProvider } from '@/shared/lib/gifProvider';

/**
 * Whether the gateway has a GIF provider key, asked once per page load and only when an editor
 * first shows its toolbar. Until it says yes (or when it cannot be asked) there is no GIF button.
 */
type Availability = 'unknown' | 'asking' | 'on' | 'off';

let availability: Availability = 'unknown';
const listeners = new Set<() => void>();
const provider = createGatewayProvider();

function set(next: Availability) {
  availability = next;
  listeners.forEach((listener) => listener());
}

function ask() {
  if (availability !== 'unknown') return;
  availability = 'asking';
  fetch(GIF_CONFIG_PATH, { credentials: 'omit' })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { enabled?: unknown } | null) => {
      // Only a clear answer is kept. A failed question (a restart, a limit) is asked again by the
      // next editor, so one blip does not hide the button for the whole visit.
      if (typeof body?.enabled === 'boolean') set(body.enabled ? 'on' : 'off');
      else set('unknown');
    })
    .catch(() => set('unknown'));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ask();
  return () => {
    listeners.delete(listener);
  };
}

/** For tests: forget what the gateway said. */
export function resetGifAvailability() {
  availability = 'unknown';
}

/** A given value (also `null`, for "none") replaces the gateway's answer: for tests and previews. */
export const GifProviderContext = createContext<GifProvider | null | undefined>(undefined);

export function useGifProvider(): GifProvider | null {
  const given = useContext(GifProviderContext);
  const state = useSyncExternalStore(
    subscribe,
    () => availability,
    () => 'off' as Availability
  );
  if (given !== undefined) return given;
  return state === 'on' ? provider : null;
}

import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

const storageKey = 'orbita.dashboard.positions';
function positions(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}');
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(
      Object.entries(value).filter(([, y]) => typeof y === 'number' && Number.isFinite(y) && y >= 0)
    );
  } catch {
    return {};
  }
}

/** Completes Router scroll restoration after the dashboard's loading layout settles. */
export default function useDashboardScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const { key } = useLocation();
  const navigationType = useNavigationType();
  // Detach/persist during layout cleanup, before Router resets the new route's scroll position.
  useLayoutEffect(() => {
    const target = navigationType === 'POP' ? positions()[key] : undefined;
    let pending = target !== undefined;
    let lastY = target ?? window.scrollY;
    let frame = 0;
    let observer: ResizeObserver | undefined;
    let loadingObserver: MutationObserver | undefined;
    let timer: number | undefined;
    const stop = () => {
      pending = false;
      lastY = window.scrollY;
      observer?.disconnect();
      loadingObserver?.disconnect();
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
    const attempt = () => {
      if (!pending || ref.current?.querySelector('[aria-busy="true"]')) return;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (max >= target!) {
        window.scrollTo(0, target!);
        stop();
      }
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(attempt);
    };
    const remember = () => {
      if (!pending) lastY = window.scrollY;
    };
    const persist = () => {
      try {
        const previous = Object.entries(positions())
          .filter(([entry]) => entry !== key)
          .slice(-19);
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({ ...Object.fromEntries(previous), [key]: lastY })
        );
      } catch {
        /* Session storage can be blocked; Router still owns ordinary restoration. */
      }
    };
    const pageHide = () => {
      remember();
      persist();
    };
    const interrupt = () => {
      if (pending) stop();
      else remember();
    };
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('pagehide', pageHide);
    const inputs = ['wheel', 'pointerdown', 'touchstart', 'keydown', 'click'] as const;
    // Capture before a link's React handler can unmount this screen, even if scroll is still queued.
    inputs.forEach((event) =>
      window.addEventListener(event, interrupt, { passive: true, capture: true })
    );
    if (pending) {
      const dashboard = ref.current;
      if (dashboard) {
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(schedule);
          observer.observe(dashboard);
        }
        // A placeholder can disappear without changing the overall dashboard height.
        loadingObserver = new MutationObserver(schedule);
        loadingObserver.observe(dashboard, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['aria-busy'],
        });
      }
      schedule();
      timer = window.setTimeout(() => {
        if (pending) {
          window.scrollTo(
            0,
            Math.min(target!, Math.max(0, document.documentElement.scrollHeight - innerHeight))
          );
          stop();
        }
      }, 5000);
    }
    return () => {
      persist();
      observer?.disconnect();
      loadingObserver?.disconnect();
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', remember);
      window.removeEventListener('pagehide', pageHide);
      inputs.forEach((event) => window.removeEventListener(event, interrupt, true));
    };
  }, [key, navigationType]);
  return ref;
}

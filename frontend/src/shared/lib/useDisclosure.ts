import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';

/**
 * A button that shows and hides a panel next to it (the account menu, the forum's filters): not an
 * ARIA menu, a disclosure. It closes on Escape (focus goes back to the button), on a tap or click
 * outside, and when keyboard focus leaves the container. Spread `containerProps` on the element
 * that holds the button and the panel, and give the button `buttonRef`, `aria-expanded` and
 * `aria-controls={panelId}`.
 */
export function useDisclosure() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // A tap or click outside closes it. Touch browsers (Safari) do not focus a tapped button, so the
  // blur event alone cannot tell a tap outside from a tap on one of the items.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const close = () => setOpen(false);
  /** Closes it and gives the focus back to the button, for a choice made inside the panel. */
  const closeAndFocusButton = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const containerProps = {
    ref: containerRef,
    onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      if (event.key === 'Escape' && open) closeAndFocusButton();
    },
    // Keyboard users tabbing past the last item. A blur with no target (touch) is not an answer.
    onBlur(event: FocusEvent<HTMLDivElement>) {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
    },
  };

  return {
    open,
    toggle: () => setOpen((value) => !value),
    close,
    closeAndFocusButton,
    panelId,
    buttonRef,
    containerProps,
  };
}

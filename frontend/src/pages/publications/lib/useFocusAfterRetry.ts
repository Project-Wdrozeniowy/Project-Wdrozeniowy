import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * A successful retry removes the button that was pressed. Focus then goes to the section it belonged
 * to, unless the reader has moved it elsewhere meanwhile.
 */
export function useFocusAfterRetry(recovered: boolean, refetch: () => unknown) {
  const sectionRef = useRef<HTMLElement>(null);
  const retried = useRef(false);

  const retry = useCallback(() => {
    retried.current = true;
    return refetch();
  }, [refetch]);

  useLayoutEffect(() => {
    if (!recovered || !retried.current) return;
    retried.current = false;
    if (document.activeElement === document.body) sectionRef.current?.focus();
  }, [recovered]);

  return { sectionRef, retry };
}

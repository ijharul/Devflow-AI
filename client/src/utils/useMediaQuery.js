import { useCallback, useSyncExternalStore } from 'react';

export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onStoreChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !query) {
        return () => {};
      }
      const mql = window.matchMedia(query);
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onStoreChange);
        return () => mql.removeEventListener('change', onStoreChange);
      }
      if (typeof mql.addListener === 'function') {
        mql.addListener(onStoreChange);
        return () => mql.removeListener(onStoreChange);
      }
      return () => {};
    },
    [query]
  );

  const getSnapshot = useCallback(
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function' && query
        ? window.matchMedia(query).matches
        : false,
    [query]
  );

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

import { useSyncExternalStore } from 'react';

const subscribeNoop = () => () => {};

/** EC-7: false no SSR e na 1ª renderização do cliente; true após hidratar. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

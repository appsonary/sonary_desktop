/** Detecção de plataforma sem setState em effect (getServerSnapshot constante, EC-7). */
import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

export function useIsIOS(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => /iphone|ipad|ipod/i.test(navigator.userAgent),
    () => false
  );
}

export function useUserAgent(): string {
  return useSyncExternalStore(
    noopSubscribe,
    () => navigator.userAgent,
    () => ''
  );
}

export function useIsStandalone(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    () => false
  );
}

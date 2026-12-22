/** Navegação interna sobre a History API: mesma interface usada pelas telas do Sonary Web. */
import { useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('popstate', notify);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('popstate', notify);
  };
}

interface NavigateOptions {
  scroll?: boolean;
}

function navigate(href: string, mode: 'push' | 'replace', opts?: NavigateOptions): void {
  if (mode === 'push') window.history.pushState(null, '', href);
  else window.history.replaceState(null, '', href);
  notify();
  if (opts?.scroll !== false) window.scrollTo(0, 0);
}

const router = {
  push: (href: string, opts?: NavigateOptions) => navigate(href, 'push', opts),
  replace: (href: string, opts?: NavigateOptions) => navigate(href, 'replace', opts),
  back: () => window.history.back(),
};

export const useRouter = () => router;
export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname);

export function useSearchParams(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handle = (ev: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(ev);
    if (ev.defaultPrevented || ev.button !== 0) return;
    // Ctrl/Shift+clique abriria outra janela: aqui sempre navega na mesma
    ev.preventDefault();
    router.push(href);
  };
  return <a href={href} onClick={handle} {...rest} />;
}

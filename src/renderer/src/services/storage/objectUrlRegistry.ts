/**
 * EC-5 — Ciclo de vida de `blob:` URLs (§6.9): ref-count + revoke diferido + teto LRU 200.
 */

export const MAX_LIVE_OBJECT_URLS = 200;

interface Entry {
  url: string | null;
  pending: Promise<string> | null;
  refCount: number;
  revokeTimer: ReturnType<typeof setTimeout> | null;
  lastUsed: number;
}

const entries = new Map<string, Entry>();
let clock = 0;

function revokeEntry(key: string, entry: Entry): void {
  if (entry.revokeTimer) clearTimeout(entry.revokeTimer);
  if (entry.url) URL.revokeObjectURL(entry.url);
  entries.delete(key);
}

function enforceCeiling(): void {
  if (entries.size <= MAX_LIVE_OBJECT_URLS) return;
  const idle = [...entries.entries()]
    .filter(([, e]) => e.refCount <= 0 && e.url)
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (const [key, entry] of idle) {
    if (entries.size <= MAX_LIVE_OBJECT_URLS) break;
    revokeEntry(key, entry);
  }
}

/** refCount++; cria o URL na 1ª aquisição (concorrentes compartilham a mesma Promise). */
export async function acquire(key: string, factory: () => Promise<Blob> | Blob): Promise<string> {
  let entry = entries.get(key);
  if (entry) {
    entry.refCount += 1;
    entry.lastUsed = ++clock;
    if (entry.revokeTimer) {
      clearTimeout(entry.revokeTimer);
      entry.revokeTimer = null;
    }
    if (entry.url) return entry.url;
    if (entry.pending) return entry.pending;
  }
  entry = { url: null, pending: null, refCount: 1, revokeTimer: null, lastUsed: ++clock };
  entries.set(key, entry);
  const current = entry;
  current.pending = (async () => {
    try {
      const blob = await factory();
      const url = URL.createObjectURL(blob);
      if (entries.get(key) !== current) {
        // revogado durante a criação
        URL.revokeObjectURL(url);
        throw new Error(`objectUrl revogado: ${key}`);
      }
      current.url = url;
      current.pending = null;
      enforceCeiling();
      return url;
    } catch (err) {
      if (entries.get(key) === current) entries.delete(key);
      throw err;
    }
  })();
  return current.pending;
}

/** refCount--; em 0 agenda o revoke (setTimeout 0), cancelado se readquirido. */
export function release(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entry.refCount = Math.max(0, entry.refCount - 1);
  if (entry.refCount === 0 && !entry.revokeTimer) {
    entry.revokeTimer = setTimeout(() => {
      const current = entries.get(key);
      if (current === entry && entry.refCount === 0) revokeEntry(key, entry);
    }, 0);
  }
}

/** pagehide e syncAndCleanStorage. `prefix` ex.: 'audio:'. */
export function revokeAll(prefix?: string): void {
  for (const [key, entry] of [...entries.entries()]) {
    if (!prefix || key.startsWith(prefix)) revokeEntry(key, entry);
  }
}

export function peek(key: string): string | null {
  return entries.get(key)?.url ?? null;
}

export function liveCount(): number {
  return [...entries.values()].filter((e) => e.url).length;
}

export function refCountOf(key: string): number {
  return entries.get(key)?.refCount ?? 0;
}

let pagehideInstalled = false;
export function installPagehideRevoke(): void {
  if (pagehideInstalled || typeof window === 'undefined') return;
  pagehideInstalled = true;
  window.addEventListener('pagehide', (ev) => {
    if (!(ev as PageTransitionEvent).persisted) revokeAll();
  });
}

export const objectUrlRegistry = { acquire, release, revokeAll, peek, liveCount, refCountOf };

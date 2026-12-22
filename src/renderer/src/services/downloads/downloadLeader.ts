/**
 * Líder único da fila de downloads (EC-6, §6.6): navigator.locks.request('sonary:download-worker').
 * Todas as abas pedem o lock; só uma processa; failover automático quando a líder fecha.
 * Sem Web Locks: lease em app_settings['download_leader'] = { tabId, expiresAt } (TTL 15 s, renovação 5 s, CAS).
 */
import { getDb } from '../db/db';
import { SETTINGS_KEYS } from '../db/settings';

export const DOWNLOAD_LOCK_NAME = 'sonary:download-worker';
export const LEASE_TTL_MS = 15_000;
export const LEASE_RENEW_MS = 5_000;

export interface LeaderRunner {
  /** Pede a liderança; `work` roda com o lock e o lock é liberado quando ela resolve. */
  request(work: () => Promise<void>): void;
  isLeader(): boolean;
}

function hasWebLocks(): boolean {
  return typeof navigator !== 'undefined' && typeof (navigator as Navigator & { locks?: LockManager }).locks?.request === 'function';
}

export function createLeaderRunner(tabId: string): LeaderRunner {
  let leader = false;
  let pending = false;

  if (hasWebLocks()) {
    return {
      request(work) {
        if (pending) return;
        pending = true;
        void navigator.locks
          .request(DOWNLOAD_LOCK_NAME, async () => {
            pending = false;
            leader = true;
            try {
              await work();
            } finally {
              leader = false;
            }
          })
          .catch(() => {
            pending = false;
            leader = false;
          });
      },
      isLeader: () => leader,
    };
  }

  // Fallback: lease com compare-and-set
  const tryAcquire = async (): Promise<boolean> => {
    const db = getDb();
    const now = Date.now();
    return db.transaction('rw', db.app_settings, async () => {
      const row = await db.app_settings.get(SETTINGS_KEYS.downloadLeader);
      let current: { tabId: string; expiresAt: number } | null = null;
      try {
        current = row ? JSON.parse(row.value) : null;
      } catch {
        current = null;
      }
      if (current && current.tabId !== tabId && current.expiresAt > now) return false;
      await db.app_settings.put({ key: SETTINGS_KEYS.downloadLeader, value: JSON.stringify({ tabId, expiresAt: now + LEASE_TTL_MS }) });
      return true;
    });
  };
  const release = async () => {
    const db = getDb();
    await db.transaction('rw', db.app_settings, async () => {
      const row = await db.app_settings.get(SETTINGS_KEYS.downloadLeader);
      if (row && JSON.parse(row.value).tabId === tabId) await db.app_settings.delete(SETTINGS_KEYS.downloadLeader);
    });
  };
  return {
    request(work) {
      if (pending || leader) return;
      pending = true;
      const attempt = async () => {
        if (!(await tryAcquire().catch(() => false))) {
          setTimeout(attempt, LEASE_RENEW_MS);
          return;
        }
        pending = false;
        leader = true;
        const renew = setInterval(() => void tryAcquire().catch(() => {}), LEASE_RENEW_MS);
        try {
          await work();
        } finally {
          clearInterval(renew);
          leader = false;
          await release().catch(() => {});
        }
      };
      void attempt();
    },
    isLeader: () => leader,
  };
}

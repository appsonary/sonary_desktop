/**
 * EC-4 — Cota, persistência e modo efêmero (§6.8).
 */
import { getJsonSetting, setJsonSetting, SETTINGS_KEYS } from '../db/settings';
import { StorageQuotaError } from './types';

export const MIN_FREE_DISK_BYTES = 25 * 1024 * 1024;
export const DEFAULT_EXPECTED_BYTES = 8 * 1024 * 1024;
const PERSIST_RETRY_MS = 7 * 24 * 60 * 60 * 1000;
const PRIVATE_MODE_QUOTA_BYTES = 120 * 1024 * 1024;

export interface PersistState {
  requestedAt: number;
  granted: boolean;
}

export interface StorageEstimateResult {
  usage: number;
  quota: number;
  free: number;
  available: boolean;
}

export async function estimate(): Promise<StorageEstimateResult> {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') {
      return { usage: 0, quota: 0, free: Number.POSITIVE_INFINITY, available: false };
    }
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota, free: Math.max(0, quota - usage), available: quota > 0 };
  } catch {
    return { usage: 0, quota: 0, free: Number.POSITIVE_INFINITY, available: false };
  }
}

export function formatMb(bytes: number): string {
  return `${Math.max(0, Math.round(bytes / (1024 * 1024)))} MB`;
}

export function insufficientStorageMessage(freeBytes: number): string {
  return `Espaço em disco insuficiente (${formatMb(freeBytes)} livres). Libere espaço ou remova músicas baixadas.`;
}

/** Pré-check: free >= 25 MB + expected (MIN_FREE_DISK_BYTES). */
export async function ensureFree(expectedBytes: number = DEFAULT_EXPECTED_BYTES): Promise<void> {
  const est = await estimate();
  if (!est.available) return;
  if (est.free < MIN_FREE_DISK_BYTES + Math.max(0, expectedBytes)) {
    throw new StorageQuotaError(insufficientStorageMessage(est.free));
  }
}

let persistInFlight: Promise<PersistState | null> | null = null;

/** Na 1ª ação de biblioteca/download. Não repete em < 7 dias se negado. */
export function ensurePersistence(now = Date.now()): Promise<PersistState | null> {
  if (persistInFlight) return persistInFlight;
  persistInFlight = (async () => {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.storage?.persisted !== 'function') return null;
      if (await navigator.storage.persisted()) {
        const state = { requestedAt: now, granted: true };
        await setJsonSetting(SETTINGS_KEYS.storagePersistState, state);
        return state;
      }
      const previous = await getJsonSetting<PersistState>(SETTINGS_KEYS.storagePersistState);
      if (previous && !previous.granted && now - previous.requestedAt < PERSIST_RETRY_MS) return previous;
      const granted = typeof navigator.storage.persist === 'function' ? await navigator.storage.persist() : false;
      const state = { requestedAt: now, granted };
      await setJsonSetting(SETTINGS_KEYS.storagePersistState, state);
      return state;
    } catch {
      return null;
    } finally {
      persistInFlight = null;
    }
  })();
  return persistInFlight;
}

export async function getPersistState(): Promise<PersistState | null> {
  return getJsonSetting<PersistState>(SETTINGS_KEYS.storagePersistState);
}

/** Heurística de modo privado/efêmero: quota < 120 MB ou OPFS indisponível com IDB disponível. */
export async function detectEphemeralStorage(backendKind?: 'opfs' | 'idb'): Promise<boolean> {
  const est = await estimate();
  if (est.available && est.quota < PRIVATE_MODE_QUOTA_BYTES) return true;
  return backendKind === 'idb';
}

import { useEffect, useState } from 'react';
import { detectEphemeralStorage, estimate, getPersistState, type PersistState, type StorageEstimateResult } from '@/services/storage/quota';

export interface StorageInfo {
  estimate: StorageEstimateResult | null;
  persist: PersistState | null;
  ephemeral: boolean;
  backend: 'opfs' | 'idb' | null;
}

export function useStorageEstimate(refreshKey: unknown = 0): StorageInfo {
  const [info, setInfo] = useState<StorageInfo>({ estimate: null, persist: null, ephemeral: false, backend: null });
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { getMediaBackend } = await import('@/services/storage/mediaStore');
      const [est, persist, backend] = await Promise.all([
        estimate(),
        getPersistState().catch(() => null),
        getMediaBackend().catch(() => null),
      ]);
      const ephemeral = await detectEphemeralStorage(backend?.kind);
      if (!cancelled) setInfo({ estimate: est, persist, ephemeral, backend: backend?.kind ?? null });
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);
  return info;
}

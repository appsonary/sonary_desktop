/**
 * EC-5: resolve `sonary-local:<path>` → blob: URL com acquire no mount e release no unmount.
 * URLs remotas passam direto.
 */
import { useEffect, useState } from 'react';
import { acquire, release } from '@/services/storage/objectUrlRegistry';
import { isLocalUri } from '@/services/storage/types';

export function useLocalAssetUrl(uri: string | null | undefined): string | null {
  const local = isLocalUri(uri);
  const [url, setUrl] = useState<string | null>(local ? null : (uri ?? null));

  useEffect(() => {
    if (!uri) {
      setUrl(null);
      return;
    }
    if (!isLocalUri(uri)) {
      setUrl(uri);
      return;
    }
    let cancelled = false;
    let acquired = false;
    const key = `asset:${uri}`;
    void (async () => {
      const { resolveLocalUri } = await import('@/services/storage/mediaStore');
      try {
        const objectUrl = await acquire(key, async () => {
          const blob = await resolveLocalUri(uri);
          if (!blob) throw new Error('asset ausente');
          return blob;
        });
        acquired = true;
        if (cancelled) release(key);
        else setUrl(objectUrl);
      } catch {
        if (!cancelled) setUrl(null);
      }
    })();
    return () => {
      cancelled = true;
      if (acquired) release(key);
    };
  }, [uri]);

  return url;
}

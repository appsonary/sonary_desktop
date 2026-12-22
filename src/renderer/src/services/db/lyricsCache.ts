/** Cache L2 de letras (14 dias). */
import { getDb, type LyricsCacheType } from './db';

export const DEFAULT_LYRICS_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export async function saveCachedLyrics(trackId: string, type: LyricsCacheType, payloadJson: string): Promise<void> {
  if (!trackId) return;
  await getDb().lyrics_cache.put({ trackId, type, payload: payloadJson, updatedAt: Date.now() });
}

export async function getCachedLyrics(
  trackId: string,
  maxAgeMs: number = DEFAULT_LYRICS_TTL_MS
): Promise<{ type: LyricsCacheType; payload: string; updatedAt: number } | null> {
  if (!trackId) return null;
  const row = await getDb().lyrics_cache.get(trackId);
  if (!row || !row.payload) return null;
  if (Date.now() - row.updatedAt > maxAgeMs) return null;
  return { type: row.type, payload: row.payload, updatedAt: row.updatedAt };
}

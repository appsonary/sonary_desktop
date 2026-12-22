/** Histórico local de reprodução: uma linha por trackId, retenção 500. */
import { getDb } from './db';
import type { HistoryTrackItem, TrackInput } from './types';

export const MAX_PLAYBACK_HISTORY = 500;

let lastHistoryTimestamp = 0;
export function getMonotonicNow(): number {
  const now = Date.now();
  if (now <= lastHistoryTimestamp) {
    lastHistoryTimestamp += 1;
    return lastHistoryTimestamp;
  }
  lastHistoryTimestamp = now;
  return now;
}

export async function recordPlaybackHistory(track: TrackInput): Promise<void> {
  const db = getDb();
  const now = getMonotonicNow();
  await db.transaction('rw', db.playback_history, async () => {
    const existing = await db.playback_history.where('trackId').equals(track.id).first();
    if (existing) {
      await db.playback_history.update(existing.id, {
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        thumbnailUrl: track.thumbnailUrl,
        playedAt: now,
      });
    } else {
      await db.playback_history.add({
        id: `hist_${track.id}_${now}`,
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        thumbnailUrl: track.thumbnailUrl,
        playedAt: now,
      });
    }
    const count = await db.playback_history.count();
    if (count > MAX_PLAYBACK_HISTORY) {
      const stale = await db.playback_history
        .orderBy('playedAt')
        .limit(count - MAX_PLAYBACK_HISTORY)
        .primaryKeys();
      await db.playback_history.bulkDelete(stale);
    }
  });
}

export async function getPlaybackHistory(limit = 50): Promise<HistoryTrackItem[]> {
  const rows = await getDb().playback_history.orderBy('playedAt').reverse().limit(limit).toArray();
  return rows.map((r) => ({
    id: r.id,
    trackId: r.trackId,
    title: r.title,
    artist: r.artist,
    thumbnailUrl: r.thumbnailUrl,
    duration: r.duration,
    playedAt: r.playedAt,
  }));
}

export async function clearPlaybackHistory(): Promise<void> {
  await getDb().playback_history.clear();
}

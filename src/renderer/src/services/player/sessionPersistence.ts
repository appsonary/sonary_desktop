/**
 * Persistência e retomada de sessão (§5.11).
 * - A cada 5000 ms com faixa ativa; pula se mesma faixa e |Δpos| < 2 s (lastSavedSessionRef).
 * - Imediata [Web] em pause, seek, visibilitychange → hidden e pagehide.
 * - Restauração: offline → carrega pausado na posição (sem play); senão publica restoredSession
 *   (sem resolver stream — "Não envia URL fictícia").
 */
import type { WebPlayerEngine } from './webPlayerEngine';
import type { PlaybackSessionState, RepeatMode } from './types';

export const SESSION_SAVE_INTERVAL_MS = 5000;
export const SESSION_MIN_DELTA_SEC = 2;

export interface SessionPersistenceDeps {
  engine: WebPlayerEngine;
  save(state: PlaybackSessionState): Promise<void>;
  now?: () => number;
}

export function installSessionPersistence({ engine, save, now = Date.now }: SessionPersistenceDeps): {
  saveNow: (force?: boolean) => Promise<void>;
  dispose: () => void;
} {
  let lastSaved: { trackId: string; position: number } | null = null;

  const buildState = (): PlaybackSessionState | null => {
    const snap = engine.getSnapshot();
    const track = engine.getActiveTrack();
    if (track) {
      return {
        track: {
          id: track.id,
          title: track.title || 'Música',
          artist: track.artist || 'Artista',
          duration: track.duration || 0,
          thumbnailUrl: track.thumbnailUrl || '',
        },
        positionSec: engine.getProgress().position || 0,
        playlistContext: { type: snap.context.type },
        savedAt: now(),
      };
    }
    if (snap.restoredSession) return { ...snap.restoredSession, savedAt: now() };
    return null;
  };

  const saveNow = async (force = false) => {
    const state = buildState();
    if (!state) return;
    if (
      !force &&
      lastSaved &&
      lastSaved.trackId === state.track.id &&
      Math.abs(state.positionSec - lastSaved.position) < SESSION_MIN_DELTA_SEC
    ) {
      return;
    }
    lastSaved = { trackId: state.track.id, position: state.positionSec };
    await save(state).catch(() => {});
  };

  const timer = setInterval(() => {
    if (engine.getActiveTrack()) void saveNow();
  }, SESSION_SAVE_INTERVAL_MS);

  const unsubs = [engine.on('pause', () => void saveNow(true)), engine.on('seek', () => void saveNow(true))];

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') void saveNow(true);
  };
  const onPagehide = () => void saveNow(true);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPagehide);

  return {
    saveNow,
    dispose() {
      clearInterval(timer);
      for (const u of unsubs) u();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPagehide);
    },
  };
}

export interface RestoreDeps {
  engine: WebPlayerEngine;
  getSession(): Promise<PlaybackSessionState | null>;
  hasOfflineTrack(id: string): Promise<boolean>;
  getPreferences(): Promise<{ volume?: number; muted?: boolean; repeatMode?: RepeatMode }>;
  /** true quando há deep link ?v= (pula a restauração). */
  hasDeepLink(): boolean;
}

export async function restoreSession(deps: RestoreDeps): Promise<'offline' | 'restored' | 'none' | 'skipped'> {
  const prefs = await deps.getPreferences().catch(() => ({}));
  deps.engine.hydratePreferences(prefs);
  if (deps.hasDeepLink()) return 'skipped';
  const session = await deps.getSession().catch(() => null);
  if (!session?.track?.id) return 'none';
  if (await deps.hasOfflineTrack(session.track.id).catch(() => false)) {
    // Faixa offline: carrega no html5 em `paused` na positionSec, SEM play()
    await deps.engine.playTrack(session.track, { startAt: session.positionSec, autoplay: false });
    return 'offline';
  }
  deps.engine.setRestoredSession(session);
  return 'restored';
}

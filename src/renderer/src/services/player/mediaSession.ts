/**
 * navigator.mediaSession (§5.12): metadata, playbackState, positionState e handlers.
 */
import type { WebPlayerEngine } from './webPlayerEngine';
import type { PlayerOrchestrator } from './orchestrator';
import type { QueueTrack } from './types';

export const POSITION_STATE_INTERVAL_MS = 5000;

export interface MediaSessionDeps {
  engine: WebPlayerEngine;
  orchestrator: PlayerOrchestrator;
  /** Artwork offline (blob:) — opcional. */
  resolveArtwork?: (track: QueueTrack) => Promise<{ src: string; release?: () => void } | null>;
}

function hasMediaSession(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator && Boolean(navigator.mediaSession);
}

export function installMediaSession({ engine, orchestrator, resolveArtwork }: MediaSessionDeps): () => void {
  if (!hasMediaSession()) return () => {};
  const ms = navigator.mediaSession;
  let currentUid: string | null = null;
  let releaseArtwork: (() => void) | undefined;
  let interval: ReturnType<typeof setInterval> | null = null;

  const setPosition = () => {
    try {
      const { position, duration } = engine.getProgress();
      if (typeof ms.setPositionState === 'function' && duration > 0) {
        ms.setPositionState({ duration, position: Math.min(Math.max(0, position), duration), playbackRate: 1 });
      }
    } catch {
      // alguns browsers lançam se position > duration
    }
  };

  const setMetadata = async (track: QueueTrack) => {
    if (typeof MediaMetadata === 'undefined') return;
    releaseArtwork?.();
    releaseArtwork = undefined;
    let artworkSrc = track.thumbnailUrl;
    if (resolveArtwork) {
      const local = await resolveArtwork(track).catch(() => null);
      if (local) {
        artworkSrc = local.src;
        releaseArtwork = local.release;
      }
    }
    if (engine.getActiveTrack()?.uid !== track.uid) return;
    try {
      ms.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album ?? '',
        artwork: artworkSrc ? [{ src: artworkSrc, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    } catch {
      // ignore
    }
  };

  const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
    ['play', () => void engine.play()],
    ['pause', () => engine.pause('user')],
    ['previoustrack', () => void orchestrator.skipPrevious()],
    ['nexttrack', () => void orchestrator.skipNext()],
    ['seekbackward', (d) => void engine.seekRelative(-(d.seekOffset ?? 15))],
    ['seekforward', (d) => void engine.seekRelative(d.seekOffset ?? 15)],
    [
      'seekto',
      (d) => {
        if (typeof d.seekTime === 'number') void engine.seekTo(d.seekTime);
      },
    ],
    [
      'stop',
      () => {
        engine.pause('user');
        void engine.seekTo(0);
      },
    ],
  ];
  for (const [action, handler] of handlers) {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // ação não suportada
    }
  }

  const unsubs = [
    engine.subscribe((snap) => {
      const track = snap.activeIndex >= 0 ? snap.queue[snap.activeIndex] : undefined;
      if (track && track.uid !== currentUid) {
        currentUid = track.uid;
        void setMetadata(track);
      } else if (!track && currentUid) {
        currentUid = null;
        ms.metadata = null;
      }
      const state: MediaSessionPlaybackState =
        snap.status === 'playing' || snap.status === 'buffering'
          ? 'playing'
          : track || snap.restoredSession
            ? 'paused'
            : 'none';
      if (ms.playbackState !== state) ms.playbackState = state;
      if (snap.status === 'ready') setPosition();
    }),
    engine.on('seek', setPosition),
  ];
  interval = setInterval(setPosition, POSITION_STATE_INTERVAL_MS);

  return () => {
    for (const u of unsubs) u();
    if (interval) clearInterval(interval);
    releaseArtwork?.();
    for (const [action] of handlers) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        // ignore
      }
    }
  };
}

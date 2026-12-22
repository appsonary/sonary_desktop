/**
 * playerStore (Zustand) = projeção de PlayerSnapshot. Componentes leem com seletores;
 * NENHUM componente chama adapter diretamente. Posição publicada a 4 Hz pelo motor.
 */
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { PlayerSnapshot, QueueTrack } from '@/services/player/types';

export const EMPTY_PLAYER_SNAPSHOT: PlayerSnapshot = {
  queue: [],
  activeIndex: -1,
  originalQueue: [],
  isShuffleActive: false,
  repeatMode: 'off',
  status: 'idle',
  position: 0,
  duration: 0,
  buffered: 0,
  volume: 1,
  muted: false,
  source: null,
  needsUserGesture: false,
  restoredSession: null,
  context: { type: 'search', tracks: [] },
  queueGeneration: 0,
  isLoadingAudio: false,
  isLoadingRadio: false,
  error: null,
};

export const usePlayerStore = create<PlayerSnapshot>()(subscribeWithSelector(() => EMPTY_PLAYER_SNAPSHOT));

export function setPlayerSnapshot(snapshot: PlayerSnapshot): void {
  usePlayerStore.setState(snapshot, true);
}

/** Faixa exibida: ativa ou a da sessão restaurada. */
export function selectDisplayTrack(s: PlayerSnapshot): (Pick<QueueTrack, 'id' | 'title' | 'artist' | 'duration' | 'thumbnailUrl'> & { uid?: string; album?: string }) | null {
  const active = s.activeIndex >= 0 ? s.queue[s.activeIndex] : undefined;
  if (active) return active;
  if (s.restoredSession) return s.restoredSession.track;
  return null;
}

export function selectIsPlaying(s: PlayerSnapshot): boolean {
  return s.status === 'playing' || s.status === 'buffering';
}

export function selectIsBuffering(s: PlayerSnapshot): boolean {
  return s.status === 'resolving' || s.status === 'loading' || s.status === 'buffering' || s.status === 'recovering';
}

export function selectUpcoming(s: PlayerSnapshot): QueueTrack[] {
  return s.activeIndex >= 0 ? s.queue.slice(s.activeIndex + 1) : s.queue;
}

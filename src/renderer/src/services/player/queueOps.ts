/**
 * Operações PURAS de fila (porta exata de sonary_app/services/player.ts).
 * Cada função recebe um estado imutável `{ queue, activeIndex }` e devolve um novo estado.
 * `activeIndex` acompanha o `uid` da faixa ativa. RNG injetável para testes determinísticos.
 */

import type { Rng } from '@/shared/prng';
import type { QueueTrack, QueueTrackInput, RepeatMode } from './types';

export interface QueueState {
  queue: QueueTrack[];
  /** -1 = sem faixa ativa. */
  activeIndex: number;
}

export const EMPTY_QUEUE_STATE: QueueState = { queue: [], activeIndex: -1 };

let uidCounter = 0;
/** Gera uid estável por entrada (não usado durante o render, só no motor). */
export function createQueueUid(): string {
  uidCounter += 1;
  return `q${uidCounter.toString(36)}`;
}

export function toQueueTrack(input: QueueTrackInput | QueueTrack, uidFactory = createQueueUid): QueueTrack {
  return {
    uid: uidFactory(),
    id: input.id,
    title: input.title,
    artist: input.artist,
    duration: input.duration,
    thumbnailUrl: input.thumbnailUrl,
    ...(input.album ? { album: input.album } : {}),
  };
}

export function hasValidActive(state: QueueState): boolean {
  return state.activeIndex >= 0 && state.activeIndex < state.queue.length;
}

export function getActive(state: QueueState): QueueTrack | undefined {
  return hasValidActive(state) ? state.queue[state.activeIndex] : undefined;
}

function reindexByUid(queue: QueueTrack[], uid: string | undefined): number {
  if (!uid) return -1;
  return queue.findIndex((t) => t.uid === uid);
}

/** Fisher–Yates sobre cópia (não muta). */
export function shuffleArray<T>(items: T[], rng: Rng = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** playTrack = reset + add + play: fila = [track], activeIndex = 0. */
export function playTrack(_state: QueueState, track: QueueTrack): QueueState {
  return { queue: [track], activeIndex: 0 };
}

/**
 * Preserva as faixas futuras da fila, removendo duplicatas dela mesma após o ativo.
 * Só reinicia a fila quando não houver nenhuma outra faixa na sequência.
 */
export function playTrackPreservingQueue(
  state: QueueState,
  track: QueueTrack
): { state: QueueState; preservedUpcomingCount: number } {
  if (!hasValidActive(state)) {
    return { state: { queue: [track], activeIndex: 0 }, preservedUpcomingCount: 0 };
  }
  const { queue, activeIndex } = state;
  const duplicateIndices: number[] = [];
  let remainingUpcomingCount = 0;
  for (let i = activeIndex + 1; i < queue.length; i++) {
    if (queue[i].id === track.id) duplicateIndices.push(i);
    else remainingUpcomingCount++;
  }
  if (remainingUpcomingCount === 0) {
    return { state: { queue: [track], activeIndex: 0 }, preservedUpcomingCount: 0 };
  }
  const next = [...queue];
  // Remove em ordem decrescente para manter os índices anteriores intactos
  for (let i = duplicateIndices.length - 1; i >= 0; i--) {
    next.splice(duplicateIndices[i], 1);
  }
  const insertIndex = activeIndex + 1;
  next.splice(insertIndex, 0, track);
  return {
    state: { queue: next, activeIndex: insertIndex },
    preservedUpcomingCount: remainingUpcomingCount,
  };
}

/** Ignora lista vazia; activeIndex = (i > 0 && i < len) ? i : 0. */
export function playTrackList(state: QueueState, tracks: QueueTrack[], initialIndex = 0): QueueState {
  if (!tracks || tracks.length === 0) return state;
  const idx = initialIndex > 0 && initialIndex < tracks.length ? initialIndex : 0;
  return { queue: [...tracks], activeIndex: idx };
}

/** Append sem interromper. */
export function addTracksToQueue(state: QueueState, tracks: QueueTrack[]): QueueState {
  if (!tracks || tracks.length === 0) return state;
  const queue = [...state.queue, ...tracks];
  return { queue, activeIndex: state.activeIndex };
}

export function addTrackToEndOfQueue(state: QueueState, track: QueueTrack): QueueState {
  return addTracksToQueue(state, [track]);
}

/** Sem ativo ou fila vazia: append. Senão: insere em active+1 (sem deduplicar, paridade). */
export function playNextTrack(state: QueueState, track: QueueTrack): QueueState {
  if (state.activeIndex < 0 || state.queue.length === 0) {
    return addTrackToEndOfQueue(state, track);
  }
  const queue = [...state.queue];
  queue.splice(state.activeIndex + 1, 0, track);
  return { queue, activeIndex: state.activeIndex };
}

/** false se índice inválido ou se i === activeIndex. Se i < activeIndex: activeIndex--. */
export function removeTrackFromQueue(state: QueueState, index: number): { state: QueueState; removed: boolean } {
  if (index < 0 || index >= state.queue.length) return { state, removed: false };
  if (state.activeIndex >= 0 && index === state.activeIndex) return { state, removed: false };
  const queue = [...state.queue];
  queue.splice(index, 1);
  const activeIndex = index < state.activeIndex ? state.activeIndex - 1 : state.activeIndex;
  return { state: { queue, activeIndex }, removed: true };
}

/** false se inválido ou from === to. splice + activeIndex recalculado pelo uid. */
export function moveTrackInQueue(
  state: QueueState,
  fromIndex: number,
  toIndex: number
): { state: QueueState; moved: boolean } {
  const len = state.queue.length;
  if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len || fromIndex === toIndex) {
    return { state, moved: false };
  }
  const activeUid = getActive(state)?.uid;
  const queue = [...state.queue];
  const [item] = queue.splice(fromIndex, 1);
  queue.splice(toIndex, 0, item);
  const activeIndex = activeUid ? reindexByUid(queue, activeUid) : state.activeIndex;
  return { state: { queue, activeIndex }, moved: true };
}

/** queue = queue.slice(0, active+1).concat(tracks). Nunca toca no adapter ativo. */
export function replaceUpcomingQueue(state: QueueState, tracks: QueueTrack[]): QueueState {
  const head = state.activeIndex >= 0 ? state.queue.slice(0, state.activeIndex + 1) : [];
  return { queue: [...head, ...(tracks || [])], activeIndex: state.activeIndex >= 0 ? state.activeIndex : -1 };
}

/**
 * Shuffle não-destrutivo: mantém o histórico até a faixa ativa e embaralha só as próximas.
 * Retorna o novo estado e o snapshot imutável (originalQueue) para un-shuffle.
 */
export function enableShuffle(
  state: QueueState,
  rng: Rng = Math.random
): { state: QueueState; originalQueue: QueueTrack[] } {
  const originalTracks = [...state.queue];
  if (originalTracks.length <= 1) {
    return { state, originalQueue: originalTracks };
  }
  const current = getActive(state);
  const currentId = current?.id;
  const nativeIdx = state.activeIndex;
  const resolvedIdx =
    nativeIdx >= 0 && nativeIdx < originalTracks.length && originalTracks[nativeIdx]?.id === currentId
      ? nativeIdx
      : originalTracks.findIndex((t) => t.id === currentId);

  const prefix = resolvedIdx >= 0 ? originalTracks.slice(0, resolvedIdx + 1) : [originalTracks[0]];
  const upcomingSource = resolvedIdx >= 0 ? originalTracks.slice(resolvedIdx + 1) : originalTracks.slice(1);
  const remaining = shuffleArray(upcomingSource, rng);
  const queue = [...prefix, ...remaining];
  const activeIndex = current ? reindexByUid(queue, current.uid) : resolvedIdx >= 0 ? resolvedIdx : 0;
  return { state: { queue, activeIndex }, originalQueue: originalTracks };
}

/**
 * Un-shuffle verdadeiro a partir do snapshot imutável, sem reiniciar nem duplicar faixas
 * já reproduzidas até a faixa ativa.
 */
export function disableShuffle(state: QueueState, originalTracks: QueueTrack[]): QueueState {
  // Com ≤ 1 faixa o shuffle não alterou a ordem: o estado atual já é a verdade.
  if (!originalTracks || originalTracks.length <= 1) return state;
  const { queue } = state;
  const nativeIdx = state.activeIndex;
  const hasValidNativeIdx = nativeIdx >= 0 && nativeIdx < queue.length;
  const currentTrackId = hasValidNativeIdx ? queue[nativeIdx].id : undefined;
  const currentOriginalIdx = originalTracks.findIndex((t) => t.id === currentTrackId);

  let remainingOriginal: QueueTrack[];
  if (hasValidNativeIdx && queue[nativeIdx]?.id === currentTrackId) {
    if (
      currentOriginalIdx === nativeIdx &&
      queue.slice(0, nativeIdx + 1).every((t, idx) => originalTracks[idx]?.id === t.id)
    ) {
      remainingOriginal = originalTracks.slice(currentOriginalIdx + 1);
    } else {
      // Usuário avançou de faixa enquanto o Shuffle estava ativo: restaura apenas o que ainda não está antes/na ativa
      const prefixCounts = new Map<string, number>();
      for (let i = 0; i <= nativeIdx; i++) {
        const id = queue[i]?.id;
        if (id) prefixCounts.set(id, (prefixCounts.get(id) || 0) + 1);
      }
      remainingOriginal = [];
      for (const track of originalTracks) {
        const used = prefixCounts.get(track.id) || 0;
        if (used > 0) prefixCounts.set(track.id, used - 1);
        else remainingOriginal.push(track);
      }
    }
  } else {
    const startIdx = currentOriginalIdx >= 0 ? currentOriginalIdx : 0;
    remainingOriginal = originalTracks.slice(startIdx + 1);
  }

  if (!hasValidNativeIdx) {
    return { queue: [...originalTracks], activeIndex: originalTracks.length > 0 ? 0 : -1 };
  }
  return { queue: [...queue.slice(0, nativeIdx + 1), ...remainingOriginal], activeIndex: nativeIdx };
}

/**
 * skipToNext: active < len-1 avança. Fim com repeat 'queue' faz wrap para 0.
 * Retorna null quando não há para onde avançar (orchestrator tenta o contexto).
 */
export function nextIndex(state: QueueState, repeatMode: RepeatMode): number | null {
  if (state.queue.length === 0) return null;
  if (state.activeIndex < state.queue.length - 1) return state.activeIndex + 1;
  if (repeatMode === 'queue') return 0;
  return null;
}

export type PreviousAction =
  | { kind: 'skip'; index: number }
  | { kind: 'restart'; handled: true }
  | { kind: 'restart'; handled: false }
  | { kind: 'none' };

/**
 * skipToPrevious(force): force → volta 1 se active > 0, senão none.
 * Não forçado: position > 3 → restart (regra dos 3 s); active > 0 → anterior; senão restart não tratado.
 */
export function previousAction(state: QueueState, position: number, force = false): PreviousAction {
  if (force) {
    return state.activeIndex > 0 ? { kind: 'skip', index: state.activeIndex - 1 } : { kind: 'none' };
  }
  if (position > 3) return { kind: 'restart', handled: true };
  if (state.activeIndex > 0) return { kind: 'skip', index: state.activeIndex - 1 };
  return { kind: 'restart', handled: false };
}

export function skipToIndex(state: QueueState, index: number): QueueState {
  if (index < 0 || index >= state.queue.length) return state;
  return { queue: state.queue, activeIndex: index };
}

export function seekRelativeTarget(position: number, duration: number, delta: number): number {
  const max = duration > 0 ? duration : Math.max(0, position + delta);
  return Math.max(0, Math.min(max, position + delta));
}

export function clampVolume(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(0, Math.min(1, level));
}

export function cycleRepeatMode(mode: RepeatMode): RepeatMode {
  return mode === 'off' ? 'queue' : mode === 'queue' ? 'track' : 'off';
}

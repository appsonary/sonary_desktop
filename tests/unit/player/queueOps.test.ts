import { describe, expect, it } from 'vitest';
import * as ops from '@/services/player/queueOps';
import type { QueueState } from '@/services/player/queueOps';
import { mulberry32 } from '@/shared/prng';

const mk = (id: string) => ops.toQueueTrack({ id, title: `T${id}`, artist: `A${id}`, duration: 200, thumbnailUrl: '' });
const list = (...ids: string[]) => ids.map(mk);
const ids = (s: QueueState) => s.queue.map((t) => t.id);
const EMPTY = ops.EMPTY_QUEUE_STATE;

describe('queueOps (porta de services_player.test.js)', () => {
  it('playTrack reseta a fila', () => {
    const s = ops.playTrack(ops.playTrackList(EMPTY, list('1', '2')), mk('x'));
    expect(ids(s)).toEqual(['x']);
    expect(s.activeIndex).toBe(0);
  });

  it('playTrackList ignora vazio e normaliza índice inicial', () => {
    expect(ops.playTrackList(EMPTY, [])).toBe(EMPTY);
    expect(ops.playTrackList(EMPTY, list('1', '2', '3'), 2).activeIndex).toBe(2);
    expect(ops.playTrackList(EMPTY, list('1', '2', '3'), 9).activeIndex).toBe(0);
    expect(ops.playTrackList(EMPTY, list('1', '2', '3'), -1).activeIndex).toBe(0);
  });

  it('addTracksToQueue não interrompe a ativa', () => {
    const s = ops.addTracksToQueue(ops.playTrackList(EMPTY, list('1'), 0), list('2', '3'));
    expect(ids(s)).toEqual(['1', '2', '3']);
    expect(s.activeIndex).toBe(0);
  });

  it('playNextTrack insere após a ativa ou faz append', () => {
    expect(ids(ops.playNextTrack(EMPTY, mk('n')))).toEqual(['n']);
    const s = ops.playNextTrack(ops.playTrackList(EMPTY, list('1', '2', '3'), 0), mk('n'));
    expect(ids(s)).toEqual(['1', 'n', '2', '3']);
  });

  it('removeTrackFromQueue rejeita ativa e inválido', () => {
    const base = ops.playTrackList(EMPTY, list('1', '2', '3'), 1);
    expect(ops.removeTrackFromQueue(base, 1).removed).toBe(false);
    expect(ops.removeTrackFromQueue(base, 99).removed).toBe(false);
    const r = ops.removeTrackFromQueue(base, 2);
    expect(r.removed).toBe(true);
    expect(ids(r.state)).toEqual(['1', '2']);
    const before = ops.removeTrackFromQueue(base, 0);
    expect(before.state.activeIndex).toBe(0);
    expect(before.state.queue[before.state.activeIndex].id).toBe('2');
  });

  it('moveTrackInQueue reordena e acompanha o uid ativo', () => {
    const base = ops.playTrackList(EMPTY, list('1', '2', '3'), 0);
    expect(ops.moveTrackInQueue(base, 0, 0).moved).toBe(false);
    expect(ops.moveTrackInQueue(base, -1, 2).moved).toBe(false);
    expect(ops.moveTrackInQueue(base, 0, 10).moved).toBe(false);
    const m = ops.moveTrackInQueue(base, 0, 2);
    expect(ids(m.state)).toEqual(['2', '3', '1']);
    expect(m.state.activeIndex).toBe(2);

    const b2 = ops.playTrackList(EMPTY, list('0', '1', '2', '3'), 0);
    const up = ops.moveTrackInQueue(b2, 3, 1).state;
    expect(ids(up)).toEqual(['0', '3', '1', '2']);
    expect(up.activeIndex).toBe(0);
    const down = ops.moveTrackInQueue(up, 1, 3).state;
    expect(ids(down)).toEqual(['0', '1', '2', '3']);
  });

  it('playTrackPreservingQueue preserva as próximas e reseta quando não sobra nenhuma', () => {
    const fresh = ops.playTrackPreservingQueue(EMPTY, mk('a'));
    expect(fresh.preservedUpcomingCount).toBe(0);
    expect(ids(fresh.state)).toEqual(['a']);

    let s = ops.addTracksToQueue(fresh.state, list('u1', 'u2'));
    const switched = ops.playTrackPreservingQueue(s, mk('b'));
    expect(switched.preservedUpcomingCount).toBe(2);
    expect(ids(switched.state)).toEqual(['a', 'b', 'u1', 'u2']);
    expect(switched.state.activeIndex).toBe(1);

    const pickedU2 = ops.playTrackPreservingQueue(switched.state, mk('u2'));
    expect(pickedU2.preservedUpcomingCount).toBe(1);
    s = pickedU2.state;
    expect(s.queue.slice(s.activeIndex).map((t) => t.id)).toEqual(['u2', 'u1']);

    const pickedLast = ops.playTrackPreservingQueue(s, mk('u1'));
    expect(pickedLast.preservedUpcomingCount).toBe(0);
    expect(ids(pickedLast.state)).toEqual(['u1']);
  });

  it('replaceUpcomingQueue mantém a ativa e troca o resto', () => {
    const s = ops.replaceUpcomingQueue(ops.playTrackList(EMPTY, list('c', 'x', 'y'), 0), list('r1', 'r2'));
    expect(ids(s)).toEqual(['c', 'r1', 'r2']);
    expect(s.activeIndex).toBe(0);
  });

  it('enableShuffle/disableShuffle preservam a ordem original', () => {
    const base = ops.playTrackList(EMPTY, list('1', '2', '3', '4'), 0);
    const { state: shuffled, originalQueue } = ops.enableShuffle(base, mulberry32(1));
    expect(shuffled.queue[0].id).toBe('1');
    expect(shuffled.queue).toHaveLength(4);
    expect(ids(ops.disableShuffle(shuffled, originalQueue))).toEqual(['1', '2', '3', '4']);
  });

  it('shuffle no meio da fila não ressuscita histórico; un-shuffle após avançar', () => {
    let s = ops.playTrackList(EMPTY, list('1', '2', '3', '4', '5'), 2);
    const en = ops.enableShuffle(s, mulberry32(3));
    expect(ids(en.state).slice(0, 3)).toEqual(['1', '2', '3']);
    expect(ids(en.state).slice(3).sort()).toEqual(['4', '5']);
    expect(ids(ops.disableShuffle(en.state, en.originalQueue))).toEqual(['1', '2', '3', '4', '5']);

    s = ops.skipToIndex(en.state, 3);
    const active = s.queue[3];
    const restored = ops.disableShuffle(s, en.originalQueue);
    expect(restored.queue).toHaveLength(5);
    expect(restored.queue[3].id).toBe(active.id);
    expect(restored.queue[4].id).toBe(active.id === '4' ? '5' : '4');
  });

  it('propriedade (200 seeds): un-shuffle restaura a ordem original exata', () => {
    const original = list(...Array.from({ length: 12 }, (_, i) => String(i)));
    for (let seed = 1; seed <= 200; seed++) {
      const rng = mulberry32(seed);
      const start = Math.floor(rng() * original.length);
      const base = ops.playTrackList(EMPTY, original, start);
      const en = ops.enableShuffle(base, rng);
      // Sem avançar: ordem exata do original
      expect(ids(ops.disableShuffle(en.state, en.originalQueue))).toEqual(ids(base));
      // Após N avanços: prefixo tocado intacto + restante na ordem original, sem duplicatas
      const advances = Math.floor(rng() * (original.length - start));
      const advanced = ops.skipToIndex(en.state, start + advances);
      const restored = ops.disableShuffle(advanced, en.originalQueue);
      const prefix = ids(advanced).slice(0, advanced.activeIndex + 1);
      expect(ids(restored).slice(0, prefix.length)).toEqual(prefix);
      const prefixSet = new Set(prefix);
      expect(ids(restored).slice(prefix.length)).toEqual(ids(base).filter((id) => !prefixSet.has(id)));
      expect(new Set(ids(restored)).size).toBe(original.length);
      expect(restored.activeIndex).toBe(advanced.activeIndex);
    }
  });

  it('nextIndex/previousAction: wrap em queue e regra dos 3 s', () => {
    const s = ops.playTrackList(EMPTY, list('1', '2'), 1);
    expect(ops.nextIndex(s, 'off')).toBeNull();
    expect(ops.nextIndex(s, 'queue')).toBe(0);
    expect(ops.nextIndex(ops.skipToIndex(s, 0), 'off')).toBe(1);
    expect(ops.previousAction(s, 5)).toEqual({ kind: 'restart', handled: true });
    expect(ops.previousAction(s, 2)).toEqual({ kind: 'skip', index: 0 });
    expect(ops.previousAction(ops.skipToIndex(s, 0), 2)).toEqual({ kind: 'restart', handled: false });
    expect(ops.previousAction(s, 10, true)).toEqual({ kind: 'skip', index: 0 });
    expect(ops.previousAction(ops.skipToIndex(s, 0), 10, true)).toEqual({ kind: 'none' });
  });

  it('seekRelative, volume e repeat', () => {
    expect(ops.seekRelativeTarget(10, 100, -15)).toBe(0);
    expect(ops.seekRelativeTarget(95, 100, 15)).toBe(100);
    expect(ops.clampVolume(1.5)).toBe(1);
    expect(ops.clampVolume(-1)).toBe(0);
    expect(ops.cycleRepeatMode('off')).toBe('queue');
    expect(ops.cycleRepeatMode('queue')).toBe('track');
    expect(ops.cycleRepeatMode('track')).toBe('off');
  });
});

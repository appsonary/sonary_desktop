/**
 * EC-1 — Autoplay Policy. No primeiro pointerdown/keydown ({ once, capture }), "prime" SÍNCRONO dos
 * elementos <audio> ociosos: src='/silence.mp3'; play().then(pause). Marca os elementos como ativados
 * pelo usuário (requisito do WebKit para play() posterior fora do gesto).
 * Quando o motor fica `blocked`, o próximo gesto (one-shot) chama engine.play().
 */
import type { WebPlayerEngine } from './webPlayerEngine';

export const SILENCE_SRC = '/silence.mp3';

export function primeAudioElement(el: HTMLAudioElement): void {
  if (el.getAttribute('src')) return; // nunca sobrescreve uma faixa carregada
  try {
    el.src = SILENCE_SRC;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(
        () => {
          el.pause();
          if (el.getAttribute('src') === SILENCE_SRC) el.removeAttribute('src');
        },
        () => {
          if (el.getAttribute('src') === SILENCE_SRC) el.removeAttribute('src');
        }
      );
    }
  } catch {
    // ignore
  }
}

export interface AutoplayUnlockDeps {
  engine: WebPlayerEngine;
  elements: () => HTMLAudioElement[];
  target?: Window;
}

export function installAutoplayUnlock({ engine, elements, target }: AutoplayUnlockDeps): () => void {
  const win = target ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win) return () => {};
  let primed = false;
  let resumeArmed = false;

  const prime = () => {
    if (primed) return;
    primed = true;
    for (const el of elements()) primeAudioElement(el);
  };
  win.addEventListener('pointerdown', prime, { once: true, capture: true });
  win.addEventListener('keydown', prime, { once: true, capture: true });

  const resumeOnGesture = (ev: Event) => {
    resumeArmed = false;
    win.removeEventListener('pointerdown', resumeOnGesture, true);
    win.removeEventListener('keydown', resumeOnGesture, true);
    // Se o gesto foi no próprio botão de Play, ele mesmo chama play(): evita duplo toggle.
    const el = ev.target as HTMLElement | null;
    if (el?.closest?.('[data-player-control]')) return;
    if (engine.getSnapshot().status === 'blocked') void engine.play();
  };

  const offBlocked = engine.on('blocked', () => {
    if (resumeArmed) return;
    resumeArmed = true;
    win.addEventListener('pointerdown', resumeOnGesture, { once: true, capture: true });
    win.addEventListener('keydown', resumeOnGesture, { once: true, capture: true });
  });

  return () => {
    offBlocked();
    win.removeEventListener('pointerdown', prime, true);
    win.removeEventListener('keydown', prime, true);
    win.removeEventListener('pointerdown', resumeOnGesture, true);
    win.removeEventListener('keydown', resumeOnGesture, true);
  };
}

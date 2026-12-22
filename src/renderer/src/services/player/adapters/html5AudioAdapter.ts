/**
 * Html5AudioAdapter (§5.5): dois <audio preload="auto" playsinline> (primary/standby) para preload
 * da próxima faixa (gapless aproximado, EC-3.5). Elementos SEM atributo crossorigin (toca mídia
 * cross-origin sem CORS).
 */
import {
  AutoplayBlockedError,
  LOAD_TIMEOUT_CODE,
  MediaLoadError,
  type AdapterListener,
  type AdapterProgress,
  type PlaybackAdapter,
} from './types';

export const HTML5_LOAD_TIMEOUT_MS = 15_000;
export const STALL_TIMEOUT_MS = 10_000;

export interface Html5AudioAdapter extends PlaybackAdapter {
  readonly kind: 'html5';
  /** Carrega no standby sem tocar. */
  preloadNext(url: string): void;
  /** URL atualmente pré-carregada no standby. */
  preloadedUrl(): string | null;
  clearPreload(): void;
  /** Elementos (para o prime de autoplay EC-1). */
  elements(): [HTMLAudioElement, HTMLAudioElement];
  currentSrc(): string | null;
}

function bufferedEnd(el: HTMLMediaElement): number {
  try {
    const b = el.buffered;
    return b && b.length > 0 ? b.end(b.length - 1) : 0;
  } catch {
    return 0;
  }
}

export function createHtml5AudioAdapter(a: HTMLAudioElement, b: HTMLAudioElement): Html5AudioAdapter {
  let primary = a;
  let standby = b;
  let token = -1;
  let loading = false;
  let standbyUrl: string | null = null;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<AdapterListener>();

  for (const el of [a, b]) {
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.removeAttribute('crossorigin');
  }

  const emit: AdapterListener = (t, ev) => {
    for (const l of listeners) l(t, ev);
  };

  const clearStall = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = null;
  };
  const armStall = () => {
    clearStall();
    const t = token;
    stallTimer = setTimeout(() => {
      if (t === token && !primary.paused) emit(t, { type: 'stalled' });
    }, STALL_TIMEOUT_MS);
  };

  const bind = (el: HTMLAudioElement) => {
    const isActive = () => el === primary && token >= 0 && !loading;
    el.addEventListener('timeupdate', () => {
      if (!isActive()) return;
      clearStall();
      emit(token, { type: 'time', position: el.currentTime || 0 });
    });
    el.addEventListener('durationchange', () => {
      if (el === primary && token >= 0 && Number.isFinite(el.duration)) emit(token, { type: 'duration', duration: el.duration });
    });
    el.addEventListener('progress', () => {
      if (isActive()) emit(token, { type: 'buffered', buffered: bufferedEnd(el) });
    });
    el.addEventListener('waiting', () => {
      if (!isActive()) return;
      armStall();
      emit(token, { type: 'waiting' });
    });
    el.addEventListener('playing', () => {
      if (!isActive()) return;
      clearStall();
      emit(token, { type: 'playing' });
    });
    el.addEventListener('pause', () => {
      if (isActive() && !el.ended) emit(token, { type: 'pause' });
    });
    el.addEventListener('ended', () => {
      if (!isActive()) return;
      clearStall();
      emit(token, { type: 'ended' });
    });
    el.addEventListener('stalled', () => {
      if (isActive() && !el.paused) armStall();
    });
    el.addEventListener('error', () => {
      if (el === standby) {
        standbyUrl = null;
        return;
      }
      if (!isActive()) return;
      clearStall();
      emit(token, { type: 'error', code: el.error?.code ?? 0, message: el.error?.message });
    });
  };
  bind(a);
  bind(b);

  function waitReady(el: HTMLAudioElement, startAt: number, myToken: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        el.removeEventListener('loadedmetadata', onMeta);
        el.removeEventListener('canplay', onCanPlay);
        el.removeEventListener('error', onError);
        clearTimeout(timer);
      };
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn();
      };
      const onMeta = () => {
        if (startAt > 0) {
          try {
            el.currentTime = startAt;
          } catch {
            // alguns navegadores só aceitam após canplay
          }
        }
      };
      const onCanPlay = () => finish(resolve);
      const onError = () => finish(() => reject(new MediaLoadError(el.error?.code ?? 0, el.error?.message)));
      const timer = setTimeout(() => finish(() => reject(new MediaLoadError(LOAD_TIMEOUT_CODE, 'Tempo limite ao carregar a mídia'))), HTML5_LOAD_TIMEOUT_MS);
      el.addEventListener('loadedmetadata', onMeta);
      el.addEventListener('canplay', onCanPlay);
      el.addEventListener('error', onError);
      // já pronto (ex.: standby pré-carregado)
      if (el.readyState >= 3 && myToken === token) {
        onMeta();
        finish(resolve);
      }
    });
  }

  const adapter: Html5AudioAdapter = {
    kind: 'html5',
    async load(url, startAt, myToken) {
      token = myToken;
      loading = true;
      clearStall();
      try {
        if (standbyUrl === url && standby.readyState >= 2) {
          // promoteStandby: troca de papéis (gapless aproximado)
          const old = primary;
          primary = standby;
          standby = old;
          standbyUrl = null;
          old.pause();
          old.removeAttribute('src');
          try {
            old.load();
          } catch {
            // ignore
          }
          if (startAt > 0) primary.currentTime = startAt;
          return;
        }
        primary.src = url;
        try {
          primary.load();
        } catch {
          // jsdom / navegadores antigos
        }
        await waitReady(primary, startAt, myToken);
      } finally {
        if (myToken === token) loading = false;
      }
      if (myToken === token && Number.isFinite(primary.duration) && primary.duration > 0) {
        emit(token, { type: 'duration', duration: primary.duration });
      }
    },
    async play() {
      try {
        await primary.play();
      } catch (err) {
        const name = (err as DOMException)?.name;
        if (name === 'NotAllowedError') throw new AutoplayBlockedError();
        if (name === 'AbortError') return; // play interrompido por um novo load
        throw err;
      }
    },
    pause() {
      clearStall();
      primary.pause();
    },
    seek(seconds) {
      try {
        const el = primary as HTMLMediaElement & { fastSeek?: (t: number) => void };
        el.currentTime = Math.max(0, seconds);
      } catch {
        // mídia não buscável ainda
      }
    },
    async unload() {
      clearStall();
      token = -1;
      for (const el of [primary]) {
        el.pause();
        el.removeAttribute('src');
        try {
          el.load(); // libera o decoder
        } catch {
          // ignore
        }
      }
    },
    setVolume(volume, muted) {
      for (const el of [a, b]) {
        el.volume = volume;
        el.muted = muted;
      }
    },
    getProgress(): AdapterProgress {
      const d = primary.duration;
      return {
        position: primary.currentTime || 0,
        duration: Number.isFinite(d) ? d : 0,
        buffered: bufferedEnd(primary),
      };
    },
    isAudible() {
      return token >= 0 && !primary.paused && !primary.muted && primary.volume > 0 && Boolean(primary.getAttribute('src'));
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    preloadNext(url) {
      if (standbyUrl === url) return;
      standbyUrl = url;
      standby.preload = 'auto';
      standby.src = url;
      try {
        standby.load();
      } catch {
        // ignore
      }
    },
    preloadedUrl: () => standbyUrl,
    clearPreload() {
      if (!standbyUrl) return;
      standbyUrl = null;
      standby.removeAttribute('src');
      try {
        standby.load();
      } catch {
        // ignore
      }
    },
    elements: () => [a, b],
    currentSrc: () => primary.getAttribute('src'),
  };
  return adapter;
}

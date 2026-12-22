/** Contrato dos adapters de mídia. Os adapters NÃO conhecem a fila (EC-3.4). */

export type AdapterEvent =
  | { type: 'time'; position: number }
  | { type: 'duration'; duration: number }
  | { type: 'buffered'; buffered: number }
  | { type: 'waiting' }
  | { type: 'playing' }
  | { type: 'pause' }
  | { type: 'ended' }
  | { type: 'error'; code: number; message?: string }
  | { type: 'stalled' };

/** `token` = loadToken da carga que gerou o evento (eventos obsoletos são descartados pelo motor). */
export type AdapterListener = (token: number, event: AdapterEvent) => void;

export class AutoplayBlockedError extends Error {
  constructor(message = 'Reprodução automática bloqueada pelo navegador') {
    super(message);
    this.name = 'AutoplayBlockedError';
  }
}

export class MediaLoadError extends Error {
  constructor(
    public readonly code: number,
    message?: string
  ) {
    super(message ?? `Falha ao carregar mídia (código ${code})`);
    this.name = 'MediaLoadError';
  }
}

export interface AdapterProgress {
  position: number;
  duration: number;
  buffered: number;
}

export interface PlaybackAdapter {
  readonly kind: 'html5';
  /** Resolve quando a mídia está pronta (canplay). */
  load(src: string, startAt: number, token: number, opts?: { autoplay?: boolean }): Promise<void>;
  /** Lança AutoplayBlockedError quando o navegador recusa. */
  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  unload(): Promise<void>;
  setVolume(volume: number, muted: boolean): void;
  getProgress(): AdapterProgress;
  /** true quando este adapter está emitindo som (asserção de exclusão mútua). */
  isAudible(): boolean;
  onEvent(listener: AdapterListener): () => void;
}

export const MEDIA_ERR_ABORTED = 1;
export const MEDIA_ERR_NETWORK = 2;
export const MEDIA_ERR_DECODE = 3;
export const MEDIA_ERR_SRC_NOT_SUPPORTED = 4;
export const LOAD_TIMEOUT_CODE = 408;

/** navigator.mediaSession + MediaMetadata fakes: captura handlers, positionState e playbackState. */
export function installMediaSessionMock() {
  const handlers = new Map<string, ((d: any) => void) | null>();
  const positions: Array<{ duration: number; position: number; playbackRate?: number }> = [];
  const session = {
    metadata: null as any,
    playbackState: 'none' as MediaSessionPlaybackState,
    setActionHandler(action: string, handler: ((d: any) => void) | null) {
      handlers.set(action, handler);
    },
    setPositionState(state: { duration: number; position: number; playbackRate?: number }) {
      if (state.position > state.duration) throw new TypeError('position > duration');
      positions.push(state);
    },
  };
  Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true });
  (globalThis as any).MediaMetadata = class {
    constructor(public init: Record<string, unknown>) {
      Object.assign(this, init);
    }
  };
  return { session, handlers, positions };
}

/** BroadcastChannel em memória (simula várias abas no mesmo processo). */
export class FakeBroadcastChannel extends EventTarget {
  static channels = new Map<string, Set<FakeBroadcastChannel>>();
  closed = false;
  constructor(public name: string) {
    super();
    let set = FakeBroadcastChannel.channels.get(name);
    if (!set) {
      set = new Set();
      FakeBroadcastChannel.channels.set(name, set);
    }
    set.add(this);
  }
  postMessage(data: unknown) {
    for (const other of FakeBroadcastChannel.channels.get(this.name) ?? []) {
      if (other !== this && !other.closed) {
        const ev = new MessageEvent('message', { data: structuredClone(data) });
        queueMicrotask(() => other.dispatchEvent(ev));
      }
    }
  }
  close() {
    this.closed = true;
    FakeBroadcastChannel.channels.get(this.name)?.delete(this);
  }
  static reset() {
    FakeBroadcastChannel.channels.clear();
  }
}

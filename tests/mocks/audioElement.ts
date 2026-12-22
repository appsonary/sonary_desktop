/**
 * HTMLMediaElement fake (§10.2): play() controlável (resolve / NotAllowedError), eventos
 * loadedmetadata/canplay/timeupdate/waiting/playing/ended/error/stalled, log de transições.
 */

export type PlayMode = 'resolve' | 'notAllowed';

export interface FakeAudioControls {
  playMode: PlayMode;
  /** srcs que falham ao carregar (MediaError.code) */
  failOnLoad: Map<string | RegExp, number>;
  defaultDuration: number;
  autoReady: boolean;
  log: string[];
}

export class FakeAudioElement extends EventTarget {
  static controls: FakeAudioControls = FakeAudioElement.freshControls();
  static instances: FakeAudioElement[] = [];

  static freshControls(): FakeAudioControls {
    return { playMode: 'resolve', failOnLoad: new Map(), defaultDuration: 200, autoReady: true, log: [] };
  }

  static reset(): void {
    FakeAudioElement.controls = FakeAudioElement.freshControls();
    FakeAudioElement.instances = [];
  }

  name: string;
  private attrs = new Map<string, string>();
  paused = true;
  ended = false;
  muted = false;
  volume = 1;
  preload = 'auto';
  readyState = 0;
  duration = NaN;
  error: { code: number; message: string } | null = null;
  private _currentTime = 0;
  buffered = { length: 0, start: () => 0, end: () => 0 } as unknown as TimeRanges;

  constructor(name = `audio${FakeAudioElement.instances.length}`) {
    super();
    this.name = name;
    FakeAudioElement.instances.push(this);
  }

  get currentTime(): number {
    return this._currentTime;
  }
  set currentTime(v: number) {
    this._currentTime = v;
    this.dispatch('seeked');
  }

  get src(): string {
    return this.attrs.get('src') ?? '';
  }
  set src(v: string) {
    this.attrs.set('src', v);
    this.readyState = 0;
    this.error = null;
    this.ended = false;
    this.paused = true;
    this._currentTime = 0;
    this.duration = NaN;
    FakeAudioElement.controls.log.push(`${this.name}:src=${v}`);
    if (v && FakeAudioElement.controls.autoReady) queueMicrotask(() => this.completeLoad(v));
  }

  getAttribute(n: string): string | null {
    return this.attrs.get(n) ?? null;
  }
  setAttribute(n: string, v: string): void {
    if (n === 'src') this.src = v;
    else this.attrs.set(n, v);
  }
  removeAttribute(n: string): void {
    this.attrs.delete(n);
    if (n === 'src') {
      this.readyState = 0;
      this.paused = true;
    }
  }
  load(): void {}
  canPlayType(mime: string): string {
    return /mp4|m4a|webm|opus|mpeg/.test(mime) ? 'probably' : '';
  }

  private failCodeFor(src: string): number | null {
    for (const [k, code] of FakeAudioElement.controls.failOnLoad) {
      if (typeof k === 'string' ? src.includes(k) : k.test(src)) return code;
    }
    return null;
  }

  completeLoad(src = this.src): void {
    if (this.src !== src || !src) return;
    const code = this.failCodeFor(src);
    if (code !== null) {
      this.fail(code);
      return;
    }
    this.duration = FakeAudioElement.controls.defaultDuration;
    this.readyState = 4;
    this.dispatch('loadedmetadata');
    this.dispatch('durationchange');
    this.dispatch('canplay');
  }

  play(): Promise<void> {
    FakeAudioElement.controls.log.push(`${this.name}:play`);
    if (FakeAudioElement.controls.playMode === 'notAllowed') {
      return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    }
    if (!this.src) return Promise.reject(new DOMException('no src', 'NotSupportedError'));
    this.paused = false;
    queueMicrotask(() => this.dispatch('playing'));
    return Promise.resolve();
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    FakeAudioElement.controls.log.push(`${this.name}:pause`);
    this.dispatch('pause');
  }

  /** Avança o tempo de reprodução e emite timeupdate. */
  advance(seconds: number): void {
    this._currentTime = Math.min(this.duration || Infinity, this._currentTime + seconds);
    this.dispatch('timeupdate');
  }

  fail(code: number): void {
    this.error = { code, message: `MediaError ${code}` };
    this.dispatch('error');
  }

  end(): void {
    this._currentTime = this.duration || this._currentTime;
    this.paused = true;
    this.ended = true;
    this.dispatch('ended');
  }

  dispatch(type: string): void {
    this.dispatchEvent(new Event(type));
  }
}

export function createFakeAudioPair(): [HTMLAudioElement, HTMLAudioElement] {
  return [new FakeAudioElement('A') as unknown as HTMLAudioElement, new FakeAudioElement('B') as unknown as HTMLAudioElement];
}

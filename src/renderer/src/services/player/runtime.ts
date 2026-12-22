/**
 * Composição client-side do player: motor + orchestrator + integrações (Media Session, atalhos,
 * sessão, autoplay). Singleton; montado pelo PlayerEngineHost (fora do {children}).
 */
import * as catalog from '../catalogClient';
import { getPlaybackSession, savePlaybackSession } from '../db/session';
import { recordPlaybackHistory } from '../db/history';
import { deleteDownloadedTrack } from '../db/downloadedTracks';
import { getJsonSetting, setJsonSetting, SETTINGS_KEYS } from '../db/settings';
import { getArtworkBlob, getAudioBlob, hasTrack, isRegisteredButMissing } from '../storage/mediaStore';
import { objectUrlRegistry } from '../storage/objectUrlRegistry';
import { getStreamResolver } from '../stream/streamResolver';
import { createHtml5AudioAdapter } from './adapters/html5AudioAdapter';
import { installAutoplayUnlock } from './autoplayUnlock';
import { installKeyboardShortcuts } from './keyboardShortcuts';
import { installMediaSession } from './mediaSession';
import { PlayerOrchestrator } from './orchestrator';
import { installSessionPersistence, restoreSession } from './sessionPersistence';
import { WebPlayerEngine } from './webPlayerEngine';
import type { RepeatMode } from './types';
import { setPlayerSnapshot } from '@/stores/playerStore';
import { toast, useUiStore } from '@/stores/uiStore';

export interface PlayerRuntime {
  engine: WebPlayerEngine;
  orchestrator: PlayerOrchestrator;
}

let runtime: PlayerRuntime | null = null;
let resolveReady: (() => void) | null = null;
/** Resolve quando o motor terminou init() (restauração). */
export const playerReady: Promise<void> =
  typeof window === 'undefined'
    ? Promise.resolve()
    : new Promise<void>((r) => {
        resolveReady = r;
      });
let started = false;
let disposers: Array<() => void> = [];

export function getPlayerRuntime(): PlayerRuntime {
  if (!runtime) {
    const engine = new WebPlayerEngine({
      resolver: getStreamResolver(),
      media: {
        getAudioBlob: (id) => getAudioBlob(id),
        onOfflineCorrupt: (id) => deleteDownloadedTrack(id),
      },
      objectUrls: objectUrlRegistry,
    });
    const orchestrator = new PlayerOrchestrator({
      engine,
      catalog: {
        getTrackRadio: (id, cursor, title, artist) => catalog.getTrackRadio(id, cursor, title, artist),
        getArtistRadio: (name, channelId, title) => catalog.getArtistRadio(name, channelId, title),
        getRelatedTracks: (id, title, artist) => catalog.getRelatedTracks(id, title, artist),
      },
      library: { recordPlaybackHistory, deleteDownloadedTrack },
      media: { hasTrack, isRegisteredButMissing },
    });
    runtime = { engine, orchestrator };
  }
  return runtime;
}

export function getEngine(): WebPlayerEngine {
  return getPlayerRuntime().engine;
}

export function getOrchestrator(): PlayerOrchestrator {
  return getPlayerRuntime().orchestrator;
}

export interface StartRuntimeOptions {
  audioA: HTMLAudioElement;
  audioB: HTMLAudioElement;
}

/** Idempotente: o PlayerEngineHost chama no mount. */
export async function startPlayerRuntime(opts: StartRuntimeOptions): Promise<PlayerRuntime> {
  const rt = getPlayerRuntime();
  const { engine, orchestrator } = rt;
  if (!started) {
    started = true;
    const html5 = createHtml5AudioAdapter(opts.audioA, opts.audioB);
    engine.attachHtml5(html5);
    setPlayerSnapshot(engine.getSnapshot());
    disposers.push(engine.subscribe(setPlayerSnapshot));
    disposers.push(
      engine.on('notice', ({ message, kind }) => toast(message, kind === 'error' ? 'error' : 'success')),
      engine.on('volume', ({ volume, muted }) => {
        void setJsonSetting(SETTINGS_KEYS.playerVolume, volume);
        void setJsonSetting(SETTINGS_KEYS.playerMuted, muted);
      }),
      engine.on('repeat', ({ mode }) => void setJsonSetting(SETTINGS_KEYS.repeatMode, mode))
    );
    disposers.push(installSessionPersistence({ engine, save: savePlaybackSession }).dispose);
    disposers.push(installAutoplayUnlock({ engine, elements: () => html5.elements() }));
    disposers.push(
      installMediaSession({
        engine,
        orchestrator,
        resolveArtwork: async (track) => {
          const blob = await getArtworkBlob(track.id);
          if (!blob) return null;
          const key = `artwork:${track.id}`;
          const src = await objectUrlRegistry.acquire(key, () => blob);
          return { src, release: () => objectUrlRegistry.release(key) };
        },
      })
    );
    disposers.push(
      installKeyboardShortcuts({
        engine,
        orchestrator,
        focusSearch: () => useUiStore.getState().requestSearchFocus(),
        closeDrawer: () => {
          const ui = useUiStore.getState();
          if (!ui.nowPlayingOpen) return false;
          // Radix já trata Escape com foco interno; aqui só quando o foco está fora
          if (document.activeElement?.closest?.('[role="dialog"]')) return false;
          ui.closeNowPlaying();
          return true;
        },
      })
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') engine.handleVisibilityResume();
    };
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) engine.handleVisibilityResume();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    disposers.push(() => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
    });
  }
  await engine
    .init(async () => {
      await restoreSession({
        engine,
        getSession: getPlaybackSession,
        hasOfflineTrack: hasTrack,
        hasDeepLink: () => false,
        getPreferences: async () => {
          const [volume, muted, repeatMode] = await Promise.all([
            getJsonSetting<number>(SETTINGS_KEYS.playerVolume),
            getJsonSetting<boolean>(SETTINGS_KEYS.playerMuted),
            getJsonSetting<RepeatMode>(SETTINGS_KEYS.repeatMode),
          ]);
          return {
            volume: typeof volume === 'number' ? volume : undefined,
            muted: typeof muted === 'boolean' ? muted : undefined,
            repeatMode: repeatMode === 'off' || repeatMode === 'queue' || repeatMode === 'track' ? repeatMode : undefined,
          };
        },
      });
    })
    .catch(() => {
      // init falhou (ex.: IndexedDB indisponível): o player segue funcional sem restauração
    });
  resolveReady?.();
  return rt;
}

/** Só testes. */
export function resetPlayerRuntimeForTests(): void {
  for (const d of disposers) d();
  disposers = [];
  runtime?.engine.destroy();
  runtime?.orchestrator.dispose();
  runtime = null;
  started = false;
}

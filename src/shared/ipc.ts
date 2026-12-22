/**
 * Contrato entre o processo principal e a interface. Único módulo importado pelos dois lados.
 */
export interface ExtensionSyncRules {
  mediaIdPattern?: string;
  directLinkHosts?: string[];
  directLinkQueryParams?: string[];
  directLinkPathPrefixes?: string[];
  letterboxThumbSubstrings?: string[];
  fallbackArtworkTemplate?: string;
}

/** `manifest.json` (schema v1), o mesmo formato aceito pelo app Android. */
export interface ExtensionManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  description?: string;
  repo: string;
  entry: string;
  sha256: string;
  allowedHosts: string[];
  syncRules?: ExtensionSyncRules;
}

export interface ExtensionReview {
  manifestUrl: string;
  bundleUrl: string;
  manifest: ExtensionManifest;
  isUpdate: boolean;
  isReplacement: boolean;
  previousVersion?: string;
}

export interface InstalledExtension {
  manifestUrl: string;
  bundleUrl: string;
  manifest: ExtensionManifest;
  enabled: boolean;
  installedAt: number;
  updatedAt: number;
}

export type ExtensionStatus = 'not_installed' | 'disabled' | 'loading' | 'active' | 'error';

export interface ExtensionSnapshot {
  status: ExtensionStatus;
  installed: InstalledExtension | null;
  error: string | null;
}

/** Métodos da fonte que a interface pode chamar. O áudio passa só por `resolveStream`. */
export const PROVIDER_METHODS = [
  'searchTracksPage',
  'searchArtists',
  'getRelatedContent',
  'getTrackRadio',
  'getArtistRadio',
  'getArtistTopTracks',
  'getAlbumDetail',
  'getArtistProfile',
] as const;
export type ProviderMethod = (typeof PROVIDER_METHODS)[number];

export interface StreamInfo {
  /** `sonary-media://…`: a interface nunca recebe a URL original nem os cabeçalhos. */
  url: string;
  mimeType: string;
  bitrate: number;
  expiresAt: number;
}

export type IpcErrorCode = 'NO_SOURCE' | 'NETWORK' | 'PROVIDER' | 'TIMEOUT';
/** Erros atravessam o IPC como dado: o Electron descartaria nome e código de um `throw`. */
export type IpcResult<T> = { ok: true; value: T } | { ok: false; code: IpcErrorCode; message: string };

export interface SonaryBridge {
  provider: { call(method: ProviderMethod, args: unknown[]): Promise<IpcResult<unknown>> };
  stream: { resolve(trackId: string, fresh: boolean): Promise<IpcResult<StreamInfo>> };
  extension: {
    get(): Promise<ExtensionSnapshot>;
    inspect(url: string): Promise<IpcResult<ExtensionReview>>;
    /** Instala exatamente a última fonte revisada por `inspect`. */
    install(): Promise<IpcResult<ExtensionSnapshot>>;
    checkUpdate(): Promise<IpcResult<{ hasUpdate: boolean; review: ExtensionReview }>>;
    setEnabled(enabled: boolean): Promise<IpcResult<ExtensionSnapshot>>;
    uninstall(): Promise<IpcResult<ExtensionSnapshot>>;
    onChange(listener: (snapshot: ExtensionSnapshot) => void): () => void;
  };
  version: string;
}

export const IPC = {
  providerCall: 'sonary:provider-call',
  streamResolve: 'sonary:stream-resolve',
  extGet: 'sonary:ext-get',
  extInspect: 'sonary:ext-inspect',
  extInstall: 'sonary:ext-install',
  extCheckUpdate: 'sonary:ext-check-update',
  extSetEnabled: 'sonary:ext-set-enabled',
  extUninstall: 'sonary:ext-uninstall',
  extChanged: 'sonary:ext-changed',
  sandboxToHost: 'sonary:sandbox-to-host',
  hostToSandbox: 'sonary:host-to-sandbox',
} as const;

export const SAFE_TRACK_ID = /^[A-Za-z0-9_-]{1,128}$/;

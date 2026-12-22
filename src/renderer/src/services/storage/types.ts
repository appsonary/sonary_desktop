/** Interface comum dos backends binários (§6.4). */

export type MediaDir = 'tracks' | 'thumbnails' | 'playlist_covers';

export interface WriteStreamOptions {
  signal: AbortSignal;
  onBytes(n: number): void;
}

export interface MediaBackend {
  readonly kind: 'opfs' | 'idb';
  writeStream(path: string, src: ReadableStream<Uint8Array>, opts: WriteStreamOptions): Promise<{ size: number }>;
  /** Escrita de blob pequeno (capas, thumbnails). */
  writeBlob(path: string, blob: Blob): Promise<void>;
  promote(partPath: string, finalPath: string): Promise<void>;
  getBlob(path: string): Promise<Blob | null>;
  stat(path: string): Promise<{ size: number } | null>;
  remove(path: string): Promise<void>;
  list(dir: MediaDir): Promise<string[]>;
  /** Lê os primeiros bytes (sniff de assinatura). */
  readHead(path: string, bytes: number): Promise<Uint8Array | null>;
}

export class StorageQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

export function isQuotaExceeded(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return e.name === 'QuotaExceededError' || e.code === 22 || e.name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export function splitPath(path: string): { dir: MediaDir; name: string } {
  const idx = path.indexOf('/');
  if (idx <= 0) throw new Error(`Caminho inválido: ${path}`);
  const dir = path.slice(0, idx) as MediaDir;
  if (dir !== 'tracks' && dir !== 'thumbnails' && dir !== 'playlist_covers') {
    throw new Error(`Diretório inválido: ${dir}`);
  }
  const name = path.slice(idx + 1);
  if (!name || name.includes('/') || name.includes('..')) throw new Error(`Nome inválido: ${name}`);
  return { dir, name };
}

export const LOCAL_URI_PREFIX = 'sonary-local:';

export function toLocalUri(path: string): string {
  return `${LOCAL_URI_PREFIX}${path}`;
}

export function fromLocalUri(uri: string | null | undefined): string | null {
  if (!uri || !uri.startsWith(LOCAL_URI_PREFIX)) return null;
  return uri.slice(LOCAL_URI_PREFIX.length);
}

export function isLocalUri(uri: string | null | undefined): boolean {
  return Boolean(uri && uri.startsWith(LOCAL_URI_PREFIX));
}

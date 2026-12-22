/**
 * Pipeline de download atômico (§6.5, porta de downloadTrackFile do app).
 * O arquivo só é "válido" quando existe a linha em downloaded_tracks, escrita por ÚLTIMO.
 */
import type { TrackSummary } from '@/media-provider/contracts';
import type { DownloadedTrackRecord } from '../db/db';
import { commitDownloadedTrack, extForMime, getMediaBackend, paths } from '../storage/mediaStore';
import { DEFAULT_EXPECTED_BYTES, ensureFree, estimate, insufficientStorageMessage } from '../storage/quota';
import { isQuotaExceeded, StorageQuotaError, toLocalUri, type MediaBackend } from '../storage/types';

export const MIN_VALID_BYTES = 10240;
export const COMPLETENESS_THRESHOLD_BYTES = 20480;
export const COMPLETENESS_RATIO = 0.95;

export class DownloadCancelledError extends Error {
  constructor(public readonly trackId: string) {
    super(`Download cancelado: ${trackId}`);
    this.name = 'DownloadCancelledError';
  }
}

export class DownloadError extends Error {
  constructor(
    message: string,
    public readonly kind: 'cors' | 'http' | 'invalid' | 'incomplete' | 'not-audio' | 'quota' | 'network' = 'network'
  ) {
    super(message);
    this.name = 'DownloadError';
  }
}

export interface DownloadSource {
  url: string;
  mimeType: string;
}

export interface DownloadOptions {
  signal: AbortSignal;
  /** 0..1, ou -1 para progresso indeterminado */
  onProgress?: (progress: number) => void;
  fetchImpl?: typeof fetch;
  backend?: MediaBackend;
}

/** m4a: 'ftyp' no offset 4 | webm: EBML 1A45DFA3. */
export function sniffAudioSignature(head: Uint8Array | null): 'm4a' | 'webm' | null {
  if (!head || head.length < 4) return null;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  if (head.length >= 8 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return 'm4a';
  return null;
}

function readClen(url: string): number {
  try {
    return Number(new URL(url).searchParams.get('clen')) || 0;
  } catch {
    return 0;
  }
}

export async function downloadTrackFile(
  track: Pick<TrackSummary, 'id' | 'title' | 'artist' | 'duration' | 'thumbnailUrl'>,
  source: DownloadSource,
  opts: DownloadOptions
): Promise<DownloadedTrackRecord> {
  const { signal } = opts;
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const backend = opts.backend ?? (await getMediaBackend());
  const part = paths.trackPart(track.id);
  const cancelled = () => new DownloadCancelledError(track.id);

  // 0.
  if (signal.aborted) throw cancelled();
  // 1. cota (EC-4)
  const clen = readClen(source.url);
  await ensureFree(clen || DEFAULT_EXPECTED_BYTES);
  // 2. limpa resíduo
  await backend.remove(part).catch(() => {});

  // 3.
  let res: Response;
  try {
    res = await fetchImpl(source.url, { signal, mode: 'cors', credentials: 'omit' });
  } catch (err) {
    if (signal.aborted) throw cancelled();
    if (err instanceof TypeError) throw new DownloadError('Não foi possível acessar a música agora.', 'network');
    throw new DownloadError(err instanceof Error ? err.message : String(err));
  }
  // 4.
  if (!(res.status >= 200 && res.status < 300) || !res.body) {
    await backend.remove(part).catch(() => {});
    throw new DownloadError(
      `Servidor de mídia rejeitou a transmissão com HTTP ${res.status} (restrição de direitos autorais ou geolocalização).`,
      'http'
    );
  }

  // 5.
  const expected = Number(res.headers.get('content-length')) || clen || 0;

  // 6.
  let written = 0;
  let lastEmit = 0;
  try {
    await backend.writeStream(part, res.body, {
      signal,
      onBytes(n) {
        written += n;
        const now = Date.now();
        if (now - lastEmit >= 250) {
          lastEmit = now;
          opts.onProgress?.(expected > 0 ? Math.min(1, written / expected) : -1);
        }
      },
    });
  } catch (err) {
    await backend.remove(part).catch(() => {});
    if (signal.aborted) throw cancelled();
    if (isQuotaExceeded(err)) {
      const est = await estimate();
      throw new StorageQuotaError(insufficientStorageMessage(est.free));
    }
    throw new DownloadError(err instanceof Error ? err.message : String(err));
  }

  // 7. validações
  const size = (await backend.stat(part))?.size ?? 0;
  if (size < MIN_VALID_BYTES) {
    await backend.remove(part).catch(() => {});
    throw new DownloadError(`Arquivo baixado inválido ou vazio (${size} bytes).`, 'invalid');
  }
  if (expected > COMPLETENESS_THRESHOLD_BYTES && size < expected * COMPLETENESS_RATIO) {
    await backend.remove(part).catch(() => {});
    throw new DownloadError(`Download incompleto (${size} de ${expected} bytes recebidos).`, 'incomplete');
  }
  const signature = sniffAudioSignature(await backend.readHead(part, 12));
  if (!signature) {
    await backend.remove(part).catch(() => {});
    throw new DownloadError('Conteúdo recebido não é áudio.', 'not-audio');
  }

  // 8.
  if (signal.aborted) {
    await backend.remove(part).catch(() => {});
    throw cancelled();
  }

  // 9. promove
  // A assinatura real manda (o mimeType declarado pela instância pode mentir)
  const ext: 'm4a' | 'webm' = signature ?? extForMime(source.mimeType);
  const finalPath = paths.track(track.id, ext);
  await backend.remove(paths.track(track.id, ext === 'm4a' ? 'webm' : 'm4a')).catch(() => {});
  await backend.remove(finalPath).catch(() => {});
  await backend.promote(part, finalPath);
  const staged = [finalPath];

  // 10. thumbnail (falha não aborta)
  let localArtworkUri: string | undefined;
  if (track.thumbnailUrl && /^https:\/\//.test(track.thumbnailUrl)) {
    try {
      const thumbRes = await fetchImpl(track.thumbnailUrl, { mode: 'cors', credentials: 'omit', signal });
      if (thumbRes.ok && thumbRes.body) {
        const thumbPart = paths.thumbPart(track.id);
        await backend.writeStream(thumbPart, thumbRes.body, { signal, onBytes: () => {} });
        const st = await backend.stat(thumbPart);
        if (st && st.size > 100) {
          await backend.promote(thumbPart, paths.thumb(track.id));
          localArtworkUri = toLocalUri(paths.thumb(track.id));
          staged.push(paths.thumb(track.id));
        } else {
          await backend.remove(thumbPart).catch(() => {});
        }
      }
    } catch {
      // thumbnail é opcional
    }
  }

  // 11. COMMIT (linha por último)
  const record: DownloadedTrackRecord = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    duration: track.duration,
    thumbnailUrl: track.thumbnailUrl,
    localUri: toLocalUri(finalPath),
    ...(localArtworkUri ? { localArtworkUri } : {}),
    mimeType: ext === 'webm' ? 'audio/webm' : 'audio/mp4',
    fileSizeBytes: size,
    storageBackend: backend.kind,
    downloadedAt: Date.now(),
  };
  await commitDownloadedTrack(record, staged);
  opts.onProgress?.(1);
  return record;
}

/** "Baixar arquivo .m4a": monta o arquivo e abre a janela "Salvar como" do sistema. */
import type { TrackSummary } from '@/media-provider/contracts';
import { sanitizeFileName } from '@/shared/format';
import { getAudioBlob } from '../storage/mediaStore';
import { getStreamResolver, type StreamResolver } from '../stream/streamResolver';

export const EXPORT_REVOKE_DELAY_MS = 10_000;
export const EXPORT_UNAVAILABLE_MESSAGE = 'Download indisponível para esta fonte agora. Tentar novamente';

export class ExportUnavailableError extends Error {
  constructor() {
    super(EXPORT_UNAVAILABLE_MESSAGE);
    this.name = 'ExportUnavailableError';
  }
}

export function exportFileName(track: Pick<TrackSummary, 'title' | 'artist'>, mimeType: string): string {
  const ext = /webm|opus/i.test(mimeType) ? 'webm' : 'm4a';
  return `${sanitizeFileName(`${track.artist} - ${track.title}`)}.${ext}`;
}

export interface ExportDeps {
  resolver?: StreamResolver;
  fetchImpl?: typeof fetch;
  /** dispara o download (injetável em testes) */
  trigger?: (url: string, fileName: string) => void;
}

function defaultTrigger(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function exportTrackToDevice(track: TrackSummary, deps: ExportDeps = {}): Promise<{ fileName: string; source: 'offline' | 'direct' }> {
  let blob: Blob | null = null;
  let source: 'offline' | 'direct' = 'offline';
  const offline = await getAudioBlob(track.id).catch(() => null);
  if (offline) {
    blob = offline.blob;
  } else {
    source = 'direct';
    const resolver = deps.resolver ?? getStreamResolver();
    const fetchImpl = deps.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    const stream = await resolver.resolve(track.id).catch(() => null);
    if (!stream) throw new ExportUnavailableError();
    try {
      const res = await fetchImpl(stream.url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new ExportUnavailableError();
      blob = new Blob([await res.arrayBuffer()], { type: stream.mimeType });
    } catch {
      throw new ExportUnavailableError();
    }
  }
  const fileName = exportFileName(track, blob.type || 'audio/mp4');
  const url = URL.createObjectURL(blob);
  (deps.trigger ?? defaultTrigger)(url, fileName);
  setTimeout(() => URL.revokeObjectURL(url), EXPORT_REVOKE_DELAY_MS);
  return { fileName, source };
}

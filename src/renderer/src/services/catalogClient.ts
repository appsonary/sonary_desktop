/**
 * Cliente de catálogo: a mesma API de sonary_app/services/api.ts, respondida pela fonte instalada (via preload).
 * Cache em memória (5 min), deduplicação de chamadas iguais e validação com zod.
 */
import type { ZodType } from 'zod';
import { z } from 'zod';
import type {
  AlbumDetail,
  ApiErrorCode,
  ArtistAlbumSummary,
  ArtistProfile,
  ArtistSearchResult,
  RadioResult,
  RelatedContentPayload,
  SearchApiResult,
  SearchPageOptions,
  TrackSummary,
} from '@/media-provider/contracts';
import {
  AlbumDetailSchema,
  ArtistProfileSchema,
  ArtistSearchResultSchema,
  RadioResultSchema,
  RelatedContentPayloadSchema,
  SearchApiResultSchema,
  TrackSummarySchema,
} from '@/shared/schemas/api';
import { createTtlCache } from '@/shared/ttlCache';
import { extractDirectMediaId } from '@/shared/mediaRules';
import type { ProviderMethod } from '@shared/ipc';

export { extractDirectMediaId };

/** Texto fixo do contrato do provedor quando o artista não existe. */
const ARTIST_NOT_FOUND = 'Não foi possível carregar os dados do artista.';
const SearchPageSchema = SearchApiResultSchema.omit({ kind: true });
const L1_TTL_MS = 5 * 60 * 1000;

export const SEARCH_UNAVAILABLE_MESSAGE = 'A fonte de músicas não respondeu. Verifique sua conexão ou tente mais tarde.';
export const LOAD_MORE_UNAVAILABLE_MESSAGE = 'Não foi possível carregar mais músicas.';
export const NO_SOURCE_MESSAGE = 'Conecte uma fonte de músicas para buscar e ouvir online.';
export const OFFLINE_MESSAGE = 'Você está offline. As músicas baixadas continuam disponíveis em Baixadas.';

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly status = 0,
    public readonly details?: Record<string, string>
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isApiError(err: unknown, code?: ApiErrorCode): err is ApiError {
  return err instanceof ApiError && (!code || err.code === code);
}

/** Mensagem amigável para a UI. */
export function describeApiError(err: unknown, context: 'search' | 'load-more' | 'generic' = 'generic'): string {
  if (isApiError(err, 'OFFLINE')) return OFFLINE_MESSAGE;
  if (isApiError(err, 'PROVIDER_UNAVAILABLE')) {
    return context === 'load-more' ? LOAD_MORE_UNAVAILABLE_MESSAGE : SEARCH_UNAVAILABLE_MESSAGE;
  }
  if (isApiError(err, 'NO_SOURCE')) return NO_SOURCE_MESSAGE;
  if (isApiError(err, 'NOT_FOUND')) return err.message;
  if (err instanceof Error && err.name === 'AbortError') return '';
  return context === 'search' ? SEARCH_UNAVAILABLE_MESSAGE : 'Não foi possível carregar os dados. Tente novamente.';
}

const l1 = createTtlCache<unknown>(L1_TTL_MS);
const inFlight = new Map<string, Promise<unknown>>();

export function clearCatalogClientCache(): void {
  l1.clear();
  inFlight.clear();
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function rawRequest(method: ProviderMethod, args: unknown[]): Promise<unknown> {
  if (isOffline()) throw new ApiError('OFFLINE', OFFLINE_MESSAGE);
  const res = await window.sonary.provider.call(method, args);
  if (res.ok) return res.value;
  if (isOffline()) throw new ApiError('OFFLINE', OFFLINE_MESSAGE);
  if (res.code === 'NO_SOURCE') throw new ApiError('NO_SOURCE', NO_SOURCE_MESSAGE);
  if (res.message === ARTIST_NOT_FOUND) throw new ApiError('NOT_FOUND', res.message);
  throw new ApiError('PROVIDER_UNAVAILABLE', res.message);
}

const throwIfAborted = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
};

export interface RequestOptions {
  signal?: AbortSignal;
  /** Ignora o L1 (ex.: "Tentar novamente"). */
  fresh?: boolean;
}

async function request<T>(method: ProviderMethod, args: unknown[], schema: ZodType<T>, opts: RequestOptions = {}): Promise<T> {
  throwIfAborted(opts.signal);
  const key = JSON.stringify([method, args]);
  const cached = opts.fresh ? undefined : l1.get(key);
  if (cached !== undefined) return cached as T;
  let run = inFlight.get(key) as Promise<T> | undefined;
  if (!run) {
    run = rawRequest(method, args)
      .then((raw) => {
        const parsed = schema.safeParse(raw);
        if (!parsed.success) throw new ApiError('INVALID_UPSTREAM', 'Resposta da fonte fora do formato esperado.');
        l1.set(key, parsed.data);
        return parsed.data;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, run);
  }
  const value = await run;
  throwIfAborted(opts.signal);
  return value;
}

const text = (value?: string | null) => value?.trim() || undefined;

// ——— API pública (paridade de services/api.ts) ———

export async function searchTracksPage(
  query: string,
  options: SearchPageOptions & RequestOptions = {}
): Promise<SearchApiResult> {
  const trimmed = (query || '').trim();
  if (!trimmed) return { tracks: [], artists: [], continuationToken: null, kind: 'search' };
  const isDirect = !options.continuationToken && extractDirectMediaId(trimmed) !== null;
  const args = [trimmed, { targetCount: options.targetCount, continuationToken: options.continuationToken ?? null }];
  const page: SearchApiResult = { ...(await request('searchTracksPage', args, SearchPageSchema, options)), kind: isDirect ? 'direct-link' : 'search' };
  // excludeIds não vai ao servidor: dedupe no cliente (paridade de handleLoadMoreSearch)
  if (options.excludeIds) {
    const exclude = new Set(options.excludeIds);
    return { ...page, tracks: page.tracks.filter((t) => !exclude.has(t.id)) };
  }
  return page;
}

export async function searchTracks(query: string, opts?: RequestOptions): Promise<TrackSummary[]> {
  return (await searchTracksPage(query, opts)).tracks;
}

export function searchArtists(query: string, limit?: number, opts?: RequestOptions): Promise<ArtistSearchResult[]> {
  return request('searchArtists', [query, limit], z.array(ArtistSearchResultSchema), opts);
}

export function getArtistProfile(artistName: string, channelId?: string, opts?: RequestOptions): Promise<ArtistProfile> {
  const id = channelId && channelId !== 'by-name' ? channelId : undefined;
  return request('getArtistProfile', [artistName, id], ArtistProfileSchema, opts);
}

export async function getArtistTopTracks(browseId: string, params?: string, fallbackArtist?: string, opts?: RequestOptions): Promise<TrackSummary[]> {
  const tracks = await request('getArtistTopTracks', [browseId, text(params), text(fallbackArtist) ?? 'Artista', 4000], z.array(TrackSummarySchema), opts);
  return tracks.slice(0, 50);
}

export function getAlbumDetail(browseId: string, fallbackMeta?: Partial<ArtistAlbumSummary> & { artist?: string }, opts?: RequestOptions): Promise<AlbumDetail> {
  const thumb = fallbackMeta?.thumbnailUrl;
  const meta = {
    title: text(fallbackMeta?.title),
    artist: text(fallbackMeta?.artist),
    year: text(fallbackMeta?.year),
    type: fallbackMeta?.type,
    thumbnailUrl: thumb?.startsWith('https://') ? thumb : undefined,
  };
  return request('getAlbumDetail', [browseId, Object.fromEntries(Object.entries(meta).filter(([, v]) => v))], AlbumDetailSchema, opts);
}

export function getTrackRadio(mediaId: string, continuationToken?: string, trackTitle?: string, trackArtist?: string, opts?: RequestOptions): Promise<RadioResult> {
  return request('getTrackRadio', [mediaId, text(continuationToken), text(trackTitle), text(trackArtist)], RadioResultSchema, opts);
}

export function getArtistRadio(artistName: string, channelId?: string, trackTitle?: string, opts?: RequestOptions): Promise<RadioResult> {
  return request('getArtistRadio', [artistName, text(channelId), text(trackTitle)], RadioResultSchema, opts);
}

export function getRelatedContent(mediaId: string, trackTitle?: string, trackArtist?: string, opts?: RequestOptions): Promise<RelatedContentPayload> {
  return request('getRelatedContent', [mediaId, text(trackTitle), text(trackArtist)], RelatedContentPayloadSchema, opts);
}

export async function getRelatedTracks(
  mediaId: string,
  trackTitle?: string,
  trackArtist?: string,
  opts?: RequestOptions
): Promise<TrackSummary[]> {
  return (await getRelatedContent(mediaId, trackTitle, trackArtist, opts)).relatedTracks;
}

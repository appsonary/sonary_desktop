/**
 * Hub Início/Busca (§7.10): sem query → ExploreChips, HomeDashboard (se houver histórico ou
 * playlists) e RecentSearches; com ?q= → DirectLinkResultCard, Artistas (coluna no desktop), QuickPicks (< 1024 px) e "Músicas e Resultados" com infinite scroll.
 * Porta de handleSearch/handleLoadMoreSearch (dedupe client-side, histórico exceto links diretos).
 */
import { Link, usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import type { SearchApiResult, TrackSummary } from '@/media-provider/contracts';
import { describeApiError, extractDirectMediaId, isApiError, searchTracksPage } from '@/services/catalogClient';
import { clearSearchHistory, getSearchHistory, recordSearchHistory, removeSearchHistoryItem } from '@/services/db/searchHistory';
import { useDownloadedIds, useFavoriteIds } from '@/hooks/useLiveIds';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { usePlaybackHistoryLive, usePlaylistsLive } from '@/hooks/useLibrary';
import { HomeDashboard } from '@/components/home/HomeDashboard';
import { AtmosphericGradient } from '@/components/visual/AtmosphericGradient';
import { TrackRowSkeleton, skeletonRowsForViewport } from '@/components/visual/TrackRowSkeleton';
import { CardRowSkeleton } from '@/components/visual/CardSkeleton';
import { ConnectSourceCard } from '@/components/source/ConnectSourceCard';
import { BrandHeader } from '@/components/shell/BrandHeader';
import { Button } from '@/components/ui/Button';
import { selectHasSource, useExtensionStore } from '@/stores/extensionStore';
import { useUiStore } from '@/stores/uiStore';
import { playTrack } from '@/components/tracks/trackActions';
import { SearchBar } from './SearchBar';
import { ExploreChips } from './ExploreChips';
import { RecentSearches } from './RecentSearches';
import { QuickPicksSection } from './QuickPicksSection';
import { ArtistResultsSection } from './ArtistResultsSection';
import { ArtistColumn } from './ArtistColumn';
import { DirectLinkResultCard } from './DirectLinkResultCard';
import { SearchResultsList } from './SearchResultsList';

export const SEARCH_TARGET_COUNT = 30;
export const TYPE_DEBOUNCE_MS = 350;
const HOME_HISTORY_LIMIT = 13; // 1 no "Continuar ouvindo" + 12 escolhas rápidas

interface ResultsState {
  query: string;
  page: SearchApiResult | null;
  tracks: TrackSummary[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  errorCode: string | null;
}

const EMPTY: ResultsState = { query: '', page: null, tracks: [], loading: false, loadingMore: false, error: null, errorCode: null };

export function SearchHub() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const urlQuery = (params.get('q') ?? '').trim();
  const [input, setInput] = useState(urlQuery);
  const [recent, setRecent] = useState<string[]>([]);
  const [state, setState] = useState<ResultsState>(EMPTY);
  const [skeletonRows, setSkeletonRows] = useState(10);
  const [retryTick, setRetryTick] = useState(0);
  const favoriteIds = useFavoriteIds();
  const downloadedIds = useDownloadedIds();
  const online = useOnlineStatus();
  const hasSource = useExtensionStore(selectHasSource);
  const openSource = useUiStore((s) => s.setSourceOpen);
  const history = usePlaybackHistoryLive(HOME_HISTORY_LIMIT);
  const playlists = usePlaylistsLive();
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadMoreAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    setSkeletonRows(skeletonRowsForViewport(window.innerHeight));
    void getSearchHistory().then(setRecent).catch(() => {});
  }, []);

  // URL → input (voltar/avançar do navegador)
  useEffect(() => {
    setInput(urlQuery);
  }, [urlQuery]);

  // Busca da 1ª página quando ?q= muda
  useEffect(() => {
    if (!urlQuery) {
      setState(EMPTY);
      return;
    }
    const controller = new AbortController();
    setState({ ...EMPTY, query: urlQuery, loading: true });
    searchTracksPage(urlQuery, { targetCount: SEARCH_TARGET_COUNT, signal: controller.signal, fresh: retryTick > 0 })
      .then((page) => {
        if (controller.signal.aborted) return;
        setState({ ...EMPTY, query: urlQuery, page, tracks: page.tracks });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({ ...EMPTY, query: urlQuery, error: describeApiError(err, 'search'), errorCode: isApiError(err) ? err.code : 'INTERNAL' });
      });
    return () => controller.abort();
  }, [urlQuery, retryTick, hasSource]);

  const submit = useCallback(
    (q: string) => {
      const trimmed = q.trim();
      if (!trimmed) return;
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (!extractDirectMediaId(trimmed)) {
        void recordSearchHistory(trimmed).then(setRecent).catch(() => {});
      }
      const href = `/search?q=${encodeURIComponent(trimmed)}`;
      if (pathname === '/search') router.replace(href, { scroll: false });
      else router.push(href);
    },
    [pathname, router]
  );

  const onType = (v: string) => {
    setInput(v);
    if (pathname !== '/search') return;
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      const trimmed = v.trim();
      if (trimmed && trimmed !== urlQuery) router.replace(`/search?q=${encodeURIComponent(trimmed)}`, { scroll: false });
    }, TYPE_DEBOUNCE_MS);
  };

  const loadMore = useCallback(() => {
    const token = state.page?.continuationToken;
    if (!token || state.loading || state.loadingMore || !state.query) return;
    const query = state.query;
    setState((s) => ({ ...s, loadingMore: true }));
    loadMoreAbort.current?.abort();
    const controller = new AbortController();
    loadMoreAbort.current = controller;
    const existingIds = new Set(state.tracks.map((t) => t.id));
    searchTracksPage(query, { targetCount: SEARCH_TARGET_COUNT, continuationToken: token, excludeIds: existingIds, signal: controller.signal })
      .then((page) => {
        if (controller.signal.aborted) return;
        setState((s) => {
          if (s.query !== query) return s;
          const prevIds = new Set(s.tracks.map((t) => t.id));
          const merged = [...s.tracks];
          for (const t of page.tracks) {
            if (!prevIds.has(t.id)) {
              prevIds.add(t.id);
              merged.push(t);
            }
          }
          return { ...s, tracks: merged, page: { ...(s.page as SearchApiResult), continuationToken: page.continuationToken }, loadingMore: false };
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState((s) => ({ ...s, loadingMore: false, error: s.tracks.length ? describeApiError(err, 'load-more') : s.error }));
      });
  }, [state]);

  const results = state.tracks;
  const isDirect = state.page?.kind === 'direct-link';
  const artists = state.page?.artists ?? [];
  // undefined até o IndexedDB responder: evita piscar as boas-vindas para quem já tem conteúdo
  const homeReady = history !== undefined && playlists !== undefined;
  const hasHome = homeReady && (history.length > 0 || playlists.some((p) => p.trackCount > 0 || !p.isSystem));
  const typing = input.trim().length > 0;
  const recentSearches = (
    <RecentSearches
      items={recent}
      filter={input}
      onPick={submit}
      onRemove={(q) => void removeSearchHistoryItem(q).then(setRecent)}
      onClear={() => void clearSearchHistory().then(() => setRecent([]))}
    />
  );
  const playFromResults = (t: TrackSummary, index: number) => playTrack(t, index, { context: { type: 'search', tracks: results } });

  return (
    <div className="relative min-h-dvh">
      <AtmosphericGradient />
      <BrandHeader />
      <div className="relative mx-auto flex w-full max-w-[1400px] flex-col gap-8 px-4 pb-8 pt-3 md:px-8 md:pt-7">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:gap-6">
          {urlQuery ? <h1 className="sr-only">Resultados para {urlQuery}</h1> : null}
          <div className={`w-full shrink-0 ${urlQuery ? 'lg:max-w-[560px]' : 'xl:w-[460px]'}`}>
            <SearchBar value={input} onChange={onType} onSubmit={submit} onClear={() => pathname === '/search' && router.replace('/search')} isSearching={state.loading} />
          </div>
          {!urlQuery ? <ExploreChips onPick={submit} className="min-w-0" /> : null}
        </div>

        {!urlQuery ? (
          <>
            <ConnectSourceCard />
            {/* Boas-vindas visíveis só para quem ainda não tem histórico nem playlists */}
            {homeReady && !hasHome && !typing ? (
              <header className="flex flex-col gap-1">
                <h1 className="text-section font-extrabold tracking-[-0.02em] text-text md:text-page">O que você quer ouvir?</h1>
                <p className="text-track text-secondary">{hasSource ? 'Busque uma música ou escolha um gênero. O que você ouvir aparece aqui.' : 'Primeiro, conecte uma fonte de músicas. É ela que faz a busca e toca online.'}</p>
              </header>
            ) : (
              <h1 className="sr-only">Início</h1>
            )}
            {homeReady && typing ? recentSearches : null}
            {homeReady && hasHome && !typing ? <HomeDashboard history={history} playlists={playlists} favoriteIds={favoriteIds} downloadedIds={downloadedIds} /> : null}
            {homeReady && !typing ? recentSearches : null}
          </>
        ) : state.loading ? (
          <div className="flex flex-col gap-6">
            <CardRowSkeleton circular count={6} />
            <TrackRowSkeleton rows={skeletonRows} />
          </div>
        ) : state.error && results.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-12 text-center">
            {state.errorCode === 'OFFLINE' || !online ? <WifiOff size={32} className="text-secondary" aria-hidden /> : null}
            <p className="max-w-md text-track text-secondary">{state.error}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {state.errorCode === 'NO_SOURCE' ? (
                <Button variant="primary" onClick={() => openSource(true)}>
                  Conectar fonte
                </Button>
              ) : (
                <Button icon={<RefreshCw size={16} />} onClick={() => setRetryTick((t) => t + 1)}>
                  Tentar novamente
                </Button>
              )}
              {state.errorCode === 'OFFLINE' || !online ? (
                <Link href="/downloads" className="press inline-flex h-11 items-center rounded-full bg-text px-4 text-track font-semibold text-inverse">
                  Ver músicas baixadas
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            {isDirect && results[0] ? (
              <DirectLinkResultCard track={results[0]} isDownloaded={downloadedIds.has(results[0].id)} onPlay={() => playFromResults(results[0], 0)} />
            ) : null}
            <ArtistResultsSection artists={artists} className="lg:hidden" />
            {!isDirect ? <QuickPicksSection tracks={results} onPlay={playFromResults} favoriteIds={favoriteIds} downloadedIds={downloadedIds} className="lg:hidden" /> : null}
            <div className={artists.length > 0 ? 'lg:grid lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] lg:items-start lg:gap-8' : ''}>
              <ArtistColumn artists={artists} />
              <section aria-labelledby="results-title" className="flex min-w-0 flex-col gap-3">
                <h2 id="results-title" className="flex items-baseline justify-between gap-3 text-section font-bold text-text">
                  {isDirect ? 'Faixas Relacionadas' : 'Músicas e Resultados'}
                  <span className="tabular shrink-0 text-caption font-medium text-secondary">{isDirect ? Math.max(0, results.length - 1) : results.length} faixas</span>
                </h2>
                {results.length === 0 ? (
                  <p className="text-track text-secondary">Nenhuma música encontrada para “{urlQuery}”.</p>
                ) : (
                  <SearchResultsList
                    tracks={isDirect ? results.slice(1) : results}
                    onPlay={(t, i) => playFromResults(t, isDirect ? i + 1 : i)}
                    favoriteIds={favoriteIds}
                    downloadedIds={downloadedIds}
                    hasMore={Boolean(state.page?.continuationToken)}
                    onEndReached={loadMore}
                  />
                )}
                {state.loadingMore ? <TrackRowSkeleton rows={3} /> : null}
                {state.error && results.length > 0 ? (
                  <div className="flex items-center gap-3 py-3 text-caption text-secondary">
                    <span>{state.error}</span>
                    <Button size="sm" onClick={loadMore}>
                      Tentar novamente
                    </Button>
                  </div>
                ) : null}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

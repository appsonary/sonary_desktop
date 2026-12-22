/**
 * NowPlayingDrawer (§7.9): Radix Dialog. Mobile (< 1024 px) fullscreen 100dvh com slide-up (motion,
 * sheetIn 100 ms / sheetOut 90 ms); ≥ 1024 px Split-View em tela cheia sobre o gradiente da capa (capa + controles | abas).
 * Fecha com ChevronDown, Escape ou swipe-down (pointer capture, fricção para cima e dismiss por velocidade).
 * Slide via transform (WAAPI); o arraste mexe direto no transform do sheet interno. Fundo: AmbientGlowBackground no mobile.
 */
import * as RD from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowDownToLine, CheckCircle2, ChevronDown, FileAudio, ListEnd, ListMusic, ListPlus, ListStart, Loader2, MoreVertical, UserRound } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useRef } from 'react';
import { AmbientGlowBackground } from '@/components/visual/AmbientGlowBackground';
import { DropdownMenu } from '@/components/ui/DropdownMenu';
import { Tabs } from '@/components/ui/Tabs';
import { IconButton } from '@/components/ui/IconButton';
import { MarqueeText } from '@/components/visual/MarqueeText';
import { addToQueue, artistHref, exportFile, openAddToPlaylist, playNext, saveOffline } from '@/components/tracks/trackActions';
import { useDownloadedIds, useFavoriteIds } from '@/hooks/useLiveIds';
import { useArtworkLyricsPalette } from '@/hooks/useArtworkPalette';
import { usePlaylistsLive } from '@/hooks/useLibrary';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';
import { hasLetterboxArtwork } from '@/shared/mediaRules';
import { extractTrackMetadata } from '@/shared/trackMetadata';
import { selectDisplayTrack, selectIsPlaying, usePlayerStore } from '@/stores/playerStore';
import { useDownloadItem } from '@/stores/downloadsStore';
import { useUiStore, type NowPlayingTab } from '@/stores/uiStore';
import { EASE_OUT, transitions } from '@/styles/motion';
import { NowPlayingControls } from './NowPlayingControls';
import { Scrubber } from './Scrubber';
import { QueuePanel } from './QueuePanel';
import { LyricsViewer } from './LyricsViewer';
import { RelatedPanel } from './RelatedPanel';
import { SourceBadge } from './SourceBadge';
import { FavoriteButton } from './FavoriteButton';
import { LyricsPeek } from './LyricsPeek';

function Artwork({ src, playing }: { src: string; playing: boolean }) {
  const url = useLocalAssetUrl(src);
  const reduced = useReducedMotion();
  const letterbox = hasLetterboxArtwork(src);
  return (
    <motion.div
      animate={{ scale: playing || reduced ? 1 : 0.95 }}
      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 24 }}
      className="relative aspect-square w-[min(82vw,318px)] shrink-0 overflow-hidden rounded-dialog bg-card shadow-[0_10px_24px_rgba(0,0,0,0.4)] lg:w-[min(440px,calc(100dvh-430px))] lg:min-w-[220px]"
    >
      {url ? (
        <img referrerPolicy="no-referrer" key={url} src={url} alt="" className="anim-fade-in h-full w-full object-cover" style={letterbox ? { transform: 'scale(1.35)' } : undefined} draggable={false} />
      ) : null}
    </motion.div>
  );
}

export function NowPlayingDrawer() {
  const open = useUiStore((s) => s.nowPlayingOpen);
  const close = useUiStore((s) => s.closeNowPlaying);
  const tab = useUiStore((s) => s.nowPlayingTab);
  const setTab = useUiStore((s) => s.setNowPlayingTab);
  const track = usePlayerStore(selectDisplayTrack);
  const playing = usePlayerStore(selectIsPlaying);
  const reduced = useReducedMotion();
  const router = useRouter();
  const favorites = useFavoriteIds();
  const downloaded = useDownloadedIds();
  const dl = useDownloadItem(track?.id);
  const tabsRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; startT: number; pointerId: number; captured: boolean } | null>(null);
  const glowUrl = useLocalAssetUrl(track?.thumbnailUrl);

  const palette = useArtworkLyricsPalette(track?.thumbnailUrl, glowUrl);
  const playlistId = usePlayerStore((s) => (s.context.type === 'playlist' ? s.context.id : undefined));
  const playlistName = usePlaylistsLive()?.find((p) => p.id === playlistId)?.name;

  const isFav = track ? favorites.has(track.id) : false;
  const isDl = track ? downloaded.has(track.id) : false;
  const artistName = track ? extractTrackMetadata(track.title, track.artist).primaryArtist || track.artist : '';

  /** Deslocamento do sheet durante o arraste, direto no transform (sem React, sem layout). */
  const setSheetOffset = (px: number, settle: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transition = settle && !reduced ? `transform 150ms var(--ease-out)` : 'none';
    el.style.transform = px ? `translateY(${px}px)` : '';
  };
  const onHeaderPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || drag.current) return; // ignora 2º dedo / botão direito
    drag.current = { startY: e.clientY, startT: performance.now(), pointerId: e.pointerId, captured: false };
  };
  const onHeaderPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dy = e.clientY - d.startY;
    // Só captura depois de 4 px: um toque simples continua chegando aos botões do header
    if (!d.captured) {
      if (Math.abs(dy) < 4) return;
      d.captured = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    // Para cima: fricção crescente em vez de parede
    setSheetOffset(dy >= 0 ? dy : -Math.sqrt(-dy) * 2, false);
  };
  const endDrag = (e: React.PointerEvent, cancelled: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (!d.captured) return;
    const dy = e.clientY - d.startY;
    const velocity = dy / Math.max(1, performance.now() - d.startT);
    // Fecha por distância ou por peteleco rápido (momentum), não só por limiar
    if (!cancelled && (dy > 100 || (dy > 24 && velocity > 0.11))) close();
    else setSheetOffset(0, true);
  };

  const showTab = (next: NowPlayingTab) => {
    setTab(next);
    tabsRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const showQueue = () => showTab('upnext');

  const moreMenu = track ? (
    <DropdownMenu
      label="Mais ações"
      trigger={
        <button type="button" aria-label="Mais ações" className="press inline-flex h-11 w-11 items-center justify-center rounded-full bg-additive text-text hover:bg-[rgba(255,255,255,0.16)] lg:bg-transparent">
          <MoreVertical size={20} />
        </button>
      }
      items={[
        { key: 'next', label: 'Tocar a seguir', icon: <ListStart size={18} />, onSelect: () => playNext(track) },
        { key: 'end', label: 'Adicionar ao fim da fila', icon: <ListEnd size={18} />, onSelect: () => addToQueue(track) },
        { key: 'queue', label: 'Ver fila de reprodução', icon: <ListMusic size={18} />, onSelect: showQueue },
        { key: 'pl', label: 'Adicionar à playlist', icon: <ListPlus size={18} />, onSelect: () => openAddToPlaylist(track) },
        { key: 'file', label: 'Baixar arquivo .m4a', icon: <FileAudio size={18} />, onSelect: () => void exportFile(track) },
        {
          key: 'artist',
          label: 'Ir para o artista',
          icon: <UserRound size={18} />,
          onSelect: () => {
            close();
            router.push(artistHref(artistName));
          },
        },
      ]}
    />
  ) : null;

  const tabs: Array<{ value: NowPlayingTab; label: string; content: React.ReactNode }> = track
    ? [
        { value: 'upnext', label: 'A seguir', content: <QueuePanel onClose={close} /> },
        {
          value: 'lyrics',
          label: 'Letras',
          content: <LyricsViewer trackId={track.id} title={track.title} artist={track.artist} duration={track.duration} artworkUri={track.thumbnailUrl} />,
        },
        { value: 'related', label: 'Relacionados', content: <RelatedPanel trackId={track.id} title={track.title} artist={track.artist} /> },
      ]
    : [];

  return (
    <RD.Root open={open && Boolean(track)} onOpenChange={(o) => (!o ? close() : undefined)}>
      <AnimatePresence>
        {open && track ? (
          <RD.Portal forceMount>
            <RD.Content forceMount asChild aria-describedby={undefined}>
              <motion.div
                initial={reduced ? { opacity: 0 } : { transform: 'translateY(100%)' }}
                animate={reduced ? { opacity: 1 } : { transform: 'translateY(0%)' }}
                exit={reduced ? { opacity: 0 } : { transform: 'translateY(100%)' }}
                transition={{ duration: (open ? transitions.fullSheetInMs : transitions.fullSheetOutMs) / 1000, ease: EASE_OUT }}
                className="fixed inset-0 z-[58] flex h-dvh flex-col text-text outline-none"
              >
                <div ref={sheetRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
                <div
                  aria-hidden
                  className="absolute inset-0 max-lg:hidden"
                  style={{ background: `linear-gradient(to bottom, ${palette.topColor} 0%, ${palette.bottomColor} 55%, #030303 100%)` }}
                />
                <AmbientGlowBackground artworkUri={track.thumbnailUrl} displayUri={glowUrl} className="lg:hidden" />
                {/* Header (arrastar para baixo fecha) */}
                <div
                  className="relative z-10 flex min-h-[52px] shrink-0 touch-none items-center gap-3 px-[18px] pb-3 pt-[calc(10px+env(safe-area-inset-top))] select-none"
                  onPointerDown={onHeaderPointerDown}
                  onPointerMove={onHeaderPointerMove}
                  onPointerUp={(e) => endDrag(e, false)}
                  onPointerCancel={(e) => endDrag(e, true)}
                >
                  {/* Alça: sinaliza que dá para arrastar para baixo (mobile) */}
                  <span aria-hidden className="absolute left-1/2 top-[calc(4px+env(safe-area-inset-top))] h-1 w-9 -translate-x-1/2 rounded-full bg-[rgba(255,255,255,0.28)] lg:hidden" />
                  <RD.Close asChild>
                    <IconButton label="Fechar tocando agora">
                      <ChevronDown size={28} />
                    </IconButton>
                  </RD.Close>
                  <div className="min-w-0 flex-1 text-center">
                    <RD.Title className="truncate text-caption font-medium text-text lg:text-track">{playlistName ? `Tocando da playlist ${playlistName}` : 'Tocando agora'}</RD.Title>
                    <p className="truncate text-track font-semibold text-text lg:hidden">{track.title}</p>
                  </div>
                  <span className="lg:hidden">
                    <IconButton label="Ver fila de reprodução" onClick={showQueue}>
                      <ListMusic size={22} />
                    </IconButton>
                  </span>
                  <span className="hidden lg:block">{moreMenu}</span>
                </div>

                <div className="relative z-10 min-h-0 flex-1 overflow-y-auto lg:mx-auto lg:grid lg:w-full lg:max-w-[1400px] lg:grid-cols-[440px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-12 lg:overflow-hidden lg:px-12 xl:gap-20 xl:px-20">
                  {/* Esquerda: capa + controles */}
                  <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-4 px-5 pb-6 pt-3 lg:max-w-none lg:justify-center lg:gap-3 lg:overflow-y-auto lg:px-0 lg:pt-0">
                    <Artwork src={track.thumbnailUrl} playing={playing} />
                    <div className="flex w-full max-w-[340px] items-center gap-4 py-1.5 lg:max-w-none">
                      <div className="min-w-0 flex-1">
                        <MarqueeText text={track.title} className="text-[22px] leading-7 font-bold tracking-[-0.3px] text-text lg:text-display" />
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            router.push(artistHref(artistName));
                          }}
                          className="mt-[3px] flex max-w-full items-center gap-1.5 truncate rounded-sm text-[15px] leading-5 font-medium text-secondary transition-colors duration-150 ease-out-sonary hover:text-text hover:underline"
                        >
                          <span className="truncate">{track.artist}</span>
                          <SourceBadge />
                        </button>
                      </div>
                      <FavoriteButton track={track} isFavorite={isFav} iconSize={26} />
                    </div>
                    <Scrubber className="w-full max-w-[340px] lg:max-w-none" />
                    <div className="w-full max-w-[350px] py-1 lg:max-w-none">
                      <NowPlayingControls />
                    </div>
                    <div className="flex w-full max-w-[340px] items-center justify-center gap-2 lg:max-w-none">
                      <button
                        type="button"
                        onClick={() => openAddToPlaylist(track)}
                        className="press inline-flex h-11 items-center gap-2 rounded-full bg-additive px-4 text-caption font-semibold text-text hover:bg-[rgba(255,255,255,0.16)]"
                      >
                        <ListPlus size={16} aria-hidden /> <span className="lg:hidden">Playlist</span>
                        <span className="hidden lg:inline">Adicionar à playlist</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveOffline(track)}
                        disabled={isDl}
                        className="press inline-flex h-11 items-center gap-2 rounded-full bg-additive px-4 text-caption font-semibold text-text hover:bg-[rgba(255,255,255,0.16)] disabled:opacity-100"
                      >
                        {isDl ? (
                          <>
                            <CheckCircle2 size={16} className="text-success" aria-hidden /> Salva offline
                          </>
                        ) : dl?.status === 'downloading' ? (
                          <>
                            <Loader2 size={16} className="spin" aria-hidden /> {dl.progress >= 0 ? `${Math.round(dl.progress * 100)}%` : 'Baixando…'}
                          </>
                        ) : dl?.status === 'pending' ? (
                          <>
                            <ArrowDownToLine size={16} aria-hidden /> Na fila
                          </>
                        ) : (
                          <>
                            <ArrowDownToLine size={16} aria-hidden /> Salvar offline
                          </>
                        )}
                      </button>
                      <span className="lg:hidden">{moreMenu}</span>
                    </div>
                    <LyricsPeek track={track} onOpen={() => showTab('lyrics')} />
                  </div>

                  {/* Direita (desktop) / abaixo (mobile): abas */}
                  <div ref={tabsRef} className="min-h-[70dvh] bg-surface max-lg:rounded-t-sheet lg:h-full lg:min-h-0 lg:bg-transparent lg:pb-6">
                    <Tabs label="Seções do tocando agora" value={tab} onValueChange={setTab} tabs={tabs} className="h-full" />
                  </div>
                </div>
                </div>
              </motion.div>
            </RD.Content>
          </RD.Portal>
        ) : null}
      </AnimatePresence>
    </RD.Root>
  );
}


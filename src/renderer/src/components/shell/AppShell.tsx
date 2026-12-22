/**
 * Persistent Layout Shell (§7.7): nunca re-monta entre rotas → áudio, fila e estado intactos (P6).
 * Responsividade só por CSS (Sidebar e TabBar sempre renderizados, escondidos por breakpoint).
 */
import type { ReactNode } from 'react';
import { AppProviders } from './AppProviders';
import { PlayerEngineHost } from './PlayerEngineHost';
import { DesktopSidebar } from './DesktopSidebar';
import { NavigationTabBar } from './NavigationTabBar';
import { MobileMenuSheet } from './MobileMenuSheet';
import { ToastViewport } from '@/components/ui/Toast';
import { PersistentMiniPlayer } from '@/components/player/PersistentMiniPlayer';
import { NowPlayingDrawer } from '@/components/player/NowPlayingDrawer';
import { DownloadQueueModal } from '@/components/downloads/DownloadQueueModal';
import { BackupRestoreDialog } from '@/components/downloads/BackupRestoreDialog';
import { HistoryDialog } from '@/components/library/HistoryDialog';
import { AddToPlaylistDialog } from '@/components/library/AddToPlaylistDialog';
import { MusicSourceDialog } from '@/components/source/MusicSourceDialog';
import { CreatePlaylistDialog } from '@/components/library/EditPlaylistDialog';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-chip focus:bg-text focus:px-3 focus:py-2 focus:text-inverse">
        Pular para o conteúdo
      </a>
      <PlayerEngineHost />
      <div className="min-h-dvh md:grid md:grid-cols-[auto_1fr]">
        <DesktopSidebar className="hidden md:flex" />
        <main id="content" className="relative min-w-0 pb-[calc(56px+56px+12px+env(safe-area-inset-bottom))] md:pb-[calc(var(--player-bar-h)+16px)]">
          {children}
        </main>
      </div>
      <PersistentMiniPlayer />
      <NavigationTabBar />
      <NowPlayingDrawer />
      <MobileMenuSheet />
      <DownloadQueueModal />
      <HistoryDialog />
      <BackupRestoreDialog />
      <AddToPlaylistDialog />
      <CreatePlaylistDialog />
      <MusicSourceDialog />
      <ToastViewport />
    </AppProviders>
  );
}

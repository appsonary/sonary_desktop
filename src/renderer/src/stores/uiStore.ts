/**
 * Estado de UI global (sem `persist`: hidratação vem do AppProviders após o mount, EC-7.7).
 */
import { create } from 'zustand';

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  /** ms; 0 = persistente */
  durationMs: number;
  action?: { label: string; onClick: () => void };
}

export type NowPlayingTab = 'upnext' | 'lyrics' | 'related';

interface UiState {
  nowPlayingOpen: boolean;
  nowPlayingTab: NowPlayingTab;
  mobileMenuOpen: boolean;
  downloadQueueOpen: boolean;
  historyOpen: boolean;
  backupOpen: boolean;
  addToPlaylistTrack: { id: string; title: string; artist: string; duration: number; thumbnailUrl: string } | null;
  createPlaylistOpen: boolean;
  sourceOpen: boolean;
  sidebarCollapsed: boolean;
  searchFocusTick: number;
  toasts: ToastItem[];
  openNowPlaying(tab?: NowPlayingTab): void;
  closeNowPlaying(): void;
  setNowPlayingTab(tab: NowPlayingTab): void;
  setMobileMenuOpen(open: boolean): void;
  setDownloadQueueOpen(open: boolean): void;
  setHistoryOpen(open: boolean): void;
  setBackupOpen(open: boolean): void;
  setAddToPlaylistTrack(track: UiState['addToPlaylistTrack']): void;
  setCreatePlaylistOpen(open: boolean): void;
  setSourceOpen(open: boolean): void;
  setSidebarCollapsed(collapsed: boolean): void;
  requestSearchFocus(): void;
  showToast(message: string, variant?: ToastVariant, opts?: { durationMs?: number; action?: ToastItem['action'] }): number;
  dismissToast(id: number): void;
}

/** Paridade com o auto-dismiss do app: 3000 ms (sucesso/info), 4500 ms (erro). */
export const TOAST_DURATION = { success: 3000, info: 3000, error: 4500 } as const;
const MAX_TOASTS = 3;
let toastSeq = 0;

export const useUiStore = create<UiState>((set, get) => ({
  nowPlayingOpen: false,
  nowPlayingTab: 'upnext',
  mobileMenuOpen: false,
  downloadQueueOpen: false,
  historyOpen: false,
  backupOpen: false,
  addToPlaylistTrack: null,
  createPlaylistOpen: false,
  sourceOpen: false,
  sidebarCollapsed: false,
  searchFocusTick: 0,
  toasts: [],
  openNowPlaying: (tab) => set((s) => ({ nowPlayingOpen: true, nowPlayingTab: tab ?? s.nowPlayingTab })),
  closeNowPlaying: () => set({ nowPlayingOpen: false }),
  setNowPlayingTab: (tab) => set({ nowPlayingTab: tab }),
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),
  setDownloadQueueOpen: (open) => set({ downloadQueueOpen: open }),
  setHistoryOpen: (open) => set({ historyOpen: open }),
  setBackupOpen: (open) => set({ backupOpen: open }),
  setAddToPlaylistTrack: (track) => set({ addToPlaylistTrack: track }),
  setCreatePlaylistOpen: (open) => set({ createPlaylistOpen: open }),
  setSourceOpen: (open) => set({ sourceOpen: open }),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  requestSearchFocus: () => set((s) => ({ searchFocusTick: s.searchFocusTick + 1 })),
  showToast(message, variant = 'success', opts = {}) {
    const id = ++toastSeq;
    const durationMs = opts.durationMs ?? TOAST_DURATION[variant];
    const item: ToastItem = { id, message, variant, durationMs, action: opts.action };
    set((s) => ({ toasts: [...s.toasts.filter((t) => t.message !== message), item].slice(-MAX_TOASTS) }));
    if (durationMs > 0) setTimeout(() => get().dismissToast(id), durationMs);
    return id;
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function toast(message: string, variant: ToastVariant = 'success', opts?: { durationMs?: number; action?: ToastItem['action'] }): number {
  return useUiStore.getState().showToast(message, variant, opts);
}

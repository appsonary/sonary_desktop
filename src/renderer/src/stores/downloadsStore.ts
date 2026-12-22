/** Projeção da fila de downloads (DownloadQueueController) para a UI. */
import { create } from 'zustand';
import type { DownloadQueueItem } from '@/services/downloads/downloadQueue';

interface DownloadsState {
  items: DownloadQueueItem[];
  byId: Map<string, DownloadQueueItem>;
  setItems(items: DownloadQueueItem[]): void;
}

export const useDownloadsStore = create<DownloadsState>((set) => ({
  items: [],
  byId: new Map(),
  setItems: (items) => set({ items, byId: new Map(items.map((i) => [i.track.id, i])) }),
}));

export function useDownloadItem(trackId: string | undefined): DownloadQueueItem | undefined {
  return useDownloadsStore((s) => (trackId ? s.byId.get(trackId) : undefined));
}

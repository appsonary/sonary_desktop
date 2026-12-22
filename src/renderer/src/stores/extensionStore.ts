/** Projeção do estado da fonte de músicas (a verdade fica no processo principal). */
import { create } from 'zustand';
import type { ExtensionSnapshot } from '@shared/ipc';
import { clearCatalogClientCache } from '@/services/catalogClient';
import { getStreamResolver } from '@/services/stream/streamResolver';
import { setMediaRules } from '@/shared/mediaRules';

export const useExtensionStore = create<ExtensionSnapshot>(() => ({ status: 'not_installed', installed: null, error: null }));

/** Há uma fonte pronta (ou quase) para buscar e tocar online. */
export const selectHasSource = (s: ExtensionSnapshot): boolean => s.status === 'active' || s.status === 'loading';

function apply(next: ExtensionSnapshot): void {
  const before = useExtensionStore.getState();
  setMediaRules(next.installed?.manifest.syncRules);
  if (before.installed?.manifest.sha256 !== next.installed?.manifest.sha256) {
    clearCatalogClientCache();
    getStreamResolver().clear();
  }
  useExtensionStore.setState(next, true);
}

export async function startExtensionStore(): Promise<void> {
  window.sonary.extension.onChange(apply);
  apply(await window.sonary.extension.get());
}

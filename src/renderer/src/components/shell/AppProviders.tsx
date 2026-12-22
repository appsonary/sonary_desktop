/**
 * Providers e efeitos de plataforma montados uma vez (após o mount, EC-7):
 * invalidação L1 entre abas, revoke de blob: no pagehide, fila de downloads (líder), sidebar
 * persistida, aviso de nova versão do banco.
 */
import { useEffect, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { installCrossTabInvalidation } from '@/services/db/l1Cache';
import { getJsonSetting, SETTINGS_KEYS } from '@/services/db/settings';
import { installPagehideRevoke } from '@/services/storage/objectUrlRegistry';
import { getDownloadQueueController } from '@/services/downloads/downloadQueue';
import { toast, useUiStore } from '@/stores/uiStore';
import { useDownloadsStore } from '@/stores/downloadsStore';

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => {
    installCrossTabInvalidation();
    installPagehideRevoke();

    const controller = getDownloadQueueController({
      onCompleted: ({ title }) => toast(`"${title}" salva em Baixadas`, 'success'),
      onFailed: ({ title, reason }) => toast(`Falha ao baixar "${title}": ${reason}`, 'error'),
    });
    const offQueue = controller.subscribeDownloadQueue((items) => useDownloadsStore.getState().setItems(items));
    void controller.hydrateDownloadQueue();

    void getJsonSetting<boolean>(SETTINGS_KEYS.sidebarCollapsed).then((v) => {
      if (typeof v === 'boolean') useUiStore.getState().setSidebarCollapsed(v);
    });
    return () => {
      offQueue();
    };
  }, []);

  return <TooltipProvider>{children}</TooltipProvider>;
}

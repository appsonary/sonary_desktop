import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type ExtensionSnapshot, type SonaryBridge } from '../shared/ipc';

const bridge: SonaryBridge = {
  provider: { call: (method, args) => ipcRenderer.invoke(IPC.providerCall, method, args) },
  stream: { resolve: (id, fresh) => ipcRenderer.invoke(IPC.streamResolve, id, fresh) },
  extension: {
    get: () => ipcRenderer.invoke(IPC.extGet),
    inspect: (url) => ipcRenderer.invoke(IPC.extInspect, url),
    install: () => ipcRenderer.invoke(IPC.extInstall),
    checkUpdate: () => ipcRenderer.invoke(IPC.extCheckUpdate),
    setEnabled: (enabled) => ipcRenderer.invoke(IPC.extSetEnabled, enabled),
    uninstall: () => ipcRenderer.invoke(IPC.extUninstall),
    onChange: (listener) => {
      const on = (_ev: IpcRendererEvent, snap: ExtensionSnapshot) => listener(snap);
      ipcRenderer.on(IPC.extChanged, on);
      return () => ipcRenderer.off(IPC.extChanged, on);
    },
  },
  version: __APP_VERSION__,
};

contextBridge.exposeInMainWorld('sonary', bridge);

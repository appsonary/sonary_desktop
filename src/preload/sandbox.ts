import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';

// Preloads isolados não carregam outros arquivos: os nomes ficam aqui, conferidos pelo TypeScript
const TO_HOST = 'sonary:sandbox-to-host' satisfies typeof IPC.sandboxToHost;
const FROM_HOST = 'sonary:host-to-sandbox' satisfies typeof IPC.hostToSandbox;

contextBridge.exposeInMainWorld('__SONARY_SANDBOX__', {
  post: (msg: unknown) => ipcRenderer.send(TO_HOST, msg),
  onMessage: (cb: (msg: unknown) => void) => {
    ipcRenderer.on(FROM_HOST, (_ev, msg) => cb(msg));
  },
});

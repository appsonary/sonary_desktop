/**
 * Janela oculta onde o código da fonte roda: sandbox do sistema, sem Node, sem cookies, sem disco e sem rede
 * própria. Todo acesso externo passa por `guardedFetch` com os domínios declarados no manifesto.
 */
import path from 'node:path';
import { BrowserWindow, ipcMain, session, type IpcMainEvent } from 'electron';
import { IPC, type ExtensionManifest } from '../../shared/ipc';
import { guardedFetch, readTextLimited } from './firewall';
import { SANDBOX_RUNTIME } from './sandboxRuntime';

const RPC_TIMEOUT_MS = 15_000;
const BOOT_TIMEOUT_MS = 10_000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
export const SANDBOX_SCHEME = 'sonary-extension';
const ORIGIN = `${SANDBOX_SCHEME}://runtime`;
const CSP = `default-src 'none'; script-src ${ORIGIN}`;

export class ProviderError extends Error {
  constructor(
    public readonly code: 'PROVIDER' | 'TIMEOUT' | 'NETWORK',
    message: string
  ) {
    super(message);
  }
}

export interface Sandbox {
  ready: Promise<void>;
  call<T = unknown>(method: string, args: unknown[]): Promise<T>;
  dispose(): void;
}

let seq = 0;

export function createSandbox(manifest: ExtensionManifest, code: string, onCrash: (message: string) => void): Sandbox {
  // Partição em memória e exclusiva: nada persiste nem é compartilhado com a janela principal
  const ses = session.fromPartition(`sonary-extension-${++seq}`);
  const files: Record<string, [string, string]> = {
    '/': ['text/html', '<!doctype html><meta charset="utf-8"><script src="/runtime.js"></script><script src="/bundle.js"></script>'],
    '/runtime.js': ['text/javascript', SANDBOX_RUNTIME],
    '/bundle.js': ['text/javascript', code],
  };
  ses.protocol.handle(SANDBOX_SCHEME, (req) => {
    const file = files[new URL(req.url).pathname];
    if (!file) return new Response(null, { status: 404 });
    return new Response(file[1], { headers: { 'Content-Type': `${file[0]}; charset=utf-8`, 'Content-Security-Policy': CSP } });
  });
  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !details.url.startsWith(`${ORIGIN}/`) }));
  ses.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);

  const win = new BrowserWindow({
    show: false,
    width: 1,
    height: 1,
    webPreferences: {
      session: ses,
      preload: path.join(import.meta.dirname, '../preload/sandbox.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      webgl: false,
      spellcheck: false,
    },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (ev) => ev.preventDefault());
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');

  let disposed = false;
  let rpcSeq = 1;
  const rpcs = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  const fetches = new Map<string, AbortController>();
  let markReady!: () => void;
  let failReady!: (e: Error) => void;
  const ready = new Promise<void>((res, rej) => {
    markReady = res;
    failReady = rej;
  });
  ready.catch(() => {});
  const bootTimer = setTimeout(() => crash('A fonte não respondeu ao iniciar.'), BOOT_TIMEOUT_MS);

  const send = (msg: Record<string, unknown>) => {
    if (!disposed && !wc.isDestroyed()) wc.send(IPC.hostToSandbox, msg);
  };

  async function serveFetch(id: string, url: string, init: { method?: string; headers?: Record<string, string>; body?: string }) {
    const controller = new AbortController();
    fetches.set(id, controller);
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await guardedFetch(url, { method: init?.method, headers: init?.headers, body: init?.body, signal: controller.signal }, manifest.allowedHosts);
      const bodyText = await readTextLimited(res, MAX_RESPONSE_BYTES);
      const headers = Object.fromEntries([...res.headers].filter(([k]) => k !== 'set-cookie'));
      send({ type: 'http_fetch_result', id, payload: { ok: res.ok, status: res.status, statusText: res.statusText, url: res.url || url, headers, bodyText } });
    } catch (err) {
      const e = err as Error;
      send({ type: 'http_fetch_error', id, error: { name: e.name, message: e.message } });
    } finally {
      clearTimeout(timer);
      fetches.delete(id);
    }
  }

  const onMessage = (ev: IpcMainEvent, msg: Record<string, any>) => {
    if (ev.sender !== wc || !msg || typeof msg !== 'object') return;
    if (msg.type === 'ready') {
      clearTimeout(bootTimer);
      markReady();
    } else if (msg.type === 'fatal_error') {
      failReady(new ProviderError('PROVIDER', String(msg.message)));
    } else if (msg.type === 'http_fetch') {
      void serveFetch(String(msg.id), String(msg.url), msg.init);
    } else if (msg.type === 'http_fetch_abort') {
      fetches.get(String(msg.id))?.abort();
    } else if (msg.type === 'rpc_result' || msg.type === 'rpc_error') {
      const rpc = rpcs.get(msg.id);
      if (!rpc) return;
      rpcs.delete(msg.id);
      clearTimeout(rpc.timer);
      if (msg.type === 'rpc_error') rpc.reject(new ProviderError('PROVIDER', String(msg.error?.message ?? 'Erro na fonte de músicas.')));
      else rpc.resolve(JSON.parse(String(msg.json)));
    }
  };
  ipcMain.on(IPC.sandboxToHost, onMessage);

  function crash(message: string) {
    if (disposed) return;
    dispose();
    onCrash(message);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(bootTimer);
    ipcMain.off(IPC.sandboxToHost, onMessage);
    const gone = new ProviderError('PROVIDER', 'A fonte de músicas foi encerrada.');
    failReady(gone);
    for (const c of fetches.values()) c.abort();
    for (const r of rpcs.values()) {
      clearTimeout(r.timer);
      r.reject(gone);
    }
    rpcs.clear();
    if (!win.isDestroyed()) win.destroy();
  }

  wc.on('render-process-gone', () => crash('A fonte de músicas parou de funcionar.'));
  void win.loadURL(`${ORIGIN}/`).catch((err: Error) => crash(err.message));

  return {
    ready,
    async call<T>(method: string, args: unknown[]): Promise<T> {
      await ready;
      return new Promise<T>((resolve, reject) => {
        const id = rpcSeq++;
        const timer = setTimeout(() => {
          rpcs.delete(id);
          reject(new ProviderError('TIMEOUT', 'A fonte de músicas demorou demais para responder.'));
        }, RPC_TIMEOUT_MS);
        rpcs.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
        send({ type: 'rpc_call', id, method, args });
      });
    },
    dispose,
  };
}

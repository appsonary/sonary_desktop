import fs from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, protocol, session, shell, type IpcMainInvokeEvent } from 'electron';
import { IPC, PROVIDER_METHODS, type IpcErrorCode, type IpcResult } from '../shared/ipc';
import { createExtensionManager, NoSourceError } from './extension/manager';
import { createSandbox, ProviderError, SANDBOX_SCHEME } from './extension/sandbox';
import { createExtensionStore } from './extension/store';
import { createStreamProxy, MEDIA_SCHEME } from './media/streamProxy';

// Os testes usam uma pasta de dados própria
if (!app.isPackaged && process.env.SONARY_USER_DATA) app.setPath('userData', process.env.SONARY_USER_DATA);

const APP_ORIGIN = 'sonary://app';
const DEV_URL = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const RENDERER_DIR = path.join(import.meta.dirname, '../renderer');
const BACKGROUND = '#030303';
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  `media-src 'self' blob: ${MEDIA_SCHEME}:`,
  `connect-src 'self' blob: https: ${MEDIA_SCHEME}:`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
].join('; ');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
};

app.setName('Sonary');
app.setAppUserModelId('com.appsonary.desktop');
protocol.registerSchemesAsPrivileged([
  { scheme: 'sonary', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
  { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  { scheme: SANDBOX_SCHEME, privileges: { standard: true, secure: true } },
]);

let mainWindow: BrowserWindow | null = null;

async function serveApp(request: Request): Promise<Response> {
  const pathname = decodeURIComponent(new URL(request.url).pathname);
  // Rotas da interface (sem extensão) devolvem o index.html
  const relative = path.extname(pathname) ? pathname : '/index.html';
  const file = path.join(RENDERER_DIR, relative);
  if (!file.startsWith(RENDERER_DIR + path.sep)) return new Response(null, { status: 403 });
  try {
    const type = MIME[path.extname(file)] ?? 'application/octet-stream';
    return new Response(await fs.readFile(file), { headers: { 'Content-Type': type, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function errorCode(err: unknown): IpcErrorCode {
  if (err instanceof NoSourceError) return 'NO_SOURCE';
  if (err instanceof ProviderError) return err.code;
  return err instanceof TypeError ? 'NETWORK' : 'PROVIDER';
}

/** Só a janela do Sonary fala com o processo principal, e erros voltam como dado. */
function handle<T>(channel: string, run: (...args: any[]) => Promise<T>): void {
  ipcMain.handle(channel, async (ev: IpcMainInvokeEvent, ...args): Promise<IpcResult<T>> => {
    if (ev.sender !== mainWindow?.webContents || ev.senderFrame !== ev.sender.mainFrame) throw new Error('Origem não autorizada.');
    try {
      return { ok: true, value: await run(...args) };
    } catch (err) {
      return { ok: false, code: errorCode(err), message: err instanceof Error ? err.message : String(err) };
    }
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,
    minHeight: 600,
    show: false,
    title: 'Sonary',
    backgroundColor: BACKGROUND,
    icon: path.join(RENDERER_DIR, 'icons/icon-512.png'),
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // A música, a fila e os downloads continuam com a janela minimizada
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  mainWindow = win;
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    mainWindow = null;
    // A janela isolada da fonte é oculta e não pode manter o programa vivo
    app.quit();
  });
  const home = DEV_URL ?? `${APP_ORIGIN}/`;
  win.webContents.on('will-navigate', (ev, url) => {
    if (!url.startsWith(home)) ev.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  void win.loadURL(home);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  void app.whenReady().then(() => {
    nativeTheme.themeSource = 'dark';
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);

    const manager = createExtensionManager({
      store: createExtensionStore(path.join(app.getPath('userData'), 'extension')),
      startSandbox: createSandbox,
      defaultSourceUrl: __DEFAULT_SOURCE_URL__,
      onChange: (snap) => {
        if (snap.status !== 'active') streams.clear();
        mainWindow?.webContents.send(IPC.extChanged, snap);
      },
    });
    const streams = createStreamProxy({ call: manager.call, allowedHosts: manager.allowedHosts });

    protocol.handle('sonary', serveApp);
    protocol.handle(MEDIA_SCHEME, streams.handle);
    const allowed = new Set(['persistent-storage', 'clipboard-sanitized-write', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));

    handle(IPC.providerCall, async (method: string, args: unknown[]) => {
      if (!(PROVIDER_METHODS as readonly string[]).includes(method) || !Array.isArray(args)) throw new Error('Método não permitido.');
      return manager.call(method, args);
    });
    handle(IPC.streamResolve, (id: string, fresh: boolean) => streams.resolve(String(id), fresh === true));
    ipcMain.handle(IPC.extGet, () => manager.getSnapshot());
    handle(IPC.extInspect, (url: string) => manager.inspect(String(url)));
    handle(IPC.extInstall, () => manager.install());
    handle(IPC.extCheckUpdate, () => manager.checkUpdate());
    handle(IPC.extSetEnabled, (enabled: boolean) => manager.setEnabled(enabled === true));
    handle(IPC.extUninstall, () => manager.uninstall());

    createWindow();
    void manager.hydrate();
    app.on('will-quit', () => manager.dispose());
  });
}

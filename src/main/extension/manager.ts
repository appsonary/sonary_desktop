/** Estado único da fonte de músicas: instalar, ativar, pausar, atualizar, remover e religar após queda. */
import type { ExtensionReview, ExtensionSnapshot } from '../../shared/ipc';
import type { ExtensionStore } from './store';
import type { createSandbox, Sandbox } from './sandbox';

const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 60_000;

export class NoSourceError extends Error {
  constructor() {
    super('Conecte uma fonte de músicas para buscar e ouvir online.');
  }
}

export function createExtensionManager(deps: {
  store: ExtensionStore;
  startSandbox: typeof createSandbox;
  onChange: (s: ExtensionSnapshot) => void;
  /** Definida só na compilação (SONARY_DEFAULT_PROVIDER_URL). Vazia no código aberto. */
  defaultSourceUrl?: string;
}) {
  const { store } = deps;
  let snap: ExtensionSnapshot = { status: 'not_installed', installed: null, error: null };
  let sandbox: Sandbox | null = null;
  let reviewed: ExtensionReview | null = null;
  let restarts: number[] = [];

  const set = (next: Partial<ExtensionSnapshot>) => {
    snap = { ...snap, ...next };
    deps.onChange(snap);
  };
  const stop = () => {
    sandbox?.dispose();
    sandbox = null;
  };

  async function activate(code?: string): Promise<void> {
    stop();
    const record = snap.installed;
    if (!record) return set({ status: 'not_installed', error: null });
    if (!record.enabled) return set({ status: 'disabled', error: null });
    set({ status: 'loading', error: null });
    try {
      const bundle = code ?? (await store.readVerifiedBundle(record));
      const box = deps.startSandbox(record.manifest, bundle, (message) => {
        if (sandbox !== box) return;
        sandbox = null;
        const now = Date.now();
        restarts = [...restarts.filter((t) => now - t < RESTART_WINDOW_MS), now];
        if (restarts.length <= MAX_RESTARTS) void activate();
        else set({ status: 'error', error: message });
      });
      sandbox = box;
      await box.ready;
      if (sandbox === box) set({ status: 'active' });
    } catch (err) {
      // Uma troca ou reinício em andamento já cuida do próximo estado
      if (snap.installed === record && snap.status === 'loading') set({ status: 'error', error: (err as Error).message });
    }
  }

  return {
    getSnapshot: () => snap,
    async hydrate() {
      snap = { ...snap, installed: await store.load() };
      await activate();
      if (snap.installed || !deps.defaultSourceUrl || (await store.wasSeeded())) return;
      try {
        const review = await store.inspect(deps.defaultSourceUrl, null);
        const { record, code } = await store.install(review, null);
        if (snap.installed) return;
        await store.markSeeded();
        set({ installed: record });
        await activate(code);
      } catch {
        // Sem internet na primeira abertura: tenta de novo na próxima
      }
    },
    async inspect(url: string) {
      reviewed = null;
      return (reviewed = await store.inspect(url, snap.installed));
    },
    async install() {
      if (!reviewed) throw new Error('Revise a fonte antes de instalar.');
      const { record, code } = await store.install(reviewed, snap.installed);
      reviewed = null;
      restarts = [];
      set({ installed: record });
      await activate(code);
      return snap;
    },
    async checkUpdate() {
      if (!snap.installed) throw new NoSourceError();
      const current = snap.installed.manifest;
      const review = await store.inspect(snap.installed.manifestUrl, snap.installed);
      const hasUpdate = review.manifest.sha256 !== current.sha256 || review.manifest.version !== current.version;
      reviewed = hasUpdate ? review : null;
      return { hasUpdate, review };
    },
    async setEnabled(enabled: boolean) {
      if (!snap.installed) throw new NoSourceError();
      const record = { ...snap.installed, enabled };
      await store.save(record);
      restarts = [];
      set({ installed: record });
      await activate();
      return snap;
    },
    async uninstall() {
      stop();
      await store.remove();
      set({ status: 'not_installed', installed: null, error: null });
      return snap;
    },
    allowedHosts: () => snap.installed?.manifest.allowedHosts ?? [],
    call<T>(method: string, args: unknown[]): Promise<T> {
      if (!sandbox) return Promise.reject(snap.status === 'error' ? new Error(snap.error ?? 'Fonte com problema.') : new NoSourceError());
      return sandbox.call<T>(method, args);
    },
    dispose: stop,
  };
}

export type ExtensionManager = ReturnType<typeof createExtensionManager>;

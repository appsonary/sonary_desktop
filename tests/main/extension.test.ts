import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExtensionManager } from '../../src/main/extension/manager';
import { normalizeGitHubManifestUrl, validateManifest } from '../../src/main/extension/manifest';
import { ProviderError, type Sandbox } from '../../src/main/extension/sandbox';
import { createExtensionStore, sha256Hex } from '../../src/main/extension/store';

vi.mock('electron', () => ({ BrowserWindow: class {}, ipcMain: {}, session: {} }));

const CODE = 'globalThis.__SONARY_REGISTER_PROVIDER__({})';
const manifest = (over: Record<string, unknown> = {}) => ({ schemaVersion: 1, id: 'minha-fonte', name: 'Minha Fonte', version: '1.0.0', repo: 'https://github.com/u/r', entry: './bundle.js', sha256: sha256Hex(CODE), allowedHosts: ['api.exemplo.com'], ...over });
const URL_ = 'https://raw.githubusercontent.com/u/r/main/manifest.json';

let dir: string;
let served: { manifest: unknown; code: string };
const fetchImpl = async (url: string) => new Response(url.endsWith('.json') ? JSON.stringify(served.manifest) : served.code);

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonary-ext-'));
  served = { manifest: manifest(), code: CODE };
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

function setup(defaultSourceUrl?: string) {
  const crash: Array<(m: string) => void> = [];
  const startSandbox = vi.fn((_m: unknown, _c: string, onCrash: (m: string) => void): Sandbox => {
    crash.push(onCrash);
    return { ready: Promise.resolve(), call: async (method) => method as never, dispose: vi.fn() };
  });
  const store = createExtensionStore(dir, fetchImpl);
  return { crash, startSandbox, store, manager: createExtensionManager({ store, startSandbox, onChange: () => {}, defaultSourceUrl }) };
}

describe('manifesto', () => {
  it('normaliza links do GitHub e recusa o resto', () => {
    expect(normalizeGitHubManifestUrl('https://github.com/u/r')).toBe('https://github.com/u/r/releases/latest/download/manifest.json');
    expect(normalizeGitHubManifestUrl('https://github.com/u/r/blob/main/dist/manifest.json')).toBe('https://raw.githubusercontent.com/u/r/main/dist/manifest.json');
    expect(normalizeGitHubManifestUrl('https://github.com/u/r/tree/main/dist')).toBe('https://raw.githubusercontent.com/u/r/main/dist/manifest.json');
    for (const u of ['', 'x', 'http://github.com/u/r', 'https://evil.com/manifest.json', 'https://github.com.evil.com/u/r']) expect(() => normalizeGitHubManifestUrl(u), u).toThrow();
  });

  it('valida os campos', () => {
    expect(validateManifest(manifest()).allowedHosts).toEqual(['api.exemplo.com']);
    for (const bad of [{ schemaVersion: 2 }, { id: '../x' }, { sha256: 'abc' }, { allowedHosts: [] }, { allowedHosts: ['127.0.0.1'] }, { allowedHosts: ['localhost'] }, { allowedHosts: ['*'] }, { repo: 'https://evil.com/u/r' }]) expect(() => validateManifest(manifest(bad)), JSON.stringify(bad)).toThrow();
  });
});

describe('ciclo de vida da fonte', () => {
  it('começa vazio e sem fonte embutida', async () => {
    const { manager } = setup('');
    await manager.hydrate();
    expect(manager.getSnapshot().status).toBe('not_installed');
    await expect(manager.call('searchArtists', [])).rejects.toThrow('Conecte uma fonte');
  });

  it('só instala depois da revisão, e reabre conferindo o arquivo', async () => {
    const a = setup();
    await expect(a.manager.install()).rejects.toThrow('Revise');
    await a.manager.inspect(URL_);
    expect((await a.manager.install()).status).toBe('active');
    const b = setup();
    await b.manager.hydrate();
    expect(b.manager.getSnapshot().status).toBe('active');
    await fs.appendFile(path.join(dir, 'bundle.js'), '//x');
    const c = setup();
    await c.manager.hydrate();
    expect(c.manager.getSnapshot()).toMatchObject({ status: 'error' });
    expect(c.startSandbox).not.toHaveBeenCalled();
  });

  it('SHA-256 diferente cancela sem trocar a fonte atual', async () => {
    const { manager } = setup();
    await manager.inspect(URL_);
    await manager.install();
    served = { manifest: manifest({ version: '2.0.0' }), code: CODE + '//adulterado' };
    expect((await manager.checkUpdate()).hasUpdate).toBe(true);
    await expect(manager.install()).rejects.toThrow('SHA-256');
    expect(manager.getSnapshot()).toMatchObject({ status: 'active', installed: { manifest: { version: '1.0.0' } } });
  });

  it('entry fora do GitHub é recusado', async () => {
    served.manifest = manifest({ entry: 'https://evil.com/b.js' });
    await expect(setup().manager.inspect(URL_)).rejects.toThrow('GitHub');
  });

  it('pausa, reativa e remove', async () => {
    const { manager } = setup();
    await manager.inspect(URL_);
    await manager.install();
    expect((await manager.setEnabled(false)).status).toBe('disabled');
    await expect(manager.call('x', [])).rejects.toThrow('Conecte');
    expect((await manager.setEnabled(true)).status).toBe('active');
    expect((await manager.uninstall()).installed).toBeNull();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('religa após queda e desiste depois de 3 em um minuto', async () => {
    const { manager, crash, startSandbox } = setup();
    await manager.inspect(URL_);
    await manager.install();
    for (let i = 0; i < 4; i++) {
      crash.at(-1)!('parou');
      await vi.waitFor(() => expect(manager.getSnapshot().status).not.toBe('loading'));
    }
    expect(startSandbox).toHaveBeenCalledTimes(4);
    expect(manager.getSnapshot()).toMatchObject({ status: 'error', error: 'parou' });
  });

  it('fonte padrão do build: instala uma vez e não volta se for removida', async () => {
    const a = setup(URL_);
    await a.manager.hydrate();
    expect(a.manager.getSnapshot().status).toBe('active');
    await a.manager.uninstall();
    const b = setup(URL_);
    await b.manager.hydrate();
    expect(b.manager.getSnapshot().status).toBe('not_installed');
  });

  it('ProviderError mantém o código', () => expect(new ProviderError('TIMEOUT', 'x').code).toBe('TIMEOUT'));
});

/** Abre o programa compilado, sem internet necessária: a fonte instalada aqui é um exemplo mínimo. */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';

const BUNDLE = `
const faixa = (n) => ({ id: 'faixa_' + n, title: 'Faixa ' + n, artist: 'Artista', duration: 60, formattedDuration: '1:00', thumbnailUrl: '' });
globalThis.__SONARY_REGISTER_PROVIDER__({
  searchTracksPage: async () => ({ tracks: [faixa(1), faixa(2)], artists: [], continuationToken: null }),
  getRelatedContent: async () => {
    const erro = await fetch('https://nao-autorizado.com').then(() => 'passou', (e) => e.message);
    throw new Error(erro + ' require:' + typeof require + ' sonary:' + typeof sonary);
  },
});`;

let dir: string;
let app: ElectronApplication;

test.beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonary-e2e-'));
});
test.afterEach(async () => {
  await app?.close();
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

async function open(): Promise<Page> {
  const { ELECTRON_RUN_AS_NODE: _ignored, ...env } = process.env;
  app = await _electron.launch({ args: ['.'], env: { ...(env as Record<string, string>), SONARY_USER_DATA: dir } });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('sonary://'))).toBe(true);
  return app.windows().find((w) => w.url().startsWith('sonary://'))!;
}

async function search(page: Page) {
  const box = page.getByPlaceholder(/Buscar músicas/).first();
  await box.fill('teste');
  await box.press('Enter');
}

test('sem fonte: convida a conectar e a biblioteca local continua acessível', async () => {
  const page = await open();
  await expect(page.getByText('Nenhuma fonte conectada')).toBeVisible();
  await search(page);
  await page.getByRole('button', { name: 'Conectar fonte' }).click();
  await page.getByLabel('Link da fonte').fill('https://exemplo.com/manifest.json');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('alert')).toContainText('apenas fontes hospedadas no GitHub');
  await page.keyboard.press('Escape');
  await page.locator('aside').getByRole('link', { name: 'Biblioteca' }).click();
  await expect(page.getByRole('heading', { name: 'Sua Biblioteca' })).toBeVisible();
});

test('com fonte: busca pela área isolada, que não alcança rede, Node nem a interface', async () => {
  const manifest = { schemaVersion: 1, id: 'exemplo', name: 'Exemplo', version: '1.0.0', repo: 'https://github.com/u/r', entry: './bundle.js', sha256: createHash('sha256').update(BUNDLE).digest('hex'), allowedHosts: ['api.exemplo.com'] };
  await fs.mkdir(path.join(dir, 'extension'));
  await fs.writeFile(path.join(dir, 'extension/bundle.js'), BUNDLE);
  await fs.writeFile(path.join(dir, 'extension/installed.json'), JSON.stringify({ manifestUrl: 'https://raw.githubusercontent.com/u/r/main/manifest.json', bundleUrl: '', manifest, enabled: true, installedAt: 1, updatedAt: 1 }));
  const page = await open();
  await search(page);
  await expect(page.locator(':text("Faixa 2"):visible').first()).toBeVisible();
  const res = await page.evaluate(() => window.sonary.provider.call('getRelatedContent', ['x']));
  expect(res).toMatchObject({ ok: false });
  expect(JSON.stringify(res)).toContain('não declarado em allowedHosts. require:undefined sonary:undefined');
  expect(await page.evaluate(() => window.sonary.provider.call('getAudioStream' as never, ['x']))).toMatchObject({ ok: false, message: 'Método não permitido.' });
});

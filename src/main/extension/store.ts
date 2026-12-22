/**
 * Instalação e integridade da fonte: revisão antes de instalar, SHA-256 na instalação e em toda abertura,
 * gravação atômica em `<userData>/extension`.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ExtensionReview, InstalledExtension } from '../../shared/ipc';
import { guardedFetch, readTextLimited, type FetchLike } from './firewall';
import { GITHUB_HOSTS, normalizeGitHubManifestUrl, resolveEntryUrl, validateManifest } from './manifest';

const MAX_MANIFEST_BYTES = 128 * 1024;
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024;

export const sha256Hex = (code: string) => createHash('sha256').update(code, 'utf8').digest('hex');

export function createExtensionStore(dir: string, fetchImpl?: FetchLike) {
  const recordFile = path.join(dir, 'installed.json');
  const bundleFile = path.join(dir, 'bundle.js');
  const seededFile = path.join(dir, 'default-seeded');

  async function download(url: string, maxBytes: number): Promise<string> {
    const res = await guardedFetch(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: '*/*' } }, GITHUB_HOSTS, fetchImpl);
    if (!res.ok) throw new Error(`O GitHub não entregou o arquivo (HTTP ${res.status}).`);
    return readTextLimited(res, maxBytes);
  }

  async function writeAtomic(file: string, content: string): Promise<void> {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(`${file}.part`, content, 'utf8');
    await fs.rename(`${file}.part`, file);
  }

  return {
    async inspect(input: string, current: InstalledExtension | null): Promise<ExtensionReview> {
      const manifestUrl = normalizeGitHubManifestUrl(input);
      const raw = await download(manifestUrl, MAX_MANIFEST_BYTES);
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error('O manifest.json recebido não é um JSON válido.');
      }
      const manifest = validateManifest(json);
      return {
        manifestUrl,
        bundleUrl: resolveEntryUrl(manifestUrl, manifest.entry),
        manifest,
        isUpdate: current?.manifest.id === manifest.id,
        isReplacement: Boolean(current && current.manifest.id !== manifest.id),
        previousVersion: current?.manifest.version,
      };
    },

    async install(review: ExtensionReview, current: InstalledExtension | null): Promise<{ record: InstalledExtension; code: string }> {
      const code = await download(review.bundleUrl, MAX_BUNDLE_BYTES);
      if (sha256Hex(code) !== review.manifest.sha256) {
        throw new Error('O código da fonte não confere com a assinatura SHA-256 do manifesto. Instalação cancelada.');
      }
      const now = Date.now();
      const record: InstalledExtension = {
        manifestUrl: review.manifestUrl,
        bundleUrl: review.bundleUrl,
        manifest: review.manifest,
        enabled: true,
        installedAt: review.isUpdate && current ? current.installedAt : now,
        updatedAt: now,
      };
      await writeAtomic(bundleFile, code);
      await writeAtomic(recordFile, JSON.stringify(record));
      return { record, code };
    },

    async load(): Promise<InstalledExtension | null> {
      try {
        const r = JSON.parse(await fs.readFile(recordFile, 'utf8')) as InstalledExtension;
        return { ...r, enabled: r.enabled !== false, manifest: validateManifest(r.manifest) };
      } catch {
        return null;
      }
    },

    async readVerifiedBundle(record: InstalledExtension): Promise<string> {
      const code = await fs.readFile(bundleFile, 'utf8').catch(() => '');
      if (sha256Hex(code) !== record.manifest.sha256) {
        throw new Error('O arquivo da fonte foi alterado ou está corrompido. Instale a fonte novamente.');
      }
      return code;
    },

    save: (record: InstalledExtension) => writeAtomic(recordFile, JSON.stringify(record)),

    /** A fonte padrão do build só é oferecida uma vez: quem a remove não a recebe de volta. */
    wasSeeded: () =>
      fs.access(seededFile).then(
        () => true,
        () => false
      ),
    markSeeded: () => writeAtomic(seededFile, '1'),

    async remove(): Promise<void> {
      await Promise.all([recordFile, bundleFile].map((f) => fs.rm(f, { force: true })));
    },
  };
}

export type ExtensionStore = ReturnType<typeof createExtensionStore>;

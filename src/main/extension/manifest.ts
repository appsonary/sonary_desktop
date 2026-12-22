/** Validação do `manifest.json` e das URLs do GitHub. Porta de services/mediaExtensionManager.ts do app. */
import type { ExtensionManifest, ExtensionSyncRules } from '../../shared/ipc';
import { isPrivateOrLocalHost } from './firewall';

export const GITHUB_HOSTS = ['github.com', 'raw.githubusercontent.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];

const MAX_ALLOWED_HOSTS = 50;
const SAFE_ID = /^[a-zA-Z0-9_-]{3,64}$/;
const SHA256_HEX = /^[a-f0-9]{64}$/;
const GITHUB_REPO = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/i;
const HOST_PATTERN = /^(\*\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeGitHubManifestUrl(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) throw new Error('Cole o link do GitHub da fonte de músicas para continuar.');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Link inválido. Informe um link completo começando com https://');
  }
  if (parsed.protocol !== 'https:') throw new Error('Apenas links HTTPS são aceitos.');
  const host = parsed.hostname.toLowerCase();
  if (!GITHUB_HOSTS.includes(host)) throw new Error('Por segurança, apenas fontes hospedadas no GitHub são aceitas.');

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'raw.githubusercontent.com') {
    if (parts.length < 4) throw new Error('Link incompleto. Informe o caminho até o manifest.json.');
    return parsed.pathname.endsWith('.json') ? parsed.toString() : `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}/manifest.json`;
  }
  if (host === 'github.com') {
    if (parts.length < 2) throw new Error('Informe um repositório válido: https://github.com/usuario/repositorio');
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    const raw = `https://raw.githubusercontent.com/${owner}/${repo}`;
    if (parts[2] === 'blob' && parts.length >= 5) return `${raw}/${parts.slice(3).join('/')}`;
    if (parts[2] === 'tree' && parts.length >= 4) return `${raw}/${parts.slice(3).join('/')}/manifest.json`;
    if (parts[2] === 'releases' && parsed.pathname.endsWith('.json')) return parsed.toString();
    if (parts.length === 2 || parts[2] === 'releases') return `https://github.com/${owner}/${repo}/releases/latest/download/manifest.json`;
  }
  if (!parsed.pathname.endsWith('.json')) throw new Error('O link precisa apontar para um repositório do GitHub ou um manifest.json.');
  return parsed.toString();
}

export function resolveEntryUrl(manifestUrl: string, entry: string): string {
  let resolved: URL;
  try {
    resolved = new URL(entry, manifestUrl);
  } catch {
    throw new Error('Manifesto inválido: "entry" malformado.');
  }
  if (resolved.protocol !== 'https:' || !GITHUB_HOSTS.includes(resolved.hostname.toLowerCase())) {
    throw new Error('Por segurança, o código da fonte ("entry") também precisa estar no GitHub via HTTPS.');
  }
  return resolved.toString();
}

function text(value: unknown, field: string, max: number): string {
  const out = typeof value === 'string' ? value.trim() : '';
  if (!out || out.length > max) throw new Error(`Manifesto inválido: "${field}" é obrigatório (máx. ${max} caracteres).`);
  return out;
}

function list(value: unknown, maxItems: number, maxLen: number): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter((v) => v !== '' && v.length <= maxLen)
    .slice(0, maxItems);
}

function hosts(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('Manifesto inválido: "allowedHosts" deve listar ao menos 1 domínio público.');
  if (value.length > MAX_ALLOWED_HOSTS) throw new Error(`Manifesto inválido: limite de ${MAX_ALLOWED_HOSTS} domínios em allowedHosts.`);
  const out = new Set<string>();
  for (const item of value) {
    const host = typeof item === 'string' ? item.trim().toLowerCase() : '';
    if (!HOST_PATTERN.test(host) || isPrivateOrLocalHost(host.replace(/^\*\./, ''))) {
      throw new Error(`Domínio não permitido em allowedHosts: "${String(item)}".`);
    }
    out.add(host);
  }
  return [...out];
}

function rules(raw: unknown): ExtensionSyncRules | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const template = typeof r.fallbackArtworkTemplate === 'string' ? r.fallbackArtworkTemplate.trim() : '';
  return {
    mediaIdPattern: typeof r.mediaIdPattern === 'string' && r.mediaIdPattern.length <= 64 ? r.mediaIdPattern.trim() : undefined,
    directLinkHosts: list(r.directLinkHosts, 20, 80),
    directLinkQueryParams: list(r.directLinkQueryParams, 10, 32),
    directLinkPathPrefixes: list(r.directLinkPathPrefixes, 20, 40),
    letterboxThumbSubstrings: list(r.letterboxThumbSubstrings, 15, 64),
    fallbackArtworkTemplate: template.startsWith('https://') && template.includes('{id}') ? template : undefined,
  };
}

export function validateManifest(raw: unknown): ExtensionManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Manifesto da fonte inválido (esperado um objeto JSON).');
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== 1) throw new Error(`Versão de manifesto não suportada (${String(o.schemaVersion)}).`);
  const id = text(o.id, 'id', 64);
  if (!SAFE_ID.test(id)) throw new Error('Manifesto inválido: "id" deve ter de 3 a 64 letras, números, "-" ou "_".');
  const repo = text(o.repo, 'repo', 200);
  if (!GITHUB_REPO.test(repo)) throw new Error('Manifesto inválido: "repo" deve apontar para https://github.com/usuario/repositorio.');
  const sha256 = text(o.sha256, 'sha256', 64).toLowerCase();
  if (!SHA256_HEX.test(sha256)) throw new Error('Manifesto inválido: "sha256" deve ter 64 caracteres hexadecimais.');
  return {
    schemaVersion: 1,
    id,
    name: text(o.name, 'name', 80),
    version: text(o.version, 'version', 32),
    description: typeof o.description === 'string' ? o.description.trim().slice(0, 240) : undefined,
    repo,
    entry: text(o.entry, 'entry', 512),
    sha256,
    allowedHosts: hosts(o.allowedHosts),
    syncRules: rules(o.syncRules),
  };
}

/**
 * Regras declaradas pela fonte instalada (`syncRules` do manifesto): links diretos e capas com tarja.
 * O Sonary não conhece nenhum serviço; sem fonte, nada é reconhecido. Porta de createDeclarativeSyncHelpers do app.
 */
import type { ExtensionSyncRules } from '@shared/ipc';

let rules: ExtensionSyncRules = {};

export function setMediaRules(next?: ExtensionSyncRules | null): void {
  rules = next ?? {};
}

function isValidMediaId(candidate: string | null | undefined): candidate is string {
  if (!candidate) return false;
  // Só o tamanho do padrão é usado: expressões vindas de fora nunca são compiladas (evita ReDoS)
  const m = /\{(\d+)(?:,(\d+))?\}/.exec(rules.mediaIdPattern ?? '');
  const min = m ? Number(m[1]) : 8;
  const max = m ? Number(m[2] ?? m[1]) : 64;
  return candidate.length >= min && candidate.length <= Math.min(max, 128) && /^[a-zA-Z0-9_-]+$/.test(candidate);
}

export function extractDirectMediaId(input: string): string | null {
  const trimmed = (input || '').trim();
  const hosts = (rules.directLinkHosts ?? []).map((h) => h.toLowerCase());
  if (!trimmed || /\s/.test(trimmed) || hosts.length === 0) return null;
  let url = trimmed;
  if (!/^https?:\/\//i.test(url)) {
    if (!hosts.some((h) => url.toLowerCase().startsWith(`${h}/`))) return null;
    url = `https://${url}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!hosts.includes(parsed.hostname.toLowerCase())) return null;
  for (const name of rules.directLinkQueryParams?.length ? rules.directLinkQueryParams : ['id', 'v']) {
    const value = parsed.searchParams.get(name);
    if (isValidMediaId(value)) return value;
  }
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 1) return isValidMediaId(segments[0]) ? segments[0] : null;
  const prefixes = rules.directLinkPathPrefixes?.map((p) => p.toLowerCase());
  if (segments.length >= 2 && (!prefixes?.length || prefixes.includes(segments[0].toLowerCase()))) {
    return isValidMediaId(segments[1]) ? segments[1] : null;
  }
  return null;
}

/** Capas 4:3 com tarjas pretas precisam de recorte. */
export function hasLetterboxArtwork(uri?: string | null): boolean {
  if (!uri) return false;
  const lower = uri.toLowerCase();
  return (rules.letterboxThumbSubstrings ?? []).some((s) => lower.includes(s.toLowerCase()));
}

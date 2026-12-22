/**
 * Release do app Android para o CTA "Baixar App Android (.apk)" (§8.6). Adaptação Leve de
 * sonary_app/services/updater.ts: só leitura de metadados (download/instalação de APK descartados).
 * Cadeia: cache app_settings (24 h) → GitHub API → manifesto appsonary.com → link estático.
 */
import { getJsonSetting, setJsonSetting, SETTINGS_KEYS } from './db/settings';

export const GITHUB_REPO = 'appsonary/sonary_app';
export const FALLBACK_MANIFEST_URL = 'https://appsonary.com/releases/latest.json';
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export interface InstalledAppVersion {
  versionName: string;
  versionCode: number;
}

export interface RemoteReleaseInfo {
  versionName: string;
  versionCode: number | null;
  apkName: string;
  apkUrl: string;
  sha256: string | null;
  sizeBytes: number | null;
  releaseNotes: string;
  releaseUrl: string;
}


export function normalizeVersionName(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .trim();
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeVersionName(a)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersionName(b)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function isNewerRelease(
  installed: InstalledAppVersion,
  remote: Pick<RemoteReleaseInfo, 'versionName' | 'versionCode'>
): boolean {
  if (
    typeof remote.versionCode === 'number' &&
    Number.isInteger(remote.versionCode) &&
    remote.versionCode > 0 &&
    installed.versionCode > 0
  ) {
    if (remote.versionCode !== installed.versionCode) {
      return remote.versionCode > installed.versionCode;
    }
  }
  return compareSemver(remote.versionName, installed.versionName) > 0;
}

export function isTrustedUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host === 'githubusercontent.com' ||
      host.endsWith('.githubusercontent.com') ||
      host === 'appsonary.com' ||
      host.endsWith('.appsonary.com')
    );
  } catch {
    return false;
  }
}


export function staticReleasesUrl(repo: string = GITHUB_REPO): string {
  return `https://github.com/${repo}/releases/latest`;
}

export function parseLatestManifest(raw: unknown, repo: string): RemoteReleaseInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const versionName = normalizeVersionName(String(obj.versionName || ''));
  const apkUrl = typeof obj.apkUrl === 'string' ? obj.apkUrl.trim() : '';
  if (!versionName || !isTrustedUpdateUrl(apkUrl)) return null;

  const rawCode = Number(obj.versionCode);
  const versionCode = Number.isInteger(rawCode) && rawCode > 0 ? rawCode : null;
  const rawSize = Number(obj.sizeBytes);
  const sizeBytes = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : null;
  const sha256 =
    typeof obj.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(obj.sha256.trim())
      ? obj.sha256.trim().toLowerCase()
      : null;

  return {
    versionName,
    versionCode,
    apkName: typeof obj.apkName === 'string' && obj.apkName ? obj.apkName : `sonary-pro-v${versionName}.apk`,
    apkUrl,
    sha256,
    sizeBytes,
    releaseNotes: typeof obj.releaseNotes === 'string' ? obj.releaseNotes.trim() : '',
    releaseUrl:
      typeof obj.releaseUrl === 'string' && isTrustedUpdateUrl(obj.releaseUrl)
        ? obj.releaseUrl
        : `https://github.com/${repo}/releases/latest`,
  };
}

export function parseGitHubApiRelease(raw: unknown, repo: string): RemoteReleaseInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.draft === true) return null;

  const versionName = normalizeVersionName(String(obj.tag_name || obj.name || ''));
  const assets = Array.isArray(obj.assets) ? obj.assets : [];
  const apkAssets = assets.filter(
    (a): a is Record<string, unknown> =>
      Boolean(a && typeof a === 'object' && typeof (a as any).name === 'string' && (a as any).name.toLowerCase().endsWith('.apk'))
  );
  if (!versionName || apkAssets.length === 0) return null;

  const preferredAsset =
    apkAssets.find((a) => String(a.name).toLowerCase().includes('release')) ||
    apkAssets.find((a) => !String(a.name).toLowerCase().includes('debug')) ||
    apkAssets[0];

  const apkUrl = typeof preferredAsset.browser_download_url === 'string' ? preferredAsset.browser_download_url.trim() : '';
  if (!isTrustedUpdateUrl(apkUrl)) return null;

  const rawSize = Number(preferredAsset.size);
  return {
    versionName,
    versionCode: null,
    apkName: String(preferredAsset.name),
    apkUrl,
    sha256: null,
    sizeBytes: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : null,
    releaseNotes: typeof obj.body === 'string' ? obj.body.trim() : '',
    releaseUrl:
      typeof obj.html_url === 'string' && isTrustedUpdateUrl(obj.html_url)
        ? obj.html_url
        : `https://github.com/${repo}/releases/latest`,
  };
}


export type AndroidReleaseSource = 'cache' | 'github' | 'manifest' | 'static';

export interface AndroidReleaseResult {
  release: RemoteReleaseInfo | null;
  source: AndroidReleaseSource;
  /** Sempre presente: link para abrir quando não há release resolvida. */
  fallbackUrl: string;
}

interface CachedRelease {
  fetchedAt: number;
  release: RemoteReleaseInfo;
}

async function fetchJson(url: string, fetchImpl: typeof fetch, headers: Record<string, string>): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // [Web] Só headers CORS-safelisted (sem User-Agent)
    const res = await fetchImpl(url, { signal: controller.signal, headers, credentials: 'omit', mode: 'cors' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface ResolveAndroidReleaseOptions {
  fetchImpl?: typeof fetch;
  now?: number;
  force?: boolean;
  repo?: string;
  manifestUrl?: string;
}

export async function resolveAndroidRelease(opts: ResolveAndroidReleaseOptions = {}): Promise<AndroidReleaseResult> {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = opts.now ?? Date.now();
  const repo = opts.repo ?? GITHUB_REPO;
  const fallbackUrl = staticReleasesUrl(repo);

  if (!opts.force) {
    const cached = await getJsonSetting<CachedRelease>(SETTINGS_KEYS.androidReleaseCache).catch(() => null);
    if (cached?.release && now - cached.fetchedAt < UPDATE_CHECK_INTERVAL_MS) {
      return { release: cached.release, source: 'cache', fallbackUrl };
    }
  }

  const gh = await fetchJson(`https://api.github.com/repos/${repo}/releases/latest`, fetchImpl, { Accept: 'application/vnd.github+json' });
  let release = gh ? parseGitHubApiRelease(gh, repo) : null;
  let source: AndroidReleaseSource = 'github';
  if (!release) {
    const manifest = await fetchJson(opts.manifestUrl ?? FALLBACK_MANIFEST_URL, fetchImpl, { Accept: 'application/json' });
    release = manifest ? parseLatestManifest(manifest, repo) : null;
    source = 'manifest';
  }
  if (!release) return { release: null, source: 'static', fallbackUrl };
  await setJsonSetting(SETTINGS_KEYS.androidReleaseCache, { fetchedAt: now, release } satisfies CachedRelease).catch(() => {});
  return { release, source, fallbackUrl };
}

/** Link de download só se isTrustedUpdateUrl(apkUrl); senão a página da release. */
export function downloadHrefFor(result: AndroidReleaseResult): string {
  const apk = result.release?.apkUrl;
  if (apk && isTrustedUpdateUrl(apk)) return apk;
  return result.release?.releaseUrl ?? result.fallbackUrl;
}

export function firstReleaseNoteLines(notes: string, max = 3): string[] {
  return (notes || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\*\*/g, '').replace(/^[#*\-\s]+/, '').trim())
    .filter((l) => l && !/^full changelog/i.test(l))
    .slice(0, max);
}

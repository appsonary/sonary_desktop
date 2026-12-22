import { afterEach, describe, expect, it } from 'vitest';
import {
  compareSemver,
  downloadHrefFor,
  firstReleaseNoteLines,
  isTrustedUpdateUrl,
  normalizeVersionName,
  parseGitHubApiRelease,
  parseLatestManifest,
  resolveAndroidRelease,
} from '@/services/androidRelease';
import { createFetchRouter, json, type FetchRouter } from '../mocks/fetchRouter';

let router: FetchRouter | undefined;
afterEach(() => router?.restore());

const GH_RELEASE = {
  tag_name: 'v1.0.12',
  draft: false,
  html_url: 'https://github.com/appsonary/sonary_app/releases/tag/v1.0.12',
  body: '## Novidades\n- Letras sincronizadas\n- Correções\n- Mais rápido\n- Extra',
  assets: [
    { name: 'sonary-debug.apk', browser_download_url: 'https://github.com/x/debug.apk', size: 1 },
    { name: 'sonary-pro-release.apk', browser_download_url: 'https://github.com/appsonary/sonary_app/releases/download/v1.0.12/sonary-pro-release.apk', size: 31457280 },
  ],
};

describe('androidRelease (parse/semver/trusted)', () => {
  it('normalizeVersionName e compareSemver', () => {
    expect(normalizeVersionName(' v1.2.3-beta ')).toBe('1.2.3');
    expect(compareSemver('1.0.12', '1.0.9')).toBe(1);
    expect(compareSemver('v1.0', '1.0.0')).toBe(0);
    expect(compareSemver('0.9.9', '1.0.0')).toBe(-1);
  });

  it('isTrustedUpdateUrl', () => {
    expect(isTrustedUpdateUrl('https://github.com/a/b')).toBe(true);
    expect(isTrustedUpdateUrl('https://objects.githubusercontent.com/x.apk')).toBe(true);
    expect(isTrustedUpdateUrl('https://cdn.appsonary.com/x.apk')).toBe(true);
    expect(isTrustedUpdateUrl('http://github.com/a')).toBe(false);
    expect(isTrustedUpdateUrl('https://evil.com/github.com')).toBe(false);
    expect(isTrustedUpdateUrl('lixo')).toBe(false);
  });

  it('parseGitHubApiRelease prefere asset release, ignora draft', () => {
    const r = parseGitHubApiRelease(GH_RELEASE, 'appsonary/sonary_app')!;
    expect(r).toMatchObject({ versionName: '1.0.12', apkName: 'sonary-pro-release.apk', sizeBytes: 31457280 });
    expect(parseGitHubApiRelease({ ...GH_RELEASE, draft: true }, 'r')).toBeNull();
    expect(parseGitHubApiRelease({ ...GH_RELEASE, assets: [{ name: 'x.apk', browser_download_url: 'https://evil.com/x.apk' }] }, 'r')).toBeNull();
  });

  it('parseLatestManifest valida url e sha256', () => {
    const r = parseLatestManifest({ versionName: '1.0.12', versionCode: 14, apkUrl: 'https://appsonary.com/releases/x.apk', sha256: 'A'.repeat(64) }, 'r')!;
    expect(r).toMatchObject({ versionCode: 14, sha256: 'a'.repeat(64), releaseUrl: 'https://github.com/r/releases/latest' });
    expect(parseLatestManifest({ versionName: '1', apkUrl: 'https://evil.com/x.apk' }, 'r')).toBeNull();
  });

  it('firstReleaseNoteLines', () => {
    expect(firstReleaseNoteLines(GH_RELEASE.body)).toEqual(['Novidades', 'Letras sincronizadas', 'Correções']);
  });
});

describe('resolveAndroidRelease (cadeia §8.6)', () => {
  it('GitHub OK → cacheia 24 h', async () => {
    router = createFetchRouter().on('api.github.com', json(GH_RELEASE)).install();
    const r = await resolveAndroidRelease({ now: 1000 });
    expect(r.source).toBe('github');
    expect(downloadHrefFor(r)).toContain('sonary-pro-release.apk');
    const cached = await resolveAndroidRelease({ now: 2000 });
    expect(cached.source).toBe('cache');
    expect(router.calls).toHaveLength(1);
  });

  it('GitHub 403 → manifesto; ambos falhando → link estático', async () => {
    router = createFetchRouter()
      .on('api.github.com', { status: 403 })
      .on('appsonary.com/releases/latest.json', json({ versionName: '1.0.11', apkUrl: 'https://appsonary.com/releases/s.apk' }))
      .install();
    const r = await resolveAndroidRelease({ force: true });
    expect(r.source).toBe('manifest');
    expect(r.release?.versionName).toBe('1.0.11');
    router.restore();
    router = createFetchRouter().fallback(() => ({ status: 500 })).install();
    const s = await resolveAndroidRelease({ force: true });
    expect(s).toMatchObject({ release: null, source: 'static', fallbackUrl: 'https://github.com/appsonary/sonary_app/releases/latest' });
    expect(downloadHrefFor(s)).toBe(s.fallbackUrl);
  });
});

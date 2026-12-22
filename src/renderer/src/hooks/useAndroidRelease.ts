import { useEffect, useState } from 'react';
import { useUserAgent } from './usePlatform';
import { resolveAndroidRelease, staticReleasesUrl, type AndroidReleaseResult } from '@/services/androidRelease';

let shared: Promise<AndroidReleaseResult> | null = null;
function sharedRelease(): Promise<AndroidReleaseResult> {
  if (!shared) shared = resolveAndroidRelease();
  return shared;
}

export type DevicePlatform = 'android' | 'ios' | 'other';

export function detectPlatform(ua: string): DevicePlatform {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))) return 'ios';
  return 'other';
}

export function useAndroidRelease(): { result: AndroidReleaseResult; platform: DevicePlatform; loading: boolean } {
  const [result, setResult] = useState<AndroidReleaseResult>({ release: null, source: 'static', fallbackUrl: staticReleasesUrl() });
  const ua = useUserAgent();
  const platform: DevicePlatform = ua ? detectPlatform(ua) : 'other';
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    sharedRelease()
      .then((r) => {
        if (!cancelled) setResult(r);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return { result, platform, loading };
}

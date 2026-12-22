/**
 * Paleta AAA da capa (§7.5): amostra 16×16 (crop anti-letterbox 13%), LRU 100 + in-flight.
 * Canvas tainted (host sem CORS) → DEFAULT_LYRICS_PALETTE. Blobs offline nunca são tainted.
 */
import { useEffect, useState } from 'react';
import {
  DEFAULT_LYRICS_PALETTE,
  extractLyricsPaletteFromPixels,
  LETTERBOX_CROP_RATIO,
  MAX_PALETTE_CACHE,
  SAMPLE_SIZE,
  type LyricsBackdropPalette,
} from '@/shared/palette';
import { hasLetterboxArtwork } from '@/shared/mediaRules';

const cache = new Map<string, LyricsBackdropPalette>();
const inFlight = new Map<string, Promise<LyricsBackdropPalette | null>>();

function remember(uri: string, palette: LyricsBackdropPalette) {
  if (cache.size >= MAX_PALETTE_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(uri, palette);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('imagem indisponível'));
    img.src = src;
  });
}

export async function samplePalette(uri: string, displayUri = uri): Promise<LyricsBackdropPalette | null> {
  try {
    const img = await loadImage(displayUri);
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_SIZE;
    canvas.height = SAMPLE_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const cropY = hasLetterboxArtwork(uri) ? Math.round(h * LETTERBOX_CROP_RATIO) : 0;
    ctx.drawImage(img, 0, cropY, w, Math.max(1, h - cropY * 2), 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const data = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
    return extractLyricsPaletteFromPixels(data);
  } catch {
    // SecurityError (tainted) ou imagem quebrada
    return null;
  }
}

function getPalette(uri: string, displayUri: string): Promise<LyricsBackdropPalette | null> {
  const hit = cache.get(uri);
  if (hit) return Promise.resolve(hit);
  let pending = inFlight.get(uri);
  if (!pending) {
    pending = samplePalette(uri, displayUri).then((p) => {
      inFlight.delete(uri);
      if (p) remember(uri, p);
      return p;
    });
    inFlight.set(uri, pending);
  }
  return pending;
}

export function useArtworkLyricsPalette(uri?: string | null, displayUri?: string | null): LyricsBackdropPalette {
  const [palette, setPalette] = useState<LyricsBackdropPalette>(() => (uri && cache.get(uri)) || DEFAULT_LYRICS_PALETTE);
  useEffect(() => {
    if (!uri) {
      setPalette(DEFAULT_LYRICS_PALETTE);
      return;
    }
    let cancelled = false;
    void getPalette(uri, displayUri || uri).then((p) => {
      if (!cancelled) setPalette(p ?? DEFAULT_LYRICS_PALETTE);
    });
    return () => {
      cancelled = true;
    };
  }, [uri, displayUri]);
  return palette;
}

export function useArtworkMiniPlayerColor(uri?: string | null, fallback = DEFAULT_LYRICS_PALETTE.miniColor, displayUri?: string | null): string {
  const palette = useArtworkLyricsPalette(uri, displayUri);
  return uri ? palette.miniColor : fallback;
}

export function clearArtworkPaletteCacheForTest(): void {
  cache.clear();
  inFlight.clear();
}

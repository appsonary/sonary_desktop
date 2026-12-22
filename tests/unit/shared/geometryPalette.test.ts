import { describe, expect, it } from 'vitest';
import { computeCropRect, getPanBounds, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from '@/shared/cropGeometry';
import {
  contrastAgainstWhite,
  DEFAULT_LYRICS_PALETTE,
  extractLyricsPaletteFromPixels,
  hexToRgb,
} from '@/shared/palette';
import { mulberry32 } from '@/shared/prng';
import { createTtlCache } from '@/shared/ttlCache';
import { extractDirectMediaId, hasLetterboxArtwork, setMediaRules } from '@/shared/mediaRules';
import { formatScrubberValueText, formatTime, sanitizeFileName } from '@/shared/format';

describe('cropGeometry (porta de flow4)', () => {
  it('constantes', () => {
    expect([MIN_ZOOM, MAX_ZOOM, ZOOM_STEP]).toEqual([1, 3, 0.25]);
  });

  it('computeCropRect calcula a caixa 1:1 com zoom, pan e rotação', () => {
    const base = { imageWidth: 1200, imageHeight: 800, viewportSize: 300, panX: 0, panY: 0 };
    expect(computeCropRect({ ...base, rotation: 0, zoom: 1 })).toEqual({ originX: 200, originY: 0, width: 800, height: 800 });
    expect(computeCropRect({ ...base, rotation: 0, zoom: 1, panX: -75 })).toEqual({ originX: 400, originY: 0, width: 800, height: 800 });
    expect(computeCropRect({ ...base, rotation: 90, zoom: 1 })).toEqual({ originX: 0, originY: 200, width: 800, height: 800 });
    expect(computeCropRect({ ...base, rotation: 0, zoom: 2 })).toEqual({ originX: 400, originY: 200, width: 400, height: 400 });
    expect(computeCropRect({ ...base, imageWidth: 0, rotation: 0, zoom: 1 })).toBeUndefined();
  });

  it('getPanBounds', () => {
    expect(getPanBounds(1200, 800, 300, 1)).toEqual({ baseScale: 0.375, maxX: 75, maxY: 0 });
    expect(getPanBounds(0, 0, 300, 1)).toEqual({ maxX: 0, maxY: 0, baseScale: 1 });
  });
});

describe('palette (porta de LRA-008)', () => {
  const makeSolid = (r: number, g: number, b: number, count = 64) => {
    const arr = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      arr.set([r, g, b, 255], i * 4);
    }
    return arr;
  };

  it('capa azul → fundo azul com contraste ≥ 7:1', () => {
    const p = extractLyricsPaletteFromPixels(makeSolid(30, 110, 220));
    const [r, g, b] = hexToRgb(p.topColor);
    expect(b > r && b > g).toBe(true);
    expect(contrastAgainstWhite(p.topColor)).toBeGreaterThanOrEqual(7);
  });

  it('capa branca com acento teal → teal', () => {
    const px = makeSolid(250, 250, 248, 100);
    for (let i = 0; i < 20; i++) px.set([20, 175, 165], i * 4);
    const p = extractLyricsPaletteFromPixels(px);
    const [r, g, b] = hexToRgb(p.topColor);
    expect(g > r && b > r).toBe(true);
    expect(contrastAgainstWhite(p.topColor)).toBeGreaterThanOrEqual(7);
  });

  it('branco puro → paleta default; amarelo neon é escurecido; Uint8ClampedArray e Float32Array aceitos', () => {
    expect(extractLyricsPaletteFromPixels(makeSolid(255, 255, 255))).toEqual(DEFAULT_LYRICS_PALETTE);
    expect(contrastAgainstWhite(extractLyricsPaletteFromPixels(makeSolid(255, 245, 40)).topColor)).toBeGreaterThanOrEqual(7);
    const clamped = new Uint8ClampedArray(makeSolid(200, 30, 30));
    expect(extractLyricsPaletteFromPixels(clamped).topColor).toMatch(/^#[0-9a-f]{6}$/);
    const floats = Float32Array.from(makeSolid(200, 30, 30), (v) => v / 255);
    expect(extractLyricsPaletteFromPixels(floats).topColor).toBe(extractLyricsPaletteFromPixels(clamped).topColor);
    expect(extractLyricsPaletteFromPixels(new Uint8Array(0))).toEqual(DEFAULT_LYRICS_PALETTE);
  });
});

describe('misc shared', () => {
  it('mulberry32 é determinístico', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('ttlCache expira', () => {
    let now = 0;
    const cache = createTtlCache<number>(100, () => now);
    cache.set('k', 1);
    expect(cache.get('k')).toBe(1);
    now = 100;
    expect(cache.get('k')).toBeUndefined();
  });

  it('mediaRules: sem fonte nada é reconhecido; com fonte valem só as regras dela', () => {
    const link = 'https://musica.exemplo.com/watch?v=abcdefghijk';
    expect(extractDirectMediaId(link)).toBeNull();
    expect(hasLetterboxArtwork('https://img.exemplo.com/tarja.jpg')).toBe(false);
    setMediaRules({ mediaIdPattern: '^[a-z]{11}$', directLinkHosts: ['musica.exemplo.com', 'ex.am'], letterboxThumbSubstrings: ['tarja.jpg'] });
    expect(extractDirectMediaId(link)).toBe('abcdefghijk');
    expect(extractDirectMediaId('ex.am/abcdefghijk')).toBe('abcdefghijk');
    expect(extractDirectMediaId('https://musica.exemplo.com/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(extractDirectMediaId('https://musica.exemplo.com/playlist?list=PL123')).toBeNull();
    expect(extractDirectMediaId('https://outro.com/watch?v=abcdefghijk')).toBeNull();
    expect(extractDirectMediaId('lofi hip hop')).toBeNull();
    expect(hasLetterboxArtwork('https://img.exemplo.com/tarja.jpg')).toBe(true);
    setMediaRules(null);
  });

  it('format', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(NaN)).toBe('00:00');
    expect(formatTime(83)).toBe('01:23');
    expect(formatScrubberValueText(83, 180)).toBe('1 minuto e 23 segundos de 3 minutos');
    expect(sanitizeFileName('AC/DC - Back: In "Black"?')).toBe('AC_DC - Back_ In _Black__');
    expect(sanitizeFileName('x'.repeat(200))).toHaveLength(120);
  });
});

/**
 * Paleta AAA derivada da capa (Reuso Direto de extractLyricsPaletteFromPixels em
 * sonary_app/components/AmbientGlowBackground.tsx). Puro, sem I/O nem DOM.
 * As cores hex deste arquivo são computadas/derivadas e estão na allowlist do check-palette.
 */

export interface LyricsBackdropPalette {
  topColor: string;
  bottomColor: string;
  miniColor: string;
}

export const DEFAULT_LYRICS_PALETTE: LyricsBackdropPalette = {
  topColor: '#242830',
  bottomColor: '#15181E',
  miniColor: '#1C2026',
};

export const MAX_PALETTE_CACHE = 100;
export const SAMPLE_SIZE = 16;
/** Fração cortada em cima e embaixo de capas 4:3 com tarjas (hqdefault/sddefault). */
export const LETTERBOX_CROP_RATIO = 0.13;

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  );
}

export function clampColorForWhiteText(h: number, s: number, targetL: number, maxLuminance: number): string {
  let l = targetL;
  let rgb = hslToRgb(h, s, l);
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  if (lum > maxLuminance) {
    let lo = 0.06;
    let hi = l;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      const cand = hslToRgb(h, s, mid);
      if (relativeLuminance(cand[0], cand[1], cand[2]) > maxLuminance) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    l = lo;
    rgb = hslToRgb(h, s, l);
  }
  return rgbToHex(rgb[0], rgb[1], rgb[2]);
}

/**
 * Extrai a paleta de fundo de letras a partir dos pixels RGBA reais da capa.
 * Ignora pixels quase brancos/pretos ao buscar o matiz dominante para que capas claras
 * não lavem o texto branco nem caiam em cores aleatórias, garantindo contraste WCAG >= 7:1.
 */
export function extractLyricsPaletteFromPixels(
  pixels: Uint8Array | Uint8ClampedArray | Float32Array
): LyricsBackdropPalette {
  const isFloat = pixels instanceof Float32Array;
  const totalPixels = Math.floor(pixels.length / 4);
  if (totalPixels <= 0) return DEFAULT_LYRICS_PALETTE;

  // 12 setores de matiz (30° cada) para evitar cancelar cores opostas numa média cega
  const buckets = Array.from({ length: 12 }, () => ({
    weight: 0,
    sinSum: 0,
    cosSum: 0,
    sSum: 0,
    count: 0,
  }));

  let chromaticPixels = 0;
  let neutralR = 0;
  let neutralG = 0;
  let neutralB = 0;
  let neutralCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const a = isFloat ? pixels[idx + 3] * 255 : pixels[idx + 3];
    if (a < 128) continue;

    const r = isFloat ? pixels[idx] * 255 : pixels[idx];
    const g = isFloat ? pixels[idx + 1] * 255 : pixels[idx + 1];
    const b = isFloat ? pixels[idx + 2] * 255 : pixels[idx + 2];

    const [h, s, l] = rgbToHsl(r, g, b);

    // Acumula base neutra para capas monocromáticas/brancas puras
    if (l >= 0.08 && l <= 0.92) {
      neutralR += r;
      neutralG += g;
      neutralB += b;
      neutralCount++;
    }

    // Filtra branco/preto quase puros para extrair a cor real presente na arte
    if (s < 0.14 || l < 0.08 || l > 0.90) continue;

    chromaticPixels++;
    const bucketIdx = Math.min(11, Math.floor(h * 12));
    const lightnessBonus = 1 - Math.abs(l - 0.5) * 1.1;
    const weight = (0.2 + s * s * 3.0) * Math.max(0.2, lightnessBonus);
    const angle = h * Math.PI * 2;
    const bucket = buckets[bucketIdx];
    bucket.weight += weight;
    bucket.sinSum += Math.sin(angle) * weight;
    bucket.cosSum += Math.cos(angle) * weight;
    bucket.sSum += s * weight;
    bucket.count++;
  }

  // Capa verdadeiramente monocromática (branco/preto/cinza sem cor real)
  if (chromaticPixels < Math.max(2, totalPixels * 0.02)) {
    if (neutralCount > 0) {
      const [nh, ns] = rgbToHsl(
        neutralR / neutralCount,
        neutralG / neutralCount,
        neutralB / neutralCount
      );
      const clampedS = Math.min(ns, 0.12);
      return {
        topColor: clampColorForWhiteText(nh, clampedS, 0.22, 0.075),
        bottomColor: clampColorForWhiteText(nh, clampedS, 0.14, 0.045),
        miniColor: clampColorForWhiteText(nh, clampedS, 0.16, 0.048),
      };
    }
    return DEFAULT_LYRICS_PALETTE;
  }

  let best = buckets[0];
  for (let i = 1; i < buckets.length; i++) {
    if (buckets[i].weight > best.weight) {
      best = buckets[i];
    }
  }

  let meanHue = Math.atan2(best.sinSum, best.cosSum) / (Math.PI * 2);
  if (meanHue < 0) meanHue += 1;
  const meanSat = best.weight > 0 ? best.sSum / best.weight : 0.45;
  const richSat = Math.max(0.32, Math.min(0.68, meanSat * 0.95));

  // Contraste alvo >= 7.5:1 com branco (#FFFFFF -> maxLuminance ~0.082 no topo, ~0.045 na base)
  // e >= 4.5:1 com subtítulo #B3B3B3 no mini player (maxLuminance ~0.050)
  return {
    topColor: clampColorForWhiteText(meanHue, richSat, 0.27, 0.082),
    bottomColor: clampColorForWhiteText(meanHue, Math.min(0.72, richSat * 1.05), 0.17, 0.045),
    miniColor: clampColorForWhiteText(meanHue, Math.min(0.70, richSat * 1.02), 0.19, 0.050),
  };
}

/** Razão de contraste WCAG entre duas luminâncias relativas. */
export function contrastRatio(lumA: number, lumB: number): number {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function contrastAgainstWhite(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return contrastRatio(1, relativeLuminance(r, g, b));
}

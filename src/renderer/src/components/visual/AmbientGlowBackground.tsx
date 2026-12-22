/**
 * AmbientGlowBackground na Web (§7.5, zero WASM): 2 canvases de baixa resolução (prev/curr) escalados
 * para o retângulo do glow com filter: blur(85px) na GPU, crossfade de 450 ms, vinheta S-curve de
 * 7 stops e dithering (ruído mulberry32 seed 7) sobre os 88% superiores.
 */
import { useEffect, useRef, useState } from 'react';
import { mulberry32 } from '@/shared/prng';
import { LETTERBOX_CROP_RATIO } from '@/shared/palette';
import { hasLetterboxArtwork } from '@/shared/mediaRules';
import { acquire } from '@/services/storage/objectUrlRegistry';
import { loadImage } from '@/hooks/useArtworkPalette';

export const GLOW_OPACITY = 0.76;
export const GLOW_BLUR_RADIUS = 85;
export const CROSSFADE_DURATION_MS = 450;
export const VIGNETTE_COLORS = ['rgba(0,0,0,0.22)', 'rgba(0,0,0,0.04)', 'rgba(0,0,0,0.04)', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0.46)', 'rgba(0,0,0,0.78)', '#000000'];
export const VIGNETTE_POSITIONS = [0, 0.16, 0.34, 0.52, 0.66, 0.77, 0.86];
const NOISE_SIZE = 128;
const NOISE_SEED = 7;

export const VIGNETTE_GRADIENT = `linear-gradient(to bottom, ${VIGNETTE_COLORS.map((c, i) => `${c} ${Math.round(VIGNETTE_POSITIONS[i] * 100)}%`).join(', ')})`;

let noisePromise: Promise<string> | null = null;

/** Textura de ruído 128×128 determinística, exportada como blob: (registry, chave noise:7). */
export function getNoiseTextureUrl(): Promise<string> {
  if (!noisePromise) {
    noisePromise = acquire(`noise:${NOISE_SEED}`, async () => {
      const canvas = document.createElement('canvas');
      canvas.width = NOISE_SIZE;
      canvas.height = NOISE_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas indisponível');
      const img = ctx.createImageData(NOISE_SIZE, NOISE_SIZE);
      const rng = mulberry32(NOISE_SEED);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.round(128 + (rng() - 0.5) * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));
    }).catch((err) => {
      noisePromise = null;
      throw err;
    });
  }
  return noisePromise;
}

interface Layer {
  id: number;
  visible: boolean;
}

async function drawGlowLayer(src: string, artworkUri: string, width: number, height: number): Promise<HTMLCanvasElement | null> {
  try {
    const img = await loadImage(src);
    const glowW = Math.max(32, Math.round((width * 1.16) / 8));
    const glowH = Math.max(32, Math.round((height * 0.74) / 8));
    const canvas = document.createElement('canvas');
    canvas.width = glowW;
    canvas.height = glowH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const cropY = hasLetterboxArtwork(artworkUri) ? Math.round(ih * LETTERBOX_CROP_RATIO) : 0;
    const sh = Math.max(1, ih - cropY * 2);
    // modo "cover"
    const scale = Math.max(glowW / iw, glowH / sh);
    const dw = iw * scale;
    const dh = sh * scale;
    ctx.drawImage(img, 0, cropY, iw, sh, (glowW - dw) / 2, (glowH - dh) / 2, dw, dh);
    return canvas;
  } catch {
    return null;
  }
}

export function AmbientGlowBackground({ artworkUri, displayUri, className = '' }: { artworkUri?: string | null; displayUri?: string | null; className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const canvases = useRef(new Map<number, HTMLCanvasElement>());
  const [layers, setLayers] = useState<Layer[]>([]);
  const [noiseUrl, setNoiseUrl] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    getNoiseTextureUrl()
      .then((u) => !cancelled && setNoiseUrl(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const src = displayUri || artworkUri;
    let cancelled = false;
    if (!src || !artworkUri) {
      // sem capa: as duas camadas vão a 0
      queueMicrotask(() => !cancelled && setLayers((ls) => ls.map((l) => ({ ...l, visible: false }))));
      return () => {
        cancelled = true;
      };
    }
    const rect = container.current?.getBoundingClientRect();
    const width = rect?.width || 400;
    const height = rect?.height || 800;
    void drawGlowLayer(src, artworkUri, width, height).then((bitmap) => {
      if (cancelled || !bitmap) return;
      const id = ++seq.current;
      canvases.current.set(id, bitmap);
      // nova curr entra em opacity 0 → 0.76; as anteriores vão a 0 (no máximo 2 camadas)
      setLayers((ls) => [...ls.slice(-1).map((l) => ({ ...l, visible: false })), { id, visible: false }]);
      requestAnimationFrame(() => {
        if (!cancelled) setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, visible: true } : l)));
      });
    });
    return () => {
      cancelled = true;
    };
  }, [artworkUri, displayUri]);

  const release = (id: number) => {
    const c = canvases.current.get(id);
    if (c) {
      c.width = 0;
      c.height = 0;
      canvases.current.delete(id);
    }
  };

  const onFaded = (id: number, visible: boolean) => {
    // transitionend de prev: canvas liberado
    if (visible) return;
    release(id);
    setLayers((ls) => ls.filter((l) => l.id !== id || l.visible));
  };

  const mount = (el: HTMLDivElement | null, id: number) => {
    const c = canvases.current.get(id);
    if (!el || !c || c.parentElement === el) return;
    c.style.width = '100%';
    c.style.height = '100%';
    c.style.display = 'block';
    el.appendChild(c);
  };

  useEffect(() => {
    const map = canvases.current;
    return () => {
      for (const id of [...map.keys()]) {
        const c = map.get(id)!;
        c.width = 0;
        c.height = 0;
      }
      map.clear();
    };
  }, []);

  return (
    <div
      ref={container}
      aria-hidden
      data-testid="ambient-glow"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ background: '#000000', contain: 'strict' }}
    >
      {layers.map((l) => (
        <div
          key={l.id}
          ref={(el) => mount(el, l.id)}
          data-glow-layer
          data-visible={l.visible ? 'true' : 'false'}
          onTransitionEnd={() => onFaded(l.id, l.visible)}
          className="absolute left-1/2 top-0"
          style={{
            width: '116%',
            height: '74%',
            transform: 'translateX(-50%) translateZ(0)',
            filter: `blur(${GLOW_BLUR_RADIUS}px)`,
            opacity: l.visible ? GLOW_OPACITY : 0,
            transition: 'opacity var(--dur-crossfade) var(--ease-out)',
            willChange: 'opacity',
          }}
        />
      ))}
      <div className="absolute inset-0" style={{ background: VIGNETTE_GRADIENT }} />
      {noiseUrl ? (
        <div
          className="absolute inset-x-0 top-0"
          style={{ height: '88%', backgroundImage: `url(${noiseUrl})`, backgroundRepeat: 'repeat', opacity: 0.035, mixBlendMode: 'overlay' }}
        />
      ) : null}
    </div>
  );
}

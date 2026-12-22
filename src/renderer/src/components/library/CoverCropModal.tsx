/**
 * CoverCropModal em HTML5 Canvas (§7.12): createImageBitmap(from-image), rotação 90°, espelho,
 * zoom 1–3 (passo 0.25, roda do mouse, pinça), pan limitado por getPanBounds.
 * Export: rotate → flip → crop (computeCropRect) → resize 600×600 → JPEG 0.88.
 * Teclado: setas movem o pan (10 px), +/− zoom, R rotaciona, F espelha.
 */
import { FlipHorizontal, Minus, Plus, RotateCw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import {
  clamp,
  computeCropRect,
  COVER_JPEG_QUALITY,
  COVER_OUTPUT_SIZE,
  getCropBoxSize,
  getPanBounds,
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
} from '@/shared/cropGeometry';

export interface CropState {
  rotation: number;
  flip: boolean;
  zoom: number;
  panX: number;
  panY: number;
}

export function effectiveSize(w: number, h: number, rotation: number): [number, number] {
  const r = ((rotation % 360) + 360) % 360;
  return r === 90 || r === 270 ? [h, w] : [w, h];
}

/** Desenha a imagem rotacionada/espelhada num canvas intermediário (effW×effH). */
export function renderOriented(source: CanvasImageSource, w: number, h: number, rotation: number, flip: boolean): HTMLCanvasElement {
  const [effW, effH] = effectiveSize(w, h, rotation);
  const c = document.createElement('canvas');
  c.width = effW;
  c.height = effH;
  const ctx = c.getContext('2d')!;
  ctx.translate(effW / 2, effH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(source, -w / 2, -h / 2, w, h);
  return c;
}

/** Export: rotate → flip → crop → resize 600×600 → JPEG 0.88. */
export async function exportCrop(source: CanvasImageSource, w: number, h: number, viewport: number, st: CropState): Promise<Blob> {
  const intermediate = renderOriented(source, w, h, st.rotation, st.flip);
  const rect = computeCropRect({ imageWidth: w, imageHeight: h, viewportSize: viewport, rotation: st.rotation, panX: st.panX, panY: st.panY, zoom: st.zoom });
  if (!rect) throw new Error('Não foi possível aplicar o recorte nesta imagem.');
  const out = document.createElement('canvas');
  out.width = COVER_OUTPUT_SIZE;
  out.height = COVER_OUTPUT_SIZE;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(intermediate, rect.originX, rect.originY, rect.width, rect.height, 0, 0, COVER_OUTPUT_SIZE, COVER_OUTPUT_SIZE);
  return new Promise<Blob>((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar a imagem.'))), 'image/jpeg', COVER_JPEG_QUALITY));
}

const INITIAL: CropState = { rotation: 0, flip: false, zoom: MIN_ZOOM, panX: 0, panY: 0 };

export function CoverCropModal({ file, onCancel, onConfirm }: { file: Blob; onCancel: () => void; onConfirm: (blob: Blob) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [box, setBox] = useState(300);
  const [st, setSt] = useState<CropState>(INITIAL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist0: number; zoom0: number } | null>(null);

  useEffect(() => {
    setBox(getCropBoxSize(window.innerWidth));
    let alive = true;
    createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((b) => (alive ? setBitmap(b) : b.close()))
      .catch(() => setError('Não foi possível abrir esta imagem.'));
    return () => {
      alive = false;
    };
  }, [file]);

  useEffect(() => () => bitmap?.close(), [bitmap]);

  const clampState = useCallback(
    (next: CropState): CropState => {
      if (!bitmap) return next;
      const zoom = clamp(Math.round(next.zoom * 100) / 100, MIN_ZOOM, MAX_ZOOM);
      const [effW, effH] = effectiveSize(bitmap.width, bitmap.height, next.rotation);
      const { maxX, maxY } = getPanBounds(effW, effH, box, zoom);
      return { ...next, zoom, panX: clamp(next.panX, -maxX, maxX), panY: clamp(next.panY, -maxY, maxY) };
    },
    [bitmap, box]
  );

  const update = (fn: (s: CropState) => CropState) => setSt((s) => clampState(fn(s)));

  // Preview redesenhado em rAF
  useEffect(() => {
    if (!bitmap || !canvas.current) return;
    const raf = requestAnimationFrame(() => {
      const c = canvas.current!;
      const dpr = window.devicePixelRatio || 1;
      c.width = box * dpr;
      c.height = box * dpr;
      const ctx = c.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, box, box);
      const [effW, effH] = effectiveSize(bitmap.width, bitmap.height, st.rotation);
      const { baseScale } = getPanBounds(effW, effH, box, st.zoom);
      ctx.save();
      ctx.translate(box / 2 + st.panX, box / 2 + st.panY);
      ctx.rotate((st.rotation * Math.PI) / 180);
      ctx.scale(st.flip ? -1 : 1, 1);
      const s = baseScale * st.zoom;
      ctx.scale(s, s);
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      ctx.restore();
    });
    return () => cancelAnimationFrame(raf);
  }, [bitmap, st, box]);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist0: Math.hypot(a.x - b.x, a.y - b.y), zoom0: st.zoom };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.dist0);
      update((s) => ({ ...s, zoom: pinch.current!.zoom0 * ratio }));
      return;
    }
    update((s) => ({ ...s, panX: s.panX + (e.clientX - prev.x), panY: s.panY + (e.clientY - prev.y) }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowLeft') update((s) => ({ ...s, panX: s.panX - 10 }));
    else if (k === 'ArrowRight') update((s) => ({ ...s, panX: s.panX + 10 }));
    else if (k === 'ArrowUp') update((s) => ({ ...s, panY: s.panY - 10 }));
    else if (k === 'ArrowDown') update((s) => ({ ...s, panY: s.panY + 10 }));
    else if (k === '+' || k === '=') update((s) => ({ ...s, zoom: s.zoom + ZOOM_STEP }));
    else if (k === '-') update((s) => ({ ...s, zoom: s.zoom - ZOOM_STEP }));
    else if (k === 'r' || k === 'R') update((s) => ({ ...s, rotation: (s.rotation + 90) % 360, panX: 0, panY: 0 }));
    else if (k === 'f' || k === 'F') update((s) => ({ ...s, flip: !s.flip }));
    else return;
    e.preventDefault();
  };

  const confirm = async () => {
    if (!bitmap) return;
    setBusy(true);
    setError(null);
    try {
      onConfirm(await exportCrop(bitmap, bitmap.width, bitmap.height, box, st));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível aplicar o recorte nesta imagem.');
    } finally {
      setBusy(false);
    }
  };

  const changed = st.zoom !== MIN_ZOOM || st.panX !== 0 || st.panY !== 0 || st.rotation !== 0 || st.flip;
  const zoomPct = ((st.zoom - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 100;

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onCancel()}
      title="Ajustar capa"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!bitmap || busy} onClick={() => void confirm()}>
            Usar capa
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <div
          tabIndex={0}
          role="application"
          aria-label="Área de recorte. Setas movem, + e − ajustam o zoom, R rotaciona, F espelha."
          onKeyDown={onKey}
          onWheel={(e) => update((s) => ({ ...s, zoom: s.zoom + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP) }))}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="relative touch-none overflow-hidden rounded-card bg-background outline-none ring-2 ring-text"
          style={{ width: box, height: box, cursor: 'grab' }}
        >
          <canvas ref={canvas} style={{ width: box, height: box }} />
          {!bitmap && !error ? <p className="absolute inset-0 flex items-center justify-center text-caption text-secondary">Carregando imagem…</p> : null}
        </div>
        <div className="flex w-full max-w-[340px] items-center gap-2">
          <button type="button" aria-label="Diminuir zoom" disabled={st.zoom <= MIN_ZOOM} onClick={() => update((s) => ({ ...s, zoom: s.zoom - ZOOM_STEP }))} className="press inline-flex h-11 w-11 items-center justify-center rounded-full bg-elevated disabled:opacity-40">
            <Minus size={18} />
          </button>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-hover" aria-hidden>
            <div className="h-full bg-text" style={{ width: `${zoomPct}%` }} />
          </div>
          <button type="button" aria-label="Aumentar zoom" disabled={st.zoom >= MAX_ZOOM} onClick={() => update((s) => ({ ...s, zoom: s.zoom + ZOOM_STEP }))} className="press inline-flex h-11 w-11 items-center justify-center rounded-full bg-elevated disabled:opacity-40">
            <Plus size={18} />
          </button>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" icon={<RotateCw size={16} />} onClick={() => update((s) => ({ ...s, rotation: (s.rotation + 90) % 360, panX: 0, panY: 0 }))}>
            Girar
          </Button>
          <Button size="sm" icon={<FlipHorizontal size={16} />} onClick={() => update((s) => ({ ...s, flip: !s.flip }))}>
            Espelhar
          </Button>
          <Button size="sm" variant="ghost" icon={<Undo2 size={16} />} disabled={!changed} onClick={() => setSt(INITIAL)}>
            Redefinir
          </Button>
        </div>
        {error ? <p className="text-caption text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}

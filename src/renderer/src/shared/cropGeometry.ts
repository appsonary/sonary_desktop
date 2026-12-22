/**
 * Geometria do recorte de capa (Reuso Direto de sonary_app/components/CoverCropModal.tsx).
 */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 0.25;
/** Lado da saída JPEG da capa de playlist. */
export const COVER_OUTPUT_SIZE = 600;
export const COVER_JPEG_QUALITY = 0.88;

export function getCropBoxSize(viewportWidth: number): number {
  return Math.min(viewportWidth - 40, 340);
}

export interface CropGeometryInput {
  imageWidth: number;
  imageHeight: number;
  viewportSize: number;
  rotation: number;
  panX: number;
  panY: number;
  zoom: number;
}

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/**
 * Calcula a caixa de recorte 1:1 em pixels reais da imagem após rotação,
 * correspondendo exatamente à janela quadrada visível na tela.
 */
export function computeCropRect({
  imageWidth,
  imageHeight,
  viewportSize,
  rotation,
  panX,
  panY,
  zoom,
}: CropGeometryInput): CropRect | undefined {
  if (imageWidth <= 0 || imageHeight <= 0 || viewportSize <= 0) {
    return undefined;
  }

  const normalizedRot = ((rotation % 360) + 360) % 360;
  const rotated90 = normalizedRot === 90 || normalizedRot === 270;
  const effW = rotated90 ? imageHeight : imageWidth;
  const effH = rotated90 ? imageWidth : imageHeight;

  const safeZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  const baseScale = Math.max(viewportSize / effW, viewportSize / effH);
  const totalScale = baseScale * safeZoom;

  const cropSide = Math.min(Math.round(viewportSize / totalScale), effW, effH);
  const centerX = effW / 2 - panX / totalScale;
  const centerY = effH / 2 - panY / totalScale;

  const maxOriginX = Math.max(0, effW - cropSide);
  const maxOriginY = Math.max(0, effH - cropSide);
  const originX = Math.max(0, Math.min(maxOriginX, Math.round(centerX - cropSide / 2)));
  const originY = Math.max(0, Math.min(maxOriginY, Math.round(centerY - cropSide / 2)));

  return {
    originX,
    originY,
    width: cropSide,
    height: cropSide,
  };
}

export function getPanBounds(
  effW: number,
  effH: number,
  viewportSize: number,
  zoom: number
): { maxX: number; maxY: number; baseScale: number } {
  if (effW <= 0 || effH <= 0) {
    return { maxX: 0, maxY: 0, baseScale: 1 };
  }
  const baseScale = Math.max(viewportSize / effW, viewportSize / effH);
  const dispW = effW * baseScale * zoom;
  const dispH = effH * baseScale * zoom;
  return {
    baseScale,
    maxX: Math.max(0, (dispW - viewportSize) / 2),
    maxY: Math.max(0, (dispH - viewportSize) / 2),
  };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

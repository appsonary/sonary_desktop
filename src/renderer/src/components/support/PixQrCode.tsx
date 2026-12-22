import { useMemo } from 'react';
import { buildQrMatrix, qrMatrixToSvgPath } from '@/shared/pixMock';

/** QR Code ISO-18004 em <svg> (buildQrMatrix + qrMatrixToSvgPath). */
export function PixQrCode({ payload, size = 220 }: { payload: string; size?: number }) {
  const { path, modules } = useMemo(() => {
    const m = buildQrMatrix(payload);
    return { path: qrMatrixToSvgPath(m), modules: m.length };
  }, [payload]);
  const quiet = 4;
  const total = modules + quiet * 2;
  return (
    <svg role="img" aria-label="QR Code Pix" width={size} height={size} viewBox={`0 0 ${total} ${total}`} shapeRendering="crispEdges" className="rounded-card bg-text" data-testid="pix-qr">
      <rect width={total} height={total} fill="#FFFFFF" />
      <path d={path} transform={`translate(${quiet} ${quiet})`} fill="#030303" />
    </svg>
  );
}

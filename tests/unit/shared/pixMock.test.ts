import { describe, expect, it, vi } from 'vitest';
import {
  buildPixPayload,
  buildQrMatrix,
  copyTextToClipboard,
  crc16Ccitt,
  formatPixAmountBrl,
  parsePixAmount,
  PIX_CONFIG,
  PIX_FIXED_PAYLOADS,
  PIX_PRESET_OPTIONS,
  qrMatrixToSvgPath,
} from '@/shared/pixMock';

describe('pixMock', () => {
  it('crc16Ccitt calcula o CRC do BR Code (vetor conhecido)', () => {
    // Vetor clássico CRC-16/CCITT-FALSE
    expect(crc16Ccitt('123456789')).toBe('29B1');
  });

  it('payloads fixos têm CRC válido', () => {
    for (const payload of Object.values(PIX_FIXED_PAYLOADS)) {
      const body = payload.slice(0, -4);
      expect(crc16Ccitt(body)).toBe(payload.slice(-4));
    }
  });

  it('buildPixPayload devolve o payload fixo para 5/10/25', () => {
    expect(buildPixPayload(5)).toBe(PIX_FIXED_PAYLOADS[5]);
    expect(buildPixPayload(10)).toBe(PIX_FIXED_PAYLOADS[10]);
    expect(buildPixPayload(25)).toBe(PIX_FIXED_PAYLOADS[25]);
  });

  it('buildPixPayload gera BR Code EMV válido para outros valores e sem valor', () => {
    const custom = buildPixPayload(7.5);
    expect(custom).toContain('54047.50');
    expect(custom).toContain(PIX_CONFIG.pixKey);
    expect(crc16Ccitt(custom.slice(0, -4))).toBe(custom.slice(-4));

    const free = buildPixPayload(null);
    expect(free).not.toContain('5404');
    expect(crc16Ccitt(free.slice(0, -4))).toBe(free.slice(-4));
  });

  it('parsePixAmount e formatPixAmountBrl', () => {
    expect(parsePixAmount('12,345')).toBe(12.35);
    expect(parsePixAmount('R$ 8')).toBe(8);
    expect(parsePixAmount('')).toBeNull();
    expect(parsePixAmount('0')).toBeNull();
    expect(formatPixAmountBrl(10)).toBe('R$ 10,00');
    expect(formatPixAmountBrl(null)).toBe('Valor livre');
  });

  it('presets seguem o app', () => {
    expect(PIX_PRESET_OPTIONS.map((p) => p.label)).toEqual(['R$ 5', 'R$ 10', 'R$ 25', 'Outro']);
  });

  it('buildQrMatrix gera matriz quadrada e path SVG', () => {
    const matrix = buildQrMatrix(buildPixPayload(5));
    expect(matrix.length).toBeGreaterThan(20);
    expect(matrix.every((row) => row.length === matrix.length)).toBe(true);
    expect(qrMatrixToSvgPath(matrix)).toMatch(/^M\d+ \d+h1v1h-1z/);
  });

  it('copyTextToClipboard usa Clipboard API e cai para execCommand', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    expect(await copyTextToClipboard('abc')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('abc');

    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const exec = vi.fn().mockReturnValue(true);
    (document as any).execCommand = exec;
    expect(await copyTextToClipboard('xyz')).toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
  });
});

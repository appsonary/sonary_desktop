// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sem tipos
import { scanDirectory, scanSource } from '../../../scripts/check-palette.mjs';

describe('palette guard (§7.3)', () => {
  it('src/ não contém cores fora da paleta', () => {
    expect(scanDirectory('src')).toEqual([]);
  });

  it('falha ao inserir #1DB954 ou #121212 em qualquer arquivo', () => {
    expect(scanSource('src/renderer/src/components/x.tsx', "const c = '#1DB954';")).toHaveLength(1);
    expect(scanSource('src/renderer/src/components/x.tsx', "const c = '#121212';")).toHaveLength(1);
    expect(scanSource('src/renderer/src/components/x.tsx', "const c = '#B3B3B3';")).toHaveLength(1);
  });

  it('aceita tokens e #000000 só no AmbientGlowBackground', () => {
    expect(scanSource('src/renderer/src/components/x.tsx', "bg '#030303' '#FF0000' '#AAAAAA'")).toEqual([]);
    expect(scanSource('src/renderer/src/components/x.tsx', "'#000000'")).toHaveLength(1);
    expect(scanSource('src/renderer/src/components/visual/AmbientGlowBackground.tsx', "'#000000'")).toEqual([]);
  });
});

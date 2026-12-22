#!/usr/bin/env node
/**
 * check-palette (§7.3): varre src/ por cores hex fora da allowlist de tokens.
 * Exceções: #000000 só em visual/AmbientGlowBackground.tsx; paletas computadas em src/shared/palette.ts.
 * Uso: node scripts/check-palette.mjs [dir]   (exit 1 em violação)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ALLOWED_HEX = new Set(
  [
    '#030303', '#0f0f0f', '#181818', '#212121', '#1d1d1d', '#2b2b2b', '#ffffff', '#fff',
    '#282828', '#333333', '#ff0000', '#d60000', '#aaaaaa', '#717171', '#2ba640', '#ff4e45',
    '#ffc107', '#2196f3', '#1a1a1a', '#262626',
    // AtmosphericGradient (stops do app)
    '#6e000d', '#4a0009', '#260006',
  ].map((h) => h.toLowerCase())
);

export const FORBIDDEN_ALWAYS = new Set(['#1db954', '#121212']);

const FILE_EXCEPTIONS = {
  [path.normalize('src/renderer/src/components/visual/AmbientGlowBackground.tsx')]: new Set(['#000000', '#000']),
};
const SKIP_FILES = new Set([path.normalize('src/renderer/src/shared/palette.ts')]);

const HEX_RE = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g;
const EXTENSIONS = new Set(['.ts', '.tsx', '.css', '.mjs', '.js']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

export function scanSource(relPath, content) {
  const violations = [];
  const rel = path.normalize(relPath);
  if (SKIP_FILES.has(rel)) return violations;
  const extra = FILE_EXCEPTIONS[rel] ?? new Set();
  const lines = content.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const match of line.matchAll(HEX_RE)) {
      const hex = match[0].toLowerCase();
      // Ignora âncoras/IDs tipo "#content" (só hex válidos chegam aqui) e entidades HTML
      if (FORBIDDEN_ALWAYS.has(hex) || (!ALLOWED_HEX.has(hex) && !extra.has(hex))) {
        violations.push({ file: relPath, line: i + 1, hex: match[0] });
      }
    }
  });
  return violations;
}

export function scanDirectory(dir) {
  const base = path.resolve(ROOT, dir);
  return walk(base).flatMap((file) => scanSource(path.relative(ROOT, file), fs.readFileSync(file, 'utf8')));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2] ?? 'src';
  const violations = scanDirectory(target);
  if (violations.length > 0) {
    console.error(`check-palette: ${violations.length} cor(es) fora da paleta Sonary:`);
    for (const v of violations) console.error(`  ${v.file}:${v.line}  ${v.hex}`);
    process.exit(1);
  }
  console.log('check-palette: ok');
}

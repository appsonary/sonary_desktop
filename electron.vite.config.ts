import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import pkg from './package.json' with { type: 'json' };

const define = { __APP_VERSION__: JSON.stringify(pkg.version) };

export default defineConfig({
  main: {
    define: { ...define, __DEFAULT_SOURCE_URL__: JSON.stringify(process.env.SONARY_DEFAULT_PROVIDER_URL ?? '') },
  },
  preload: {
    define,
    build: {
      // Preloads com `sandbox: true` precisam ser CommonJS e autossuficientes
      rollupOptions: {
        input: { index: path.resolve('src/preload/index.ts'), sandbox: path.resolve('src/preload/sandbox.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    define,
    root: 'src/renderer',
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve('src/renderer/src'), '@shared': path.resolve('src/shared') } },
    // Fontes embutidas como data: seriam barradas pela CSP
    build: { assetsInlineLimit: 0, rollupOptions: { input: path.resolve('src/renderer/index.html') } },
  },
});

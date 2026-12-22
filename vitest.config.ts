import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const alias = { '@': path.resolve('src/renderer/src'), '@shared': path.resolve('src/shared') };

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  define: { __APP_VERSION__: '"0.0.0-test"' },
  test: {
    maxWorkers: '50%',
    restoreMocks: true,
    projects: [
      { extends: true, test: { name: 'main', environment: 'node', include: ['tests/main/**/*.test.ts'] } },
      { extends: true, test: { name: 'renderer', environment: 'jsdom', globals: true, setupFiles: ['tests/setup.ts'], include: ['tests/unit/**/*.test.{ts,tsx}'] } },
    ],
  },
});

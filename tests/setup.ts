import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';

// jsdom Blob não tem stream() nem é clonável por structuredClone (fake-indexeddb): usa o Blob nativo do Node.
(globalThis as any).Blob = NodeBlob;
(globalThis as any).File = NodeFile;
if (typeof window !== 'undefined') {
  (window as any).Blob = NodeBlob;
  (window as any).File = NodeFile;
}

/**
 * Setup global (§10.1): IndexedDB em memória, matchers DOM e falha em
 * unhandledRejection / console.error inesperado.
 */

const unexpectedErrors: unknown[][] = [];
const originalConsoleError = console.error;

/** Permite que um teste declare console.error esperados. */
export const consoleErrorAllowlist: RegExp[] = [];

beforeEach(() => {
  unexpectedErrors.length = 0;
  console.error = (...args: unknown[]) => {
    const text = args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ');
    if (consoleErrorAllowlist.some((re) => re.test(text))) return;
    unexpectedErrors.push(args);
    originalConsoleError(...args);
  };
});

afterEach(async () => {
  console.error = originalConsoleError;
  consoleErrorAllowlist.length = 0;
  vi.useRealTimers();
  try {
    const [{ resetDatabaseForTests }, { invalidateDatabaseCaches }, { setMediaBackendForTests }] = await Promise.all([
      import('@/services/db/db'),
      import('@/services/db/l1Cache'),
      import('@/services/storage/mediaStore'),
    ]);
    await resetDatabaseForTests();
    invalidateDatabaseCaches();
    setMediaBackendForTests(null);
  } catch {
    // ambiente node sem IndexedDB
  }
  if (unexpectedErrors.length > 0) {
    const first = unexpectedErrors[0];
    unexpectedErrors.length = 0;
    throw new Error(`console.error inesperado durante o teste: ${first.map(String).join(' ')}`);
  }
});

// unhandledRejection: o Vitest já reporta como erro e falha a execução (dangerouslyIgnoreUnhandledErrors=false).

// jsdom não implementa matchMedia nem URL.createObjectURL
if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
  if (!('ResizeObserver' in window)) {
    (window as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!('IntersectionObserver' in window)) {
    (window as any).IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    };
  }
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = function () {} as typeof Element.prototype.scrollTo;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = function () {};
  }
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
  }
}

let objectUrlCounter = 0;
// Stub determinístico (o polyfill do ambiente não lê Blobs do Node)
(URL as any).createObjectURL = () => `blob:sonary-test/${++objectUrlCounter}`;
(URL as any).revokeObjectURL = () => {};

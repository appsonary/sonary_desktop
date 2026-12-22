/** navigator.storage.estimate/persist/persisted configuráveis por teste. */
import { vi } from 'vitest';

export interface StorageManagerMockOptions {
  usage?: number;
  quota?: number;
  persisted?: boolean;
  persistResult?: boolean;
}

export function installStorageManagerMock(opts: StorageManagerMockOptions = {}) {
  const state = {
    usage: opts.usage ?? 10 * 1024 * 1024,
    quota: opts.quota ?? 2 * 1024 * 1024 * 1024,
    persisted: opts.persisted ?? false,
    persistResult: opts.persistResult ?? true,
  };
  const storage = (navigator as any).storage ?? {};
  storage.estimate = vi.fn(async () => ({ usage: state.usage, quota: state.quota }));
  storage.persisted = vi.fn(async () => state.persisted);
  storage.persist = vi.fn(async () => {
    state.persisted = state.persistResult;
    return state.persistResult;
  });
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });
  return { state, storage };
}

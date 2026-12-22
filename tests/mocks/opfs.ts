/**
 * OPFS em memória (§10.2): navigator.storage.getDirectory + Directory/File handles + WritableFileStream + move.
 * Injeção de falhas: QuotaExceededError após N bytes, ausência de createWritable ou de move, probe quebrado.
 */

export interface OpfsMockOptions {
  quotaBytes?: number;
  noCreateWritable?: boolean;
  noMove?: boolean;
  failProbe?: boolean;
}

class MemFile {
  constructor(
    public name: string,
    public data: Uint8Array = new Uint8Array()
  ) {}
}

function quotaError(): DOMException {
  return new DOMException('Quota exceeded', 'QuotaExceededError');
}

export function installOpfsMock(opts: OpfsMockOptions = {}) {
  const dirs = new Map<string, Map<string, MemFile>>();
  let used = 0;

  const totalBytes = () => {
    let sum = 0;
    for (const d of dirs.values()) for (const f of d.values()) sum += f.data.byteLength;
    return sum;
  };

  class FileHandle {
    kind = 'file' as const;
    constructor(
      private dir: Map<string, MemFile>,
      public name: string
    ) {}
    async getFile(): Promise<File> {
      const f = this.dir.get(this.name);
      if (!f) throw new DOMException('not found', 'NotFoundError');
      return new File([f.data as BlobPart], this.name);
    }
    async createWritable() {
      if (opts.failProbe && this.name === '.probe') throw new DOMException('denied', 'SecurityError');
      const buffers: Uint8Array[] = [];
      const dir = this.dir;
      const name = this.name;
      let aborted = false;
      return {
        async write(chunk: BufferSource) {
          const view = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk as ArrayBuffer);
          used = totalBytes() + buffers.reduce((s, b) => s + b.byteLength, 0) + view.byteLength;
          if (opts.quotaBytes !== undefined && used > opts.quotaBytes) throw quotaError();
          buffers.push(new Uint8Array(view));
        },
        async close() {
          if (aborted) return;
          const size = buffers.reduce((s, b) => s + b.byteLength, 0);
          const data = new Uint8Array(size);
          let off = 0;
          for (const b of buffers) {
            data.set(b, off);
            off += b.byteLength;
          }
          dir.set(name, new MemFile(name, data));
        },
        async abort() {
          aborted = true;
        },
      };
    }
    async move(dirOrName: unknown, maybeName?: string) {
      const f = this.dir.get(this.name);
      if (!f) throw new DOMException('not found', 'NotFoundError');
      const targetDir = typeof dirOrName === 'string' ? this.dir : (dirOrName as DirHandle).files;
      const targetName = typeof dirOrName === 'string' ? dirOrName : maybeName!;
      this.dir.delete(this.name);
      targetDir.set(targetName, new MemFile(targetName, f.data));
      this.name = targetName;
      this.dir = targetDir;
    }
  }
  if (opts.noCreateWritable) delete (FileHandle.prototype as any).createWritable;
  if (opts.noMove) delete (FileHandle.prototype as any).move;

  class DirHandle {
    kind = 'directory' as const;
    constructor(
      public name: string,
      public files: Map<string, MemFile>
    ) {}
    async getFileHandle(name: string, o?: { create?: boolean }) {
      if (!this.files.has(name)) {
        if (!o?.create) throw new DOMException('not found', 'NotFoundError');
        this.files.set(name, new MemFile(name));
      }
      return new FileHandle(this.files, name);
    }
    async removeEntry(name: string) {
      if (!this.files.delete(name)) throw new DOMException('not found', 'NotFoundError');
    }
    async *keys() {
      for (const k of [...this.files.keys()]) yield k;
    }
  }

  const root = {
    kind: 'directory' as const,
    async getDirectoryHandle(name: string, o?: { create?: boolean }) {
      if (!dirs.has(name)) {
        if (!o?.create) throw new DOMException('not found', 'NotFoundError');
        dirs.set(name, new Map());
      }
      return new DirHandle(name, dirs.get(name)!);
    },
  };

  const g = globalThis as any;
  g.FileSystemFileHandle = FileHandle;
  const storage = (navigator as any).storage ?? {};
  storage.getDirectory = async () => root;
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });

  return {
    dirs,
    files(dir: string): string[] {
      return [...(dirs.get(dir)?.keys() ?? [])];
    },
    put(path: string, bytes: Uint8Array) {
      const [dir, name] = path.split('/');
      if (!dirs.has(dir)) dirs.set(dir, new Map());
      dirs.get(dir)!.set(name, new MemFile(name, bytes));
    },
    size(path: string): number | null {
      const [dir, name] = path.split('/');
      return dirs.get(dir)?.get(name)?.data.byteLength ?? null;
    },
    uninstall() {
      delete storage.getDirectory;
      delete g.FileSystemFileHandle;
    },
  };
}

export function removeOpfs(): void {
  const storage = (navigator as any).storage;
  if (storage) delete storage.getDirectory;
  delete (globalThis as any).FileSystemFileHandle;
}

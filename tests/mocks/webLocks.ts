/** navigator.locks.request fake: fila FIFO de locks exclusivos por nome; liberação ao resolver/rejeitar. */
export function installWebLocksMock() {
  const queues = new Map<string, Array<() => void>>();
  const held = new Set<string>();
  const locks = {
    request(name: string, cb: () => Promise<unknown>) {
      return new Promise((resolve, reject) => {
        const run = () => {
          held.add(name);
          Promise.resolve()
            .then(cb)
            .then(resolve, reject)
            .finally(() => {
              held.delete(name);
              const q = queues.get(name);
              const next = q?.shift();
              if (next) next();
            });
        };
        if (!held.has(name)) run();
        else {
          const q = queues.get(name) ?? [];
          q.push(run);
          queues.set(name, q);
        }
      });
    },
  };
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  return {
    isHeld: (name: string) => held.has(name),
    waiting: (name: string) => queues.get(name)?.length ?? 0,
    uninstall() {
      Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
    },
  };
}

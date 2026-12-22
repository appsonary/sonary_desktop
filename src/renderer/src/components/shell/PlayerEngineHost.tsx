/** Hospeda os dois <audio> FORA da área de troca de página: a música continua ao navegar. */
import { useEffect, useRef } from 'react';
import { startPlayerRuntime } from '@/services/player/runtime';

export function PlayerEngineHost() {
  const a = useRef<HTMLAudioElement>(null);
  const b = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (a.current && b.current) void startPlayerRuntime({ audioA: a.current, audioB: b.current });
  }, []);

  return (
    <div data-player-engine-host>
      <audio ref={a} preload="auto" aria-hidden data-slot="A" />
      <audio ref={b} preload="auto" aria-hidden data-slot="B" />
    </div>
  );
}

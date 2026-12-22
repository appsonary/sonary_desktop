import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { Slider } from '@/components/ui/Slider';
import { IconButton } from '@/components/ui/IconButton';
import { getEngine } from '@/services/player/runtime';
import { usePlayerStore } from '@/stores/playerStore';

export function VolumeControl({ className = '' }: { className?: string }) {
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const effective = muted ? 0 : volume;
  const Icon = effective === 0 ? VolumeX : effective < 0.5 ? Volume1 : Volume2;
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <IconButton label={muted ? 'Ativar som' : 'Silenciar'} onClick={() => getEngine().toggleMute()} tooltip>
        {/* App: Volume2 18 (cinza claro → secondary); mudo = VolumeX em danger */}
        <Icon size={18} className={effective === 0 ? 'text-danger' : 'text-secondary'} />
      </IconButton>
      <div className="w-24">
        <Slider
          value={Math.round(effective * 100)}
          max={100}
          label="Volume"
          valueText={`${Math.round(effective * 100)}%`}
          onChange={(v) => getEngine().setVolume(v / 100)}
          trackHeight={3}
          thumbSize={12}
        />
      </div>
    </div>
  );
}

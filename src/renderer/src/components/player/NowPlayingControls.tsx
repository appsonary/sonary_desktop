/**
 * −15 s, Anterior, Play/Pause 72×72, Próxima, +15 s, Repeat, Shuffle (ativo #FF0000 + ponto, §1.5).
 * Medidas: sonary_app NowPlayingModal (mainPlayButton 72 + sombra 0 4 10 .4; skip padding 8 + ícone 32;
 * sideControlButton 44 + ícone 24, inativo #717171).
 */
import { Loader2, Pause, Play, Repeat, Repeat1, RotateCcw, RotateCw, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { getEngine, getOrchestrator } from '@/services/player/runtime';
import { selectIsBuffering, selectIsPlaying, usePlayerStore } from '@/stores/playerStore';

export function PlayPauseButton({ size = 72, iconSize = 32, variant = 'solid' }: { size?: number; iconSize?: number; variant?: 'solid' | 'plain' }) {
  const playing = usePlayerStore(selectIsPlaying);
  const buffering = usePlayerStore(selectIsBuffering);
  const blocked = usePlayerStore((s) => s.status === 'blocked');
  const label = playing ? 'Pausar' : 'Tocar';
  const solid = variant === 'solid';
  // App: marginLeft 3 no Play grande, 1.5 no mini (compensação óptica do triângulo)
  const playNudge = size >= 60 ? 'ml-[3px]' : 'ml-[1.5px]';
  const state = buffering && !playing ? 'loading' : playing ? 'pause' : 'play';
  return (
    <button
      type="button"
      data-player-control
      aria-label={blocked ? 'Toque para tocar' : label}
      onClick={(e) => {
        e.stopPropagation();
        void getEngine().togglePlayback();
      }}
      className={`press relative inline-flex shrink-0 items-center justify-center rounded-full ${
        solid ? `bg-text text-inverse hover:opacity-90 ${size >= 60 ? 'shadow-[0_4px_10px_rgba(0,0,0,0.4)]' : ''}` : 'text-text hover:bg-additive'
      } ${blocked ? 'pulse-attention' : ''}`}
      style={{ width: size, height: size, minWidth: 44, minHeight: 44 }}
    >
      {/* Os três ícones ficam empilhados e trocam por crossfade (.icon-swap), sem "piscar" */}
      <span aria-hidden className="relative inline-flex" style={{ width: iconSize, height: iconSize }}>
        <span className="icon-swap absolute inset-0 flex items-center justify-center" data-on={state === 'loading'}>
          <Loader2 size={iconSize} className={state === 'loading' ? 'spin' : undefined} />
        </span>
        <span className="icon-swap absolute inset-0 flex items-center justify-center" data-on={state === 'pause'}>
          <Pause size={iconSize} className={solid ? 'fill-inverse' : 'fill-text'} />
        </span>
        <span className="icon-swap absolute inset-0 flex items-center justify-center" data-on={state === 'play'}>
          <Play size={iconSize} className={`${playNudge} ${solid ? 'fill-inverse' : 'fill-text'}`} />
        </span>
      </span>
    </button>
  );
}

/**
 * Tom do ícone inativo: `muted` (#717171, como no app) sobre fundos escuros fixos; `secondary` (#AAAAAA)
 * sobre o miniColor dinâmico, onde #717171 ficaria abaixo de 3:1 (WCAG 1.4.11).
 */
type IdleTone = 'muted' | 'secondary';
const idleClass = (tone: IdleTone) => (tone === 'muted' ? 'text-muted' : 'text-secondary');

export function RepeatButton({ size = 44, iconSize = 20, idleTone = 'muted' }: { size?: number; iconSize?: number; idleTone?: IdleTone }) {
  const mode = usePlayerStore((s) => s.repeatMode);
  const label = mode === 'off' ? 'Repetir: desligado' : mode === 'queue' ? 'Repetir: fila' : 'Repetir: faixa';
  const iconClass = mode === 'off' ? idleClass(idleTone) : undefined;
  return (
    <IconButton label={label} active={mode !== 'off'} dot size={size} onClick={() => getOrchestrator().toggleRepeat()} aria-pressed={mode !== 'off'}>
      {mode === 'track' ? <Repeat1 size={iconSize} /> : <Repeat size={iconSize} className={iconClass} />}
    </IconButton>
  );
}

export function ShuffleButton({ size = 44, iconSize = 20, idleTone = 'muted' }: { size?: number; iconSize?: number; idleTone?: IdleTone }) {
  const on = usePlayerStore((s) => s.isShuffleActive);
  return (
    <IconButton label={on ? 'Desativar aleatório' : 'Ativar aleatório'} active={on} dot size={size} onClick={() => getOrchestrator().toggleShuffle()} aria-pressed={on}>
      <Shuffle size={iconSize} className={on ? undefined : idleClass(idleTone)} />
    </IconButton>
  );
}

export function NowPlayingControls() {
  return (
    <div className="flex w-full items-center justify-between">
      <ShuffleButton iconSize={24} idleTone="secondary" />
      {/* ±15 s somem abaixo de 375 px para os alvos de 44 px caberem sem rolagem horizontal */}
      <span className="max-[374px]:hidden">
        <IconButton label="Voltar 15 segundos" onClick={() => void getEngine().seekRelative(-15)}>
          <RotateCcw size={22} className="text-secondary" />
        </IconButton>
      </span>
      <IconButton label="Anterior" size={48} onClick={() => void getOrchestrator().skipPrevious()}>
        <SkipBack size={32} className="fill-text" />
      </IconButton>
      <PlayPauseButton />
      <IconButton label="Próxima" size={48} onClick={() => void getOrchestrator().skipNext()}>
        <SkipForward size={32} className="fill-text" />
      </IconButton>
      <span className="max-[374px]:hidden">
        <IconButton label="Avançar 15 segundos" onClick={() => void getEngine().seekRelative(15)}>
          <RotateCw size={22} className="text-secondary" />
        </IconButton>
      </span>
      <RepeatButton iconSize={24} idleTone="secondary" />
    </div>
  );
}

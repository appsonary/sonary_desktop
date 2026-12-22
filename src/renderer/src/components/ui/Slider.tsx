import * as RS from '@radix-ui/react-slider';

export interface SliderProps {
  value: number;
  max: number;
  step?: number;
  label: string;
  valueText?: string;
  onChange?: (v: number) => void;
  onCommit?: (v: number) => void;
  trackHeight?: number;
  thumbSize?: number;
  className?: string;
  disabled?: boolean;
}

export function Slider({ value, max, step = 1, label, valueText, onChange, onCommit, trackHeight = 4, thumbSize = 14, className = '', disabled }: SliderProps) {
  const safeMax = max > 0 ? max : 1;
  return (
    <RS.Root
      className={`group relative flex h-6 w-full touch-none select-none items-center ${className}`}
      value={[Math.max(0, Math.min(safeMax, value))]}
      max={safeMax}
      step={step}
      disabled={disabled}
      aria-label={label}
      onValueChange={(v) => onChange?.(v[0])}
      onValueCommit={(v) => onCommit?.(v[0])}
    >
      <RS.Track className="relative grow overflow-hidden rounded-full bg-[rgba(255,255,255,0.2)]" style={{ height: trackHeight }}>
        <RS.Range className="absolute h-full rounded-full bg-text" />
      </RS.Track>
      {/* App: knob cresce 1.4× enquanto arrasta (scrubberThumbActive) */}
      <RS.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        className="block rounded-full bg-text shadow outline-none transition-transform duration-150 ease-out-sonary focus-visible:ring-2 focus-visible:ring-text group-hover:scale-110 group-active:scale-[1.4] group-data-[disabled]:scale-100"
        style={{ width: thumbSize, height: thumbSize }}
      />
    </RS.Root>
  );
}

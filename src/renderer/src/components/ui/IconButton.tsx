import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Tooltip } from './Tooltip';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
  size?: number;
  active?: boolean;
  /** mostra tooltip com o label */
  tooltip?: boolean;
  /** ponto indicador de estado ativo (Repeat/Shuffle, §1.5) */
  dot?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, children, size = 44, active = false, tooltip = false, dot = false, className = '', type = 'button', ...rest },
  ref
) {
  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={`press relative inline-flex shrink-0 items-center justify-center rounded-full hover:bg-additive disabled:pointer-events-none disabled:opacity-40 ${
        active ? 'text-brand' : 'text-text'
      } ${className}`}
      style={{ width: size, height: size, minWidth: 44, minHeight: 44 }}
      {...rest}
    >
      {children}
      {dot && active ? <span aria-hidden className="absolute bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand" /> : null}
    </button>
  );
  return tooltip ? <Tooltip label={label}>{button}</Tooltip> : button;
});

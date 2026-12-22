import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'brand';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  pill?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-text text-inverse hover:opacity-90',
  secondary: 'bg-additive text-text hover:bg-[rgba(255,255,255,0.16)]',
  ghost: 'bg-transparent text-text hover:bg-additive',
  danger: 'bg-transparent text-danger hover:bg-additive border border-border-subtle',
  brand: 'bg-brand text-text hover:bg-brand-hover',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3 text-caption gap-1.5',
  md: 'h-11 px-4 text-track gap-2',
  lg: 'h-12 px-6 text-card gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, pill = true, className = '', children, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`press inline-flex min-w-11 select-none items-center justify-center font-semibold whitespace-nowrap disabled:pointer-events-none disabled:opacity-40 ${
        pill ? 'rounded-full' : 'rounded-chip'
      } ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

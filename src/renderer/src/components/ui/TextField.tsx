import { forwardRef, useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface BaseProps {
  label: string;
  error?: string | null;
  hint?: string;
}

export const TextField = forwardRef<HTMLInputElement, BaseProps & InputHTMLAttributes<HTMLInputElement>>(function TextField(
  { label, error, hint, className = '', id, ...rest },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-caption font-semibold text-secondary">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${inputId}-desc` : undefined}
        className="h-11 rounded-chip border border-border-subtle bg-elevated px-3 text-track text-text outline-none placeholder:text-muted focus:border-[rgba(255,255,255,0.35)]"
        {...rest}
      />
      {error || hint ? (
        <p id={`${inputId}-desc`} className={`text-caption ${error ? 'text-danger' : 'text-secondary'}`}>
          {error || hint}
        </p>
      ) : null}
    </div>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea(
  { label, error, hint, className = '', id, ...rest },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-caption font-semibold text-secondary">
        {label}
      </label>
      <textarea
        ref={ref}
        id={inputId}
        rows={3}
        className="resize-none rounded-chip border border-border-subtle bg-elevated px-3 py-2 text-track text-text outline-none placeholder:text-muted focus:border-[rgba(255,255,255,0.35)]"
        {...rest}
      />
      {error || hint ? <p className={`text-caption ${error ? 'text-danger' : 'text-secondary'}`}>{error || hint}</p> : null}
    </div>
  );
});

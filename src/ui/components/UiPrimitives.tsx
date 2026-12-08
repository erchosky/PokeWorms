import { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent';

interface UiButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black comic-border-sm',
  accent: 'bg-amber-400 hover:bg-amber-300 text-slate-950 font-black comic-border-sm',
  secondary: 'bg-slate-800 hover:bg-slate-700 text-slate-100 font-extrabold border border-slate-700',
  danger: 'bg-rose-600 hover:bg-rose-500 text-white font-black comic-border-sm',
  ghost: 'bg-transparent hover:bg-slate-800/80 text-slate-200 font-bold',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'px-3 py-1.5 text-xs rounded-xl min-h-[1.875rem]',
  md: 'px-4 py-2 text-sm rounded-xl min-h-[2.375rem]',
  lg: 'px-5 py-3 text-base rounded-2xl min-h-[2.75rem]',
};

/**
 * Shared accessible button primitive with consistent radius tokens and focus-visible rings.
 */
export function UiButton({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: UiButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    />
  );
}

interface UiPanelProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padded?: boolean;
}

/**
 * Shared dark-glass comic panel primitive enforcing consistent corner radii and borders.
 */
export function UiPanel({ children, padded = true, className = '', ...rest }: UiPanelProps) {
  return (
    <div
      className={`bg-slate-900/92 border border-slate-700/80 rounded-2xl shadow-lg ${padded ? 'p-4' : ''} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

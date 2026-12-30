import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/utils/format';
import { registerOverlayBackHandler } from '@/utils/backHandler';

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-line bg-surface',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-2 sm:gap-3 border-b border-line px-3.5 py-2.5 sm:px-4 sm:py-3', className)}>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[11px] sm:text-xs text-ink-muted leading-snug">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0 max-w-full">{action}</div>}
    </div>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent-hover border border-transparent',
    secondary: 'bg-surface text-ink border border-line hover:bg-subtle',
    ghost: 'bg-transparent text-ink-secondary hover:bg-subtle hover:text-ink border border-transparent',
    danger: 'bg-loss text-white hover:opacity-90 border border-transparent',
  };
  const sizes = {
    sm: 'px-3 py-2 text-xs sm:text-[13px]',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-5 py-3 text-sm font-semibold',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          'w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
          className
        )}
        {...props}
      />
    );
  }
);

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: 'neutral' | 'profit' | 'loss' | 'warn' | 'accent';
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    neutral: 'bg-subtle text-ink-secondary border-line',
    profit: 'bg-profit-soft text-profit border-profit/30',
    loss: 'bg-loss-soft text-loss border-loss/30',
    warn: 'bg-warn-soft text-warn border-warn/30',
    accent: 'bg-accent-soft text-accent border-accent/30',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide whitespace-nowrap',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function ChargeAccuracyBadge({ accuracy }: { accuracy?: string | null }) {
  if (accuracy === 'actual') return <Badge tone="profit">Actual</Badge>;
  if (accuracy === 'allocated') return <Badge tone="warn">Allocated</Badge>;
  if (accuracy === 'estimated') return <Badge tone="warn">Estimated</Badge>;
  return <Badge tone="neutral">Unavailable</Badge>;
}

export function StatCard({
  label,
  value,
  sub,
  tone = 'neutral',
  badge,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'neutral' | 'profit' | 'loss';
  badge?: React.ReactNode;
}) {
  const color = tone === 'profit' ? 'text-profit' : tone === 'loss' ? 'text-loss' : 'text-ink';
  return (
    <Card className="min-w-0 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <span className="text-[11px] sm:text-xs font-medium text-ink-secondary leading-tight">{label}</span>
        {badge}
      </div>
      <div className={cn('num mt-1.5 sm:mt-2 text-base min-[380px]:text-lg sm:text-xl font-semibold tracking-tight break-words', color)}>{value}</div>
      {sub && <p className="mt-1 text-[10px] sm:text-[11px] text-ink-muted leading-snug">{sub}</p>}
    </Card>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-subtle text-ink-muted">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-ink-secondary">{description}</p>
      {action && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </Card>
  );
}

export function LoadingGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-lg border border-line bg-surface p-4">
          <div className="h-3 w-24 rounded bg-subtle" />
          <div className="mt-4 h-6 w-32 rounded bg-subtle" />
        </div>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    return registerOverlayBackHandler(() => {
      onClose();
      return true;
    });
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className={cn('max-h-[90dvh] w-full overflow-hidden rounded-xl border border-line bg-surface shadow-xl flex flex-col', maxWidth)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5 sm:px-4 sm:py-3">
          <h3 className="min-w-0 truncate text-sm font-semibold text-ink">{title}</h3>
          <button
            onClick={onClose}
            className="shrink-0 rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-3.5 sm:p-4">{children}</div>
      </div>
    </div>
  );
}


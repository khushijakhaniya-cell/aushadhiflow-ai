import { cn } from '@/utils/navigation';

type BadgeVariant = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  success: 'bg-teal-500/10 text-teal-600 border-teal-500/25',
  info: 'bg-cyan-500/10 text-cyan-700 border-cyan-500/25',
  warning: 'bg-amber-500/10 text-amber-700 border-amber-500/25',
  danger: 'bg-rose-500/10 text-rose-700 border-rose-500/25',
  neutral: 'bg-slate-100 text-slate-600 border-slate-200',
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  success: 'bg-teal-500',
  info: 'bg-cyan-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  neutral: 'bg-slate-400',
};

export function StatusBadge({
  label,
  variant = 'neutral',
  dot = false,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight',
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', DOT_CLASSES[variant])} />}
      {label}
    </span>
  );
}

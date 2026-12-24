import { cn } from '@/lib/utils';
import { CheckCircle2, Loader2, AlertCircle, Clock, FileX2 } from 'lucide-react';
import type { DocumentStatus } from '@/lib/types';

interface StatusBadgeProps {
  status: DocumentStatus;
  className?: string;
}

const config: Record<
  DocumentStatus,
  {
    label: string;
    icon: typeof CheckCircle2;
    className: string;
    dotClassName: string;
  }
> = {
  COMPLETED: {
    label: 'Ready',
    icon: CheckCircle2,
    className: 'bg-success/10 text-success border-success/20',
    dotClassName: 'bg-success',
  },
  PROCESSING: {
    label: 'Processing',
    icon: Loader2,
    className: 'bg-warning/10 text-warning border-warning/20',
    dotClassName: 'bg-warning',
  },
  QUEUED: {
    label: 'Queued',
    icon: Clock,
    className: 'bg-muted text-muted-foreground border-border',
    dotClassName: 'bg-muted-foreground',
  },
  PARTIAL: {
    label: 'Partial',
    icon: AlertCircle,
    className: 'bg-warning/10 text-warning border-warning/20',
    dotClassName: 'bg-warning',
  },
  FAILED: {
    label: 'Failed',
    icon: FileX2,
    className: 'bg-destructive/10 text-destructive border-destructive/20',
    dotClassName: 'bg-destructive',
  },
};

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const c = config[status];
  const Icon = c.icon;
  const isProcessing = status === 'PROCESSING';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        c.className,
        className
      )}
    >
      <Icon
        className={cn('h-3.5 w-3.5', isProcessing && 'animate-spin')}
        strokeWidth={2.5}
      />
      {c.label}
    </span>
  );
}

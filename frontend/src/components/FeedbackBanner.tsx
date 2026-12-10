import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from '@/utils/navigation';

export interface FeedbackMessage {
  type: 'success' | 'error';
  text: string;
}

interface FeedbackBannerProps {
  feedback: FeedbackMessage | null;
  onDismiss: () => void;
}

export function FeedbackBanner({ feedback, onDismiss }: FeedbackBannerProps) {
  if (!feedback) return null;

  const isSuccess = feedback.type === 'success';

  return (
    <div
      role="status"
      className={cn(
        'flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs shadow-sm',
        isSuccess
          ? 'border-teal-500/30 bg-teal-500/10 text-teal-800'
          : 'border-rose-300 bg-rose-50 text-rose-800',
      )}
    >
      <div className="flex items-start gap-2.5">
        {isSuccess ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
        )}
        <span className="font-medium leading-relaxed">{feedback.text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-0.5 text-slate-500 hover:bg-white/60 hover:text-navy-900"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

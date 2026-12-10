import { AlertTriangle } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { useLanguage } from '@/i18n/LanguageContext';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  busy = false,
}: ConfirmDialogProps) {
  const { dict } = useLanguage();
  const label = confirmLabel ?? dict.common.delete;

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      <div className="space-y-5">
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <p className="leading-relaxed">{description}</p>
        </div>

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-surface-subtle bg-white px-4 py-2 text-xs font-semibold text-navy-800 transition-colors hover:bg-surface-tint disabled:opacity-60"
          >
            {dict.common.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
          >
            {busy ? dict.common.deleting : label}
          </button>
        </div>
      </div>
    </Modal>
  );
}

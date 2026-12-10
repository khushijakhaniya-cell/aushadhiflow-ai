import { useEffect, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  Calendar,
  Info,
  Lightbulb,
  PackageCheck,
  Repeat,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { expiryApi } from '@/services/api';
import type { ExpiryBatchItem, ExpiryStatusLabel } from '@/types/supplyChain';
import { formatDateShort } from '@/utils/stockStatus';

interface ExpiryBatchModalProps {
  batch: ExpiryBatchItem | null;
  costDataNote: string;
  onClose: () => void;
}

const STATUS_BADGE_VARIANT: Record<
  ExpiryStatusLabel,
  'danger' | 'warning' | 'info' | 'success' | 'neutral'
> = {
  Expired: 'danger',
  Critical: 'danger',
  Warning: 'warning',
  Safe: 'success',
  Unknown: 'neutral',
};

export function ExpiryBatchModal({ batch, costDataNote, onClose }: ExpiryBatchModalProps) {
  const { language, dict } = useLanguage();
  const ex = dict.expiry;
  const exm = dict.expiry.modal;
  const [liveBatch, setLiveBatch] = useState<ExpiryBatchItem | null>(batch);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setLiveBatch(batch);
    if (!batch) return;

    const controller = new AbortController();
    setRefreshing(true);
    expiryApi
      .getBatchDetail(batch.batch_id, controller.signal)
      .then((fresh) => setLiveBatch(fresh))
      .catch(() => {
        // Retain clicked batch summary if request is aborted
      })
      .finally(() => setRefreshing(false));

    return () => controller.abort();
  }, [batch]);

  const item = liveBatch;

  return (
    <Modal
      open={Boolean(batch)}
      onClose={onClose}
      title={item ? `Batch ${item.batch_number} — ${item.medicine_name}` : 'Batch Details'}
      subtitle={
        item ? `${item.facility_name} · ${item.category} (${item.unit})` : ''
      }
      size="xl"
    >
      {item && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={localizeStatus(language, item.expiry_status)}
                variant={STATUS_BADGE_VARIANT[item.expiry_status]}
                dot
              />
              {item.is_fefo_priority && !item.is_expired && (
                <StatusBadge label={ex.useFirstBadge} variant="success" dot />
              )}
              {item.fefo_rank !== null && !item.is_fefo_priority && (
                <StatusBadge label={`#${item.fefo_rank}`} variant="info" />
              )}
              <StatusBadge
                label={item.is_simulated_data ? dict.common.simulatedDemoData : dict.common.sqliteLive}
                variant={item.is_simulated_data ? 'info' : 'neutral'}
              />
            </div>

            {refreshing && (
              <span className="text-[11px] text-slate-400">{dict.common.loading}</span>
            )}
          </div>

          {item.is_expired && (
            <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-semibold">{exm.quarantineTitle}</p>
                <p className="mt-1 leading-relaxed text-rose-800">{exm.quarantineBody}</p>
              </div>
            </div>
          )}

          {/* Batch Metrics */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{ex.colQty}</p>
              <p className="mt-1 text-lg font-bold text-navy-900">
                {item.quantity.toLocaleString()} {item.unit}
              </p>
              <p className="text-[11px] text-slate-400">
                {dict.common.available}:{' '}
                {item.facility_available_inventory !== null
                  ? item.facility_available_inventory
                  : dict.common.notAvailable}
              </p>
            </div>

            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{ex.colExpiryDate}</p>
              <p className="mt-1 text-lg font-bold text-navy-900">
                {item.expiry_date ? formatDateShort(item.expiry_date) : dict.common.notAvailable}
              </p>
              <p className="text-[11px] text-slate-400">
                {dict.inventory.modals.mfgDate}:{' '}
                {item.manufacturing_date ? formatDateShort(item.manufacturing_date) : dict.common.unknown}
              </p>
            </div>

            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{ex.colDaysLeft}</p>
              <p className="mt-1 text-lg font-bold text-navy-900">
                {item.days_remaining === null
                  ? dict.common.unknown
                  : item.days_remaining < 0
                    ? `-${Math.abs(item.days_remaining)} ${dict.common.days}`
                    : `${item.days_remaining} ${dict.common.days}`}
              </p>
              <p className="text-[11px] text-slate-400">
                {item.active_redistribution_count}
              </p>
            </div>

            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{dict.common.priceNa}</p>
              <p className="mt-1 text-sm font-semibold text-navy-800">
                {item.estimated_value_at_risk !== null
                  ? `$${item.estimated_value_at_risk.toFixed(2)}`
                  : dict.common.priceNa}
              </p>
              <p className="text-[11px] text-slate-400">
                {item.quantity} {dict.common.units}
              </p>
            </div>
          </div>

          {/* Explanation & Action */}
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-surface-subtle bg-white p-4 shadow-card">
              <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
                <Calendar className="h-4 w-4 text-cyan-600" />
                <h4>{exm.expiryAssessment}</h4>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.explanation}</p>
            </section>

            <section className="rounded-xl border border-teal-500/25 bg-teal-500/5 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
                <Lightbulb className="h-4 w-4 text-teal-600" />
                <h4>{exm.recommendedAction}</h4>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-navy-800">
                {item.recommended_action}
              </p>
            </section>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2.5 text-[11px] text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <span>{costDataNote}</span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-surface-subtle pt-4">
            <Link
              to="/inventory"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-white px-3.5 py-2 text-xs font-semibold text-navy-800 hover:bg-surface-tint"
            >
              <PackageCheck className="h-3.5 w-3.5 text-teal-600" />
              {exm.viewInventory}
            </Link>
            {!item.is_expired && (
              <Link
                to="/redistribution"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Repeat className="h-3.5 w-3.5 text-cyan-300" />
                {exm.redistributionOptions}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

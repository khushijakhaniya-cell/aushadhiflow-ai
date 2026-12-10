import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  PackageCheck,
  Repeat,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import type {
  Facility,
  InventoryRecord,
  Medicine,
  RedistributionProposalPayload,
  RedistributionRecommendationItem,
  RedistributionRecord,
  TransferStatus,
} from '@/types/supplyChain';
import { formatDateShort, formatDateTime } from '@/utils/stockStatus';

const STATUS_BADGE_MAP: Record<
  TransferStatus,
  { label: string; variant: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  proposed: { label: 'Proposed', variant: 'info' },
  pending: { label: 'Proposed (Pending)', variant: 'info' },
  approved: { label: 'Approved', variant: 'success' },
  in_transit: { label: 'In Transit', variant: 'warning' },
  completed: { label: 'Completed', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

interface CreateProposalModalProps {
  open: boolean;
  recommendation: RedistributionRecommendationItem | null;
  facilities: Facility[];
  medicines: Medicine[];
  inventory: InventoryRecord[];
  onClose: () => void;
  onSubmit: (payload: RedistributionProposalPayload) => Promise<void>;
}

export function CreateProposalModal({
  open,
  recommendation,
  facilities,
  medicines,
  inventory,
  onClose,
  onSubmit,
}: CreateProposalModalProps) {
  const { dict } = useLanguage();
  const rd = dict.redistribution;
  const [sourceId, setSourceId] = useState('');
  const [destId, setDestId] = useState('');
  const [medicineId, setMedicineId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (recommendation && recommendation.donor_facility_id) {
      setSourceId(String(recommendation.donor_facility_id));
      setDestId(String(recommendation.receiver_facility_id));
      setMedicineId(String(recommendation.medicine_id));
      setQuantity(String(recommendation.recommended_transfer_quantity));
    } else {
      setSourceId(facilities[0] ? String(facilities[0].facility_id) : '');
      setDestId(facilities[1] ? String(facilities[1].facility_id) : '');
      setMedicineId(medicines[0] ? String(medicines[0].medicine_id) : '');
      setQuantity('25');
    }
    setError(null);
  }, [open, recommendation, facilities, medicines]);

  const selectedMed = medicines.find((m) => String(m.medicine_id) === medicineId);
  const donorInv = inventory.find(
    (inv) =>
      String(inv.facility_id) === sourceId && String(inv.medicine_id) === medicineId,
  );
  const receiverInv = inventory.find(
    (inv) =>
      String(inv.facility_id) === destId && String(inv.medicine_id) === medicineId,
  );

  const donorAvail = donorInv?.available_quantity ?? 0;
  const minStock = selectedMed?.minimum_stock_level ?? 0;
  const maxSafeSurplus = Math.max(0, donorAvail - minStock);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const parsedSrc = Number(sourceId);
    const parsedDst = Number(destId);
    const parsedMed = Number(medicineId);
    const parsedQty = Number(quantity);

    if (!parsedSrc || !parsedDst || !parsedMed) {
      setError('Select donor facility, receiver facility, and medicine.');
      return;
    }
    if (parsedSrc === parsedDst) {
      setError('Donor and receiver facilities must be different.');
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setError('Transfer quantity must be a positive whole number.');
      return;
    }
    if (parsedQty > maxSafeSurplus) {
      setError(
        `Transfer exceeds safe surplus (${maxSafeSurplus}). Donor minimum stock (${minStock}) must be preserved.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        source_facility_id: parsedSrc,
        destination_facility_id: parsedDst,
        medicine_id: parsedMed,
        transfer_quantity: parsedQty,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create proposal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={rd.newProposal}
      subtitle={rd.matchesSubtitle}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="prop-medicine" className="block text-xs font-semibold text-navy-800">
            {dict.inventory.modals.selectMedicine}
          </label>
          <select
            id="prop-medicine"
            value={medicineId}
            onChange={(e) => setMedicineId(e.target.value)}
            disabled={Boolean(recommendation)}
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none disabled:opacity-75"
          >
            {medicines.map((med) => (
              <option key={med.medicine_id} value={med.medicine_id}>
                {med.medicine_name} ({dict.common.minLevel}: {med.minimum_stock_level} {med.unit})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="prop-donor" className="block text-xs font-semibold text-navy-800">
              {dict.common.facility} (Donor) *
            </label>
            <select
              id="prop-donor"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              disabled={Boolean(recommendation)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none disabled:opacity-75"
            >
              {facilities.map((fac) => (
                <option key={fac.facility_id} value={fac.facility_id}>
                  {fac.facility_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prop-receiver" className="block text-xs font-semibold text-navy-800">
              {dict.common.facility} (Receiver) *
            </label>
            <select
              id="prop-receiver"
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              disabled={Boolean(recommendation)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none disabled:opacity-75"
            >
              {facilities.map((fac) => (
                <option key={fac.facility_id} value={fac.facility_id}>
                  {fac.facility_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 rounded-xl border border-surface-subtle bg-surface-tint p-4 text-xs sm:grid-cols-3">
          <div>
            <p className="text-slate-500">{dict.common.available}</p>
            <p className="mt-0.5 text-sm font-bold text-navy-900">{donorAvail}</p>
            <p className="text-[11px] text-slate-400">Safe surplus: {maxSafeSurplus}</p>
          </div>
          <div>
            <p className="text-slate-500">{rd.colCorridor}</p>
            <p className="mt-0.5 text-sm font-bold text-navy-900">
              {receiverInv?.available_quantity ?? 0}
            </p>
            <p className="text-[11px] text-slate-400">{dict.common.minLevel}: {minStock}</p>
          </div>
          <div>
            <label htmlFor="prop-qty" className="block font-semibold text-navy-800">
              {rd.colQty} *
            </label>
            <input
              id="prop-qty"
              type="number"
              min={1}
              max={Math.max(1, maxSafeSurplus)}
              step={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mt-1 w-full rounded-lg border border-surface-subtle bg-white px-2.5 py-1.5 text-sm font-semibold text-navy-900 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {recommendation?.fefo_batch_number && (
          <div className="flex items-center gap-2 rounded-xl border border-teal-500/20 bg-teal-500/5 px-3.5 py-2.5 text-xs text-teal-800">
            <Calendar className="h-4 w-4 shrink-0 text-teal-600" />
            <span>
              FEFO: <strong className="font-mono">{recommendation.fefo_batch_number}</strong>{' '}
              ({recommendation.fefo_expiry_date ? formatDateShort(recommendation.fefo_expiry_date) : dict.common.notAvailable},{' '}
              {recommendation.fefo_days_remaining} {dict.common.days})
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 border-t border-surface-subtle pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl border border-surface-subtle bg-white px-4 py-2 text-xs font-semibold text-navy-800 hover:bg-surface-tint"
          >
            {dict.common.cancel}
          </button>
          <button
            type="submit"
            disabled={submitting || maxSafeSurplus <= 0}
            className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? dict.inventory.modals.saving : rd.proposeTransfer}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface RedistributionDetailModalProps {
  record: RedistributionRecord | null;
  busy: boolean;
  onClose: () => void;
  onUpdateStatus: (redistributionId: number, nextStatus: TransferStatus) => Promise<void>;
}

export function RedistributionDetailModal({
  record,
  busy,
  onClose,
  onUpdateStatus,
}: RedistributionDetailModalProps) {
  const { language, dict } = useLanguage();
  const rd = dict.redistribution;
  if (!record) return null;

  const statusMeta = STATUS_BADGE_MAP[record.transfer_status] ?? {
    label: record.transfer_status,
    variant: 'neutral' as const,
  };

  const isCompleted = record.transfer_status === 'completed';
  const isTerminal = ['completed', 'rejected', 'cancelled'].includes(record.transfer_status);

  const donorBefore = record.source_available_stock ?? 0;
  const donorAfter = isCompleted ? donorBefore : Math.max(0, donorBefore - record.transfer_quantity);
  const receiverBefore = record.destination_available_stock ?? 0;
  const receiverAfter = isCompleted
    ? receiverBefore
    : receiverBefore + record.transfer_quantity;
  const donorMin = record.source_minimum_stock ?? 0;
  const preservesDonorMin = isCompleted ? donorBefore >= donorMin : donorAfter >= donorMin;

  return (
    <Modal
      open={Boolean(record)}
      onClose={onClose}
      title={`Transfer #RD-${record.redistribution_id} — ${record.medicine_name ?? 'Medicine'}`}
      subtitle={`Created ${formatDateTime(record.created_at)} · ${record.transfer_quantity} ${record.unit ?? 'units'}`}
      size="xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={localizeStatus(language, record.transfer_status)}
              variant={statusMeta.variant}
              dot
            />
            <StatusBadge
              label={record.is_simulated_data ? dict.common.simulatedDemoData : dict.common.userAdded}
              variant={record.is_simulated_data ? 'info' : 'success'}
            />
          </div>
          {record.fefo_batch_number && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-teal-500/10 px-2.5 py-1 text-[11px] font-medium text-teal-700">
              <Calendar className="h-3.5 w-3.5" />
              FEFO Lot: <strong className="font-mono">{record.fefo_batch_number}</strong> (
              {record.fefo_days_remaining}d left)
            </span>
          )}
        </div>

        {/* Before / After Stock Impact */}
        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Donor Facility (Source)
            </p>
            <h4 className="mt-1 text-sm font-bold text-navy-900">
              {record.source_facility_name ?? `Facility #${record.source_facility_id}`}
            </h4>
            <div className="mt-3 flex items-center gap-3 text-xs">
              <div>
                <span className="text-slate-500">{isCompleted ? 'Post-Transfer' : 'Current'}:</span>{' '}
                <strong className="text-navy-900">{donorBefore}</strong>
              </div>
              {!isCompleted && (
                <>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <div>
                    <span className="text-slate-500">After Completion:</span>{' '}
                    <strong className="text-navy-900">{donorAfter}</strong>
                  </div>
                </>
              )}
            </div>
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px]">
              {preservesDonorMin ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                  <span className="text-teal-700">
                    Preserves minimum stock threshold ({donorMin} {record.unit ?? 'units'})
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  <span className="text-amber-700">
                    Below minimum threshold ({donorMin}) — review before completing
                  </span>
                </>
              )}
            </p>
          </section>

          <section className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Receiver Facility (Destination)
            </p>
            <h4 className="mt-1 text-sm font-bold text-navy-900">
              {record.destination_facility_name ??
                `Facility #${record.destination_facility_id}`}
            </h4>
            <div className="mt-3 flex items-center gap-3 text-xs">
              <div>
                <span className="text-slate-500">{isCompleted ? 'Post-Transfer' : 'Current'}:</span>{' '}
                <strong className="text-navy-900">{receiverBefore}</strong>
              </div>
              {!isCompleted && (
                <>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <div>
                    <span className="text-slate-500">After Completion:</span>{' '}
                    <strong className="text-teal-700">{receiverAfter}</strong>
                  </div>
                </>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Receiver minimum threshold: {record.destination_minimum_stock ?? 0}{' '}
              {record.unit ?? 'units'}
            </p>
          </section>
        </div>

        {/* Controlled Workflow Controls */}
        <section className="rounded-xl border border-surface-subtle bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
            <Repeat className="h-4 w-4 text-teal-600" />
            <h4>{rd.colActions}</h4>
          </div>
          {isTerminal ? (
            <p className="mt-2 text-xs text-slate-500">
              {dict.common.status}: <strong>{localizeStatus(language, record.transfer_status)}</strong>
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              {(record.transfer_status === 'proposed' ||
                record.transfer_status === 'pending') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(record.redistribution_id, 'approved')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-400 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {rd.approve}
                </button>
              )}

              {(record.transfer_status === 'proposed' ||
                record.transfer_status === 'pending' ||
                record.transfer_status === 'approved') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(record.redistribution_id, 'in_transit')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                >
                  <Truck className="h-3.5 w-3.5" />
                  {rd.markInTransit}
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void onUpdateStatus(record.redistribution_id, 'completed')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                <PackageCheck className="h-3.5 w-3.5 text-cyan-300" />
                {rd.completeAndUpdate}
              </button>

              {(record.transfer_status === 'proposed' ||
                record.transfer_status === 'pending' ||
                record.transfer_status === 'approved') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(record.redistribution_id, 'rejected')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  {rd.reject}
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void onUpdateStatus(record.redistribution_id, 'cancelled')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-surface-base disabled:opacity-60"
              >
                {rd.cancelTransfer}
              </button>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

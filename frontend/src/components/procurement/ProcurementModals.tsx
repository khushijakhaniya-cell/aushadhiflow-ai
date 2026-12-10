import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Info,
  PackageCheck,
  ShoppingCart,
  Truck,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import type {
  Facility,
  Medicine,
  ProcurementOrderPayload,
  ProcurementOrderStatus,
  ProcurementRecommendationItem,
  ProcurementRecord,
  SupplierComparisonItem,
} from '@/types/supplyChain';
import { formatDateShort } from '@/utils/stockStatus';

export const ORDER_STATUS_BADGE: Record<
  ProcurementOrderStatus,
  { label: string; variant: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  draft: { label: 'Draft', variant: 'neutral' },
  pending: { label: 'Pending', variant: 'neutral' },
  ordered: { label: 'Ordered', variant: 'info' },
  approved: { label: 'Ordered (Approved)', variant: 'info' },
  in_transit: { label: 'In Transit', variant: 'warning' },
  partially_received: { label: 'Partially Received', variant: 'warning' },
  received: { label: 'Received', variant: 'success' },
  delivered: { label: 'Received (Delivered)', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
};

interface CreateOrderModalProps {
  open: boolean;
  recommendation: ProcurementRecommendationItem | null;
  facilities: Facility[];
  medicines: Medicine[];
  suppliers: SupplierComparisonItem[];
  onClose: () => void;
  onSubmit: (payload: ProcurementOrderPayload) => Promise<void>;
}

export function CreateOrderModal({
  open,
  recommendation,
  facilities,
  medicines,
  suppliers,
  onClose,
  onSubmit,
}: CreateOrderModalProps) {
  const { language, dict } = useLanguage();
  const pr = dict.procurement;
  const [facilityId, setFacilityId] = useState('');
  const [medicineId, setMedicineId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [orderStatus, setOrderStatus] = useState<'draft' | 'ordered'>('draft');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!open) return;
    if (recommendation) {
      setFacilityId(String(recommendation.facility_id));
      setMedicineId(String(recommendation.medicine_id));
      setSupplierId(
        recommendation.matched_supplier_id
          ? String(recommendation.matched_supplier_id)
          : suppliers[0]
            ? String(suppliers[0].supplier_id)
            : '',
      );
      setQuantity(String(Math.max(1, recommendation.recommended_reorder_quantity || 50)));
    } else {
      setFacilityId(facilities[0] ? String(facilities[0].facility_id) : '');
      setMedicineId(medicines[0] ? String(medicines[0].medicine_id) : '');
      setSupplierId(suppliers[0] ? String(suppliers[0].supplier_id) : '');
      setQuantity('100');
    }
    setOrderStatus('draft');
    setExpectedDeliveryDate('');
    setError(null);
  }, [open, recommendation, facilities, medicines, suppliers]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const parsedFac = Number(facilityId);
    const parsedMed = Number(medicineId);
    const parsedSup = Number(supplierId);
    const parsedQty = Number(quantity);

    if (!parsedFac || !parsedMed || !parsedSup) {
      setError('Please select facility, medicine, and supplier.');
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setError('Ordered quantity must be a positive whole number.');
      return;
    }
    if (!expectedDeliveryDate) {
      setError('Please specify an expected delivery date from the supplier.');
      return;
    }
    if (expectedDeliveryDate < todayIso) {
      setError('Expected delivery date cannot be earlier than today.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        facility_id: parsedFac,
        medicine_id: parsedMed,
        supplier_id: parsedSup,
        ordered_quantity: parsedQty,
        order_status: orderStatus,
        order_date: todayIso,
        expected_delivery_date: expectedDeliveryDate,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create procurement order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={pr.createOrder}
      subtitle={pr.ordersLedgerSubtitle}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        {recommendation && (
          <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5 text-xs text-navy-800">
            <p className="font-semibold">
              {localizeStatus(language, recommendation.priority)}
            </p>
            <p className="mt-1 leading-relaxed">{recommendation.explanation}</p>
            <p className="mt-1.5 font-mono text-[11px] text-slate-600">
              {recommendation.formula_breakdown}
            </p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="po-facility" className="block text-xs font-semibold text-navy-800">
              {dict.inventory.modals.selectFacility}
            </label>
            <select
              id="po-facility"
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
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
            <label htmlFor="po-medicine" className="block text-xs font-semibold text-navy-800">
              {dict.inventory.modals.selectMedicine}
            </label>
            <select
              id="po-medicine"
              value={medicineId}
              onChange={(e) => setMedicineId(e.target.value)}
              disabled={Boolean(recommendation)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none disabled:opacity-75"
            >
              {medicines.map((med) => (
                <option key={med.medicine_id} value={med.medicine_id}>
                  {med.medicine_name} ({med.unit})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="po-supplier" className="block text-xs font-semibold text-navy-800">
            {pr.supplierTitle} *
          </label>
          <select
            id="po-supplier"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            {suppliers.map((sup) => (
              <option key={sup.supplier_id} value={sup.supplier_id}>
                {sup.supplier_name} ({sup.location})
              </option>
            ))}
          </select>
          {recommendation && (
            <p className="mt-1 text-[11px] text-slate-500">{recommendation.supplier_match_note}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="po-qty" className="block text-xs font-semibold text-navy-800">
              {dict.common.quantity} *
            </label>
            <input
              id="po-qty"
              type="number"
              min={1}
              step={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="po-status" className="block text-xs font-semibold text-navy-800">
              {dict.common.status} *
            </label>
            <select
              id="po-status"
              value={orderStatus}
              onChange={(e) => setOrderStatus(e.target.value as 'draft' | 'ordered')}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            >
              <option value="draft">{localizeStatus(language, 'draft')}</option>
              <option value="ordered">{localizeStatus(language, 'ordered')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="po-eta" className="block text-xs font-semibold text-navy-800">
              {dict.expiry.colExpiryDate} / ETA *
            </label>
            <input
              id="po-eta"
              type="date"
              min={todayIso}
              required
              value={expectedDeliveryDate}
              onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2.5 text-[11px] text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <span>{pr.supplierSubtitle}</span>
        </div>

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
            disabled={submitting || suppliers.length === 0}
            className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? dict.inventory.modals.saving : pr.createOrder}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface OrderDetailModalProps {
  order: ProcurementRecord | null;
  busy: boolean;
  onClose: () => void;
  onUpdateStatus: (
    procurementId: number,
    nextStatus: ProcurementOrderStatus,
    receivedQuantity?: number,
  ) => Promise<void>;
}

export function OrderDetailModal({
  order,
  busy,
  onClose,
  onUpdateStatus,
}: OrderDetailModalProps) {
  const { language, dict } = useLanguage();
  const pr = dict.procurement;
  const [partialQty, setPartialQty] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (order) {
      setPartialQty(
        order.remaining_quantity > 1
          ? String(Math.max(1, Math.floor(order.remaining_quantity / 2)))
          : '1',
      );
      setLocalError(null);
    }
  }, [order]);

  if (!order) return null;

  const badge = ORDER_STATUS_BADGE[order.order_status] ?? {
    label: order.order_status,
    variant: 'neutral' as const,
  };
  const isTerminal = ['received', 'delivered', 'cancelled'].includes(order.order_status);

  const handlePartialSubmit = async () => {
    setLocalError(null);
    const parsed = Number(partialQty);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setLocalError('Partial received quantity must be a positive whole number.');
      return;
    }
    if (parsed >= order.remaining_quantity) {
      setLocalError(
        `Use "Confirm Full Receipt" if all ${order.remaining_quantity} remaining units arrived.`,
      );
      return;
    }
    await onUpdateStatus(order.procurement_id, 'partially_received', parsed);
  };

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={`Order #PO-${order.procurement_id} — ${order.medicine_name ?? 'Medicine'}`}
      subtitle={`${order.facility_name ?? 'Facility'} · Supplier: ${order.supplier_name ?? 'Supplier'}`}
      size="lg"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label={localizeStatus(language, order.order_status)}
            variant={badge.variant}
            dot
          />
          <StatusBadge
            label={order.is_simulated_data ? dict.common.simulatedDemoData : dict.common.userAdded}
            variant={order.is_simulated_data ? 'info' : 'success'}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
            <p className="text-[11px] font-medium text-slate-500">{dict.common.quantity}</p>
            <p className="mt-1 text-lg font-bold text-navy-900">
              {order.ordered_quantity} {order.unit ?? dict.common.units}
            </p>
          </div>
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
            <p className="text-[11px] font-medium text-slate-500">{pr.receivedOrders}</p>
            <p className="mt-1 text-lg font-bold text-teal-600">
              {order.received_quantity_total} {order.unit ?? dict.common.units}
            </p>
          </div>
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
            <p className="text-[11px] font-medium text-slate-500">{dict.common.available}</p>
            <p className="mt-1 text-lg font-bold text-navy-900">
              {order.remaining_quantity} {order.unit ?? dict.common.units}
            </p>
          </div>
        </div>

        <div className="grid gap-3 rounded-xl border border-surface-subtle bg-white p-4 text-xs sm:grid-cols-2">
          <div className="flex items-start gap-2">
            <Building2 className="mt-0.5 h-4 w-4 text-teal-600" />
            <div>
              <p className="font-semibold text-navy-900">{order.supplier_name}</p>
              <p className="text-slate-500">{order.supplier_contact ?? 'Contact not listed'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Truck className="mt-0.5 h-4 w-4 text-cyan-600" />
            <div>
              <p className="font-semibold text-navy-900">
                Order Date: {formatDateShort(order.order_date)}
              </p>
              <p className="text-slate-500">
                Expected Delivery: {formatDateShort(order.expected_delivery_date)}
              </p>
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
            <ShoppingCart className="h-4 w-4 text-teal-600" />
            <h4>{pr.ordersLedgerTitle}</h4>
          </div>

          {localError && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{localError}</span>
            </div>
          )}

          {isTerminal ? (
            <p className="mt-2 text-xs text-slate-500">
              {dict.common.status}: <strong>{localizeStatus(language, order.order_status)}</strong>
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {order.remaining_quantity > 1 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-surface-subtle bg-white p-3">
                  <label htmlFor="partial-recv-input" className="text-xs font-medium text-navy-800">
                    {localizeStatus(language, 'partially_received')}:
                  </label>
                  <input
                    id="partial-recv-input"
                    type="number"
                    min={1}
                    max={order.remaining_quantity - 1}
                    value={partialQty}
                    onChange={(e) => setPartialQty(e.target.value)}
                    className="w-24 rounded-lg border border-surface-subtle bg-surface-tint px-2.5 py-1 text-xs font-semibold text-navy-900"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePartialSubmit()}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                  >
                    {localizeStatus(language, 'partially_received')}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {(order.order_status === 'draft' || order.order_status === 'pending') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onUpdateStatus(order.procurement_id, 'ordered')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-400 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {pr.placeOrder}
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(order.procurement_id, 'received')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  <PackageCheck className="h-3.5 w-3.5 text-cyan-300" />
                  {pr.markReceived} (+{order.remaining_quantity})
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(order.procurement_id, 'cancelled')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  {dict.common.cancel}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

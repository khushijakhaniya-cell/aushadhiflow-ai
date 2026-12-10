import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Calendar, Package } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { batchesApi, facilitiesApi } from '@/services/api';
import type {
  Facility,
  FacilityStockSummary,
  InventoryCreatePayload,
  InventoryRecord,
  InventoryUpdatePayload,
  Medicine,
  MedicineBatch,
  MedicinePayload,
} from '@/types/supplyChain';
import {
  formatDateShort,
  formatDateTime,
  getStockStatus,
  getStockStatusVariant,
  isSimulatedSeedRecord,
} from '@/utils/stockStatus';

const MEDICINE_CATEGORIES = [
  'Antibiotics',
  'Insulin & Diabetes',
  'Cardiovascular',
  'Vaccines & Cold Chain',
  'Analgesics',
  'IV Fluids & Emergency',
  'Respiratory',
  'Other',
];

interface AddMedicineModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: MedicinePayload) => Promise<void>;
}

export function AddMedicineModal({ open, onClose, onSubmit }: AddMedicineModalProps) {
  const { dict } = useLanguage();
  const m = dict.inventory.modals;
  const [medicineName, setMedicineName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [category, setCategory] = useState(MEDICINE_CATEGORIES[0]);
  const [unit, setUnit] = useState('strip');
  const [minStock, setMinStock] = useState('50');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setMedicineName('');
      setGenericName('');
      setCategory(MEDICINE_CATEGORIES[0]);
      setUnit('strip');
      setMinStock('50');
      setError(null);
    }
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const parsedMin = Number(minStock);
    if (medicineName.trim().length < 2) {
      setError('Medicine name must be at least 2 characters.');
      return;
    }
    if (genericName.trim().length < 2) {
      setError('Generic name must be at least 2 characters.');
      return;
    }
    if (!Number.isInteger(parsedMin) || parsedMin < 0) {
      setError('Minimum stock level must be a non-negative whole number.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        medicine_name: medicineName.trim(),
        generic_name: genericName.trim(),
        category: category.trim(),
        unit: unit.trim(),
        minimum_stock_level: parsedMin,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create medicine.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={m.addMedTitle}
      subtitle={m.addMedSubtitle}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="med-name" className="block text-xs font-semibold text-navy-800">
            {m.medNameLabel}
          </label>
          <input
            id="med-name"
            type="text"
            required
            value={medicineName}
            onChange={(e) => setMedicineName(e.target.value)}
            placeholder="e.g., Meropenem 1g IV"
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="med-generic" className="block text-xs font-semibold text-navy-800">
            {m.genericLabel}
          </label>
          <input
            id="med-generic"
            type="text"
            required
            value={genericName}
            onChange={(e) => setGenericName(e.target.value)}
            placeholder="e.g., Meropenem Trihydrate"
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="med-category" className="block text-xs font-semibold text-navy-800">
              {m.categoryLabel}
            </label>
            <select
              id="med-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            >
              {MEDICINE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="med-unit" className="block text-xs font-semibold text-navy-800">
              {m.unitLabel}
            </label>
            <input
              id="med-unit"
              type="text"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="strip, vial, bottle"
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="med-min-stock" className="block text-xs font-semibold text-navy-800">
            {m.minStockLabel}
          </label>
          <input
            id="med-min-stock"
            type="number"
            min={0}
            step={1}
            required
            value={minStock}
            onChange={(e) => setMinStock(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          />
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
            disabled={submitting}
            className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? m.saving : m.saveMed}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface AddInventoryModalProps {
  open: boolean;
  onClose: () => void;
  facilities: Facility[];
  medicines: Medicine[];
  onSubmit: (payload: InventoryCreatePayload) => Promise<void>;
}

export function AddInventoryModal({
  open,
  onClose,
  facilities,
  medicines,
  onSubmit,
}: AddInventoryModalProps) {
  const { dict } = useLanguage();
  const m = dict.inventory.modals;
  const [facilityId, setFacilityId] = useState<string>('');
  const [medicineId, setMedicineId] = useState<string>('');
  const [availableQty, setAvailableQty] = useState('100');
  const [reservedQty, setReservedQty] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setFacilityId(facilities[0] ? String(facilities[0].facility_id) : '');
      setMedicineId(medicines[0] ? String(medicines[0].medicine_id) : '');
      setAvailableQty('100');
      setReservedQty('0');
      setError(null);
    }
  }, [open, facilities, medicines]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const parsedFacility = Number(facilityId);
    const parsedMedicine = Number(medicineId);
    const parsedAvail = Number(availableQty);
    const parsedReserved = Number(reservedQty);

    if (!parsedFacility || !parsedMedicine) {
      setError('Please select both a valid healthcare facility and a medicine.');
      return;
    }
    if (!Number.isInteger(parsedAvail) || parsedAvail < 0) {
      setError('Available quantity must be a non-negative whole number.');
      return;
    }
    if (!Number.isInteger(parsedReserved) || parsedReserved < 0) {
      setError('Reserved quantity must be a non-negative whole number.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        facility_id: parsedFacility,
        medicine_id: parsedMedicine,
        available_quantity: parsedAvail,
        reserved_quantity: parsedReserved,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create inventory record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={m.addInvTitle}
      subtitle={m.addInvSubtitle}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="inv-facility" className="block text-xs font-semibold text-navy-800">
            {m.selectFacility}
          </label>
          <select
            id="inv-facility"
            required
            value={facilityId}
            onChange={(e) => setFacilityId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            {facilities.length === 0 ? (
              <option value="">{dict.common.noMatches}</option>
            ) : (
              facilities.map((fac) => (
                <option key={fac.facility_id} value={fac.facility_id}>
                  {fac.facility_name} ({fac.location})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label htmlFor="inv-medicine" className="block text-xs font-semibold text-navy-800">
            {m.selectMedicine}
          </label>
          <select
            id="inv-medicine"
            required
            value={medicineId}
            onChange={(e) => setMedicineId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            {medicines.length === 0 ? (
              <option value="">{dict.common.noMatches}</option>
            ) : (
              medicines.map((med) => (
                <option key={med.medicine_id} value={med.medicine_id}>
                  {med.medicine_name} — {med.category} ({med.unit})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="inv-avail" className="block text-xs font-semibold text-navy-800">
              {m.availQtyLabel}
            </label>
            <input
              id="inv-avail"
              type="number"
              min={0}
              step={1}
              required
              value={availableQty}
              onChange={(e) => setAvailableQty(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="inv-reserved" className="block text-xs font-semibold text-navy-800">
              {m.reservedQtyLabel}
            </label>
            <input
              id="inv-reserved"
              type="number"
              min={0}
              step={1}
              required
              value={reservedQty}
              onChange={(e) => setReservedQty(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>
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
            disabled={submitting || facilities.length === 0 || medicines.length === 0}
            className="rounded-xl bg-teal-500 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-400 disabled:opacity-60"
          >
            {submitting ? m.creating : m.createInvBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface EditInventoryModalProps {
  record: InventoryRecord | null;
  onClose: () => void;
  onSubmit: (inventoryId: number, payload: InventoryUpdatePayload) => Promise<void>;
}

export function EditInventoryModal({ record, onClose, onSubmit }: EditInventoryModalProps) {
  const { dict } = useLanguage();
  const m = dict.inventory.modals;
  const [availableQty, setAvailableQty] = useState('0');
  const [reservedQty, setReservedQty] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (record) {
      setAvailableQty(String(record.available_quantity));
      setReservedQty(String(record.reserved_quantity));
      setError(null);
    }
  }, [record]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!record) return;
    setError(null);

    const parsedAvail = Number(availableQty);
    const parsedReserved = Number(reservedQty);
    if (!Number.isInteger(parsedAvail) || parsedAvail < 0) {
      setError('Available quantity must be 0 or greater.');
      return;
    }
    if (!Number.isInteger(parsedReserved) || parsedReserved < 0) {
      setError('Reserved quantity must be 0 or greater.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(record.inventory_id, {
        available_quantity: parsedAvail,
        reserved_quantity: parsedReserved,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update inventory.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(record)}
      onClose={onClose}
      title={m.editInvTitle}
      subtitle={
        record ? `${record.medicine_name ?? dict.common.medicine} · ${record.facility_name ?? dict.common.facility}` : ''
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5 text-xs text-slate-600">
          {m.minThresholdNote}{' '}
          <span className="font-semibold text-navy-900">
            {record?.minimum_stock_level ?? 0} {record?.unit ?? dict.common.units}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-avail" className="block text-xs font-semibold text-navy-800">
              {m.availQtyLabel}
            </label>
            <input
              id="edit-avail"
              type="number"
              min={0}
              step={1}
              required
              value={availableQty}
              onChange={(e) => setAvailableQty(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-reserved" className="block text-xs font-semibold text-navy-800">
              {m.reservedQtyLabel}
            </label>
            <input
              id="edit-reserved"
              type="number"
              min={0}
              step={1}
              required
              value={reservedQty}
              onChange={(e) => setReservedQty(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>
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
            disabled={submitting}
            className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? m.updating : m.updateStockBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface MedicineDetailModalProps {
  medicine: Medicine | null;
  allInventory: InventoryRecord[];
  onClose: () => void;
}

export function MedicineDetailModal({
  medicine,
  allInventory,
  onClose,
}: MedicineDetailModalProps) {
  const { language, dict } = useLanguage();
  const m = dict.inventory.modals;
  const [batches, setBatches] = useState<MedicineBatch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  useEffect(() => {
    if (!medicine) return;
    const controller = new AbortController();
    setLoadingBatches(true);
    batchesApi
      .list({ medicine_id: medicine.medicine_id }, controller.signal)
      .then(setBatches)
      .catch(() => setBatches([]))
      .finally(() => setLoadingBatches(false));
    return () => controller.abort();
  }, [medicine]);

  const facilityRows = medicine
    ? allInventory.filter((item) => item.medicine_id === medicine.medicine_id)
    : [];

  return (
    <Modal
      open={Boolean(medicine)}
      onClose={onClose}
      title={medicine?.medicine_name ?? 'Medicine Details'}
      subtitle={
        medicine ? `${medicine.generic_name} · ${medicine.category} (${medicine.unit})` : ''
      }
      size="xl"
    >
      {medicine && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{dict.common.category}</p>
              <p className="mt-1 text-sm font-semibold text-navy-900">{medicine.category}</p>
            </div>
            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{dict.common.units}</p>
              <p className="mt-1 text-sm font-semibold capitalize text-navy-900">{medicine.unit}</p>
            </div>
            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{dict.common.minLevel}</p>
              <p className="mt-1 text-sm font-semibold text-navy-900">
                {medicine.minimum_stock_level} {medicine.unit}
              </p>
            </div>
            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{m.facilitiesStocking}</p>
              <p className="mt-1 text-sm font-semibold text-teal-600">{facilityRows.length}</p>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <Building2 className="h-4 w-4 text-teal-500" />
              <h3>{m.stockAcrossFacilities}</h3>
            </div>
            {facilityRows.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-surface-subtle p-4 text-center text-xs text-slate-500">
                {m.noFacilityStock}
              </p>
            ) : (
              <div className="mt-2.5 overflow-x-auto rounded-xl border border-surface-subtle">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-tint text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">{dict.common.facility}</th>
                      <th className="px-4 py-2.5">{dict.common.available}</th>
                      <th className="px-4 py-2.5">{dict.common.reserved}</th>
                      <th className="px-4 py-2.5">{dict.common.status}</th>
                      <th className="px-4 py-2.5">{dict.common.lastUpdated}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-subtle">
                    {facilityRows.map((row) => {
                      const status = getStockStatus(
                        row.available_quantity,
                        medicine.minimum_stock_level,
                      );
                      return (
                        <tr key={row.inventory_id}>
                          <td className="px-4 py-2.5 font-medium text-navy-900">
                            {row.facility_name ?? `#${row.facility_id}`}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-navy-900">
                            {row.available_quantity}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{row.reserved_quantity}</td>
                          <td className="px-4 py-2.5">
                            <StatusBadge
                              label={localizeStatus(language, status)}
                              variant={getStockStatusVariant(status)}
                              dot
                            />
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">
                            {formatDateTime(row.last_updated)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <Calendar className="h-4 w-4 text-cyan-600" />
              <h3>{m.registeredBatches}</h3>
            </div>
            {loadingBatches ? (
              <p className="mt-2 text-xs text-slate-500">{m.loadingBatches}</p>
            ) : batches.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-surface-subtle p-4 text-center text-xs text-slate-500">
                {m.noBatches}
              </p>
            ) : (
              <div className="mt-2.5 overflow-x-auto rounded-xl border border-surface-subtle">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-tint text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">{m.batchNum}</th>
                      <th className="px-4 py-2.5">{dict.common.facility}</th>
                      <th className="px-4 py-2.5">{dict.common.quantity}</th>
                      <th className="px-4 py-2.5">{m.mfgDate}</th>
                      <th className="px-4 py-2.5">{m.expiryDate}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-subtle">
                    {batches.map((batch) => (
                      <tr key={batch.batch_id}>
                        <td className="px-4 py-2.5 font-mono font-medium text-navy-900">
                          {batch.batch_number}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {batch.facility_name ?? `Facility #${batch.facility_id}`}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-navy-900">
                          {batch.quantity}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {formatDateShort(batch.manufacturing_date)}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-navy-800">
                          {formatDateShort(batch.expiry_date)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

interface FacilityStockModalProps {
  facility: Facility | null;
  allInventory: InventoryRecord[];
  onClose: () => void;
}

export function FacilityStockModal({
  facility,
  allInventory,
  onClose,
}: FacilityStockModalProps) {
  const { language, dict } = useLanguage();
  const m = dict.inventory.modals;
  const [summary, setSummary] = useState<FacilityStockSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!facility) return;
    const controller = new AbortController();
    setLoading(true);
    facilitiesApi
      .getStockSummary(facility.facility_id, controller.signal)
      .then(setSummary)
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [facility]);

  const rows = facility
    ? allInventory.filter((item) => item.facility_id === facility.facility_id)
    : [];

  return (
    <Modal
      open={Boolean(facility)}
      onClose={onClose}
      title={facility?.facility_name ?? 'Facility Stock Overview'}
      subtitle={
        facility ? `${facility.facility_type} · ${facility.location}` : ''
      }
      size="xl"
    >
      {facility && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={
                isSimulatedSeedRecord(facility.facility_name)
                  ? dict.common.simulatedDemoData
                  : dict.common.sqliteLive
              }
              variant={isSimulatedSeedRecord(facility.facility_name) ? 'info' : 'success'}
              dot
            />
            <span className="text-xs text-slate-500">{facility.contact_info}</span>
          </div>

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-4 animate-pulse">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : (
            summary && (
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">{m.trackedMeds}</p>
                  <p className="mt-1 text-xl font-bold text-navy-900">{summary.total_skus}</p>
                </div>
                <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">{m.availStock}</p>
                  <p className="mt-1 text-xl font-bold text-teal-600">
                    {summary.total_available_quantity.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">{m.criticalSkus}</p>
                  <p className="mt-1 text-xl font-bold text-rose-600">
                    {summary.critical_stock_skus}
                  </p>
                </div>
                <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">{m.lowSkus}</p>
                  <p className="mt-1 text-xl font-bold text-amber-600">
                    {summary.warning_stock_skus}
                  </p>
                </div>
              </div>
            )
          )}

          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <Package className="h-4 w-4 text-teal-500" />
              <h3>{m.inventoryHeld}</h3>
            </div>
            {rows.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-surface-subtle p-6 text-center text-xs text-slate-500">
                {dict.common.noMatches}
              </p>
            ) : (
              <div className="mt-2.5 overflow-x-auto rounded-xl border border-surface-subtle">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-tint text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">{dict.common.medicine}</th>
                      <th className="px-4 py-2.5">{dict.common.category}</th>
                      <th className="px-4 py-2.5">{dict.common.available}</th>
                      <th className="px-4 py-2.5">{dict.common.reserved}</th>
                      <th className="px-4 py-2.5">{dict.common.minLevel}</th>
                      <th className="px-4 py-2.5">{dict.common.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-subtle">
                    {rows.map((item) => {
                      const status = getStockStatus(
                        item.available_quantity,
                        item.minimum_stock_level ?? 0,
                      );
                      return (
                        <tr key={item.inventory_id}>
                          <td className="px-4 py-2.5 font-medium text-navy-900">
                            {item.medicine_name}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{item.category}</td>
                          <td className="px-4 py-2.5 font-semibold text-navy-900">
                            {item.available_quantity}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{item.reserved_quantity}</td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {item.minimum_stock_level ?? 0}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge
                              label={localizeStatus(language, status)}
                              variant={getStockStatusVariant(status)}
                              dot
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

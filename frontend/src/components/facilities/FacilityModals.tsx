import { useEffect, useState, type FormEvent } from 'react';
import { Building2, MapPin, Package, Phone } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { facilitiesApi, inventoryApi } from '@/services/api';
import type {
  Facility,
  FacilityPayload,
  FacilityStockSummary,
  InventoryRecord,
} from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import {
  formatDateTime,
  getFacilityHealth,
  getStockStatus,
  getStockStatusVariant,
  isSimulatedSeedRecord,
} from '@/utils/stockStatus';

const FACILITY_TYPES = [
  'Tertiary Hospital',
  'Primary Health Center',
  'Community Clinic',
  'Regional Depot',
  'District Pharmacy',
];

interface FacilityFormModalProps {
  open: boolean;
  initialFacility: Facility | null;
  onClose: () => void;
  onSubmit: (payload: FacilityPayload, editingId?: number) => Promise<void>;
}

export function FacilityFormModal({
  open,
  initialFacility,
  onClose,
  onSubmit,
}: FacilityFormModalProps) {
  const { dict } = useLanguage();
  const fm = dict.facilities.modals;
  const [facilityName, setFacilityName] = useState('');
  const [facilityType, setFacilityType] = useState(FACILITY_TYPES[0]);
  const [location, setLocation] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isEditing = Boolean(initialFacility);

  useEffect(() => {
    if (!open) return;
    if (initialFacility) {
      setFacilityName(initialFacility.facility_name);
      setFacilityType(initialFacility.facility_type);
      setLocation(initialFacility.location);
      setContactInfo(initialFacility.contact_info);
    } else {
      setFacilityName('');
      setFacilityType(FACILITY_TYPES[0]);
      setLocation('');
      setContactInfo('');
    }
    setError(null);
  }, [open, initialFacility]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (facilityName.trim().length < 2) {
      setError('Facility name must be at least 2 characters.');
      return;
    }
    if (location.trim().length < 2) {
      setError('Location must be at least 2 characters.');
      return;
    }
    if (contactInfo.trim().length < 3) {
      setError('Contact information must be at least 3 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          facility_name: facilityName.trim(),
          facility_type: facilityType.trim(),
          location: location.trim(),
          contact_info: contactInfo.trim(),
        },
        initialFacility?.facility_id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save facility.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? fm.editTitle : fm.addTitle}
      subtitle={isEditing ? fm.editSubtitle : fm.addSubtitle}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="fac-name" className="block text-xs font-semibold text-navy-800">
            {fm.nameLabel}
          </label>
          <input
            id="fac-name"
            type="text"
            required
            value={facilityName}
            onChange={(e) => setFacilityName(e.target.value)}
            placeholder="e.g., Sahyadri District Hospital"
            className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="fac-type" className="block text-xs font-semibold text-navy-800">
              {fm.typeLabel}
            </label>
            <select
              id="fac-type"
              value={facilityType}
              onChange={(e) => setFacilityType(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            >
              {FACILITY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fac-location" className="block text-xs font-semibold text-navy-800">
              {fm.locationLabel}
            </label>
            <input
              id="fac-location"
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Kolhapur, MH"
              className="mt-1.5 w-full rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-sm text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="fac-contact" className="block text-xs font-semibold text-navy-800">
            {fm.contactLabel}
          </label>
          <input
            id="fac-contact"
            type="text"
            required
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            placeholder="e.g., pharmacy@hospital.org | +91-231-5550-200"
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
            {submitting ? dict.inventory.modals.saving : isEditing ? fm.saveChanges : fm.createBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface FacilityDetailModalProps {
  facility: Facility | null;
  onClose: () => void;
}

export function FacilityDetailModal({ facility, onClose }: FacilityDetailModalProps) {
  const { language, dict, t } = useLanguage();
  const f = dict.facilities;
  const fm = dict.facilities.modals;
  const [summary, setSummary] = useState<FacilityStockSummary | null>(null);
  const [items, setItems] = useState<InventoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!facility) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    Promise.all([
      facilitiesApi.getStockSummary(facility.facility_id, controller.signal),
      inventoryApi.list({ facility_id: facility.facility_id }, controller.signal),
    ])
      .then(([summaryRes, itemsRes]) => {
        setSummary(summaryRes);
        setItems(itemsRes);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to fetch facility details.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [facility]);

  const health = summary
    ? getFacilityHealth(
        summary.total_skus,
        summary.critical_stock_skus,
        summary.warning_stock_skus,
        summary.adequate_stock_skus,
      )
    : null;

  return (
    <Modal
      open={Boolean(facility)}
      onClose={onClose}
      title={facility?.facility_name ?? 'Facility Details'}
      subtitle={facility ? `${facility.facility_type} · ${facility.location}` : ''}
      size="xl"
    >
      {facility && (
        <div className="space-y-6">
          {/* Facility Metadata */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-subtle bg-surface-tint p-4 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-navy-800">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-teal-600" />
                {facility.facility_type}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-cyan-600" />
                {facility.location}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-4 w-4 text-navy-700" />
                {facility.contact_info}
              </span>
            </div>

            <StatusBadge
              label={
                isSimulatedSeedRecord(facility.facility_name)
                  ? dict.common.simulatedDemoData
                  : dict.common.sqliteLive
              }
              variant={isSimulatedSeedRecord(facility.facility_name) ? 'info' : 'success'}
              dot
            />
          </div>

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-4 animate-pulse">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-24 rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
              {error}
            </div>
          ) : (
            summary &&
            health && (
              <>
                {/* Stock Summary KPIs */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-surface-subtle bg-white p-4 shadow-card">
                    <p className="text-[11px] font-medium text-slate-500">{f.totalStockAvail}</p>
                    <p className="mt-1 text-2xl font-bold text-navy-900">
                      {summary.total_available_quantity.toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      +{summary.total_reserved_quantity.toLocaleString()} {dict.common.reserved}
                    </p>
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
                    <p className="text-[11px] font-medium text-rose-700">{f.criticalItems}</p>
                    <p className="mt-1 text-2xl font-bold text-rose-700">
                      {summary.critical_stock_skus}
                    </p>
                    <p className="mt-0.5 text-[11px] text-rose-600/80">{f.urgentAttention}</p>
                  </div>

                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                    <p className="text-[11px] font-medium text-amber-700">{f.lowItems}</p>
                    <p className="mt-1 text-2xl font-bold text-amber-700">
                      {summary.warning_stock_skus}
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-600/80">{f.belowSafety}</p>
                  </div>

                  <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4">
                    <p className="text-[11px] font-medium text-teal-700">{f.adequateItems}</p>
                    <p className="mt-1 text-2xl font-bold text-teal-700">
                      {summary.adequate_stock_skus}
                    </p>
                    <p className="mt-0.5 text-[11px] text-teal-600/80">
                      {summary.total_skus} SKUs
                    </p>
                  </div>
                </div>

                {/* Overall Inventory Health Bar */}
                <div className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-navy-900">
                      {fm.overallHealth}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-navy-900">{health.pct}%</span>
                      <StatusBadge
                        label={localizeStatus(language, health.label)}
                        variant={health.variant}
                        dot
                      />
                    </div>
                  </div>
                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        health.variant === 'success'
                          ? 'bg-teal-500'
                          : health.variant === 'warning'
                            ? 'bg-amber-500'
                            : health.variant === 'danger'
                              ? 'bg-rose-500'
                              : 'bg-slate-300',
                      )}
                      style={{ width: `${health.pct}%` }}
                    />
                  </div>
                </div>
              </>
            )
          )}

          {/* Facility Inventory Table */}
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <Package className="h-4 w-4 text-teal-500" />
              <h3>{t('facilities.modals.facilityInventory', { count: items.length })}</h3>
            </div>
            {items.length === 0 && !loading ? (
              <p className="mt-2 rounded-xl border border-dashed border-surface-subtle p-6 text-center text-xs text-slate-500">
                {fm.noInventoryAtFac}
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
                      <th className="px-4 py-2.5">{dict.common.lastUpdated}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-subtle">
                    {items.map((item) => {
                      const status = getStockStatus(
                        item.available_quantity,
                        item.minimum_stock_level ?? 0,
                      );
                      return (
                        <tr key={item.inventory_id}>
                          <td className="px-4 py-2.5">
                            <p className="font-semibold text-navy-900">{item.medicine_name}</p>
                            <p className="text-[11px] text-slate-400">{item.generic_name}</p>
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
                          <td className="px-4 py-2.5 text-slate-500">
                            {formatDateTime(item.last_updated)}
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

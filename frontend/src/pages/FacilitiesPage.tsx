import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Database,
  Eye,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FeedbackBanner, type FeedbackMessage } from '@/components/FeedbackBanner';
import { StatusBadge } from '@/components/StatusBadge';
import {
  FacilityDetailModal,
  FacilityFormModal,
} from '@/components/facilities/FacilityModals';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { facilitiesApi, inventoryApi } from '@/services/api';
import type { Facility, FacilityPayload, InventoryRecord } from '@/types/supplyChain';
import { cn } from '@/utils/navigation';
import {
  getFacilityHealth,
  getStockStatus,
  isSimulatedSeedRecord,
  type FacilityHealthLabel,
} from '@/utils/stockStatus';

export function FacilitiesPage() {
  const { language, dict, t } = useLanguage();
  const f = dict.facilities;
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [healthFilter, setHealthFilter] = useState<'all' | FacilityHealthLabel>('all');

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingFacility, setEditingFacility] = useState<Facility | null>(null);
  const [viewingFacility, setViewingFacility] = useState<Facility | null>(null);
  const [deletingFacility, setDeletingFacility] = useState<Facility | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [facData, invData] = await Promise.all([
        facilitiesApi.list(),
        inventoryApi.list(),
      ]);
      setFacilities(facData);
      setInventory(invData);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load healthcare facilities from backend.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  const facilityTypes = useMemo(
    () => Array.from(new Set(facilities.map((f) => f.facility_type))).sort(),
    [facilities],
  );

  const facilityMetrics = useMemo(() => {
    return facilities.map((facility) => {
      const items = inventory.filter((row) => row.facility_id === facility.facility_id);
      let totalAvailable = 0;
      let totalReserved = 0;
      let criticalCount = 0;
      let lowCount = 0;
      let adequateCount = 0;

      for (const item of items) {
        totalAvailable += item.available_quantity;
        totalReserved += item.reserved_quantity;
        const status = getStockStatus(
          item.available_quantity,
          item.minimum_stock_level ?? 0,
        );
        if (status === 'Critical') criticalCount += 1;
        else if (status === 'Low Stock') lowCount += 1;
        else adequateCount += 1;
      }

      const health = getFacilityHealth(
        items.length,
        criticalCount,
        lowCount,
        adequateCount,
      );

      return {
        facility,
        trackedMedicines: items.length,
        totalAvailable,
        totalReserved,
        totalStock: totalAvailable + totalReserved,
        criticalCount,
        lowCount,
        adequateCount,
        health,
        isSimulated: isSimulatedSeedRecord(facility.facility_name),
      };
    });
  }, [facilities, inventory]);

  const networkInsights = useMemo(() => {
    return facilityMetrics.reduce(
      (acc, entry) => {
        acc.totalAvailable += entry.totalAvailable;
        acc.critical += entry.criticalCount;
        acc.low += entry.lowCount;
        acc.adequate += entry.adequateCount;
        return acc;
      },
      { totalAvailable: 0, critical: 0, low: 0, adequate: 0 },
    );
  }, [facilityMetrics]);

  const filteredFacilities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return facilityMetrics.filter((entry) => {
      const matchesSearch =
        !q ||
        entry.facility.facility_name.toLowerCase().includes(q) ||
        entry.facility.location.toLowerCase().includes(q) ||
        entry.facility.contact_info.toLowerCase().includes(q);
      const matchesType =
        typeFilter === 'all' || entry.facility.facility_type === typeFilter;
      const matchesHealth =
        healthFilter === 'all' || entry.health.label === healthFilter;

      return matchesSearch && matchesType && matchesHealth;
    });
  }, [facilityMetrics, searchTerm, typeFilter, healthFilter]);

  const handleSaveFacility = async (payload: FacilityPayload, editingId?: number) => {
    if (editingId !== undefined) {
      const updated = await facilitiesApi.update(editingId, payload);
      setFacilities((prev) =>
        prev.map((fac) => (fac.facility_id === editingId ? updated : fac)),
      );
      setFeedback({
        type: 'success',
        text: `Updated facility "${updated.facility_name}".`,
      });
    } else {
      const created = await facilitiesApi.create(payload);
      setFacilities((prev) => [...prev, created]);
      setFeedback({
        type: 'success',
        text: `Added facility "${created.facility_name}" to SQLite.`,
      });
    }
  };

  const handleDeleteFacility = async () => {
    if (!deletingFacility) return;
    setDeletingBusy(true);
    try {
      await facilitiesApi.remove(deletingFacility.facility_id);
      setFacilities((prev) =>
        prev.filter((fac) => fac.facility_id !== deletingFacility.facility_id),
      );
      setInventory((prev) =>
        prev.filter((inv) => inv.facility_id !== deletingFacility.facility_id),
      );
      setFeedback({
        type: 'success',
        text: `Deleted facility "${deletingFacility.facility_name}".`,
      });
      setDeletingFacility(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete facility.',
      });
      setDeletingFacility(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Insights */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={dict.common.sqliteConnected} variant="success" dot />
              <StatusBadge label={f.badgeDemo} variant="info" />
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {f.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{f.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void fetchAllData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-medium text-navy-800 transition-colors hover:bg-surface-base"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {dict.common.refresh}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingFacility(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-300" />
              {f.addFacility}
            </button>
          </div>
        </div>

        {/* Facility Inventory Insights Strip */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
            <p className="text-[11px] font-medium text-slate-500">{f.connectedFacilities}</p>
            <p className="mt-1 text-xl font-bold text-navy-900">{facilities.length}</p>
            <p className="text-[11px] text-slate-400">{f.activeRegistry}</p>
          </div>
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
            <p className="text-[11px] font-medium text-slate-500">{f.totalStockAvail}</p>
            <p className="mt-1 text-xl font-bold text-navy-900">
              {networkInsights.totalAvailable.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-400">{f.acrossSkus}</p>
          </div>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3.5">
            <p className="text-[11px] font-medium text-rose-700">{f.criticalItems}</p>
            <p className="mt-1 text-xl font-bold text-rose-700">{networkInsights.critical}</p>
            <p className="text-[11px] text-rose-600/80">{f.urgentAttention}</p>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5">
            <p className="text-[11px] font-medium text-amber-700">{f.lowItems}</p>
            <p className="mt-1 text-xl font-bold text-amber-700">{networkInsights.low}</p>
            <p className="text-[11px] text-amber-600/80">{f.belowSafety}</p>
          </div>
          <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-3.5">
            <p className="text-[11px] font-medium text-teal-700">{f.adequateItems}</p>
            <p className="mt-1 text-xl font-bold text-teal-700">{networkInsights.adequate}</p>
            <p className="text-[11px] text-teal-600/80">{f.healthyBuffer}</p>
          </div>
        </div>
      </section>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Search & Filters */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={f.searchPlaceholder}
              aria-label={f.searchPlaceholder}
              className="w-full rounded-xl border border-surface-subtle bg-surface-tint py-2 pl-9 pr-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label={f.allTypes}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{f.allTypes}</option>
            {facilityTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          <select
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value as 'all' | FacilityHealthLabel)}
            aria-label={f.allHealth}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{f.allHealth}</option>
            <option value="Optimal">{f.healthOptimal}</option>
            <option value="Watchlist">{f.healthWatchlist}</option>
            <option value="Replenishment Needed">{f.healthReplenishment}</option>
            <option value="No Stock Data">{f.healthNoData}</option>
          </select>
        </div>
      </section>

      {/* Facilities Content */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-56 rounded-2xl border border-surface-subtle bg-white p-6" />
          ))}
        </div>
      ) : loadError ? (
        <section className="rounded-2xl border border-surface-subtle bg-white p-8 text-center shadow-card">
          <Database className="mx-auto h-8 w-8 text-amber-500" />
          <p className="mt-2 text-sm font-semibold text-navy-900">{f.unableToLoad}</p>
          <p className="mt-1 text-xs text-slate-500">{loadError}</p>
          <button
            type="button"
            onClick={() => void fetchAllData()}
            className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            {dict.common.retryConnection}
          </button>
        </section>
      ) : filteredFacilities.length === 0 ? (
        <section className="rounded-2xl border border-surface-subtle bg-white p-10 text-center shadow-card">
          <p className="text-sm font-semibold text-navy-900">{f.noFacilitiesMatch}</p>
          <p className="mt-1 text-xs text-slate-500">{f.noFacilitiesHint}</p>
          {(searchTerm || typeFilter !== 'all' || healthFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setTypeFilter('all');
                setHealthFilter('all');
              }}
              className="mt-4 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-semibold text-navy-800 hover:bg-surface-base"
            >
              {dict.common.clearFilters}
            </button>
          )}
        </section>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredFacilities.map((entry) => {
            const { facility, health } = entry;
            return (
              <article
                key={facility.facility_id}
                className="flex flex-col justify-between rounded-2xl border border-surface-subtle bg-white p-5 shadow-card transition-all hover:border-cyan-500/40 hover:shadow-elevated"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900/5 text-navy-800">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div>
                        <span className="text-[11px] font-medium text-teal-600">
                          {facility.facility_type}
                        </span>
                        <h3 className="text-sm font-bold text-navy-900">
                          {facility.facility_name}
                        </h3>
                      </div>
                    </div>

                    <StatusBadge
                      label={entry.isSimulated ? dict.common.simulated : dict.common.userAdded}
                      variant={entry.isSimulated ? 'info' : 'success'}
                    />
                  </div>

                  <div className="mt-3.5 space-y-1.5 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>{facility.location}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{facility.contact_info}</span>
                    </p>
                  </div>

                  {/* Stock Metrics */}
                  <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-surface-subtle bg-surface-tint p-3 text-xs">
                    <div>
                      <p className="text-[11px] text-slate-500">{f.totalStock}</p>
                      <p className="mt-0.5 text-base font-bold text-navy-900">
                        {entry.totalStock.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">{f.trackedMedicines}</p>
                      <p className="mt-0.5 text-base font-bold text-navy-900">
                        {entry.trackedMedicines}
                      </p>
                    </div>
                  </div>

                  {/* Inventory Health Progress */}
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600">{f.inventoryHealth}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-navy-900">{health.pct}%</span>
                        <StatusBadge
                          label={localizeStatus(language, health.label)}
                          variant={health.variant}
                          dot
                        />
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-base">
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
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="text-rose-600">
                        {entry.criticalCount} {localizeStatus(language, 'Critical')}
                      </span>
                      <span className="text-amber-600">
                        {entry.lowCount} {localizeStatus(language, 'Low')}
                      </span>
                      <span className="text-teal-600">
                        {entry.adequateCount} {localizeStatus(language, 'Adequate')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="mt-5 flex items-center justify-between border-t border-surface-subtle pt-3.5">
                  <button
                    type="button"
                    onClick={() => setViewingFacility(facility)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                  >
                    <Eye className="h-3.5 w-3.5 text-cyan-300" />
                    {f.viewDetails}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFacility(facility);
                        setFormOpen(true);
                      }}
                      title="Edit facility details"
                      aria-label={`Edit ${facility.facility_name}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-teal-500/10 hover:text-teal-600"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingFacility(facility)}
                      title="Delete facility"
                      aria-label={`Delete ${facility.facility_name}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <FacilityFormModal
        open={formOpen}
        initialFacility={editingFacility}
        onClose={() => {
          setFormOpen(false);
          setEditingFacility(null);
        }}
        onSubmit={handleSaveFacility}
      />

      <FacilityDetailModal
        facility={viewingFacility}
        onClose={() => setViewingFacility(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingFacility)}
        onClose={() => setDeletingFacility(null)}
        onConfirm={() => void handleDeleteFacility()}
        title={f.deleteTitle}
        description={t('facilities.deleteDesc', { name: deletingFacility?.facility_name ?? '' })}
        busy={deletingBusy}
      />
    </div>
  );
}

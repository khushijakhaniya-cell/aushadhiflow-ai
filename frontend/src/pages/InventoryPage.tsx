import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FeedbackBanner, type FeedbackMessage } from '@/components/FeedbackBanner';
import { StatusBadge } from '@/components/StatusBadge';
import {
  AddInventoryModal,
  AddMedicineModal,
  EditInventoryModal,
  FacilityStockModal,
  MedicineDetailModal,
} from '@/components/inventory/InventoryModals';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { facilitiesApi, inventoryApi, medicinesApi } from '@/services/api';
import type {
  Facility,
  InventoryCreatePayload,
  InventoryRecord,
  InventoryUpdatePayload,
  Medicine,
  MedicinePayload,
} from '@/types/supplyChain';
import {
  formatDateTime,
  getStockStatus,
  getStockStatusVariant,
  isSimulatedSeedRecord,
  type StockStatus,
} from '@/utils/stockStatus';

type SortField =
  | 'medicine_name'
  | 'facility_name'
  | 'available_quantity'
  | 'reserved_quantity'
  | 'minimum_stock_level'
  | 'status'
  | 'last_updated';

type SortDirection = 'asc' | 'desc';

const STATUS_RANK: Record<StockStatus, number> = {
  Critical: 0,
  'Low Stock': 1,
  Adequate: 2,
};

export function InventoryPage() {
  const { language, dict, t } = useLanguage();
  const inv = dict.inventory;
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  // Filters & sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StockStatus>('all');
  const [sortField, setSortField] = useState<SortField>('medicine_name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [pageSize, setPageSize] = useState(8);
  const [currentPage, setCurrentPage] = useState(1);

  // Modals
  const [addMedicineOpen, setAddMedicineOpen] = useState(false);
  const [addInventoryOpen, setAddInventoryOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<InventoryRecord | null>(null);
  const [viewingMedicine, setViewingMedicine] = useState<Medicine | null>(null);
  const [viewingFacility, setViewingFacility] = useState<Facility | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<InventoryRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [invData, medData, facData] = await Promise.all([
        inventoryApi.list(),
        medicinesApi.list(),
        facilitiesApi.list(),
      ]);
      setInventory(invData);
      setMedicines(medData);
      setFacilities(facData);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load inventory records from the backend.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  const medicineMap = useMemo(
    () => new Map(medicines.map((med) => [med.medicine_id, med])),
    [medicines],
  );
  const facilityMap = useMemo(
    () => new Map(facilities.map((fac) => [fac.facility_id, fac])),
    [facilities],
  );

  const categories = useMemo(
    () => Array.from(new Set(medicines.map((m) => m.category))).sort(),
    [medicines],
  );

  const enrichedInventory = useMemo(() => {
    return inventory.map((row) => {
      const med = medicineMap.get(row.medicine_id);
      const fac = facilityMap.get(row.facility_id);
      const medicineName = row.medicine_name ?? med?.medicine_name ?? `Medicine #${row.medicine_id}`;
      const genericName = row.generic_name ?? med?.generic_name ?? '—';
      const category = row.category ?? med?.category ?? 'Uncategorized';
      const unit = row.unit ?? med?.unit ?? 'unit';
      const facilityName = row.facility_name ?? fac?.facility_name ?? `Facility #${row.facility_id}`;
      const minStock = row.minimum_stock_level ?? med?.minimum_stock_level ?? 0;
      const stockStatus = getStockStatus(row.available_quantity, minStock);

      return {
        ...row,
        medicineName,
        genericName,
        category,
        unit,
        facilityName,
        minStock,
        stockStatus,
        isSimulated: isSimulatedSeedRecord(facilityName),
      };
    });
  }, [inventory, medicineMap, facilityMap]);

  const statusCounts = useMemo(() => {
    return enrichedInventory.reduce(
      (acc, row) => {
        if (row.stockStatus === 'Critical') acc.critical += 1;
        else if (row.stockStatus === 'Low Stock') acc.low += 1;
        else acc.adequate += 1;
        acc.totalUnits += row.available_quantity;
        return acc;
      },
      { critical: 0, low: 0, adequate: 0, totalUnits: 0 },
    );
  }, [enrichedInventory]);

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = enrichedInventory.filter((row) => {
      const matchesSearch =
        !q ||
        row.medicineName.toLowerCase().includes(q) ||
        row.genericName.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        row.facilityName.toLowerCase().includes(q);
      const matchesCategory = categoryFilter === 'all' || row.category === categoryFilter;
      const matchesFacility =
        facilityFilter === 'all' || String(row.facility_id) === facilityFilter;
      const matchesStatus = statusFilter === 'all' || row.stockStatus === statusFilter;

      return matchesSearch && matchesCategory && matchesFacility && matchesStatus;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'medicine_name':
          cmp = a.medicineName.localeCompare(b.medicineName);
          break;
        case 'facility_name':
          cmp = a.facilityName.localeCompare(b.facilityName);
          break;
        case 'available_quantity':
          cmp = a.available_quantity - b.available_quantity;
          break;
        case 'reserved_quantity':
          cmp = a.reserved_quantity - b.reserved_quantity;
          break;
        case 'minimum_stock_level':
          cmp = a.minStock - b.minStock;
          break;
        case 'status':
          cmp = STATUS_RANK[a.stockStatus] - STATUS_RANK[b.stockStatus];
          break;
        case 'last_updated':
          cmp = new Date(a.last_updated).getTime() - new Date(b.last_updated).getTime();
          break;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    enrichedInventory,
    searchTerm,
    categoryFilter,
    facilityFilter,
    statusFilter,
    sortField,
    sortDirection,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, categoryFilter, facilityFilter, statusFilter, pageSize]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleAddMedicine = async (payload: MedicinePayload) => {
    const created = await medicinesApi.create(payload);
    setMedicines((prev) => [...prev, created]);
    setFeedback({
      type: 'success',
      text: `Medicine "${created.medicine_name}" added to the SQLite catalog.`,
    });
  };

  const handleAddInventory = async (payload: InventoryCreatePayload) => {
    const created = await inventoryApi.create(payload);
    setInventory((prev) => [...prev, created]);
    setFeedback({
      type: 'success',
      text: `Inventory record created for "${created.medicine_name}" at "${created.facility_name}".`,
    });
  };

  const handleEditInventory = async (inventoryId: number, payload: InventoryUpdatePayload) => {
    const updated = await inventoryApi.update(inventoryId, payload);
    setInventory((prev) =>
      prev.map((item) => (item.inventory_id === inventoryId ? updated : item)),
    );
    setFeedback({
      type: 'success',
      text: `Updated stock quantities for "${updated.medicine_name}" (${updated.available_quantity} available).`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletingRecord) return;
    setDeletingBusy(true);
    try {
      await inventoryApi.remove(deletingRecord.inventory_id);
      setInventory((prev) =>
        prev.filter((item) => item.inventory_id !== deletingRecord.inventory_id),
      );
      setFeedback({
        type: 'success',
        text: `Deleted inventory record for "${deletingRecord.medicine_name ?? 'medicine'}".`,
      });
      setDeletingRecord(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete inventory record.',
      });
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Action Bar */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={dict.common.sqliteConnected} variant="success" dot />
              <StatusBadge label={inv.badgeDemo} variant="info" />
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
              {inv.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">{inv.subtitle}</p>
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
              onClick={() => setAddMedicineOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-navy-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-surface-tint"
            >
              <Plus className="h-3.5 w-3.5 text-teal-600" />
              {inv.addMedicine}
            </button>
            <button
              type="button"
              onClick={() => setAddInventoryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-300" />
              {inv.addRecord}
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
            <p className="text-[11px] font-medium text-slate-500">{inv.totalRecords}</p>
            <p className="mt-1 text-xl font-bold text-navy-900">{enrichedInventory.length}</p>
            <p className="text-[11px] text-slate-400">
              {t('inventory.totalUnitsHelper', { count: statusCounts.totalUnits.toLocaleString() })}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3.5">
            <p className="text-[11px] font-medium text-rose-700">{inv.criticalStock}</p>
            <p className="mt-1 text-xl font-bold text-rose-700">{statusCounts.critical}</p>
            <p className="text-[11px] text-rose-600/80">{inv.criticalHelper}</p>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5">
            <p className="text-[11px] font-medium text-amber-700">{inv.lowStock}</p>
            <p className="mt-1 text-xl font-bold text-amber-700">{statusCounts.low}</p>
            <p className="text-[11px] text-amber-600/80">{inv.lowHelper}</p>
          </div>
          <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-3.5">
            <p className="text-[11px] font-medium text-teal-700">{inv.adequateStock}</p>
            <p className="mt-1 text-xl font-bold text-teal-700">{statusCounts.adequate}</p>
            <p className="text-[11px] text-teal-600/80">{inv.adequateHelper}</p>
          </div>
        </div>
      </section>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Search & Filters */}
      <section className="rounded-2xl border border-surface-subtle bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={inv.searchPlaceholder}
              aria-label={inv.searchPlaceholder}
              className="w-full rounded-xl border border-surface-subtle bg-surface-tint py-2 pl-9 pr-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={inv.allCategories}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{inv.allCategories}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            aria-label={inv.allFacilities}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{inv.allFacilities}</option>
            {facilities.map((fac) => (
              <option key={fac.facility_id} value={String(fac.facility_id)}>
                {fac.facility_name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | StockStatus)}
            aria-label={inv.allStatuses}
            className="rounded-xl border border-surface-subtle bg-surface-tint px-3 py-2 text-xs text-navy-900 focus:border-cyan-500 focus:bg-white focus:outline-none"
          >
            <option value="all">{inv.allStatuses}</option>
            <option value="Critical">{inv.statusCritical}</option>
            <option value="Low Stock">{inv.statusLow}</option>
            <option value="Adequate">{inv.statusAdequate}</option>
          </select>
        </div>
      </section>

      {/* Inventory Table */}
      <section className="overflow-hidden rounded-2xl border border-surface-subtle bg-white shadow-card">
        {loading ? (
          <div className="space-y-3 p-6 animate-pulse">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-12 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : loadError ? (
          <div className="p-8 text-center">
            <Database className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-2 text-sm font-semibold text-navy-900">{inv.unableToLoad}</p>
            <p className="mt-1 text-xs text-slate-500">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchAllData()}
              className="mt-4 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              {dict.common.retryConnection}
            </button>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-navy-900">{inv.noRecordsMatch}</p>
            <p className="mt-1 text-xs text-slate-500">{inv.noRecordsHint}</p>
            {(searchTerm ||
              categoryFilter !== 'all' ||
              facilityFilter !== 'all' ||
              statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setCategoryFilter('all');
                  setFacilityFilter('all');
                  setStatusFilter('all');
                }}
                className="mt-4 rounded-xl border border-surface-subtle bg-surface-tint px-3.5 py-2 text-xs font-semibold text-navy-800 hover:bg-surface-base"
              >
                {dict.common.clearFilters}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="border-b border-surface-subtle bg-surface-tint text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('medicine_name')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colMedicine}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5">{inv.colGeneric}</th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('facility_name')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colFacility}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('available_quantity')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colAvailable}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('reserved_quantity')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colReserved}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('minimum_stock_level')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colMinLevel}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colStatus}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('last_updated')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {inv.colLastUpdated}
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3.5 text-right">{dict.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-subtle">
                  {paginatedRows.map((row) => {
                    const medObj = medicineMap.get(row.medicine_id);
                    const facObj = facilityMap.get(row.facility_id);

                    return (
                      <tr key={row.inventory_id} className="transition-colors hover:bg-surface-tint">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => medObj && setViewingMedicine(medObj)}
                              className="text-left font-semibold text-navy-900 hover:text-teal-600"
                            >
                              {row.medicineName}
                            </button>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                row.isSimulated
                                  ? 'bg-slate-100 text-slate-500'
                                  : 'bg-teal-500/10 text-teal-700'
                              }`}
                            >
                              {row.isSimulated ? dict.common.simulated : dict.common.userAdded}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {row.category} · {row.unit}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">{row.genericName}</td>

                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => facObj && setViewingFacility(facObj)}
                            className="inline-flex items-center gap-1.5 text-left font-medium text-navy-800 hover:text-teal-600"
                            title="View stock summary for this facility"
                          >
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>{row.facilityName}</span>
                          </button>
                        </td>

                        <td className="px-4 py-3.5 font-semibold text-navy-900">
                          {row.available_quantity.toLocaleString()}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">
                          {row.reserved_quantity.toLocaleString()}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">
                          {row.minStock.toLocaleString()}
                        </td>

                        <td className="px-4 py-3.5">
                          <StatusBadge
                            label={localizeStatus(language, row.stockStatus)}
                            variant={getStockStatusVariant(row.stockStatus)}
                            dot
                          />
                        </td>

                        <td className="px-4 py-3.5 text-slate-500">
                          {formatDateTime(row.last_updated)}
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => medObj && setViewingMedicine(medObj)}
                              title="View medicine details"
                              aria-label={`View details for ${row.medicineName}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-surface-base hover:text-navy-900"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRecord(row)}
                              title="Edit inventory quantity"
                              aria-label={`Edit stock for ${row.medicineName}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-teal-500/10 hover:text-teal-600"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRecord(row)}
                              title="Delete inventory record"
                              aria-label={`Delete stock record for ${row.medicineName}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-subtle bg-surface-tint px-4 py-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span>
                  {t('common.showingRange', {
                    from: (safePage - 1) * pageSize + 1,
                    to: Math.min(safePage * pageSize, filteredAndSorted.length),
                    total: filteredAndSorted.length,
                  })}
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Rows per page"
                  className="rounded-lg border border-surface-subtle bg-white px-2 py-1 text-xs text-navy-900"
                >
                  <option value={8}>{t('inventory.rowsPerPage', { count: 8 })}</option>
                  <option value={12}>{t('inventory.rowsPerPage', { count: 12 })}</option>
                  <option value={20}>{t('inventory.rowsPerPage', { count: 20 })}</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-surface-subtle bg-white px-2.5 py-1.5 font-medium text-navy-800 hover:bg-surface-base disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {dict.common.prev}
                </button>
                <span className="px-2 font-medium text-navy-900">
                  {t('common.pageOf', { page: safePage, total: totalPages })}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-surface-subtle bg-white px-2.5 py-1.5 font-medium text-navy-800 hover:bg-surface-base disabled:opacity-40"
                >
                  {dict.common.next}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Modals */}
      <AddMedicineModal
        open={addMedicineOpen}
        onClose={() => setAddMedicineOpen(false)}
        onSubmit={handleAddMedicine}
      />

      <AddInventoryModal
        open={addInventoryOpen}
        onClose={() => setAddInventoryOpen(false)}
        facilities={facilities}
        medicines={medicines}
        onSubmit={handleAddInventory}
      />

      <EditInventoryModal
        record={editingRecord}
        onClose={() => setEditingRecord(null)}
        onSubmit={handleEditInventory}
      />

      <MedicineDetailModal
        medicine={viewingMedicine}
        allInventory={inventory}
        onClose={() => setViewingMedicine(null)}
      />

      <FacilityStockModal
        facility={viewingFacility}
        allInventory={inventory}
        onClose={() => setViewingFacility(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingRecord)}
        onClose={() => setDeletingRecord(null)}
        onConfirm={() => void handleConfirmDelete()}
        title={inv.deleteTitle}
        description={t('inventory.deleteDesc', {
          medicine: deletingRecord?.medicine_name ?? dict.common.medicine,
          facility: deletingRecord?.facility_name ?? dict.common.facility,
        })}
        busy={deletingBusy}
      />
    </div>
  );
}

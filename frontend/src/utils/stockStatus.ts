export type StockStatus = 'Critical' | 'Low Stock' | 'Adequate';

export type FacilityHealthLabel = 'Optimal' | 'Watchlist' | 'Replenishment Needed' | 'No Stock Data';

export function getStockStatus(availableQuantity: number, minimumStockLevel: number): StockStatus {
  if (availableQuantity <= 0 || availableQuantity < minimumStockLevel * 0.5) {
    return 'Critical';
  }
  if (availableQuantity < minimumStockLevel) {
    return 'Low Stock';
  }
  return 'Adequate';
}

export function getStockStatusVariant(status: StockStatus): 'danger' | 'warning' | 'success' {
  switch (status) {
    case 'Critical':
      return 'danger';
    case 'Low Stock':
      return 'warning';
    case 'Adequate':
      return 'success';
  }
}

export function getFacilityHealth(
  totalSkus: number,
  criticalCount: number,
  lowCount: number,
  adequateCount: number,
): { pct: number; label: FacilityHealthLabel; variant: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (totalSkus === 0) {
    return { pct: 0, label: 'No Stock Data', variant: 'neutral' };
  }
  // Weighted health percentage: Adequate=100%, Low Stock=55%, Critical=15%
  const rawScore = (adequateCount * 100 + lowCount * 55 + criticalCount * 15) / totalSkus;
  const pct = Math.round(rawScore);

  if (criticalCount > 0 || pct < 70) {
    return { pct, label: 'Replenishment Needed', variant: 'danger' };
  }
  if (lowCount > 0 || pct < 90) {
    return { pct, label: 'Watchlist', variant: 'warning' };
  }
  return { pct, label: 'Optimal', variant: 'success' };
}

export function isSimulatedSeedRecord(name?: string | null): boolean {
  if (!name) return false;
  return name.includes('(Demo)');
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateShort(dateString: string): string {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export interface DemoKpiItem {
  id: string;
  label: string;
  value: string;
  delta: string;
  deltaTone: 'positive' | 'caution' | 'critical' | 'neutral';
  helper: string;
  route: string;
  iconKey: 'facilities' | 'medicines' | 'stockout' | 'expiry' | 'redistribution';
}

export interface StockoutRiskPoint {
  period: string;
  criticalRisk: number;
  moderateWatch: number;
  healthyBuffer: number;
}

export interface InventoryCategoryPoint {
  category: string;
  availableUnits: number;
  targetBuffer: number;
  availabilityPct: number;
}

export type AlertCategory =
  | 'low-stock'
  | 'upcoming-expiry'
  | 'high-demand'
  | 'urgent-facility';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface DemoAlertItem {
  id: string;
  title: string;
  description: string;
  category: AlertCategory;
  categoryLabel: string;
  severity: AlertSeverity;
  facility: string;
  timestamp: string;
  route: string;
  actionLabel: string;
  unread: boolean;
}

export interface DemoActivityItem {
  id: string;
  title: string;
  detail: string;
  actor: string;
  timeAgo: string;
  status: 'Completed' | 'Flagged' | 'Pending Review' | 'Synced';
  statusVariant: 'success' | 'warning' | 'info' | 'neutral';
  route: string;
}

export interface DemoFacilitySummary {
  id: string;
  name: string;
  type: 'Tertiary Hospital' | 'Primary Health Center' | 'Regional Depot' | 'Community Clinic';
  location: string;
  stockHealthPct: number;
  trackedSkus: number;
  atRiskItems: number;
  status: 'Optimal' | 'Watchlist' | 'Replenishment Needed';
  statusVariant: 'success' | 'warning' | 'danger';
}

export interface DemoSearchableItem {
  id: string;
  title: string;
  subtitle: string;
  kind: 'Module' | 'Medicine (Demo)' | 'Facility (Demo)' | 'Alert (Demo)';
  route: string;
}

export const DEMO_KPI_CARDS: DemoKpiItem[] = [
  {
    id: 'total-facilities',
    label: 'Total Healthcare Facilities',
    value: '48',
    delta: '+4 connected this month',
    deltaTone: 'positive',
    helper: 'Hospitals, PHCs & cold depots',
    route: '/facilities',
    iconKey: 'facilities',
  },
  {
    id: 'total-medicines',
    label: 'Total Medicines Tracked',
    value: '1,420',
    delta: '94.2% catalog coverage',
    deltaTone: 'positive',
    helper: 'Active batches across network',
    route: '/inventory',
    iconKey: 'medicines',
  },
  {
    id: 'stockout-risk',
    label: 'Medicines at Stockout Risk',
    value: '23',
    delta: '8 critical (< 7 days cover)',
    deltaTone: 'critical',
    helper: 'Requires immediate buffer review',
    route: '/stockout-prediction',
    iconKey: 'stockout',
  },
  {
    id: 'near-expiry',
    label: 'Near-Expiry Medicines',
    value: '37',
    delta: 'Batches expiring <= 60 days',
    deltaTone: 'caution',
    helper: 'Eligible for FEFO transfer',
    route: '/expiry-intelligence',
    iconKey: 'expiry',
  },
  {
    id: 'pending-redistribution',
    label: 'Pending Redistribution',
    value: '14',
    delta: '2,840 units matched',
    deltaTone: 'neutral',
    helper: 'Surplus-to-deficit proposals',
    route: '/redistribution',
    iconKey: 'redistribution',
  },
];

export const STOCKOUT_RISK_30D: StockoutRiskPoint[] = [
  { period: 'Today', criticalRisk: 8, moderateWatch: 15, healthyBuffer: 289 },
  { period: 'Day 7', criticalRisk: 12, moderateWatch: 19, healthyBuffer: 281 },
  { period: 'Day 14', criticalRisk: 17, moderateWatch: 24, healthyBuffer: 271 },
  { period: 'Day 21', criticalRisk: 21, moderateWatch: 27, healthyBuffer: 264 },
  { period: 'Day 30', criticalRisk: 23, moderateWatch: 31, healthyBuffer: 258 },
];

export const STOCKOUT_RISK_90D: StockoutRiskPoint[] = [
  { period: 'Week 1', criticalRisk: 8, moderateWatch: 15, healthyBuffer: 289 },
  { period: 'Week 2', criticalRisk: 14, moderateWatch: 21, healthyBuffer: 277 },
  { period: 'Week 4', criticalRisk: 23, moderateWatch: 31, healthyBuffer: 258 },
  { period: 'Week 6', criticalRisk: 26, moderateWatch: 34, healthyBuffer: 252 },
  { period: 'Week 8', criticalRisk: 29, moderateWatch: 38, healthyBuffer: 245 },
  { period: 'Week 12', criticalRisk: 34, moderateWatch: 42, healthyBuffer: 236 },
];

export const INVENTORY_BY_CATEGORY: InventoryCategoryPoint[] = [
  { category: 'Antibiotics', availableUnits: 4820, targetBuffer: 5400, availabilityPct: 89 },
  { category: 'Insulin & Diabetes', availableUnits: 2140, targetBuffer: 2900, availabilityPct: 74 },
  { category: 'Cardiovascular', availableUnits: 3960, targetBuffer: 4200, availabilityPct: 94 },
  { category: 'Vaccines & Cold', availableUnits: 1680, targetBuffer: 2350, availabilityPct: 71 },
  { category: 'Analgesics', availableUnits: 5310, targetBuffer: 5500, availabilityPct: 97 },
  { category: 'IV Fluids & ER', availableUnits: 2890, targetBuffer: 3600, availabilityPct: 80 },
];

export const INITIAL_DEMO_ALERTS: DemoAlertItem[] = [
  {
    id: 'alert-1',
    title: 'Ceftriaxone 1g IV — 4 days of cover remaining',
    description:
      'Current stock (140 vials) is below the 10-day safety buffer based on simulated ER consumption.',
    category: 'low-stock',
    categoryLabel: 'Low Stock',
    severity: 'critical',
    facility: 'District Civil Hospital, Pune',
    timestamp: '12 mins ago',
    route: '/stockout-prediction',
    actionLabel: 'Inspect Risk',
    unread: true,
  },
  {
    id: 'alert-2',
    title: 'Azithromycin 500mg (Batch #AZ-409) expiring in 19 days',
    description:
      '420 surplus packs identified at low-velocity depot; candidate for FEFO transfer.',
    category: 'upcoming-expiry',
    categoryLabel: 'Upcoming Expiry',
    severity: 'warning',
    facility: 'Metro Care Clinic, Thane',
    timestamp: '38 mins ago',
    route: '/expiry-intelligence',
    actionLabel: 'Review Batch',
    unread: true,
  },
  {
    id: 'alert-3',
    title: 'ORS & Pediatric Zinc — +38% regional demand spike',
    description:
      'Elevated seasonal outpatient dispensing detected across 6 connected rural blocks.',
    category: 'high-demand',
    categoryLabel: 'High Demand',
    severity: 'warning',
    facility: 'Rural Health Block B',
    timestamp: '1 hr ago',
    route: '/redistribution',
    actionLabel: 'Plan Transfer',
    unread: true,
  },
  {
    id: 'alert-4',
    title: 'PHC Satara North requires urgent replenishment',
    description:
      '5 essential medicines fell below minimum threshold; nearest surplus depot is 24 km away.',
    category: 'urgent-facility',
    categoryLabel: 'Urgent Facility',
    severity: 'critical',
    facility: 'Primary Health Center, Satara',
    timestamp: '2 hrs ago',
    route: '/facilities',
    actionLabel: 'View Facility',
    unread: false,
  },
];

export const DEMO_RECENT_ACTIVITIES: DemoActivityItem[] = [
  {
    id: 'act-1',
    title: 'Redistribution transfer #RD-204 dispatched',
    detail: '320 units of Amoxicillin 500mg routed from Regional Depot East to PHC Nashik.',
    actor: 'Logistics Coordinator',
    timeAgo: '18 mins ago',
    status: 'Completed',
    statusVariant: 'success',
    route: '/redistribution',
  },
  {
    id: 'act-2',
    title: 'Near-expiry batch flagged for FEFO allocation',
    detail: 'Insulin Glargine Lot #IG-882 (46 days left) prioritized across 3 clinics.',
    actor: 'Expiry Monitor (Demo)',
    timeAgo: '54 mins ago',
    status: 'Flagged',
    statusVariant: 'warning',
    route: '/expiry-intelligence',
  },
  {
    id: 'act-3',
    title: 'Procurement draft #PO-118 queued for approval',
    detail: 'Replenishment order for Ringer Lactate IV (1,500 units) aligned with vendor lead time.',
    actor: 'Procurement Desk',
    timeAgo: '2 hrs ago',
    status: 'Pending Review',
    statusVariant: 'info',
    route: '/procurement',
  },
  {
    id: 'act-4',
    title: 'Facility stock ledger snapshot synced',
    detail: '48 connected healthcare nodes updated simulated closing balances.',
    actor: 'Network Sync',
    timeAgo: '4 hrs ago',
    status: 'Synced',
    statusVariant: 'neutral',
    route: '/inventory',
  },
];

export const DEMO_FACILITIES: DemoFacilitySummary[] = [
  {
    id: 'fac-1',
    name: 'District Civil Hospital, Pune',
    type: 'Tertiary Hospital',
    location: 'Pune Central',
    stockHealthPct: 68,
    trackedSkus: 310,
    atRiskItems: 7,
    status: 'Replenishment Needed',
    statusVariant: 'danger',
  },
  {
    id: 'fac-2',
    name: 'Metro Care Clinic, Thane',
    type: 'Community Clinic',
    location: 'Thane West',
    stockHealthPct: 91,
    trackedSkus: 164,
    atRiskItems: 2,
    status: 'Optimal',
    statusVariant: 'success',
  },
  {
    id: 'fac-3',
    name: 'Regional Cold-Chain Depot',
    type: 'Regional Depot',
    location: 'Navi Mumbai',
    stockHealthPct: 95,
    trackedSkus: 412,
    atRiskItems: 1,
    status: 'Optimal',
    statusVariant: 'success',
  },
  {
    id: 'fac-4',
    name: 'PHC Satara North',
    type: 'Primary Health Center',
    location: 'Satara District',
    stockHealthPct: 62,
    trackedSkus: 118,
    atRiskItems: 5,
    status: 'Replenishment Needed',
    statusVariant: 'danger',
  },
  {
    id: 'fac-5',
    name: 'St. Jude Community Care',
    type: 'Community Clinic',
    location: 'Nashik Road',
    stockHealthPct: 81,
    trackedSkus: 145,
    atRiskItems: 3,
    status: 'Watchlist',
    statusVariant: 'warning',
  },
];

export const DEMO_SEARCH_CATALOG: DemoSearchableItem[] = [
  {
    id: 'med-1',
    title: 'Ceftriaxone 1g IV',
    subtitle: 'Antibiotic · 4 days cover at District Civil Hospital',
    kind: 'Medicine (Demo)',
    route: '/stockout-prediction',
  },
  {
    id: 'med-2',
    title: 'Azithromycin 500mg (Batch #AZ-409)',
    subtitle: 'Antibiotic · 19 days to expiry · 420 packs',
    kind: 'Medicine (Demo)',
    route: '/expiry-intelligence',
  },
  {
    id: 'med-3',
    title: 'Insulin Glargine 100 IU/mL',
    subtitle: 'Cold-Chain · FEFO redistribution candidate',
    kind: 'Medicine (Demo)',
    route: '/inventory',
  },
  {
    id: 'med-4',
    title: 'ORS & Pediatric Zinc Co-Pack',
    subtitle: 'High-demand surge (+38%) in Rural Health Block B',
    kind: 'Medicine (Demo)',
    route: '/redistribution',
  },
  ...DEMO_FACILITIES.map((fac) => ({
    id: fac.id,
    title: fac.name,
    subtitle: `${fac.type} · ${fac.location} · ${fac.stockHealthPct}% stock health`,
    kind: 'Facility (Demo)' as const,
    route: '/facilities',
  })),
];

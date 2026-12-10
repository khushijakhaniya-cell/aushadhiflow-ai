import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  Clock,
  Cpu,
  LayoutDashboard,
  Package,
  Repeat,
  ShoppingCart,
} from 'lucide-react';
import type { NavItemConfig, NavSection } from '@/types/platform';

export interface AppRouteItem extends NavItemConfig {
  icon: LucideIcon;
}

export const NAV_SECTIONS: NavSection[] = [
  'Core Operations',
  'Intelligence & AI',
  'Network & Governance',
];

export const APP_ROUTES: AppRouteItem[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    path: '/',
    section: 'Core Operations',
    phase: 1,
    icon: LayoutDashboard,
    description:
      'Executive command center for platform health, regional medicine availability, and critical operational signals.',
    plannedCapabilities: [
      'Real-time backend & SQLite telemetry',
      'Cross-module summary KPI cards',
      'Urgent shortage and expiry alert feed',
    ],
  },
  {
    id: 'inventory',
    title: 'Medicine Inventory',
    path: '/inventory',
    section: 'Core Operations',
    phase: 2,
    icon: Package,
    description:
      'Centralized batch-level tracking of essential medicines, cold-chain stock, and threshold rules across depots.',
    plannedCapabilities: [
      'Batch, lot number, and supplier registry',
      'Reorder point & safety stock thresholds',
      'Multi-facility stock ledger & CSV import',
    ],
  },
  {
    id: 'stockout-prediction',
    title: 'Stockout Prediction',
    path: '/stockout-prediction',
    section: 'Intelligence & AI',
    phase: 3,
    icon: Activity,
    description:
      'Forecast consumption velocity and identify medicines approaching critical days-of-cover depletion.',
    plannedCapabilities: [
      'Consumption rate & lead-time forecasting',
      'Days-until-stockout risk scoring',
      'Seasonal demand surge sensitivity',
    ],
  },
  {
    id: 'expiry-intelligence',
    title: 'Expiry Intelligence',
    path: '/expiry-intelligence',
    section: 'Intelligence & AI',
    phase: 3,
    icon: Clock,
    description:
      'Detect slow-moving near-expiry batches early so stock can be consumed or transferred before wastage.',
    plannedCapabilities: [
      'FEFO (First-Expired, First-Out) batch prioritization',
      '30 / 60 / 90-day expiry risk buckets',
      'Financial waste-prevention tracking',
    ],
  },
  {
    id: 'redistribution',
    title: 'Smart Redistribution',
    path: '/redistribution',
    section: 'Core Operations',
    phase: 4,
    icon: Repeat,
    description:
      'Match surplus medicine batches at low-consumption clinics with high-need facilities within transfer range.',
    plannedCapabilities: [
      'Surplus-to-deficit facility pairing',
      'Cold-chain & distance feasibility checks',
      'Transfer dispatch & receipt workflow',
    ],
  },
  {
    id: 'procurement',
    title: 'Procurement Planning',
    path: '/procurement',
    section: 'Core Operations',
    phase: 4,
    icon: ShoppingCart,
    description:
      'Generate optimized purchase recommendations accounting for vendor lead times, budgets, and redistribution offsets.',
    plannedCapabilities: [
      'Net-after-redistribution order sizing',
      'Supplier lead-time & reliability scoring',
      'Draft purchase order approval queue',
    ],
  },
  {
    id: 'ai-insights',
    title: 'AI Insights',
    path: '/ai-insights',
    section: 'Intelligence & AI',
    phase: 5,
    icon: Cpu,
    description:
      'Explainable decision intelligence explaining why shortages or expiry anomalies are occurring across the network.',
    plannedCapabilities: [
      'Root-cause anomaly explanations',
      'Natural-language supply chain briefings',
      'Confidence & evidence provenance per insight',
    ],
  },
  {
    id: 'facilities',
    title: 'Healthcare Facilities',
    path: '/facilities',
    section: 'Network & Governance',
    phase: 2,
    icon: Building2,
    description:
      'Directory of hospitals, primary health centers, pharmacies, and regional warehouses connected to AushadhiFlow.',
    plannedCapabilities: [
      'Facility capacity & storage profiles',
      'Cold-chain capability tagging',
      'Inter-facility transfer corridor mapping',
    ],
  },
  {
    id: 'reports',
    title: 'Reports & Analytics',
    path: '/reports',
    section: 'Network & Governance',
    phase: 5,
    icon: BarChart3,
    description:
      'Audit-ready compliance, fill-rate, waste-reduction, and procurement performance analytics.',
    plannedCapabilities: [
      'Service level & fill-rate scorecards',
      'Expiry waste avoided reporting',
      'Exportable PDF / CSV executive briefs',
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    path: '/notifications',
    section: 'Network & Governance',
    phase: 2,
    icon: Bell,
    description:
      'Actionable operational alerts for low stock, imminent batch expiry, transfer approvals, and system events.',
    plannedCapabilities: [
      'Severity-tiered alert triage',
      'Acknowledge, assign, and resolve actions',
      'Notification preference rules',
    ],
  },
  {
    id: 'crisis-simulator',
    title: 'Crisis Simulator',
    path: '/crisis-simulator',
    section: 'Intelligence & AI',
    phase: 5,
    icon: AlertTriangle,
    description:
      'Stress-test the healthcare supply network against epidemic demand spikes, supplier delays, or cold-chain disruptions.',
    plannedCapabilities: [
      'Demand shock & lead-time stress scenarios',
      'Network resilience & buffer gap readout',
      'Pre-emptive mitigation playbook generation',
    ],
  },
];

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export interface HealthResponse {
  status: string;
  app_name: string;
  tagline: string;
  version: string;
  environment: string;
  database_status: string;
  timestamp: string;
}

export interface ModuleStatus {
  id: string;
  name: string;
  route: string;
  phase: number;
  status: string;
}

export interface PlatformInfoResponse {
  app_name: string;
  tagline: string;
  version: string;
  modules: ModuleStatus[];
}

export type NavSection = 'Core Operations' | 'Intelligence & AI' | 'Network & Governance';

export interface NavItemConfig {
  id: string;
  title: string;
  path: string;
  section: NavSection;
  phase: number;
  description: string;
  plannedCapabilities: string[];
}

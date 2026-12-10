import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { usePlatformHealth } from '@/hooks/usePlatformHealth';
import { LanguageProvider } from '@/i18n/LanguageContext';
import { AppLayout } from '@/layouts/AppLayout';
import { AIInsightsPage } from '@/pages/AIInsightsPage';
import { CrisisSimulatorPage } from '@/pages/CrisisSimulatorPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ExpiryIntelligencePage } from '@/pages/ExpiryIntelligencePage';
import { FacilitiesPage } from '@/pages/FacilitiesPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { ProcurementPage } from '@/pages/ProcurementPage';
import { RedistributionPage } from '@/pages/RedistributionPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { StockoutPredictionPage } from '@/pages/StockoutPredictionPage';

export function App() {
  const platformHealth = usePlatformHealth();

  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout outletContext={platformHealth} />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/stockout-prediction" element={<StockoutPredictionPage />} />
            <Route path="/expiry-intelligence" element={<ExpiryIntelligencePage />} />
            <Route path="/redistribution" element={<RedistributionPage />} />
            <Route path="/procurement" element={<ProcurementPage />} />
            <Route path="/ai-insights" element={<AIInsightsPage />} />
            <Route path="/facilities" element={<FacilitiesPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/crisis-simulator" element={<CrisisSimulatorPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  );
}

export default App;

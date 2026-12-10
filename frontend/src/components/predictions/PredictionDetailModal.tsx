import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Lightbulb,
  Repeat,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { localizeStatus } from '@/i18n/enumLabels';
import { predictionsApi } from '@/services/api';
import type {
  PredictionConfidenceLevel,
  PredictionRiskLevel,
  StockoutPredictionItem,
} from '@/types/supplyChain';
import { formatDateShort } from '@/utils/stockStatus';

interface PredictionDetailModalProps {
  prediction: StockoutPredictionItem | null;
  lookbackDays: number;
  onClose: () => void;
}

const RISK_VARIANT: Record<PredictionRiskLevel, 'danger' | 'warning' | 'info' | 'success'> = {
  Critical: 'danger',
  High: 'warning',
  Medium: 'info',
  Low: 'success',
};

const CONFIDENCE_VARIANT: Record<PredictionConfidenceLevel, 'success' | 'info' | 'warning'> = {
  High: 'success',
  Medium: 'info',
  Low: 'warning',
};

export function PredictionDetailModal({
  prediction,
  lookbackDays,
  onClose,
}: PredictionDetailModalProps) {
  const { language, dict, t } = useLanguage();
  const pm = dict.predictions.modal;
  const [liveItem, setLiveItem] = useState<StockoutPredictionItem | null>(prediction);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setLiveItem(prediction);
    if (!prediction) return;

    const controller = new AbortController();
    setRefreshing(true);
    predictionsApi
      .getStockoutByInventory(prediction.inventory_id, lookbackDays, controller.signal)
      .then((fresh) => setLiveItem(fresh))
      .catch(() => {
        // Keep initial selected item if transient abort/error occurs
      })
      .finally(() => setRefreshing(false));

    return () => controller.abort();
  }, [prediction, lookbackDays]);

  const item = liveItem;

  return (
    <Modal
      open={Boolean(prediction)}
      onClose={onClose}
      title={item?.medicine_name ?? 'Stockout Prediction Details'}
      subtitle={
        item ? `${item.facility_name} · ${item.category} (${item.unit})` : ''
      }
      size="xl"
    >
      {item && (
        <div className="space-y-5">
          {/* Status & Confidence Badges */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={`${localizeStatus(language, item.risk_level)} (${item.risk_score}/100)`}
                variant={RISK_VARIANT[item.risk_level]}
                dot
              />
              <StatusBadge
                label={`${dict.predictions.colConfidence}: ${localizeStatus(language, item.confidence_level)}`}
                variant={CONFIDENCE_VARIANT[item.confidence_level]}
              />
              <StatusBadge
                label={item.is_simulated_data ? dict.common.simulatedDemoData : dict.common.sqliteLive}
                variant={item.is_simulated_data ? 'info' : 'neutral'}
              />
            </div>

            {refreshing && (
              <span className="text-[11px] text-slate-400">{dict.common.loading}</span>
            )}
          </div>

          {/* Insufficient / Limited Data Notice */}
          {item.data_sufficiency !== 'sufficient' && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  {item.data_sufficiency === 'insufficient'
                    ? pm.insufficientTitle
                    : pm.limitedTitle}
                </p>
                <p className="mt-1 leading-relaxed text-amber-800">{item.why_at_risk}</p>
              </div>
            </div>
          )}

          {/* Key Quantitative Metrics */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{pm.availableMinStock}</p>
              <p className="mt-1 text-lg font-bold text-navy-900">
                {item.available_quantity} / {item.minimum_stock_level}
              </p>
              <p className="text-[11px] text-slate-400">
                +{item.reserved_quantity} {dict.common.reserved} ({item.unit})
              </p>
            </div>

            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{pm.avgDailyCons}</p>
              <p className="mt-1 text-lg font-bold text-navy-900">
                {item.average_daily_consumption.toFixed(2)} {dict.common.perDay}
              </p>
              <p className="text-[11px] text-slate-400">
                {item.consumption_records_count} · {item.total_consumed_in_window} {dict.common.units}
              </p>
            </div>

            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{pm.estDaysRemaining}</p>
              <p className="mt-1 text-lg font-bold text-teal-600">
                {item.estimated_days_remaining !== null
                  ? `${item.estimated_days_remaining.toFixed(1)} ${dict.common.days}`
                  : dict.predictions.notEstimable}
              </p>
              <p className="text-[11px] capitalize text-slate-400">
                {item.consumption_trend.replace('_', ' ')}
              </p>
            </div>

            <div className="rounded-xl border border-surface-subtle bg-surface-tint p-3.5">
              <p className="text-[11px] font-medium text-slate-500">{pm.expectedStockoutDate}</p>
              <p className="mt-1 text-lg font-bold text-navy-900">
                {item.expected_stockout_date
                  ? formatDateShort(item.expected_stockout_date)
                  : dict.predictions.insufficientHistory}
              </p>
              <p className="text-[11px] text-slate-400">
                {t('predictions.windowDays', { days: item.lookback_days })}
              </p>
            </div>
          </div>

          {/* Explainable AI Insights */}
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-surface-subtle bg-white p-4 shadow-card">
              <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
                <TrendingUp className="h-4 w-4 text-teal-600" />
                <h4>{t('predictions.modal.whyAtRisk', { risk: localizeStatus(language, item.risk_level) })}</h4>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.why_at_risk}</p>
            </section>

            <section className="rounded-xl border border-teal-500/25 bg-teal-500/5 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
                <Lightbulb className="h-4 w-4 text-teal-600" />
                <h4>{pm.recommendedAction}</h4>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-navy-800">
                {item.recommended_action}
              </p>
              {item.surplus_facilities_count > 0 && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-teal-700 ring-1 ring-teal-500/20">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {item.surplus_units_available} {item.unit} ({item.surplus_facilities_count})
                </p>
              )}
            </section>
          </div>

          {/* Transparent Formula Breakdown */}
          <div className="rounded-xl border border-surface-subtle bg-surface-tint p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <Calculator className="h-4 w-4 text-cyan-600" />
              <h4>{pm.formulaTitle}</h4>
            </div>
            <p className="mt-1.5 font-mono text-xs text-navy-800">{item.formula_breakdown}</p>
          </div>

          {/* Quick Module Links */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-surface-subtle pt-4">
            <Link
              to="/inventory"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-surface-subtle bg-white px-3.5 py-2 text-xs font-semibold text-navy-800 hover:bg-surface-tint"
            >
              {pm.inspectInventory}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/redistribution"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-500/30 bg-teal-500/10 px-3.5 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-500/20"
            >
              <Repeat className="h-3.5 w-3.5" />
              {pm.checkRedistribution}
            </Link>
            <Link
              to="/procurement"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <ShoppingCart className="h-3.5 w-3.5 text-cyan-300" />
              {pm.planReplenishment}
            </Link>
          </div>
        </div>
      )}
    </Modal>
  );
}

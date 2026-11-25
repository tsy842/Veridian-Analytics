import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BellRing,
  CheckCircle2,
  DatabaseZap,
  Download,
  FileSpreadsheet,
  FileUp,
  GitBranch,
  RotateCcw,
  ShieldAlert,
  Sliders,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  computePearsonMatrix,
  PearsonCorrelationHeatmap,
} from '../charts/SvgCharts';
import {
  buildSampleCarCompanyCsv,
  buildSampleCollegeCsv,
  computeDomainMetrics,
  DatasetDomain,
} from '../../engine/domainDetector';
import {
  CSV_EXTRACT_REFERENCE,
  DATA_DICTIONARY,
  EXCEL_SCREENSHOT_REFERENCE,
} from '../../data/thiranexDataset';
import { exportRawRowsToCsv } from '../../engine/cleaningPipeline';
import {
  buildMonthlySeriesForMonitor,
  DEFAULT_THRESHOLD_CONFIG,
  runThresholdMonitor,
} from '../../engine/thresholdMonitor';
import {
  ClusteringResult,
  ForecastOutput,
  PipelineOutput,
  RawTransactionRow,
  WorkspaceTab,
} from '../../types/analytics';
import { formatINR, formatINRCompact, formatNumber, formatPercent } from '../../utils/formatters';

interface OverviewViewProps {
  rawRows: RawTransactionRow[];
  sourceName: string;
  pipeline: PipelineOutput;
  clustering: ClusteringResult;
  forecast: ForecastOutput;
  onNavigate: (tab: WorkspaceTab) => void;
  onInspectCustomer?: (customerId: string) => void;
  onUploadCsv: (csvText: string, fileName: string) => { ok: boolean; message: string };
  onResetDataset: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  rawRows,
  sourceName,
  pipeline,
  clustering,
  forecast,
  onNavigate,
  onInspectCustomer,
  onUploadCsv,
  onResetDataset,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [corrGranularity, setCorrGranularity] = useState<'orders' | 'monthly'>('orders');
  const [domainOverride, setDomainOverride] = useState<DatasetDomain | 'auto'>('auto');

  // What-If Business Decision Simulator State (combines Sales + Segmentation + Forecasting)
  const [simClusterIdx, setSimClusterIdx] = useState<number>(0);
  const [upliftPct, setUpliftPct] = useState<number>(15);
  const [promoDiscountPct, setPromoDiscountPct] = useState<number>(5);
  const [demandScenarioPct, setDemandScenarioPct] = useState<number>(5);

  const { runLog, cleanRows } = pipeline;
  const totalRevenue = useMemo(
    () => cleanRows.reduce((s, r) => s + (Number.isFinite(r.revenue) ? r.revenue : 0), 0),
    [cleanRows]
  );
  const totalProfit = useMemo(
    () => cleanRows.reduce((s, r) => s + (Number.isFinite(r.profit) ? r.profit : 0), 0),
    [cleanRows]
  );
  const marginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
  const totalQuantity = useMemo(
    () => cleanRows.reduce((s, r) => s + (Number.isFinite(r.quantity) ? r.quantity : 0), 0),
    [cleanRows]
  );

  const domainMetrics = useMemo(
    () => computeDomainMetrics(cleanRows, sourceName, domainOverride),
    [cleanRows, sourceName, domainOverride]
  );

  const thresholdSummary = useMemo(
    () => runThresholdMonitor(buildMonthlySeriesForMonitor(cleanRows), DEFAULT_THRESHOLD_CONFIG),
    [cleanRows]
  );

  const recentCriticalAnomalies = useMemo(
    () => thresholdSummary.alerts.slice(0, 5),
    [thresholdSummary.alerts]
  );

  const pearsonResult = useMemo(
    () => computePearsonMatrix(cleanRows, corrGranularity),
    [cleanRows, corrGranularity]
  );

  const keyMetricPairs = useMemo(() => {
    const idxRev = pearsonResult.labels.indexOf('Revenue');
    const idxProf = pearsonResult.labels.indexOf('Profit');
    const idxQty = pearsonResult.labels.indexOf('Quantity');
    const idxDisc = pearsonResult.labels.findIndex((l) => l.includes('Disc'));
    const getVal = (i: number, j: number) => {
      if (i < 0 || j < 0) return 0;
      const v = pearsonResult.matrix[i]?.[j];
      return Number.isFinite(v) ? v : 0;
    };
    return {
      revProf: getVal(idxRev, idxProf),
      revQty: getVal(idxRev, idxQty),
      profQty: getVal(idxProf, idxQty),
      profDisc: getVal(idxProf, idxDisc),
    };
  }, [pearsonResult]);

  // Featured buyer spotlight (prefer Tarun Yadav if present, else highest-spend buyer)
  const spotlightBuyer = useMemo(() => {
    const map = new Map<string, { id: string; name: string; spend: number; orders: number }>();
    for (const r of cleanRows) {
      if (!r.customerId) continue;
      const cur = map.get(r.customerId) ?? {
        id: r.customerId,
        name: r.customerName || r.customerId,
        spend: 0,
        orders: 0,
      };
      cur.spend += r.revenue;
      cur.orders += 1;
      map.set(r.customerId, cur);
    }
    const tarun = Array.from(map.values()).find((b) =>
      b.name.toLowerCase().includes('tarun')
    );
    if (tarun) return tarun;
    return Array.from(map.values()).sort((a, b) => b.spend - a.spend)[0] ?? null;
  }, [cleanRows]);

  const bestForecast = forecast.evaluations.find((e) => e.modelId === forecast.bestModelId);
  const nextMonthForecast = bestForecast?.futureForecasts[0];

  const topCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of cleanRows) map.set(r.category, (map.get(r.category) ?? 0) + r.revenue);
    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    return sorted[0] ?? ['—', 0];
  }, [cleanRows]);

  const topRegion = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of cleanRows) map.set(r.region, (map.get(r.region) ?? 0) + r.profit);
    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    return sorted[0] ?? ['—', 0];
  }, [cleanRows]);

  // Safe active cluster for simulator
  const activeSimCluster =
    clustering.profiles[simClusterIdx] ?? clustering.profiles[0] ?? null;

  const simResults = useMemo(() => {
    const baseSegmentRev = activeSimCluster ? activeSimCluster.totalRevenue : totalRevenue * 0.25;
    const incrementalGrossRev = baseSegmentRev * (upliftPct / 100);
    const netIncrementalRev = incrementalGrossRev * (1 - promoDiscountPct / 100);
    const effectiveMarginRate = Math.max(0, marginPct / 100 - promoDiscountPct / 100);
    const incrementalProfit = incrementalGrossRev * effectiveMarginRate;

    const baselineNextMonth =
      nextMonthForecast?.predicted ??
      totalRevenue / Math.max(1, forecast.series.length || 12);
    const adjustedForecastNextMonth =
      baselineNextMonth * (1 + demandScenarioPct / 100) + netIncrementalRev / 12;

    return {
      baseSegmentRev,
      netIncrementalRev,
      incrementalProfit,
      baselineNextMonth,
      adjustedForecastNextMonth,
      nextMonthLabel: nextMonthForecast?.label ?? 'Next Period',
    };
  }, [
    activeSimCluster,
    totalRevenue,
    upliftPct,
    promoDiscountPct,
    marginPct,
    nextMonthForecast,
    forecast.series.length,
    demandScenarioPct,
  ]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = onUploadCsv(text, file.name);
    setUploadNotice(res.message);
    e.target.value = '';
  };

  const handleDownloadSampleRawCsv = () => {
    const csv = exportRawRowsToCsv(rawRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sample_raw_messy_${sourceName.endsWith('.csv') ? sourceName : 'extract.csv'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const gatePassed = runLog.manualReviewPendingCount === 0 && !runLog.criticalFailure;
  const retentionYield =
    runLog.rowsReceived > 0 ? (runLog.rowsRetained / runLog.rowsReceived) * 100 : 0;

  const stageCards: {
    id: WorkspaceTab;
    order: string;
    title: string;
    problemScope: string;
    liveMetric: string;
    actionLabel: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'pipeline',
      order: 'STAGE 01 · ETL AUTOMATION',
      title: 'Data Cleaning & Validation Pipeline',
      problemScope:
        'Ingest messy CSV feeds, normalize timestamps & fields, triage held rows, and output audit logs.',
      liveMetric: `${formatNumber(runLog.rowsRetained)}/${formatNumber(runLog.rowsReceived)} clean (${formatPercent(retentionYield, 1)})`,
      actionLabel: 'Open Cleaning Studio',
      icon: <DatabaseZap className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />,
    },
    {
      id: 'sales',
      order: 'STAGE 02 · BI & ANOMALIES',
      title: 'Sales BI & Threshold Monitor',
      problemScope:
        'Cross-filter revenue & margins while flagging Z-score spikes, dips, and floor breaches.',
      liveMetric: `${formatINRCompact(totalRevenue)} · ${thresholdSummary.alerts.length} anomaly alerts`,
      actionLabel: 'Inspect BI & Alerts',
      icon: <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />,
    },
    {
      id: 'customers',
      order: 'STAGE 03 · BUYER 360',
      title: 'Buyer 360 & Purchase Trees',
      problemScope:
        'Search any buyer to inspect total spend, top product, hierarchical category tree, month & time.',
      liveMetric: spotlightBuyer
        ? `${spotlightBuyer.name}: ${formatINRCompact(spotlightBuyer.spend)}`
        : `${clustering.customers.length} tracked buyers`,
      actionLabel: 'Open Buyer Trees',
      icon: <GitBranch className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
    },
    {
      id: 'segmentation',
      order: 'STAGE 04 · UNSUPERVISED ML',
      title: 'Customer RFM Clustering',
      problemScope:
        'Segment buyers via K-Means++ on Recency, Frequency & Spend with Age Band and Regional profiles.',
      liveMetric: clustering.hasCustomerIds
        ? `${clustering.customers.length} buyers · K=${clustering.profiles.length} · Sil ${clustering.activeSilhouette.toFixed(3)}`
        : 'Requires Customer ID column',
      actionLabel: 'Tune Segments',
      icon: <Users className="w-4 h-4 text-violet-700 dark:text-violet-400" />,
    },
    {
      id: 'forecasting',
      order: 'STAGE 05 · PREDICTIVE ML',
      title: 'Historical Demand Forecasting',
      problemScope:
        'Zero-leakage chronological backtesting comparing Naive, Moving Avg, OLS Regression, and Holt.',
      liveMetric: bestForecast
        ? `${bestForecast.modelName.split('(')[0].trim()} · Next: ${formatINRCompact(nextMonthForecast?.predicted ?? 0)}`
        : 'Needs ≥4 months of history',
      actionLabel: 'Run Forecasts',
      icon: <TrendingUp className="w-4 h-4 text-amber-700 dark:text-amber-400" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Command Center Hero & Dataset Actions */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-7">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-6">
          <div className="max-w-3xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="font-mono text-slate-700 dark:text-slate-300">
                SOURCE: {sourceName}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  gatePassed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {gatePassed ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                {gatePassed
                  ? 'VALIDATION GATE PASSED'
                  : `REVIEW GATE: ${runLog.manualReviewPendingCount} ROWS HELD`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{runLog.validationSummary.dateRange}</span>
            </div>

            <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Veridian Analytics Workbench
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              An integrated intelligence suite uniting automated ETL hygiene, anomaly-monitored
              revenue BI, individual buyer purchase trees, K-Means++ RFM segmentation, and
              holdout-validated demand forecasting on one live dataset.
            </p>
          </div>

          {/* Direct Hands-On Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 no-print">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5" />
              Upload CSV Dataset
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleRawCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Sample Messy CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setDomainOverride('auto');
                onResetDataset();
                setUploadNotice(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          </div>
        </div>

        {/* Universal Domain Sample Feeds & Lens Switcher */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs no-print">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Load Sample Domain CSV:
            </span>
            <button
              type="button"
              onClick={() => {
                setDomainOverride('auto');
                const res = onUploadCsv(buildSampleCollegeCsv(), 'college_admissions_2025_2026.csv');
                setUploadNotice(res.message);
              }}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:border-emerald-600 cursor-pointer whitespace-nowrap"
            >
              College Admissions &amp; Fees
            </button>
            <button
              type="button"
              onClick={() => {
                setDomainOverride('auto');
                const res = onUploadCsv(buildSampleCarCompanyCsv(), 'automotive_dealership_sales.csv');
                setUploadNotice(res.message);
              }}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:border-emerald-600 cursor-pointer whitespace-nowrap"
            >
              Car Company &amp; Repeat Buyers
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Domain Lens:</span>
            <select
              value={domainOverride}
              onChange={(e) => setDomainOverride(e.target.value as DatasetDomain | 'auto')}
              className="px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="auto">Auto-Detected ({domainMetrics.domainLabel})</option>
              <option value="commerce">Retail &amp; Multi-Domain</option>
              <option value="education">College &amp; Admissions</option>
              <option value="automotive">Automotive Dealership</option>
            </select>
          </div>
        </div>

        {uploadNotice && (
          <div className="mt-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs px-4 py-2.5 rounded-lg flex items-center justify-between">
            <span>{uploadNotice}</span>
            <button
              type="button"
              onClick={() => setUploadNotice(null)}
              className="text-emerald-800 dark:text-emerald-300 font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 5-Module Integrated Pipeline Cards */}
        <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
            {stageCards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-emerald-600 dark:hover:border-emerald-500 transition-all group cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                      {card.order}
                    </span>
                    {card.icon}
                  </div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug mb-1.5">
                    {card.title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {card.problemScope}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="text-[11px] font-mono tabular-nums text-slate-800 dark:text-slate-200 truncate">
                    {card.liveMetric}
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                    <span>{card.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Universal Domain & Repeat-Entity Intelligence Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {domainMetrics.entityPlural}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatNumber(domainMetrics.entityCount)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {formatNumber(domainMetrics.totalUnits)} {domainMetrics.unitPlural.toLowerCase()} · avg{' '}
            {domainMetrics.avgUnitsPerEntity.toFixed(2)}/{domainMetrics.entitySingular.toLowerCase()}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {domainMetrics.revenueLabel}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatINR(domainMetrics.totalRevenue, 0)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Avg {formatINR(domainMetrics.avgRevenuePerEntity, 0)}/
            {domainMetrics.entitySingular.toLowerCase()} · Net{' '}
            {formatINRCompact(domainMetrics.totalProfit)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Repeat {domainMetrics.entitySingular}s (2+ Orders)
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {formatNumber(domainMetrics.repeatEntityCount)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {formatPercent(domainMetrics.repeatRatePct, 1)} repeat rate across{' '}
            {formatNumber(domainMetrics.totalOrders)} records
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {domainMetrics.offeringLabel}
            </div>
            <div
              className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5 truncate"
              title={domainMetrics.topOffering.name}
            >
              {domainMetrics.topOffering.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {formatINRCompact(domainMetrics.topOffering.revenue)} ·{' '}
              {formatNumber(domainMetrics.topOffering.units)} units
            </div>
          </div>
          {domainMetrics.topEntity && (
            <button
              type="button"
              onClick={() =>
                onInspectCustomer
                  ? onInspectCustomer(domainMetrics.topEntity!.id)
                  : onNavigate('customers')
              }
              className="text-left text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 hover:underline mt-2 truncate cursor-pointer"
            >
              Top {domainMetrics.entitySingular}: {domainMetrics.topEntity.name} (
              {domainMetrics.topEntity.units}u) →
            </button>
          )}
        </div>
      </section>

      {/* Cross-Module Executive Intelligence + Interactive What-If Simulator */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Live Cross-Module Signals */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Cross-Module Synthesis
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
              Key findings automatically computed across cleaning, sales thresholds, buyer trees,
              clustering, and forecasting.
            </p>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Data Hygiene &amp; Audit Gate
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {runLog.autoCorrectedCount} auto-fixed · {runLog.excludedRuleCount} excluded
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatNumber(runLog.rowsRetained)} valid rows
                  </div>
                  <div
                    className={
                      gatePassed
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {runLog.manualReviewPendingCount} pending review
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Commercial Leaders &amp; Threshold Monitor
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Top category · top region · KPI alerts
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {topCategory[0]} ({formatINRCompact(Number(topCategory[1]))})
                  </div>
                  <div className="text-emerald-700 dark:text-emerald-400">
                    {topRegion[0]} · {thresholdSummary.alerts.length} alerts flagged
                  </div>
                </div>
              </div>

              {spotlightBuyer && (
                <div className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Buyer 360 Tree Spotlight
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Inspect spend, top SKU, month &amp; time tree
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() =>
                        onInspectCustomer
                          ? onInspectCustomer(spotlightBuyer.id)
                          : onNavigate('customers')
                      }
                      className="font-semibold text-emerald-800 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {spotlightBuyer.name} →
                    </button>
                    <div className="text-slate-600 dark:text-slate-300">
                      {formatINR(spotlightBuyer.spend, 0)} · {spotlightBuyer.orders} orders
                    </div>
                  </div>
                </div>
              )}

              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Primary Customer Cluster
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {clustering.hasCustomerIds
                      ? `Top revenue segment (K=${clustering.profiles.length})`
                      : 'Upload Customer ID to enable'}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {clustering.profiles[0]?.label ?? '—'}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    {clustering.profiles[0]
                      ? `${clustering.profiles[0].customerCount} buyers · ${formatINRCompact(
                          clustering.profiles[0].totalRevenue
                        )}`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Predictive Demand Outlook
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Best holdout model ({forecast.testStartMonth}–{forecast.testEndMonth})
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-blue-700 dark:text-blue-400">
                    {bestForecast ? bestForecast.modelName.split('(')[0].trim() : '—'}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    {nextMonthForecast
                      ? `${nextMonthForecast.label}: ${formatINRCompact(nextMonthForecast.predicted)}`
                      : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span>All modules update immediately on rule/CSV changes.</span>
            <button
              type="button"
              onClick={() => onNavigate('pipeline')}
              className="font-semibold text-emerald-800 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Inspect Queue →
            </button>
          </div>
        </div>

        {/* Interactive Prescriptive What-If Simulator */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Cross-Module What-If Strategy Simulator
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Simulate a targeted campaign on a K-Means customer cluster combined with macro demand
                growth to project revenue and profit impact against the Stage 5 forecast.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Customer Segment (Stage 04)
              </label>
              <select
                value={simClusterIdx}
                onChange={(e) => setSimClusterIdx(Number(e.target.value))}
                disabled={!clustering.hasCustomerIds || clustering.profiles.length === 0}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {clustering.profiles.length > 0 ? (
                  clustering.profiles.map((p, idx) => (
                    <option key={p.clusterId} value={idx}>
                      {p.label} ({p.customerCount} buyers · {formatINRCompact(p.totalRevenue)})
                    </option>
                  ))
                ) : (
                  <option value={0}>Whole Customer Base (Aggregate)</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Segment Retention / Spend Uplift:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  +{upliftPct}%
                </span>
              </label>
              <input
                type="range"
                min={5}
                max={35}
                step={1}
                value={upliftPct}
                onChange={(e) => setUpliftPct(Number(e.target.value))}
                className="w-full mt-2 accent-emerald-700 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Campaign Promo Discount Cost:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {promoDiscountPct}%
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={promoDiscountPct}
                onChange={(e) => setPromoDiscountPct(Number(e.target.value))}
                className="w-full mt-2 accent-emerald-700 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Market Demand Scenario vs Forecast:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {demandScenarioPct >= 0 ? `+${demandScenarioPct}%` : `${demandScenarioPct}%`}
                </span>
              </label>
              <input
                type="range"
                min={-10}
                max={25}
                step={1}
                value={demandScenarioPct}
                onChange={(e) => setDemandScenarioPct(Number(e.target.value))}
                className="w-full mt-2 accent-emerald-700 cursor-pointer"
              />
            </div>
          </div>

          {/* Computed Simulation Outcomes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Net Incremental Segment Revenue
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                +{formatINRCompact(simResults.netIncrementalRev)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Base: {formatINRCompact(simResults.baseSegmentRev)}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Projected Net Margin Gain
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
                +{formatINRCompact(simResults.incrementalProfit)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Net margin after promo:{' '}
                {formatPercent(Math.max(0, marginPct - promoDiscountPct), 1)}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Scenario Target ({simResults.nextMonthLabel})
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatINRCompact(simResults.adjustedForecastNextMonth)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Model Base: {formatINRCompact(simResults.baselineNextMonth)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pearson Correlation Heatmap & Key Metric Relationships */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Pearson Correlation Heatmap (Metric Relationships)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Measures linear co-movement (r from −1.0 to +1.0) across revenue, profit, quantity,
              pricing, and discounting on the active cleaned dataset.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0 self-start">
            <button
              type="button"
              onClick={() => setCorrGranularity('orders')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                corrGranularity === 'orders'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Order-Level (N={formatNumber(cleanRows.length)})
            </button>
            <button
              type="button"
              onClick={() => setCorrGranularity('monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                corrGranularity === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Monthly Aggregate
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7">
            <PearsonCorrelationHeatmap result={pearsonResult} />
          </div>

          <div className="xl:col-span-5 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Key Metric Relationship Readout
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-100 dark:border-slate-800 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Revenue ↔ Profit
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Direct bottom-line conversion strength
                  </div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  r = {keyMetricPairs.revProf >= 0 ? `+${keyMetricPairs.revProf.toFixed(3)}` : keyMetricPairs.revProf.toFixed(3)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Revenue ↔ Quantity
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Unit volume sensitivity vs ticket price
                  </div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  r = {keyMetricPairs.revQty >= 0 ? `+${keyMetricPairs.revQty.toFixed(3)}` : keyMetricPairs.revQty.toFixed(3)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Profit ↔ Quantity
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Scale leverage across units sold
                  </div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  r = {keyMetricPairs.profQty >= 0 ? `+${keyMetricPairs.profQty.toFixed(3)}` : keyMetricPairs.profQty.toFixed(3)}
                </span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Profit ↔ {corrGranularity === 'orders' ? 'Discount %' : 'Avg Discount %'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Margin drag from promotional discounting
                  </div>
                </div>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    keyMetricPairs.profDisc < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  r = {keyMetricPairs.profDisc >= 0 ? `+${keyMetricPairs.profDisc.toFixed(3)}` : keyMetricPairs.profDisc.toFixed(3)}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
              {pearsonResult.strongestPositive && (
                <div className="text-slate-700 dark:text-slate-200">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Strongest Positive Pair:
                  </span>{' '}
                  {pearsonResult.strongestPositive.a} &amp; {pearsonResult.strongestPositive.b} (
                  <span className="font-mono tabular-nums">
                    +{pearsonResult.strongestPositive.r.toFixed(3)}
                  </span>
                  )
                </div>
              )}
              {pearsonResult.strongestNegative ? (
                <div className="text-slate-700 dark:text-slate-200">
                  <span className="font-semibold text-rose-700 dark:text-rose-400">
                    Strongest Inverse Pair:
                  </span>{' '}
                  {pearsonResult.strongestNegative.a} &amp; {pearsonResult.strongestNegative.b} (
                  <span className="font-mono tabular-nums">
                    {pearsonResult.strongestNegative.r.toFixed(3)}
                  </span>
                  )
                </div>
              ) : (
                <div className="text-slate-500 dark:text-slate-400">
                  No negative linear correlations detected under this granularity.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Recent Anomalies Feed (Threshold Monitor Summary) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-start gap-2.5">
            <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Anomalies
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Most critical dips, spikes, and margin floor breaches flagged by the Sales &amp;
                Revenue BI threshold monitor ({thresholdSummary.alerts.length} total active alerts).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            View Details
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentCriticalAnomalies.length === 0 ? (
          <div className="py-6 px-4 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              All monthly revenue, profit margin, and order volume metrics are currently operating
              within expected statistical corridors.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {recentCriticalAnomalies.map((alert) => {
              const sevColor =
                alert.severity === 'critical'
                  ? 'text-rose-700 dark:text-rose-400'
                  : alert.severity === 'warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';

              const observedText =
                alert.metric === 'Profit Margin'
                  ? formatPercent(alert.observedValue, 1)
                  : alert.metric === 'Order Volume'
                    ? `${formatNumber(alert.observedValue)} orders`
                    : formatINRCompact(alert.observedValue);

              const baselineText =
                alert.metric === 'Profit Margin'
                  ? formatPercent(alert.baselineValue, 1)
                  : alert.metric === 'Order Volume'
                    ? `${formatNumber(alert.baselineValue, 0)} orders`
                    : formatINRCompact(alert.baselineValue);

              return (
                <div
                  key={alert.id}
                  className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${sevColor}`} />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        <span className={`uppercase font-mono text-[11px] mr-2 ${sevColor}`}>
                          {alert.severity}
                        </span>
                        <span>
                          {alert.label} · {alert.metric} ({alert.direction.replace('_', ' ')})
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{alert.message}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums pl-6 lg:pl-0">
                    <div className="text-right">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {observedText}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Baseline: {baselineText}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Schema Dictionary & Dataset Reconciliation Reference */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Dataset Scope &amp; Reconciliation Benchmark
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live cleaned output reconciled against baseline CSV and Excel practice benchmarks.
              </p>
            </div>
            <FileSpreadsheet className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-4">Measure</th>
                  <th className="py-2 px-4 text-right">22-Mo Practice Scope</th>
                  <th className="py-2 px-4 text-right">19-Mo Master CSV</th>
                  <th className="py-2 pl-4 text-right">Active Live Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <tr>
                  <td className="py-2 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    Reporting Period
                  </td>
                  <td className="py-2 px-4 text-right font-mono text-slate-600 dark:text-slate-300">
                    {EXCEL_SCREENSHOT_REFERENCE.period}
                  </td>
                  <td className="py-2 px-4 text-right font-mono text-slate-600 dark:text-slate-300">
                    {CSV_EXTRACT_REFERENCE.period}
                  </td>
                  <td className="py-2 pl-4 text-right font-mono text-emerald-700 dark:text-emerald-400 font-medium">
                    {runLog.validationSummary.dateRange}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    Distinct Orders
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatNumber(EXCEL_SCREENSHOT_REFERENCE.orders)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatNumber(CSV_EXTRACT_REFERENCE.orders)}
                  </td>
                  <td className="py-2 pl-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                    {formatNumber(runLog.validationSummary.distinctOrderIds)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    Total Revenue (INR)
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatINR(EXCEL_SCREENSHOT_REFERENCE.revenue)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatINR(CSV_EXTRACT_REFERENCE.revenue, 2)}
                  </td>
                  <td className="py-2 pl-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                    {formatINR(totalRevenue, 2)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    Total Profit (INR)
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatINR(EXCEL_SCREENSHOT_REFERENCE.profit)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatINR(CSV_EXTRACT_REFERENCE.profit, 2)}
                  </td>
                  <td className="py-2 pl-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                    {formatINR(totalProfit, 2)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    Quantity &amp; Margin
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatNumber(EXCEL_SCREENSHOT_REFERENCE.quantity)} ·{' '}
                    {formatPercent(EXCEL_SCREENSHOT_REFERENCE.marginPct)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatNumber(CSV_EXTRACT_REFERENCE.quantity)} ·{' '}
                    {formatPercent(CSV_EXTRACT_REFERENCE.marginPct)}
                  </td>
                  <td className="py-2 pl-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                    {formatNumber(totalQuantity)} · {formatPercent(marginPct)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Unified Schema Contract
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Required and optional columns accepted by CSV upload and shared across all modules.
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[260px] overflow-y-auto pr-1">
            {DATA_DICTIONARY.map((item) => (
              <div key={item.field} className="py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.field}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {item.type}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{item.rule}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  DatabaseZap,
  Download,
  GitBranch,
  LayoutGrid,
  Menu,
  Moon,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { CustomerExplorerView } from './components/views/CustomerExplorerView';
import { ForecastingView } from './components/views/ForecastingView';
import { OverviewView } from './components/views/OverviewView';
import { PipelineView } from './components/views/PipelineView';
import { SalesDashboardView } from './components/views/SalesDashboardView';
import { SegmentationView } from './components/views/SegmentationView';
import { buildThiranexDataset } from './data/thiranexDataset';
import {
  DEFAULT_RULE_CONFIG,
  parseCsvToRawRows,
  runCleaningPipeline,
} from './engine/cleaningPipeline';
import { runForecastingEngine } from './engine/forecastingEngine';
import { runCustomerSegmentation } from './engine/segmentationEngine';
import {
  buildMonthlySeriesForMonitor,
  DEFAULT_THRESHOLD_CONFIG,
  runThresholdMonitor,
} from './engine/thresholdMonitor';
import {
  ForecastConfig,
  PipelineRuleConfig,
  RawTransactionRow,
  ScalingMethod,
  WorkspaceTab,
} from './types/analytics';
import { formatINR, formatNumber, formatPercent } from './utils/formatters';

const DEFAULT_SOURCE_NAME = 'veridian_retail_ledger_2025_2026.csv';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [inspectedCustomerId, setInspectedCustomerId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Stage 1: Raw Snapshot + Versioned Rules + Manual Exception Overrides
  const [rawRows, setRawRows] = useState<RawTransactionRow[]>(() => buildThiranexDataset(true));
  const [sourceName, setSourceName] = useState<string>(DEFAULT_SOURCE_NAME);
  const [rules, setRules] = useState<PipelineRuleConfig>(DEFAULT_RULE_CONFIG);
  const [manualOverrides, setManualOverrides] = useState<Record<string, 'approve' | 'exclude'>>(
    {}
  );

  // Stage 4: Customer Segmentation Controls
  const [clusterK, setClusterK] = useState<number>(4);
  const [scalingMethod, setScalingMethod] = useState<ScalingMethod>('standard');
  const [referenceDate, setReferenceDate] = useState<string>('2026-07-31');
  const [clusterSeed, setClusterSeed] = useState<number>(42);

  // Stage 5: Forecasting Controls
  const [forecastConfig, setForecastConfig] = useState<ForecastConfig>({
    target: 'revenue',
    scopeCategory: 'ALL',
    scopeRegion: 'ALL',
    excludePartialMonth: true,
    testMonths: 3,
    horizonMonths: 3,
    maWindow: 3,
    holtAlpha: 0.4,
    holtBeta: 0.2,
    includeSeasonalityInRegression: true,
  });

  // Live End-to-End Analytical Pipeline Computation
  const pipelineOutput = useMemo(
    () => runCleaningPipeline(rawRows, rules, sourceName, manualOverrides),
    [rawRows, rules, sourceName, manualOverrides]
  );

  const thresholdPreview = useMemo(
    () =>
      runThresholdMonitor(
        buildMonthlySeriesForMonitor(pipelineOutput.cleanRows),
        DEFAULT_THRESHOLD_CONFIG
      ),
    [pipelineOutput.cleanRows]
  );

  const clusteringResult = useMemo(
    () =>
      runCustomerSegmentation(
        pipelineOutput.cleanRows,
        clusterK,
        scalingMethod,
        referenceDate,
        clusterSeed
      ),
    [pipelineOutput.cleanRows, clusterK, scalingMethod, referenceDate, clusterSeed]
  );

  const forecastOutput = useMemo(
    () => runForecastingEngine(pipelineOutput.cleanRows, forecastConfig),
    [pipelineOutput.cleanRows, forecastConfig]
  );

  const handleInspectCustomer = (customerId: string) => {
    setInspectedCustomerId(customerId);
    setActiveTab('customers');
    setSidebarOpen(false);
  };

  const handleResolveException = (excId: string, action: 'approve' | 'exclude' | 'reset') => {
    setManualOverrides((prev) => {
      const next = { ...prev };
      if (action === 'reset') {
        delete next[excId];
      } else {
        next[excId] = action;
      }
      return next;
    });
  };

  const handleBatchResolveExceptions = (action: 'approve_all' | 'exclude_all' | 'reset_all') => {
    if (action === 'reset_all') {
      setManualOverrides({});
      return;
    }
    const targetAction = action === 'approve_all' ? 'approve' : 'exclude';
    setManualOverrides((prev) => {
      const next = { ...prev };
      for (const exc of pipelineOutput.exceptions) {
        if (exc.disposition === 'manual_review') {
          next[exc.id] = targetAction;
        }
      }
      return next;
    });
  };

  const handleUploadCsv = (csvText: string, fileName: string) => {
    const { rows, error } = parseCsvToRawRows(csvText);
    if (error || rows.length === 0) {
      return {
        ok: false,
        message: error ?? 'Could not parse any transaction rows from the uploaded CSV.',
      };
    }
    const preview = runCleaningPipeline(rows, rules, fileName, {});
    const maxCleanDate = preview.cleanRows.reduce(
      (max, r) => (r.orderDate > max ? r.orderDate : max),
      ''
    );
    if (maxCleanDate) {
      setReferenceDate(maxCleanDate);
    }
    setRawRows(rows);
    setSourceName(fileName);
    setManualOverrides({});
    setInspectedCustomerId(null);
    return {
      ok: true,
      message:
        preview.cleanRows.length > 0
          ? `Loaded ${rows.length} raw records (${preview.cleanRows.length} validated clean) from ${fileName}.`
          : `Loaded ${rows.length} records from ${fileName}, but ${preview.runLog.manualReviewPendingCount} rows were held for review in Stage 01.`,
    };
  };

  const handleResetDataset = () => {
    setRawRows(buildThiranexDataset(true));
    setSourceName(DEFAULT_SOURCE_NAME);
    setRules(DEFAULT_RULE_CONFIG);
    setManualOverrides({});
    setReferenceDate('2026-07-31');
    setInspectedCustomerId(null);
  };

  const handleExportExecutiveReport = () => {
    const { runLog, cleanRows } = pipelineOutput;
    const totalRev = cleanRows.reduce((s, r) => s + r.revenue, 0);
    const totalProf = cleanRows.reduce((s, r) => s + r.profit, 0);
    const margin = totalRev > 0 ? (totalProf / totalRev) * 100 : 0;
    const bestEval = forecastOutput.evaluations.find(
      (e) => e.modelId === forecastOutput.bestModelId
    );

    const escapeHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const alertRowsHtml = thresholdPreview.alerts
      .map(
        (a) => `
      <tr>
        <td>${escapeHtml(a.label)}</td>
        <td>${escapeHtml(a.metric)} (${a.direction.toUpperCase()})</td>
        <td>${escapeHtml(a.severity.toUpperCase())}</td>
        <td style="text-align:right">${
          a.metric === 'Profit Margin'
            ? formatPercent(a.observedValue, 1)
            : a.metric === 'Order Volume'
              ? formatNumber(a.observedValue)
              : formatINR(a.observedValue, 0)
        }</td>
        <td>${escapeHtml(a.message)}</td>
      </tr>`
      )
      .join('');

    const clusterRowsHtml = clusteringResult.profiles
      .map(
        (p) => `
      <tr>
        <td>${escapeHtml(p.label)}</td>
        <td style="text-align:right">${p.customerCount} (${formatPercent(p.sharePct, 1)})</td>
        <td style="text-align:right">${p.meanRecency.toFixed(1)}d</td>
        <td style="text-align:right">${p.meanFrequency.toFixed(2)}</td>
        <td style="text-align:right">${formatINR(p.totalRevenue, 0)}</td>
        <td>${escapeHtml(p.topCategory)} / ${escapeHtml(p.topRegion)}</td>
        <td>${escapeHtml(p.recommendedAction)}</td>
      </tr>`
      )
      .join('');

    const forecastRowsHtml = (bestEval?.futureForecasts ?? [])
      .map(
        (f) => `
      <tr>
        <td>${escapeHtml(f.label)}</td>
        <td style="text-align:right">${formatINR(f.predicted, 0)}</td>
        <td style="text-align:right">${formatINR(f.lower95, 0)} – ${formatINR(f.upper95, 0)}</td>
      </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Veridian Analytics Executive Report - ${escapeHtml(sourceName)}</title>
<style>
  body { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; max-width: 960px; margin: 40px auto; padding: 0 24px; line-height: 1.5; }
  h1 { font-size: 24px; margin-bottom: 4px; color: #064e3b; }
  h2 { font-size: 16px; margin-top: 28px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
  .meta { font-size: 12px; color: #475569; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc; }
  .card-label { font-size: 11px; color: #64748b; }
  .card-val { font-size: 18px; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 6px; text-align: left; }
  th { color: #475569; font-weight: 600; }
</style>
</head>
<body>
  <h1>Veridian Analytics — Executive Intelligence Report</h1>
  <div class="meta">Source: ${escapeHtml(sourceName)} · Run ID: ${escapeHtml(runLog.runId)} · Period: ${escapeHtml(runLog.validationSummary.dateRange)} · Generated: ${new Date().toISOString()}</div>

  <h2>1. Automated Data Cleaning &amp; Validation Audit</h2>
  <div class="grid">
    <div class="card"><div class="card-label">Raw Rows Ingested</div><div class="card-val">${formatNumber(runLog.rowsReceived)}</div></div>
    <div class="card"><div class="card-label">Validated Clean Rows</div><div class="card-val">${formatNumber(runLog.rowsRetained)}</div></div>
    <div class="card"><div class="card-label">Auto-Corrected</div><div class="card-val">${formatNumber(runLog.autoCorrectedCount)}</div></div>
    <div class="card"><div class="card-label">Held for Review</div><div class="card-val">${formatNumber(runLog.manualReviewPendingCount)}</div></div>
  </div>

  <h2>2. Sales Performance &amp; KPI Threshold Anomalies</h2>
  <div class="grid">
    <div class="card"><div class="card-label">Total Revenue</div><div class="card-val">${formatINR(totalRev, 2)}</div></div>
    <div class="card"><div class="card-label">Total Profit</div><div class="card-val">${formatINR(totalProf, 2)}</div></div>
    <div class="card"><div class="card-label">Profit Margin</div><div class="card-val">${formatPercent(margin)}</div></div>
    <div class="card"><div class="card-label">Threshold Alerts</div><div class="card-val">${formatNumber(thresholdPreview.alerts.length)}</div></div>
  </div>
  ${
    thresholdPreview.alerts.length > 0
      ? `<table><thead><tr><th>Month</th><th>Signal</th><th>Severity</th><th style="text-align:right">Observed</th><th>Diagnostic Summary</th></tr></thead><tbody>${alertRowsHtml}</tbody></table>`
      : '<p style="font-size:12px;color:#475569">All monthly KPIs are operating within configured threshold corridors.</p>'
  }

  <h2>3. Customer Segmentation (K=${clusteringResult.profiles.length}, Silhouette ${clusteringResult.activeSilhouette.toFixed(3)})</h2>
  ${
    clusteringResult.hasCustomerIds
      ? `<table><thead><tr><th>Segment</th><th style="text-align:right">Buyers</th><th style="text-align:right">Mean Recency</th><th style="text-align:right">Mean Freq</th><th style="text-align:right">Revenue</th><th>Top Category / Region</th><th>Action</th></tr></thead><tbody>${clusterRowsHtml}</tbody></table>`
      : '<p>Customer ID column absent in uploaded file.</p>'
  }

  <h2>4. Predictive Demand Forecast (${escapeHtml(bestEval?.modelName ?? 'N/A')})</h2>
  <p style="font-size:12px;color:#475569">Scope: ${escapeHtml(forecastConfig.scopeCategory)} / ${escapeHtml(forecastConfig.scopeRegion)} · Holdout RMSE: ${bestEval ? formatINR(bestEval.rmse, 0) : '—'} · Holdout MAPE: ${bestEval ? bestEval.mape.toFixed(1) + '%' : '—'}</p>
  <table><thead><tr><th>Forecast Period</th><th style="text-align:right">Point Forecast</th><th style="text-align:right">95% Prediction Interval</th></tr></thead><tbody>${forecastRowsHtml}</tbody></table>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veridian_executive_report_${runLog.runId.toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: {
    id: WorkspaceTab;
    code: string;
    label: string;
    meta: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'overview',
      code: '00',
      label: 'Command Center',
      meta: 'Unified Workbench',
      icon: <LayoutGrid className="w-4 h-4" />,
    },
    {
      id: 'pipeline',
      code: '01',
      label: 'Data Cleaning ETL',
      meta: `${pipelineOutput.runLog.rowsRetained} clean · ${pipelineOutput.runLog.manualReviewPendingCount} held`,
      icon: <DatabaseZap className="w-4 h-4" />,
    },
    {
      id: 'sales',
      code: '02',
      label: 'Sales & Anomaly BI',
      meta: `${pipelineOutput.runLog.validationSummary.distinctOrderIds} orders · ${thresholdPreview.alerts.length} alerts`,
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'customers',
      code: '03',
      label: 'Buyer 360 & Trees',
      meta: clusteringResult.hasCustomerIds
        ? `${clusteringResult.customers.length} buyer trees`
        : 'Needs Customer ID',
      icon: <GitBranch className="w-4 h-4" />,
    },
    {
      id: 'segmentation',
      code: '04',
      label: 'Customer Segments',
      meta: clusteringResult.hasCustomerIds
        ? `${clusteringResult.customers.length} buyers · K=${clusterK}`
        : 'Needs Customer ID',
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'forecasting',
      code: '05',
      label: 'Demand Forecasting',
      meta: `${forecastOutput.series.length} mos · H+${forecastConfig.horizonMonths}`,
      icon: <TrendingUp className="w-4 h-4" />,
    },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#f6f7f5] dark:bg-[#0b1116] text-slate-900 dark:text-slate-100 flex transition-colors duration-150">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Workspace Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-emerald-800 dark:bg-emerald-700 text-white flex items-center justify-center text-xs font-bold font-mono">
                VA
              </div>
              <div className="leading-tight">
                <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 block">
                  Veridian Analytics
                </span>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                  INTELLIGENCE SUITE
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-3 cursor-pointer ${
                    isActive
                      ? 'bg-emerald-800 dark:bg-emerald-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span
                    className={`mt-0.5 shrink-0 ${
                      isActive ? 'text-emerald-200' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold leading-tight truncate">
                      {item.label}
                    </span>
                    <span
                      className={`block text-[11px] font-mono tabular-nums mt-0.5 truncate ${
                        isActive ? 'text-emerald-100/90' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.meta}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-3">
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium">
              {darkMode ? 'Obsidian Dark' : 'Alabaster Light'}
            </span>
            {darkMode ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-600" />
            )}
          </button>

          <div className="space-y-1">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Active Data Pipeline
            </div>
            <div
              className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate"
              title={sourceName}
            >
              {sourceName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              ETL · BI · Buyer Trees · RFM · Forecast
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-20 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
              <span>Veridian Analytics</span>
              <span className="mx-2 text-slate-300 dark:text-slate-600">/</span>
              <span className="text-slate-900 dark:text-slate-100 font-semibold">
                {activeNav.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportExecutiveReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Report
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              rawRows={rawRows}
              sourceName={sourceName}
              pipeline={pipelineOutput}
              clustering={clusteringResult}
              forecast={forecastOutput}
              onNavigate={setActiveTab}
              onInspectCustomer={handleInspectCustomer}
              onUploadCsv={handleUploadCsv}
              onResetDataset={handleResetDataset}
            />
          )}
          {activeTab === 'pipeline' && (
            <PipelineView
              rawRows={rawRows}
              pipeline={pipelineOutput}
              rules={rules}
              onUpdateRules={setRules}
              onResolveException={handleResolveException}
              onBatchResolveExceptions={handleBatchResolveExceptions}
              onUploadCsv={handleUploadCsv}
              onResetDataset={handleResetDataset}
              sourceName={sourceName}
            />
          )}
          {activeTab === 'sales' && (
            <SalesDashboardView
              cleanRows={pipelineOutput.cleanRows}
              onInspectCustomer={handleInspectCustomer}
            />
          )}
          {activeTab === 'customers' && (
            <CustomerExplorerView
              cleanRows={pipelineOutput.cleanRows}
              initialSelectedCustomerId={inspectedCustomerId}
              onOpenPipeline={() => setActiveTab('pipeline')}
              onResetDataset={handleResetDataset}
            />
          )}
          {activeTab === 'segmentation' && (
            <SegmentationView
              clustering={clusteringResult}
              clusterK={clusterK}
              onChangeK={setClusterK}
              scalingMethod={scalingMethod}
              onChangeScaling={setScalingMethod}
              referenceDate={referenceDate}
              onChangeReferenceDate={setReferenceDate}
              seed={clusterSeed}
              onChangeSeed={setClusterSeed}
              onInspectCustomer={handleInspectCustomer}
              onOpenPipeline={() => setActiveTab('pipeline')}
              onResetDataset={handleResetDataset}
            />
          )}
          {activeTab === 'forecasting' && (
            <ForecastingView
              forecast={forecastOutput}
              config={forecastConfig}
              onUpdateConfig={setForecastConfig}
            />
          )}
        </main>
      </div>
    </div>
  );
}

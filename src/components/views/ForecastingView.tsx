import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, TrendingUp } from 'lucide-react';
import { exportForecastToCsv } from '../../engine/forecastingEngine';
import {
  ForecastConfig,
  ForecastModelId,
  ForecastOutput,
  ForecastTarget,
} from '../../types/analytics';
import {
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  formatNumber,
} from '../../utils/formatters';
import { ForecastTimelineChart } from '../charts/SvgCharts';

interface ForecastingViewProps {
  forecast: ForecastOutput;
  config: ForecastConfig;
  onUpdateConfig: (next: ForecastConfig) => void;
}

export const ForecastingView: React.FC<ForecastingViewProps> = ({
  forecast,
  config,
  onUpdateConfig,
}) => {
  const [activeModelId, setActiveModelId] = useState<ForecastModelId>(forecast.bestModelId);

  const selectedModel =
    forecast.evaluations.find((e) => e.modelId === activeModelId) ??
    forecast.evaluations.find((e) => e.modelId === forecast.bestModelId) ??
    forecast.evaluations[0];

  const baselineModel =
    forecast.evaluations.find((e) => e.modelId === 'naive') ?? forecast.evaluations[0];

  const formatTargetValue = (val: number) =>
    config.target === 'revenue' || config.target === 'profit'
      ? formatINR(val, 0)
      : formatNumber(val, 1);

  const formatTargetCompact = (val: number) =>
    config.target === 'revenue' || config.target === 'profit'
      ? formatINRCompact(val)
      : formatNumber(val, 0);

  const handleExportForecastCsv = () => {
    if (!selectedModel) return;
    const csv = exportForecastToCsv(forecast, selectedModel, config);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forecast_${config.target}_${config.scopeCategory.toLowerCase()}_${config.scopeRegion.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (forecast.evaluations.length === 0 || !selectedModel || !baselineModel) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center max-w-2xl mx-auto space-y-3">
        <AlertTriangle className="w-7 h-7 text-amber-600 mx-auto" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Insufficient Chronological Months for Train/Test Evaluation
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          At least 4 distinct calendar months of cleaned records are required under the active scope (
          {config.scopeCategory} / {config.scopeRegion}) to run a zero-leakage split.
        </p>
        {(config.scopeCategory !== 'ALL' || config.scopeRegion !== 'ALL') && (
          <button
            type="button"
            onClick={() =>
              onUpdateConfig({ ...config, scopeCategory: 'ALL', scopeRegion: 'ALL' })
            }
            className="px-4 py-2 text-xs font-medium bg-emerald-800 text-white rounded-lg hover:bg-emerald-900 cursor-pointer"
          >
            Reset Scope to All Categories &amp; Regions
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Forecasting Parameters */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Stage 04 · Zero-Leakage Chronological Backtesting · Train through{' '}
              {formatMonthLabel(forecast.trainEndMonth)} · Holdout{' '}
              {formatMonthLabel(forecast.testStartMonth)}–{formatMonthLabel(forecast.testEndMonth)}
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              Predictive Analytics &amp; Demand Forecasting
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Slice historical trends by Category or Region, evaluate 4 forecasting models on holdout
              months, and export future projections with 95% prediction intervals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 no-print">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                Best RMSE:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {forecast.evaluations
                    .find((e) => e.modelId === forecast.bestModelId)
                    ?.modelName.split('(')[0]
                    .trim()}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={handleExportForecastCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Forecast CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Target Series
            </label>
            <select
              value={config.target}
              onChange={(e) =>
                onUpdateConfig({ ...config, target: e.target.value as ForecastTarget })
              }
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="revenue">Monthly Revenue (INR)</option>
              <option value="profit">Monthly Profit (INR)</option>
              <option value="orders">Monthly Order Volume</option>
              <option value="quantity">Monthly Units Sold</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Category Scope
            </label>
            <select
              value={config.scopeCategory}
              onChange={(e) =>
                onUpdateConfig({ ...config, scopeCategory: e.target.value })
              }
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">All Categories</option>
              {forecast.availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Region Scope
            </label>
            <select
              value={config.scopeRegion}
              onChange={(e) =>
                onUpdateConfig({ ...config, scopeRegion: e.target.value })
              }
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">All Regions</option>
              {forecast.availableRegions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Holdout ({config.testMonths}m) &amp; Horizon ({config.horizonMonths}m)
            </label>
            <div className="flex items-center gap-2 mt-1">
              <select
                value={config.testMonths}
                onChange={(e) =>
                  onUpdateConfig({ ...config, testMonths: Number(e.target.value) })
                }
                className="w-1/2 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {[2, 3, 4, 5].map((m) => (
                  <option key={m} value={m}>
                    Test {m}m
                  </option>
                ))}
              </select>
              <select
                value={config.horizonMonths}
                onChange={(e) =>
                  onUpdateConfig({ ...config, horizonMonths: Number(e.target.value) })
                }
                className="w-1/2 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {[1, 2, 3, 4, 5, 6].map((h) => (
                  <option key={h} value={h}>
                    F+{h}m
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              MA Window &amp; Holt α
            </label>
            <div className="flex items-center gap-2 mt-1">
              <select
                value={config.maWindow}
                onChange={(e) =>
                  onUpdateConfig({ ...config, maWindow: Number(e.target.value) })
                }
                className="w-1/2 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value={2}>MA-2</option>
                <option value={3}>MA-3</option>
                <option value={4}>MA-4</option>
              </select>
              <select
                value={config.holtAlpha}
                onChange={(e) =>
                  onUpdateConfig({ ...config, holtAlpha: Number(e.target.value) })
                }
                className="w-1/2 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {[0.2, 0.3, 0.4, 0.5, 0.6, 0.7].map((a) => (
                  <option key={a} value={a}>
                    α={a.toFixed(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-1.5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.excludePartialMonth}
                onChange={(e) =>
                  onUpdateConfig({ ...config, excludePartialMonth: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
              />
              <span>Exclude partial month</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeSeasonalityInRegression}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    includeSeasonalityInRegression: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
              />
              <span>Harmonic seasonality</span>
            </label>
          </div>
        </div>
      </section>

      {/* Partial Month Data Integrity Banner */}
      {forecast.excludedMonths.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <Info className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <p>
            <strong>Chronological Integrity Guard Active:</strong> Partial month{' '}
            <span className="font-mono">{forecast.excludedMonths.join(', ')}</span> is excluded from
            model training and backtesting so an incomplete month does not create an artificial
            downward trend bias.
          </p>
        </div>
      )}

      {/* Active Model KPI Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Selected Model</div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5 truncate">
            {selectedModel.modelName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {selectedModel.modelId === forecast.bestModelId
              ? 'Best holdout RMSE'
              : selectedModel.beatsBaseline
                ? 'Outperforms Naive baseline'
                : 'Reference / Baseline'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Holdout MAE</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatTargetCompact(selectedModel.mae)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Mean Absolute Error</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Holdout RMSE</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatTargetCompact(selectedModel.rmse)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Root Mean Squared Error
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Holdout MAPE</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {selectedModel.mape.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Mean Abs. Percentage Error
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Forecast Bias</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {selectedModel.bias >= 0 ? '+' : ''}
            {formatTargetCompact(selectedModel.bias)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Mean (Predicted − Actual)
          </div>
        </div>
      </section>

      {/* Main Forecast Timeline Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Historical Actuals, Chronological Holdout Fit &amp; {config.horizonMonths}-Month Projection
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scope: {config.scopeCategory === 'ALL' ? 'All Categories' : config.scopeCategory} ·{' '}
              {config.scopeRegion === 'ALL' ? 'All Regions' : config.scopeRegion}. Shaded band denotes 95% PI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg no-print">
            {forecast.evaluations.map((ev) => (
              <button
                key={ev.modelId}
                type="button"
                onClick={() => setActiveModelId(ev.modelId)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  selectedModel.modelId === ev.modelId
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {ev.modelName.split('(')[0].trim()}
              </button>
            ))}
          </div>
        </div>

        <ForecastTimelineChart
          series={forecast.series}
          target={config.target}
          selectedModel={selectedModel}
          baselineModel={baselineModel}
          testStartMonth={forecast.testStartMonth}
        />
      </section>

      {/* Model Comparison Leaderboard + Future Horizon Table */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Out-of-Sample Model Evaluation Leaderboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Click any model row to inspect its holdout fit and projections on the chart above.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 px-3 text-right">MAE</th>
                  <th className="py-2 px-3 text-right">RMSE</th>
                  <th className="py-2 px-3 text-right">MAPE</th>
                  <th className="py-2 pl-3 text-right">vs Baseline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {forecast.evaluations.map((ev) => {
                  const isActive = ev.modelId === selectedModel.modelId;
                  const isBest = ev.modelId === forecast.bestModelId;
                  return (
                    <tr
                      key={ev.modelId}
                      onClick={() => setActiveModelId(ev.modelId)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {ev.modelName}
                          {isBest && (
                            <span className="ml-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              (Best)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {ev.description}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatTargetCompact(ev.mae)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatTargetCompact(ev.rmse)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {ev.mape.toFixed(1)}%
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {ev.modelId === 'naive' ? (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Benchmark
                          </span>
                        ) : ev.beatsBaseline ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Beats Naive
                          </span>
                        ) : (
                          <span className="text-[11px] text-amber-700 dark:text-amber-400">
                            Below Naive
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Future Horizon Projections + Holdout Residuals */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Future Horizon Projections ({selectedModel.modelName.split('(')[0].trim()})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Refitted on all complete historical months through{' '}
              {formatMonthLabel(forecast.testEndMonth)}.
            </p>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-2">Month</th>
                  <th className="py-2 px-2 text-right">Point Forecast</th>
                  <th className="py-2 pl-2 text-right">95% Prediction Interval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedModel.futureForecasts.map((f) => (
                  <tr key={f.monthKey}>
                    <td className="py-2 pr-2 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {f.label}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatTargetValue(f.predicted)}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatTargetCompact(f.lower95)} – {formatTargetCompact(f.upper95)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-2">
              Holdout Residual Inspection &amp; Limitations
            </h3>
            <div className="space-y-1.5 mb-3">
              {selectedModel.testPredictions.map((tp) => (
                <div
                  key={tp.monthKey}
                  className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300"
                >
                  <span>{formatMonthLabel(tp.monthKey)}</span>
                  <span>
                    Actual {formatTargetCompact(tp.actual)} · Pred{' '}
                    {formatTargetCompact(tp.predicted)} · Err{' '}
                    <span
                      className={
                        tp.residual >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }
                    >
                      {tp.residual >= 0 ? '+' : ''}
                      {formatTargetCompact(tp.residual)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Model boundary: Univariate monthly series captures macro trend and seasonality but
              excludes exogenous promotions or stockouts. Monitor rolling MAPE against Naive for drift.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

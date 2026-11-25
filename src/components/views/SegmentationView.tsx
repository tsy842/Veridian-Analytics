import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  GitBranch,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { ClusteringResult, ScalingMethod } from '../../types/analytics';
import { formatINR, formatINRCompact, formatNumber, formatPercent } from '../../utils/formatters';
import { ElbowSilhouetteChart, RfmScatterChart } from '../charts/SvgCharts';

interface SegmentationViewProps {
  clustering: ClusteringResult;
  clusterK: number;
  onChangeK: (k: number) => void;
  scalingMethod: ScalingMethod;
  onChangeScaling: (method: ScalingMethod) => void;
  referenceDate: string;
  onChangeReferenceDate: (date: string) => void;
  seed: number;
  onChangeSeed: (seed: number) => void;
  onInspectCustomer?: (customerId: string) => void;
  onOpenPipeline?: () => void;
  onResetDataset?: () => void;
}

const AGE_BAND_ORDER = ['18-25', '26-35', '36-45', '46+'];
const AGE_BAND_COLORS: Record<string, string> = {
  '18-25': '#047857',
  '26-35': '#2563eb',
  '36-45': '#d97706',
  '46+': '#64748b',
};

export const SegmentationView: React.FC<SegmentationViewProps> = ({
  clustering,
  clusterK,
  onChangeK,
  scalingMethod,
  onChangeScaling,
  referenceDate,
  onChangeReferenceDate,
  seed,
  onChangeSeed,
  onInspectCustomer,
  onOpenPipeline,
  onResetDataset,
}) => {
  const [axisPair, setAxisPair] = useState<'r_m' | 'f_m' | 'r_f'>('r_m');
  const [selectedClusterId, setSelectedClusterId] = useState<number | 'ALL'>('ALL');
  const [customerSearch, setCustomerSearch] = useState('');
  const [page, setPage] = useState<number>(1);
  const pageSize = 15;

  const xAxis: 'recencyDays' | 'frequency' = axisPair === 'f_m' ? 'frequency' : 'recencyDays';
  const yAxis: 'monetary' | 'frequency' = axisPair === 'r_f' ? 'frequency' : 'monetary';

  const visibleCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return clustering.customers
      .filter((c) => {
        if (selectedClusterId !== 'ALL' && c.clusterId !== selectedClusterId) return false;
        if (
          q &&
          !c.customerId.toLowerCase().includes(q) &&
          !c.customerName.toLowerCase().includes(q) &&
          !c.primaryRegion.toLowerCase().includes(q) &&
          !c.preferredCategory.toLowerCase().includes(q) &&
          !c.ageBand.toLowerCase().includes(q) &&
          !c.segmentLabel.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.monetary - a.monetary);
  }, [clustering.customers, selectedClusterId, customerSearch]);

  const totalPages = Math.max(1, Math.ceil(visibleCustomers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedCustomers = useMemo(
    () => visibleCustomers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleCustomers, safePage]
  );

  const handleExportSegmentsCsv = () => {
    const profileMap = new Map(clustering.profiles.map((p) => [p.clusterId, p]));
    const escape = (v: string | number | undefined) => {
      const s = String(v ?? '');
      return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Customer ID',
      'Customer Name',
      'Segment Label',
      'Age Band',
      'Primary Region',
      'Preferred Category',
      'Preferred Channel',
      'Last Purchase Date',
      'Recency Days',
      'Frequency',
      'Monetary Spend (INR)',
      'Avg Order Value (INR)',
      'Recommended Campaign Action',
    ];
    const lines = [headers.join(',')];
    for (const c of visibleCustomers) {
      const action = profileMap.get(c.clusterId)?.recommendedAction ?? '';
      lines.push(
        [
          c.customerId,
          c.customerName,
          c.segmentLabel,
          c.ageBand,
          c.primaryRegion,
          c.preferredCategory,
          c.preferredChannel,
          c.lastPurchaseDate,
          c.recencyDays,
          c.frequency,
          c.monetary.toFixed(2),
          c.avgOrderValue.toFixed(2),
          action,
        ]
          .map(escape)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `customer_segments_k${clusterK}_${scalingMethod}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!clustering.hasCustomerIds) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center max-w-2xl mx-auto space-y-4">
        <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            No Validated Rows Available for RFM Segmentation
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            The active cleaned dataset currently has 0 validated rows (uploaded rows may be held in
            the Stage 01 review queue). Approve held rows in Data Cleaning ETL or reset to the
            default dataset.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {onOpenPipeline && (
            <button
              type="button"
              onClick={onOpenPipeline}
              className="px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg transition-colors cursor-pointer"
            >
              Inspect Stage 01 Queue
            </button>
          )}
          {onResetDataset && (
            <button
              type="button"
              onClick={onResetDataset}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Reset Default Dataset
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {clustering.isInferredBuyerKey && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <span>
            No explicit <span className="font-mono font-semibold">Customer ID</span> or{' '}
            <span className="font-mono font-semibold">Customer Name</span> column was found in
            this CSV. Buyers are automatically grouped by inferred account keys (
            <span className="font-mono">City · Sales Rep</span> /{' '}
            <span className="font-mono">Order ID</span>).
          </span>
          {onResetDataset && (
            <button
              type="button"
              onClick={onResetDataset}
              className="font-semibold underline text-amber-900 dark:text-amber-200 shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Restore Default Buyers
            </button>
          )}
        </div>
      )}

      {/* Header & Interactive Model Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Stage 03 · Unsupervised K-Means++ Clustering · Reference Date {clustering.referenceDate}
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              Customer RFM &amp; Demographic Segmentation
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Clusters customers on scaled Recency, Frequency &amp; Monetary behavior, overlays Age
              Band and Regional demographics, and links directly to Buyer 360 Purchase Trees.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 no-print">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <SlidersHorizontal className="w-4 h-4 text-slate-500" />
              <span className="font-mono tabular-nums">
                {clustering.iterations} iterations
              </span>
            </div>
            <button
              type="button"
              onClick={handleExportSegmentsCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Segments CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Cluster Count (K)
            </label>
            <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {[2, 3, 4, 5, 6].map((kVal) => (
                <button
                  key={kVal}
                  type="button"
                  onClick={() => {
                    onChangeK(kVal);
                    setSelectedClusterId('ALL');
                    setPage(1);
                  }}
                  className={`py-1.5 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                    clusterK === kVal
                      ? 'bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {kVal}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Feature Scaling Method
            </label>
            <select
              value={scalingMethod}
              onChange={(e) => onChangeScaling(e.target.value as ScalingMethod)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="standard">Standard Z-Score (μ=0, σ=1)</option>
              <option value="minmax">Min-Max Scaling [0, 1]</option>
              <option value="robust">Robust IQR Scaling (Median/IQR)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Recency Reference Date
            </label>
            <input
              type="date"
              value={referenceDate}
              onChange={(e) => onChangeReferenceDate(e.target.value || '2026-07-31')}
              className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Scatter Plot Axes
            </label>
            <select
              value={axisPair}
              onChange={(e) => setAxisPair(e.target.value as 'r_m' | 'f_m' | 'r_f')}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="r_m">Recency (X) vs Monetary (Y)</option>
              <option value="f_m">Frequency (X) vs Monetary (Y)</option>
              <option value="r_f">Recency (X) vs Frequency (Y)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Initialization Seed
            </label>
            <select
              value={seed}
              onChange={(e) => onChangeSeed(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value={42}>Seed 42 (Default)</option>
              <option value={101}>Seed 101</option>
              <option value={2026}>Seed 2026</option>
            </select>
          </div>
        </div>
      </section>

      {/* Diagnostic KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Unique Customers</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatNumber(clustering.customers.length)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Aggregated customer grain
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Clusters (K)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {clustering.profiles.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            K-Means++ centroids
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Silhouette Score</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {clustering.activeSilhouette.toFixed(3)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Range [-1, +1] separation
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Inertia (WCSS)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatNumber(clustering.activeWcss, 1)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Scaled feature space
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Top Segment Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {clustering.profiles[0] ? formatINRCompact(clustering.profiles[0].totalRevenue) : '₹0'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {clustering.profiles[0]?.label ?? '—'}
          </div>
        </div>
      </section>

      {/* Scatter Plot + Elbow & Silhouette Panel */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                RFM Behavioral Cluster Scatter Plot
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any legend cluster below to isolate those buyers in the directory.
              </p>
            </div>
          </div>
          <RfmScatterChart
            customers={clustering.customers}
            profiles={clustering.profiles}
            xAxis={xAxis}
            yAxis={yAxis}
          />
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-5 gap-y-2">
            {clustering.profiles.map((p) => (
              <button
                key={p.clusterId}
                type="button"
                onClick={() => {
                  setSelectedClusterId((prev) => (prev === p.clusterId ? 'ALL' : p.clusterId));
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 text-xs cursor-pointer transition-opacity ${
                  selectedClusterId !== 'ALL' && selectedClusterId !== p.clusterId
                    ? 'opacity-45'
                    : 'opacity-100'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                <span className="font-medium text-slate-800 dark:text-slate-200">{p.label}</span>
                <span className="font-mono text-slate-400">({p.customerCount})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Cluster Selection Diagnostics (Elbow &amp; Silhouette)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Click any K row to re-partition customers live and compare WCSS drop against Silhouette quality.
          </p>
          <ElbowSilhouetteChart
            data={clustering.elbowData}
            selectedK={clusterK}
            onSelectK={(newK) => {
              onChangeK(newK);
              setSelectedClusterId('ALL');
              setPage(1);
            }}
          />
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Demographic Age Band and Region are profiled post-clustering only—never used as K-Means
              input axes—preventing demographic bias from distorting behavioral boundaries.
            </p>
          </div>
        </div>
      </section>

      {/* Cluster Profile & Demographic Composition Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Cluster Centroid Profiles, Demographics &amp; Campaign Playbook
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Combines behavioral RFM centroids (Mean / Median) with Age Band &amp; Regional demographic mix.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
            {AGE_BAND_ORDER.map((band) => (
              <span key={band} className="inline-flex items-center gap-1.5 font-mono">
                <span
                  className="w-2.5 h-2.5 rounded-xs"
                  style={{ backgroundColor: AGE_BAND_COLORS[band] }}
                />
                {band}
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3">Segment</th>
                <th className="py-2.5 px-3 text-right">Customers</th>
                <th className="py-2.5 px-3 text-right">Recency (Mean / Med)</th>
                <th className="py-2.5 px-3 text-right">Freq (Mean / Med)</th>
                <th className="py-2.5 px-3 text-right">Monetary (Mean / Med)</th>
                <th className="py-2.5 px-3 min-w-[150px]">Age Band Mix · Region</th>
                <th className="py-2.5 pl-3">Recommended Action &amp; Test KPI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {clustering.profiles.map((p) => {
                const ageTotal =
                  Object.values(p.ageDistribution).reduce((a, b) => a + b, 0) || 1;
                return (
                  <tr
                    key={p.clusterId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top"
                  >
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span>{p.label}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        Total Rev: {formatINRCompact(p.totalRevenue)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {p.customerCount}{' '}
                      <span className="text-slate-400">({formatPercent(p.sharePct, 1)})</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {p.meanRecency.toFixed(1)}d / {p.medianRecency.toFixed(1)}d
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {p.meanFrequency.toFixed(2)} / {p.medianFrequency.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatINRCompact(p.meanMonetary)} / {formatINRCompact(p.medianMonetary)}
                    </td>
                    <td className="py-3 px-3">
                      <div className="w-full h-2.5 rounded-xs overflow-hidden flex bg-slate-100 dark:bg-slate-800 mb-1.5">
                        {AGE_BAND_ORDER.map((band) => {
                          const cnt = p.ageDistribution[band] ?? 0;
                          const pct = (cnt / ageTotal) * 100;
                          if (pct <= 0) return null;
                          return (
                            <div
                              key={band}
                              style={{
                                width: `${pct}%`,
                                backgroundColor: AGE_BAND_COLORS[band],
                              }}
                              title={`${band}: ${cnt} customers (${pct.toFixed(1)}%)`}
                            />
                          );
                        })}
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-300">
                        {p.topCategory} · {p.topRegion}
                      </div>
                    </td>
                    <td className="py-3 pl-3 max-w-sm">
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                        {p.recommendedAction}
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                        Measure: {p.testMetric}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Customer Roster Explorer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-600 dark:text-slate-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Customer-Level RFM &amp; Demographic Directory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Page {safePage} of {totalPages} ({formatNumber(visibleCustomers.length)} buyers). Click any buyer to view their Purchase Tree.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              value={selectedClusterId}
              onChange={(e) => {
                setSelectedClusterId(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value));
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Clusters</option>
              {clustering.profiles.map((p) => (
                <option key={p.clusterId} value={p.clusterId}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customerSearch}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name (Tarun), ID, age..."
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                aria-label="Previous customers page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                aria-label="Next customers page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Buyer Name &amp; ID</th>
                <th className="py-2 px-3">Assigned Segment</th>
                <th className="py-2 px-3">Age Band · Region</th>
                <th className="py-2 px-3">Pref. Category</th>
                <th className="py-2 px-3 text-right">Last Order</th>
                <th className="py-2 px-3 text-right">Recency</th>
                <th className="py-2 px-3 text-right">Freq</th>
                <th className="py-2 px-3 text-right">Monetary Spend</th>
                {onInspectCustomer && <th className="py-2 pl-3 text-right no-print">Purchase Tree</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedCustomers.map((c) => (
                <tr
                  key={c.customerId}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <td className="py-2 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {c.customerName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {c.customerId}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{c.segmentLabel}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                    {c.ageBand} · {c.primaryRegion}
                  </td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                    {c.preferredCategory}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {c.lastPurchaseDate}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {c.recencyDays}d
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {c.frequency}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {formatINR(c.monetary, 2)}
                  </td>
                  {onInspectCustomer && (
                    <td className="py-2 pl-3 text-right whitespace-nowrap no-print">
                      <button
                        type="button"
                        onClick={() => onInspectCustomer(c.customerId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                      >
                        <GitBranch className="w-3 h-3" />
                        View Tree
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

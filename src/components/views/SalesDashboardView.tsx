import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowDownUp,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FilterX,
  Search,
  TrendingDown,
} from 'lucide-react';
import { exportCleanRowsToCsv } from '../../engine/cleaningPipeline';
import {
  DEFAULT_THRESHOLD_CONFIG,
  runThresholdMonitor,
} from '../../engine/thresholdMonitor';
import {
  CleanTransactionRow,
  DashboardFilters,
  MonthlySeriesPoint,
  ThresholdMonitorConfig,
} from '../../types/analytics';
import {
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  formatNumber,
  formatPercent,
} from '../../utils/formatters';
import {
  DonutShareChart,
  HorizontalBarChart,
  MonthlyTrendChart,
} from '../charts/SvgCharts';

interface SalesDashboardViewProps {
  cleanRows: CleanTransactionRow[];
  onInspectCustomer?: (customerId: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  Electronics: '#047857',
  Furniture: '#2563eb',
  Accessories: '#d97706',
  'Office Supplies': '#7c3aed',
  Lifestyle: '#0891b2',
};

const CHANNEL_COLORS: Record<string, string> = {
  Online: '#047857',
  'Retail Store': '#ea580c',
  Wholesale: '#2563eb',
};

type SortKey = 'orderDate' | 'quantity' | 'revenue' | 'profit';

export const SalesDashboardView: React.FC<SalesDashboardViewProps> = ({
  cleanRows,
  onInspectCustomer,
}) => {
  const [filters, setFilters] = useState<DashboardFilters>({
    region: 'ALL',
    category: 'ALL',
    channel: 'ALL',
    month: 'ALL',
    search: '',
  });
  const [productRankMetric, setProductRankMetric] = useState<'revenue' | 'profit' | 'margin'>(
    'revenue'
  );
  const [sortKey, setSortKey] = useState<SortKey>('orderDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState<number>(1);
  const [thresholdConfig, setThresholdConfig] = useState<ThresholdMonitorConfig>(
    DEFAULT_THRESHOLD_CONFIG
  );
  const [showThresholdsOnChart, setShowThresholdsOnChart] = useState<boolean>(true);
  const pageSize = 15;

  const regions = useMemo(
    () => Array.from(new Set(cleanRows.map((r) => r.region))).sort(),
    [cleanRows]
  );
  const categories = useMemo(
    () => Array.from(new Set(cleanRows.map((r) => r.category))).sort(),
    [cleanRows]
  );
  const channels = useMemo(
    () => Array.from(new Set(cleanRows.map((r) => r.salesChannel))).sort(),
    [cleanRows]
  );
  const months = useMemo(
    () => Array.from(new Set(cleanRows.map((r) => r.monthKey))).sort(),
    [cleanRows]
  );

  // Series used by Threshold Monitor (respects Region/Category/Channel/Search, ignores single-month slicer so baseline across months stays intact!)
  const seriesForMonitor: MonthlySeriesPoint[] = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const scoped = cleanRows.filter((r) => {
      if (filters.region !== 'ALL' && r.region !== filters.region) return false;
      if (filters.category !== 'ALL' && r.category !== filters.category) return false;
      if (filters.channel !== 'ALL' && r.salesChannel !== filters.channel) return false;
      if (
        q &&
        !r.orderId.toLowerCase().includes(q) &&
        !r.product.toLowerCase().includes(q) &&
        !r.city.toLowerCase().includes(q) &&
        !r.salesRep.toLowerCase().includes(q) &&
        !(r.customerName ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const m = new Map<
      string,
      { revenue: number; profit: number; orderIds: Set<string>; quantity: number; isPartial: boolean }
    >();
    for (const r of scoped) {
      const entry = m.get(r.monthKey) ?? {
        revenue: 0,
        profit: 0,
        orderIds: new Set<string>(),
        quantity: 0,
        isPartial: Boolean(r.isPartialMonth),
      };
      entry.revenue += r.revenue;
      entry.profit += r.profit;
      entry.orderIds.add(r.orderId);
      entry.quantity += r.quantity;
      m.set(r.monthKey, entry);
    }
    return Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, val]) => ({
        monthKey,
        label: formatMonthLabel(monthKey),
        revenue: val.revenue,
        profit: val.profit,
        orders: val.orderIds.size,
        quantity: val.quantity,
        isPartial: val.isPartial,
      }));
  }, [cleanRows, filters.region, filters.category, filters.channel, filters.search]);

  const monitorResult = useMemo(
    () => runThresholdMonitor(seriesForMonitor, thresholdConfig),
    [seriesForMonitor, thresholdConfig]
  );

  const filteredRows = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return cleanRows.filter((r) => {
      if (filters.region !== 'ALL' && r.region !== filters.region) return false;
      if (filters.category !== 'ALL' && r.category !== filters.category) return false;
      if (filters.channel !== 'ALL' && r.salesChannel !== filters.channel) return false;
      if (filters.month !== 'ALL' && r.monthKey !== filters.month) return false;
      if (
        q &&
        !r.orderId.toLowerCase().includes(q) &&
        !r.product.toLowerCase().includes(q) &&
        !r.city.toLowerCase().includes(q) &&
        !r.salesRep.toLowerCase().includes(q) &&
        !(r.customerName ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [cleanRows, filters]);

  const sortedRows = useMemo(() => {
    const copy = [...filteredRows];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'orderDate') {
        cmp = a.orderDate.localeCompare(b.orderDate);
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredRows, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => sortedRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedRows, safePage]
  );

  const kpis = useMemo(() => {
    const totalRevenue = filteredRows.reduce((s, r) => s + r.revenue, 0);
    const totalProfit = filteredRows.reduce((s, r) => s + r.profit, 0);
    const totalQuantity = filteredRows.reduce((s, r) => s + r.quantity, 0);
    const distinctOrders = new Set(filteredRows.map((r) => r.orderId)).size;
    const margin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
    const avgOrder = distinctOrders > 0 ? totalRevenue / distinctOrders : 0;
    return { totalRevenue, totalProfit, totalQuantity, distinctOrders, margin, avgOrder };
  }, [filteredRows]);

  const monthlySeries: MonthlySeriesPoint[] = useMemo(() => {
    if (filters.month === 'ALL') return seriesForMonitor;
    return seriesForMonitor.filter((p) => p.monthKey === filters.month);
  }, [seriesForMonitor, filters.month]);

  const productData = useMemo(() => {
    const map = new Map<string, { revenue: number; profit: number }>();
    for (const r of filteredRows) {
      const cur = map.get(r.product) ?? { revenue: 0, profit: 0 };
      cur.revenue += r.revenue;
      cur.profit += r.profit;
      map.set(r.product, cur);
    }
    return Array.from(map.entries())
      .map(([label, v]) => {
        const marginVal = v.revenue > 0 ? (v.profit / v.revenue) * 100 : 0;
        return {
          label,
          value:
            productRankMetric === 'revenue'
              ? v.revenue
              : productRankMetric === 'profit'
                ? v.profit
                : marginVal,
        };
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [filteredRows, productRankMetric]);

  const regionData = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filteredRows) {
      map.set(r.region, (map.get(r.region) ?? 0) + r.revenue);
    }
    return Array.from(map.entries())
      .map(([label, value]) => ({
        label,
        value,
        secondaryValue: kpis.totalRevenue > 0 ? (value / kpis.totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredRows, kpis.totalRevenue]);

  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filteredRows) {
      map.set(r.category, (map.get(r.category) ?? 0) + r.revenue);
    }
    return Array.from(map.entries())
      .map(([label, value]) => ({
        label,
        value,
        color: CATEGORY_COLORS[label] ?? '#475569',
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredRows]);

  const channelData = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filteredRows) {
      map.set(r.salesChannel, (map.get(r.salesChannel) ?? 0) + r.revenue);
    }
    return Array.from(map.entries())
      .map(([label, value]) => ({
        label,
        value,
        color: CHANNEL_COLORS[label] ?? '#475569',
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredRows]);

  const salesRepLeaderboard = useMemo(() => {
    const map = new Map<
      string,
      { revenue: number; profit: number; orders: Set<string>; topRegion: Map<string, number> }
    >();
    for (const r of filteredRows) {
      const rep = r.salesRep || 'Unassigned';
      const entry = map.get(rep) ?? {
        revenue: 0,
        profit: 0,
        orders: new Set<string>(),
        topRegion: new Map<string, number>(),
      };
      entry.revenue += r.revenue;
      entry.profit += r.profit;
      entry.orders.add(r.orderId);
      entry.topRegion.set(r.region, (entry.topRegion.get(r.region) ?? 0) + r.revenue);
      map.set(rep, entry);
    }
    return Array.from(map.entries())
      .map(([rep, v]) => {
        const bestRegion =
          Array.from(v.topRegion.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
        return {
          rep,
          revenue: v.revenue,
          profit: v.profit,
          marginPct: v.revenue > 0 ? (v.profit / v.revenue) * 100 : 0,
          orders: v.orders.size,
          bestRegion,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [filteredRows]);

  const hasActiveFilter =
    filters.region !== 'ALL' ||
    filters.category !== 'ALL' ||
    filters.channel !== 'ALL' ||
    filters.month !== 'ALL' ||
    filters.search.trim() !== '';

  const resetFilters = () => {
    setFilters({ region: 'ALL', category: 'ALL', channel: 'ALL', month: 'ALL', search: '' });
    setPage(1);
  };

  const toggleFilter = (key: 'region' | 'category' | 'channel' | 'month', val: string) => {
    setFilters((prev) => ({
      ...prev,
      [key]: prev[key] === val ? 'ALL' : val,
    }));
    setPage(1);
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  const handleExportFilteredCsv = () => {
    const csv = exportCleanRowsToCsv(sortedRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales_filtered_${sortedRows.length}_rows.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Interactive Slicers Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Stage 02 · Cross-Filtered Descriptive BI · Showing{' '}
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                {formatNumber(filteredRows.length)}
              </span>{' '}
              of {formatNumber(cleanRows.length)} validated records
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              Sales, Revenue &amp; Anomaly Monitoring BI
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FilterX className="w-3.5 h-3.5" />
                Clear Slicers
              </button>
            )}
            <button
              type="button"
              onClick={handleExportFilteredCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Filtered CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Region Slicer
            </label>
            <select
              value={filters.region}
              onChange={(e) => {
                setFilters((f) => ({ ...f, region: e.target.value }));
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">All Regions ({regions.length})</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Category Slicer
            </label>
            <select
              value={filters.category}
              onChange={(e) => {
                setFilters((f) => ({ ...f, category: e.target.value }));
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">All Categories ({categories.length})</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Sales Channel Slicer
            </label>
            <select
              value={filters.channel}
              onChange={(e) => {
                setFilters((f) => ({ ...f, channel: e.target.value }));
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">All Channels ({channels.length})</option>
              {channels.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Calendar Month Slicer
            </label>
            <select
              value={filters.month}
              onChange={(e) => {
                setFilters((f) => ({ ...f, month: e.target.value }));
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">Full Period ({months.length} months)</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)} {m === '2026-07' ? '(Partial)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Search Order / Product / Buyer
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, search: e.target.value }));
                  setPage(1);
                }}
                placeholder="e.g. Laptop, Tarun, Mumbai"
                className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 6 Reconciled KPI Cards */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Revenue</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatINRCompact(kpis.totalRevenue)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {formatINR(kpis.totalRevenue, 2)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Profit</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatINRCompact(kpis.totalProfit)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {formatINR(kpis.totalProfit, 2)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Profit Margin</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatPercent(kpis.margin)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Profit ÷ Revenue</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Distinct Orders</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatNumber(kpis.distinctOrders)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Unique Order IDs</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Revenue / Order</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatINR(kpis.avgOrder, 2)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Per distinct order</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Quantity Sold</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatNumber(kpis.totalQuantity)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {(kpis.distinctOrders > 0 ? kpis.totalQuantity / kpis.distinctOrders : 0).toFixed(2)}{' '}
            units / order
          </div>
        </div>
      </section>

      {/* Threshold Monitoring & Anomaly Detection Console */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                KPI Threshold Monitor &amp; Anomaly Detection
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Flags statistical revenue spikes, anomalous dips, order shocks, and margin breaches against a{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                {formatINRCompact(monitorResult.baselineMeanRev)}
              </span>{' '}
              monthly baseline.
            </p>
          </div>

          {/* Threshold Controls */}
          <div className="flex flex-wrap items-center gap-3 text-xs no-print">
            <div>
              <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                Z-Score Sensitivity
              </label>
              <select
                value={thresholdConfig.zThreshold}
                onChange={(e) =>
                  setThresholdConfig((c) => ({ ...c, zThreshold: Number(e.target.value) }))
                }
                className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value={1.25}>±1.25σ (High)</option>
                <option value={1.5}>±1.50σ (Standard)</option>
                <option value={2.0}>±2.00σ (Strict)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                Min Revenue Floor
              </label>
              <select
                value={thresholdConfig.minMonthlyRevenue}
                onChange={(e) =>
                  setThresholdConfig((c) => ({
                    ...c,
                    minMonthlyRevenue: Number(e.target.value),
                  }))
                }
                className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value={0}>Stat Lower Only</option>
                <option value={1000000}>₹10.0L / mo</option>
                <option value={1200000}>₹12.0L / mo</option>
                <option value={1500000}>₹15.0L / mo</option>
                <option value={1800000}>₹18.0L / mo</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                Min Margin Floor
              </label>
              <select
                value={thresholdConfig.minMarginPct}
                onChange={(e) =>
                  setThresholdConfig((c) => ({ ...c, minMarginPct: Number(e.target.value) }))
                }
                className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value={0}>Off</option>
                <option value={23.5}>23.5%</option>
                <option value={24.5}>24.5%</option>
                <option value={25.0}>25.0%</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-1.5 pt-4 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showThresholdsOnChart}
                onChange={(e) => setShowThresholdsOnChart(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700"
              />
              <span>Show Bands on Chart</span>
            </label>
          </div>
        </div>

        {monitorResult.alerts.length === 0 ? (
          <div className="py-5 px-4 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              All months in the active scope operate within configured KPI bounds (
              {formatINRCompact(monitorResult.lowerRevThreshold)} –{' '}
              {formatINRCompact(monitorResult.upperRevThreshold)}, margin ≥{' '}
              {formatPercent(thresholdConfig.minMarginPct)}).
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Flagged Month</th>
                  <th className="py-2 px-3">KPI &amp; Signal</th>
                  <th className="py-2 px-3 text-right">Observed</th>
                  <th className="py-2 px-3 text-right">Baseline / Floor</th>
                  <th className="py-2 px-3 text-right">Deviation</th>
                  <th className="py-2 px-3">Diagnostic Summary</th>
                  <th className="py-2 pl-3 text-right no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monitorResult.alerts.map((al) => {
                  const isSelectedMonth = filters.month === al.monthKey;
                  return (
                    <tr
                      key={al.id}
                      className={`transition-colors ${
                        isSelectedMonth
                          ? 'bg-amber-50/60 dark:bg-amber-950/25'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {al.label}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {al.direction === 'spike' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            {al.metric} Spike
                          </span>
                        ) : al.direction === 'dip' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
                            <ArrowDownRight className="w-3.5 h-3.5" />
                            {al.metric} Dip
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                            <TrendingDown className="w-3.5 h-3.5" />
                            Margin Breach
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {al.metric === 'Revenue'
                          ? formatINRCompact(al.observedValue)
                          : al.metric === 'Profit Margin'
                            ? formatPercent(al.observedValue)
                            : formatNumber(al.observedValue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {al.metric === 'Revenue'
                          ? formatINRCompact(al.baselineValue)
                          : al.metric === 'Profit Margin'
                            ? formatPercent(al.baselineValue)
                            : formatNumber(al.baselineValue, 0)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          al.direction === 'spike'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {al.deviationPct >= 0 ? '+' : ''}
                        {al.deviationPct.toFixed(1)}%
                        {al.zScore !== 0 ? ` (${al.zScore >= 0 ? '+' : ''}${al.zScore.toFixed(1)}σ)` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-md">
                        {al.message}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap no-print">
                        <button
                          type="button"
                          onClick={() => toggleFilter('month', al.monthKey)}
                          className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          {isSelectedMonth ? 'Clear Month' : 'Inspect Month'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Main Chart Row: Monthly Trend + Top Products */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Revenue &amp; Profit Trend with Anomaly Corridor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any month point to filter the dashboard. Halos mark statistical spikes and dips.
              </p>
            </div>
          </div>
          <MonthlyTrendChart
            series={monthlySeries}
            selectedMonth={filters.month}
            onSelectMonth={(m) => toggleFilter('month', m)}
            thresholdBounds={
              showThresholdsOnChart
                ? {
                    mean: monitorResult.baselineMeanRev,
                    upper: monitorResult.upperRevThreshold,
                    lower: monitorResult.lowerRevThreshold,
                    statusMap: monitorResult.monthStatusMap,
                  }
                : undefined
            }
          />
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Top 8 Products by{' '}
                {productRankMetric === 'revenue'
                  ? 'Revenue'
                  : productRankMetric === 'profit'
                    ? 'Profit'
                    : 'Margin %'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare top-line volume vs profit and margin efficiency.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setProductRankMetric('revenue')}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  productRankMetric === 'revenue'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Revenue
              </button>
              <button
                type="button"
                onClick={() => setProductRankMetric('profit')}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  productRankMetric === 'profit'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Profit
              </button>
              <button
                type="button"
                onClick={() => setProductRankMetric('margin')}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  productRankMetric === 'margin'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Margin %
              </button>
            </div>
          </div>
          <HorizontalBarChart
            data={productData}
            valueFormatter={(v) =>
              productRankMetric === 'margin' ? `${v.toFixed(1)}%` : formatINR(v, 0)
            }
            barColor={
              productRankMetric === 'revenue'
                ? '#047857'
                : productRankMetric === 'profit'
                  ? '#2563eb'
                  : '#7c3aed'
            }
          />
        </div>
      </section>

      {/* Secondary Row: Category Share, Region Breakdown, Channel Share */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Revenue by Category
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Click a category segment to cross-filter.
          </p>
          <DonutShareChart
            data={categoryData}
            centerLabel="Categories"
            centerValue={formatINRCompact(kpis.totalRevenue)}
            activeLabel={filters.category}
            onSelect={(cat) => toggleFilter('category', cat)}
          />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Revenue by Region
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Click a region bar to isolate regional metrics.
          </p>
          <HorizontalBarChart
            data={regionData}
            valueFormatter={(v) => formatINRCompact(v)}
            activeLabel={filters.region}
            onSelect={(reg) => toggleFilter('region', reg)}
            barColor="#0f766e"
          />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Sales Channel Mix
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Click a channel to slice KPIs and trends.
          </p>
          <DonutShareChart
            data={channelData}
            centerLabel="Channels"
            centerValue={formatNumber(kpis.distinctOrders) + ' ord'}
            activeLabel={filters.channel}
            onSelect={(ch) => toggleFilter('channel', ch)}
          />
        </div>
      </section>

      {/* Sales Rep Performance Leaderboard */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Sales Representative Performance Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any representative to filter the transaction explorer below by rep.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Representative</th>
                <th className="py-2 px-3">Strongest Region</th>
                <th className="py-2 px-3 text-right">Orders</th>
                <th className="py-2 px-3 text-right">Revenue</th>
                <th className="py-2 px-3 text-right">Profit</th>
                <th className="py-2 pl-3 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {salesRepLeaderboard.map((rep) => {
                const isSelected = filters.search.toLowerCase() === rep.rep.toLowerCase();
                return (
                  <tr
                    key={rep.rep}
                    onClick={() => {
                      setFilters((f) => ({
                        ...f,
                        search: isSelected ? '' : rep.rep,
                      }));
                      setPage(1);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                      {rep.rep}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                      {rep.bestRegion}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(rep.orders)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatINR(rep.revenue, 0)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      {formatINR(rep.profit, 0)}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatPercent(rep.marginPct)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sortable & Paginated Transaction Explorer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Validated Transaction Explorer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click Date, Qty, Revenue, or Profit to sort. Click any Buyer Name to open their Purchase Tree.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            <span>
              Page {safePage} of {totalPages} ({formatNumber(sortedRows.length)} rows)
            </span>
            <div className="inline-flex items-center gap-1 no-print">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {sortedRows.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No transactions match this filter combination.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 text-xs font-medium bg-emerald-800 text-white rounded-lg hover:bg-emerald-900 cursor-pointer"
            >
              Restore Full Dataset
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Order ID</th>
                  <th className="py-2 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort('orderDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Date · Time <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2 px-3">Buyer</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Region / City</th>
                  <th className="py-2 px-3">Channel</th>
                  <th className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('quantity')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Qty <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('revenue')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Revenue <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('profit')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Profit <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRows.map((r) => (
                  <tr
                    key={`${r.orderId}-${r.rowIndex}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-2 pr-3 font-mono text-slate-900 dark:text-slate-100">
                      {r.orderId}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {r.orderDate} {r.orderTime}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {r.customerId && onInspectCustomer ? (
                        <button
                          type="button"
                          onClick={() => onInspectCustomer(r.customerId!)}
                          className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {r.customerName || r.customerId}
                        </button>
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300">
                          {r.customerName || r.customerId || '—'}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                      {r.product}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                      {r.region} · {r.city}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                      {r.salesChannel}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {r.quantity}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatINR(r.revenue, 2)}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      {formatINR(r.profit, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

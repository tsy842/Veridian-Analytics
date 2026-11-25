import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Download,
  GitBranch,
  Package,
  Search,
  UserCheck,
} from 'lucide-react';
import { CleanTransactionRow } from '../../types/analytics';
import {
  formatINR,
  formatINRCompact,
  formatMonthLabel,
  formatNumber,
  formatPercent,
} from '../../utils/formatters';
import {
  BuyerPurchaseTreeChart,
  BuyerTreeCategoryNode,
} from '../charts/SvgCharts';

interface CustomerExplorerViewProps {
  cleanRows: CleanTransactionRow[];
  initialSelectedCustomerId?: string | null;
  onOpenPipeline?: () => void;
  onResetDataset?: () => void;
}

const TREE_CAT_COLORS: Record<string, string> = {
  Electronics: '#047857',
  Furniture: '#2563eb',
  Accessories: '#d97706',
  'Office Supplies': '#7c3aed',
  Lifestyle: '#0891b2',
};

function getTimeSlot(timeStr: string): { key: string; label: string; range: string } {
  const hour = Number((timeStr || '12:00').split(':')[0]);
  if (hour >= 6 && hour < 12) return { key: 'morning', label: 'Morning', range: '06:00–11:59' };
  if (hour >= 12 && hour < 17) return { key: 'afternoon', label: 'Afternoon', range: '12:00–16:59' };
  if (hour >= 17 && hour < 21) return { key: 'evening', label: 'Evening', range: '17:00–20:59' };
  return { key: 'night', label: 'Night', range: '21:00–05:59' };
}

function resolveBuyerIdentity(r: CleanTransactionRow): { id: string; name: string } {
  if (r.customerId || r.customerName) {
    const id =
      r.customerId ||
      `CUST-${r.customerName!.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}`;
    const name = r.customerName || r.customerId || id;
    return { id, name };
  }
  if (r.city && r.salesRep && (r.city !== 'Mumbai' || r.salesRep !== 'Unassigned')) {
    return {
      id: `ACCT-${r.city.toUpperCase().slice(0, 4)}-${r.salesRep.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8)}`,
      name: `${r.city} · ${r.salesRep}`,
    };
  }
  return {
    id: `BUYER-${r.orderId}`,
    name: `Account ${r.orderId}`,
  };
}

export const CustomerExplorerView: React.FC<CustomerExplorerViewProps> = ({
  cleanRows,
  initialSelectedCustomerId,
  onOpenPipeline,
  onResetDataset,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<'ALL' | string>('ALL');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    initialSelectedCustomerId ?? null
  );
  const [selectedProductFilter, setSelectedProductFilter] = useState<string | null>(null);

  useEffect(() => {
    if (initialSelectedCustomerId) {
      setSelectedCustomerId(initialSelectedCustomerId);
      setSelectedProductFilter(null);
    }
  }, [initialSelectedCustomerId]);

  const availableYears = useMemo(
    () => Array.from(new Set(cleanRows.map((r) => r.orderDate.slice(0, 4)))).sort(),
    [cleanRows]
  );

  const scopedRows = useMemo(
    () =>
      yearFilter === 'ALL'
        ? cleanRows
        : cleanRows.filter((r) => r.orderDate.startsWith(yearFilter)),
    [cleanRows, yearFilter]
  );

  const buyersList = useMemo(() => {
    const map = new Map<
      string,
      {
        customerId: string;
        customerName: string;
        totalSpend: number;
        totalProfit: number;
        orders: Set<string>;
        totalUnits: number;
        primaryRegion: string;
        ageBand: string;
        prodSpend: Map<string, number>;
      }
    >();

    for (const r of scopedRows) {
      const { id: cid, name: cname } = resolveBuyerIdentity(r);
      const entry = map.get(cid) ?? {
        customerId: cid,
        customerName: cname,
        totalSpend: 0,
        totalProfit: 0,
        orders: new Set<string>(),
        totalUnits: 0,
        primaryRegion: r.region,
        ageBand: r.ageBand || '—',
        prodSpend: new Map<string, number>(),
      };
      entry.totalSpend += r.revenue;
      entry.totalProfit += r.profit;
      entry.orders.add(r.orderId);
      entry.totalUnits += r.quantity;
      entry.prodSpend.set(r.product, (entry.prodSpend.get(r.product) ?? 0) + r.revenue);
      map.set(cid, entry);
    }

    return Array.from(map.values())
      .map((b) => {
        const topProd =
          Array.from(b.prodSpend.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
        return {
          customerId: b.customerId,
          customerName: b.customerName,
          totalSpend: b.totalSpend,
          totalProfit: b.totalProfit,
          orderCount: b.orders.size,
          totalUnits: b.totalUnits,
          primaryRegion: b.primaryRegion,
          ageBand: b.ageBand,
          topProduct: topProd,
        };
      })
      .sort((a, b) => b.totalSpend - a.totalSpend);
  }, [scopedRows]);

  const filteredBuyers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return buyersList;
    return buyersList.filter(
      (b) =>
        b.customerName.toLowerCase().includes(q) ||
        b.customerId.toLowerCase().includes(q) ||
        b.primaryRegion.toLowerCase().includes(q) ||
        b.topProduct.toLowerCase().includes(q)
    );
  }, [buyersList, searchQuery]);

  const activeBuyer = useMemo(() => {
    if (buyersList.length === 0) return null;
    if (selectedCustomerId) {
      const found = buyersList.find((b) => b.customerId === selectedCustomerId);
      if (found) return found;
    }
    // Prefer CUST-001 (Tarun Yadav) if available on initial load, else top spender
    return buyersList.find((b) => b.customerId === 'CUST-001') ?? filteredBuyers[0] ?? buyersList[0];
  }, [buyersList, filteredBuyers, selectedCustomerId]);

  const buyerTransactions = useMemo(() => {
    if (!activeBuyer) return [];
    return scopedRows
      .filter((r) => resolveBuyerIdentity(r).id === activeBuyer.customerId)
      .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.orderTime.localeCompare(a.orderTime));
  }, [scopedRows, activeBuyer]);

  const buyerAnalytics = useMemo(() => {
    if (!activeBuyer || buyerTransactions.length === 0) {
      return {
        categories: [] as BuyerTreeCategoryNode[],
        topProductBySpend: null as { product: string; spend: number; qty: number } | null,
        topProductByQty: null as { product: string; spend: number; qty: number } | null,
        monthlyBreakdown: [] as { monthKey: string; label: string; spend: number; orders: number }[],
        peakMonth: null as { monthKey: string; label: string; spend: number; orders: number } | null,
        timeSlots: [] as { key: string; label: string; range: string; orders: number; spend: number; pct: number }[],
        peakTimeSlot: null as { label: string; range: string; orders: number } | null,
      };
    }

    const totalSpend = buyerTransactions.reduce((s, r) => s + r.revenue, 0);

    // Product rollup
    const prodMap = new Map<
      string,
      { product: string; category: string; spend: number; qty: number; orders: Set<string>; lastMonth: string }
    >();
    for (const r of buyerTransactions) {
      const entry = prodMap.get(r.product) ?? {
        product: r.product,
        category: r.category,
        spend: 0,
        qty: 0,
        orders: new Set<string>(),
        lastMonth: r.monthKey,
      };
      entry.spend += r.revenue;
      entry.qty += r.quantity;
      entry.orders.add(r.orderId);
      if (r.monthKey > entry.lastMonth) entry.lastMonth = r.monthKey;
      prodMap.set(r.product, entry);
    }

    const allProds = Array.from(prodMap.values());
    const topBySpend = [...allProds].sort((a, b) => b.spend - a.spend)[0];
    const topByQty = [...allProds].sort((a, b) => b.qty - a.qty)[0];

    // Tree Categories -> Products
    const catMap = new Map<
      string,
      { revenue: number; quantity: number; products: typeof allProds }
    >();
    for (const p of allProds) {
      const c = catMap.get(p.category) ?? { revenue: 0, quantity: 0, products: [] };
      c.revenue += p.spend;
      c.quantity += p.qty;
      c.products.push(p);
      catMap.set(p.category, c);
    }

    const categories: BuyerTreeCategoryNode[] = Array.from(catMap.entries())
      .map(([category, val]) => ({
        category,
        revenue: val.revenue,
        quantity: val.quantity,
        sharePct: totalSpend > 0 ? (val.revenue / totalSpend) * 100 : 0,
        color: TREE_CAT_COLORS[category] ?? '#475569',
        products: val.products
          .sort((a, b) => b.spend - a.spend)
          .map((p) => ({
            product: p.product,
            revenue: p.spend,
            quantity: p.qty,
            orders: p.orders.size,
            sharePct: totalSpend > 0 ? (p.spend / totalSpend) * 100 : 0,
            lastMonth: formatMonthLabel(p.lastMonth),
            isTopProduct: topBySpend ? p.product === topBySpend.product : false,
          })),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // Monthly Breakdown
    const monthMap = new Map<string, { spend: number; orders: Set<string> }>();
    for (const r of buyerTransactions) {
      const m = monthMap.get(r.monthKey) ?? { spend: 0, orders: new Set<string>() };
      m.spend += r.revenue;
      m.orders.add(r.orderId);
      monthMap.set(r.monthKey, m);
    }
    const monthlyBreakdown = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, v]) => ({
        monthKey,
        label: formatMonthLabel(monthKey),
        spend: v.spend,
        orders: v.orders.size,
      }));
    const peakMonth = [...monthlyBreakdown].sort((a, b) => b.spend - a.spend)[0] ?? null;

    // Time of Day Breakdown
    const slotDefs = [
      { key: 'morning', label: 'Morning', range: '06:00–11:59' },
      { key: 'afternoon', label: 'Afternoon', range: '12:00–16:59' },
      { key: 'evening', label: 'Evening', range: '17:00–20:59' },
      { key: 'night', label: 'Night', range: '21:00–05:59' },
    ];
    const slotCounts = new Map<string, { orders: number; spend: number }>();
    for (const r of buyerTransactions) {
      const s = getTimeSlot(r.orderTime);
      const cur = slotCounts.get(s.key) ?? { orders: 0, spend: 0 };
      cur.orders += 1;
      cur.spend += r.revenue;
      slotCounts.set(s.key, cur);
    }
    const totalTx = buyerTransactions.length;
    const timeSlots = slotDefs.map((sd) => {
      const c = slotCounts.get(sd.key) ?? { orders: 0, spend: 0 };
      return {
        ...sd,
        orders: c.orders,
        spend: c.spend,
        pct: totalTx > 0 ? (c.orders / totalTx) * 100 : 0,
      };
    });
    const peakTimeSlot = [...timeSlots].sort((a, b) => b.orders - a.orders)[0] ?? null;

    return {
      categories,
      topProductBySpend: topBySpend
        ? { product: topBySpend.product, spend: topBySpend.spend, qty: topBySpend.qty }
        : null,
      topProductByQty: topByQty
        ? { product: topByQty.product, spend: topByQty.spend, qty: topByQty.qty }
        : null,
      monthlyBreakdown,
      peakMonth,
      timeSlots,
      peakTimeSlot,
    };
  }, [activeBuyer, buyerTransactions]);

  const displayedTransactions = useMemo(() => {
    if (!selectedProductFilter) return buyerTransactions;
    return buyerTransactions.filter((r) => r.product === selectedProductFilter);
  }, [buyerTransactions, selectedProductFilter]);

  const handleExportBuyerStatement = () => {
    if (!activeBuyer) return;
    const escape = (v: string | number | undefined) => {
      const s = String(v ?? '');
      return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Customer ID',
      'Customer Name',
      'Order ID',
      'Order Date',
      'Order Time',
      'Month',
      'Product',
      'Category',
      'Channel',
      'Quantity',
      'Revenue (INR)',
      'Profit (INR)',
    ];
    const lines = [headers.join(',')];
    for (const r of buyerTransactions) {
      lines.push(
        [
          activeBuyer.customerId,
          activeBuyer.customerName,
          r.orderId,
          r.orderDate,
          r.orderTime,
          r.monthKey,
          r.product,
          r.category,
          r.salesChannel,
          r.quantity,
          r.revenue.toFixed(2),
          r.profit.toFixed(2),
        ]
          .map(escape)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buyer_statement_${activeBuyer.customerId.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (buyersList.length === 0 || !activeBuyer) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center max-w-2xl mx-auto space-y-4">
        <UserCheck className="w-8 h-8 text-amber-600 mx-auto" />
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No Validated Buyer Records Available
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            There are currently no clean rows in the active dataset. Review held anomalies in Stage
            01 or reset to the default dataset to explore Buyer 360 Purchase Trees.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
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

  const maxMonthSpend = Math.max(
    ...buyerAnalytics.monthlyBreakdown.map((m) => m.spend),
    1
  );

  return (
    <div className="space-y-6">
      {/* Search & Period Filter Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Individual Buyer Intelligence · {formatNumber(buyersList.length)} Verified Profiles
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              Buyer 360 &amp; Purchase Hierarchy Trees
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Inspect any individual customer&apos;s total spend, most purchased products, category-to-SKU
              purchase tree, and exact month and time-of-day buying behavior.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportBuyerStatement}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg transition-colors cursor-pointer self-start whitespace-nowrap no-print"
          >
            <Download className="w-3.5 h-3.5" />
            Export Buyer Statement
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search person by name (e.g. Tarun), CUST-ID, or region..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="md:col-span-5">
            <select
              value={activeBuyer.customerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                setSelectedProductFilter(null);
              }}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {filteredBuyers.map((b) => (
                <option key={b.customerId} value={b.customerId}>
                  {b.customerName} ({b.customerId}) — {formatINR(b.totalSpend, 0)} · {b.orderCount} orders
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setSelectedProductFilter(null);
              }}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="ALL">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Year {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Buyer Executive Dossier Strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Customer Identity</div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1 truncate">
            {activeBuyer.customerName}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            {activeBuyer.customerId} · Age {activeBuyer.ageBand}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Spend</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatINR(activeBuyer.totalSpend, 0)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            Profit: {formatINRCompact(activeBuyer.totalProfit)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Most Purchased (Spend)</div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5 truncate">
            {buyerAnalytics.topProductBySpend?.product ?? '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {buyerAnalytics.topProductBySpend
              ? `${formatINR(buyerAnalytics.topProductBySpend.spend, 0)} · ${buyerAnalytics.topProductBySpend.qty} units`
              : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Orders &amp; Volume</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {activeBuyer.orderCount} orders
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {activeBuyer.totalUnits} total units · {activeBuyer.primaryRegion}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Peak Month of Sales</div>
          <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1.5">
            {buyerAnalytics.peakMonth?.label ?? '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {buyerAnalytics.peakMonth ? formatINR(buyerAnalytics.peakMonth.spend, 0) : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Peak Purchase Time</div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1.5">
            {buyerAnalytics.peakTimeSlot?.label ?? '—'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            {buyerAnalytics.peakTimeSlot?.range ?? '—'}
          </div>
        </div>
      </section>

      {/* Interactive SVG Purchase Hierarchy Tree */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Purchase Hierarchy Tree: {activeBuyer.customerName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Traces Buyer → Category Share → Individual Products (★ marks #1 product). Click any product leaf to filter orders below.
              </p>
            </div>
          </div>
          {selectedProductFilter && (
            <button
              type="button"
              onClick={() => setSelectedProductFilter(null)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer self-start"
            >
              Show All Products ({buyerTransactions.length})
            </button>
          )}
        </div>

        <BuyerPurchaseTreeChart
          customerName={activeBuyer.customerName}
          customerId={activeBuyer.customerId}
          totalSpend={activeBuyer.totalSpend}
          totalOrders={activeBuyer.orderCount}
          categories={buyerAnalytics.categories}
          selectedProduct={selectedProductFilter}
          onSelectProduct={setSelectedProductFilter}
        />
      </section>

      {/* Month & Time-of-Day Sales Timing */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <Package className="w-4 h-4 text-slate-500" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Purchase Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Exact calendar months when {activeBuyer.customerName} placed orders and total spend per month.
              </p>
            </div>
          </div>
          <div className="space-y-2.5">
            {buyerAnalytics.monthlyBreakdown.map((m) => (
              <div key={m.monthKey} className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                    {m.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatINR(m.spend, 0)}{' '}
                    <span className="text-slate-400 dark:text-slate-500">
                      ({m.orders} {m.orders === 1 ? 'order' : 'orders'})
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 dark:bg-emerald-500 rounded-sm"
                    style={{ width: `${Math.max(4, (m.spend / maxMonthSpend) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-slate-500" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Time-of-Day Shopping Pattern
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Distribution of order timestamps across dayparts.
              </p>
            </div>
          </div>

          <div className="space-y-3.5">
            {buyerAnalytics.timeSlots.map((slot) => (
              <div key={slot.key} className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {slot.label}{' '}
                    <span className="font-mono text-slate-400 dark:text-slate-500 text-[11px]">
                      ({slot.range})
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {slot.orders} orders · {formatPercent(slot.pct, 0)}
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 rounded-sm"
                    style={{ width: `${Math.max(slot.orders > 0 ? 5 : 0, slot.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Complete Order Ledger for this Buyer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Chronological Purchase History — {activeBuyer.customerName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedProductFilter
                ? `Filtered to ${selectedProductFilter} (${displayedTransactions.length} orders)`
                : `All ${displayedTransactions.length} validated orders placed with exact dates and times.`}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Order ID</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Time</th>
                <th className="py-2 px-3">Product</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3">Channel · City</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 pl-3 text-right">Spend (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {displayedTransactions.map((r) => (
                <tr key={`${r.orderId}-${r.rowIndex}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2 pr-3 font-mono text-slate-900 dark:text-slate-100">{r.orderId}</td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {r.orderDate}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {r.orderTime}
                  </td>
                  <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">{r.product}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{r.category}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                    {r.salesChannel} · {r.city}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {r.quantity}
                  </td>
                  <td className="py-2 pl-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                    {formatINR(r.revenue, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

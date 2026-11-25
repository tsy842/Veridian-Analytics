import {
  CleanTransactionRow,
  KpiAnomalyAlert,
  MonthlySeriesPoint,
  ThresholdMonitorConfig,
} from '../types/analytics';
import { formatINRCompact, formatMonthLabel, formatPercent } from '../utils/formatters';

export const DEFAULT_THRESHOLD_CONFIG: ThresholdMonitorConfig = {
  zThreshold: 1.5,
  minMonthlyRevenue: 1200000,
  minMarginPct: 24.5,
  excludePartialFromBaseline: true,
};

export interface ThresholdMonitorResult {
  baselineMeanRev: number;
  baselineStdRev: number;
  upperRevThreshold: number;
  lowerRevThreshold: number;
  baselineMeanOrders: number;
  baselineMarginPct: number;
  alerts: KpiAnomalyAlert[];
  monthStatusMap: Record<string, 'spike' | 'dip' | 'margin_breach' | 'normal'>;
}

export function buildMonthlySeriesForMonitor(rows: CleanTransactionRow[]): MonthlySeriesPoint[] {
  const monthMap = new Map<
    string,
    { revenue: number; profit: number; ordersSet: Set<string>; quantity: number; maxDay: number }
  >();
  for (const r of rows) {
    const cur = monthMap.get(r.monthKey) ?? {
      revenue: 0,
      profit: 0,
      ordersSet: new Set<string>(),
      quantity: 0,
      maxDay: 0,
    };
    cur.revenue += r.revenue;
    cur.profit += r.profit;
    cur.ordersSet.add(r.orderId);
    cur.quantity += r.quantity;
    const day = Number(r.orderDate.slice(8, 10)) || 0;
    if (day > cur.maxDay) cur.maxDay = day;
    monthMap.set(r.monthKey, cur);
  }
  const sortedKeys = Array.from(monthMap.keys()).sort();
  return sortedKeys.map((mk, idx) => {
    const val = monthMap.get(mk)!;
    const isLast = idx === sortedKeys.length - 1;
    const isPartial = isLast && val.maxDay > 0 && val.maxDay < 25;
    return {
      monthKey: mk,
      label: formatMonthLabel(mk),
      revenue: val.revenue,
      profit: val.profit,
      orders: val.ordersSet.size,
      quantity: val.quantity,
      isPartial,
    };
  });
}

export function runThresholdMonitor(
  series: MonthlySeriesPoint[],
  config: ThresholdMonitorConfig
): ThresholdMonitorResult {
  if (series.length === 0) {
    return {
      baselineMeanRev: 0,
      baselineStdRev: 0,
      upperRevThreshold: 0,
      lowerRevThreshold: 0,
      baselineMeanOrders: 0,
      baselineMarginPct: 0,
      alerts: [],
      monthStatusMap: {},
    };
  }

  const baselineSeries = config.excludePartialFromBaseline
    ? series.filter((s) => !s.isPartial)
    : series;
  const sample = baselineSeries.length >= 2 ? baselineSeries : series;

  const revs = sample.map((s) => s.revenue);
  const ords = sample.map((s) => s.orders);

  const meanRev = revs.reduce((a, b) => a + b, 0) / revs.length;
  const varRev = revs.reduce((a, b) => a + (b - meanRev) ** 2, 0) / revs.length;
  const stdRev = Math.sqrt(varRev);

  const meanOrd = ords.reduce((a, b) => a + b, 0) / ords.length;
  const varOrd = ords.reduce((a, b) => a + (b - meanOrd) ** 2, 0) / ords.length;
  const stdOrd = Math.sqrt(varOrd);

  const totalRev = sample.reduce((a, b) => a + b.revenue, 0);
  const totalProf = sample.reduce((a, b) => a + b.profit, 0);
  const baselineMarginPct = totalRev > 0 ? (totalProf / totalRev) * 100 : 0;

  const upperRevThreshold = meanRev + config.zThreshold * stdRev;
  const statLower = Math.max(0, meanRev - config.zThreshold * stdRev);
  const lowerRevThreshold =
    config.minMonthlyRevenue > 0
      ? Math.max(statLower, Math.min(config.minMonthlyRevenue, meanRev * 0.85))
      : statLower;

  const alerts: KpiAnomalyAlert[] = [];
  const monthStatusMap: Record<string, 'spike' | 'dip' | 'margin_breach' | 'normal'> = {};

  for (const pt of series) {
    monthStatusMap[pt.monthKey] = 'normal';

    const revZ = stdRev > 1 ? (pt.revenue - meanRev) / stdRev : 0;
    const revDevPct = meanRev > 0 ? ((pt.revenue - meanRev) / meanRev) * 100 : 0;
    const marginPct = pt.revenue > 0 ? (pt.profit / pt.revenue) * 100 : 0;

    // 1. Revenue Spike Check
    if (pt.revenue > upperRevThreshold && revZ >= config.zThreshold) {
      monthStatusMap[pt.monthKey] = 'spike';
      alerts.push({
        id: `ANOM-REV-SPIKE-${pt.monthKey}`,
        monthKey: pt.monthKey,
        label: pt.label,
        metric: 'Revenue',
        direction: 'spike',
        severity: 'opportunity',
        observedValue: pt.revenue,
        baselineValue: meanRev,
        deviationPct: revDevPct,
        zScore: revZ,
        isPartialMonth: pt.isPartial,
        message: `${pt.label} revenue surged to ${formatINRCompact(pt.revenue)} (+${revDevPct.toFixed(
          1
        )}% / +${revZ.toFixed(2)}σ above baseline ${formatINRCompact(meanRev)}).`,
      });
    }
    // 2. Revenue Dip Check
    else if (
      (revZ <= -config.zThreshold || (config.minMonthlyRevenue > 0 && pt.revenue < lowerRevThreshold)) &&
      !pt.isPartial
    ) {
      monthStatusMap[pt.monthKey] = 'dip';
      alerts.push({
        id: `ANOM-REV-DIP-${pt.monthKey}`,
        monthKey: pt.monthKey,
        label: pt.label,
        metric: 'Revenue',
        direction: 'dip',
        severity: revZ <= -2.0 || pt.revenue < meanRev * 0.6 ? 'critical' : 'warning',
        observedValue: pt.revenue,
        baselineValue: meanRev,
        deviationPct: revDevPct,
        zScore: revZ,
        isPartialMonth: pt.isPartial,
        message: `${pt.label} revenue dropped to ${formatINRCompact(pt.revenue)} (${revDevPct.toFixed(
          1
        )}% / ${revZ.toFixed(2)}σ vs baseline ${formatINRCompact(meanRev)}).`,
      });
    }

    // 3. Profit Margin Compression Check
    if (config.minMarginPct > 0 && pt.revenue > 0 && marginPct < config.minMarginPct) {
      if (monthStatusMap[pt.monthKey] === 'normal') {
        monthStatusMap[pt.monthKey] = 'margin_breach';
      }
      alerts.push({
        id: `ANOM-MARGIN-${pt.monthKey}`,
        monthKey: pt.monthKey,
        label: pt.label,
        metric: 'Profit Margin',
        direction: 'margin_breach',
        severity: marginPct < config.minMarginPct - 1.5 ? 'critical' : 'warning',
        observedValue: marginPct,
        baselineValue: config.minMarginPct,
        deviationPct: marginPct - config.minMarginPct,
        zScore: 0,
        isPartialMonth: pt.isPartial,
        message: `${pt.label} profit margin fell to ${formatPercent(
          marginPct
        )}, below the ${formatPercent(config.minMarginPct)} threshold floor.`,
      });
    }

    // 4. Order Volume Shock Check
    if (stdOrd > 1 && !pt.isPartial) {
      const ordZ = (pt.orders - meanOrd) / stdOrd;
      const ordDevPct = meanOrd > 0 ? ((pt.orders - meanOrd) / meanOrd) * 100 : 0;
      if (Math.abs(ordZ) >= config.zThreshold + 0.25) {
        alerts.push({
          id: `ANOM-ORD-${pt.monthKey}`,
          monthKey: pt.monthKey,
          label: pt.label,
          metric: 'Order Volume',
          direction: ordZ > 0 ? 'spike' : 'dip',
          severity: ordZ > 0 ? 'opportunity' : 'warning',
          observedValue: pt.orders,
          baselineValue: meanOrd,
          deviationPct: ordDevPct,
          zScore: ordZ,
          isPartialMonth: pt.isPartial,
          message: `${pt.label} order volume hit ${pt.orders} orders (${
            ordDevPct >= 0 ? '+' : ''
          }${ordDevPct.toFixed(1)}% vs mean ${meanOrd.toFixed(0)}).`,
        });
      }
    }
  }

  // Sort critical first, then warning, then opportunity
  const rank = { critical: 0, warning: 1, opportunity: 2 };
  alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || b.monthKey.localeCompare(a.monthKey));

  return {
    baselineMeanRev: meanRev,
    baselineStdRev: stdRev,
    upperRevThreshold,
    lowerRevThreshold,
    baselineMeanOrders: meanOrd,
    baselineMarginPct,
    alerts,
    monthStatusMap,
  };
}

import React, { useState } from 'react';
import {
  CleanTransactionRow,
  ClusterProfile,
  CustomerRfmRow,
  ElbowPoint,
  ModelEvaluation,
  MonthlySeriesPoint,
} from '../../types/analytics';
import { formatINR, formatINRCompact, formatNumber, formatPercent } from '../../utils/formatters';

interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export const HorizontalBarChart: React.FC<{
  data: BarDatum[];
  valueFormatter?: (v: number) => string;
  activeLabel?: string;
  onSelect?: (label: string) => void;
  barColor?: string;
}> = ({
  data,
  valueFormatter = formatINRCompact,
  activeLabel,
  onSelect,
  barColor = '#047857',
}) => {
  if (data.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        No records match the current filter selection.
      </div>
    );
  }
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="space-y-2.5">
      {data.map((item) => {
        const pct = Math.max(2, (item.value / maxVal) * 100);
        const isActive = activeLabel && activeLabel !== 'ALL' && activeLabel === item.label;
        const isDimmed = activeLabel && activeLabel !== 'ALL' && activeLabel !== item.label;

        return (
          <button
            key={item.label}
            type="button"
            onClick={() => onSelect?.(item.label)}
            disabled={!onSelect}
            className={`w-full text-left group transition-opacity duration-150 ${
              onSelect ? 'cursor-pointer' : 'cursor-default'
            } ${isDimmed ? 'opacity-45 hover:opacity-80' : 'opacity-100'}`}
          >
            <div className="flex items-baseline justify-between gap-3 text-xs mb-1">
              <span
                className={`font-medium truncate ${
                  isActive
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {item.label}
              </span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium shrink-0">
                {valueFormatter(item.value)}
                {item.secondaryValue !== undefined && (
                  <span className="text-slate-400 dark:text-slate-500 ml-1.5 font-normal">
                    ({formatPercent(item.secondaryValue, 1)})
                  </span>
                )}
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full rounded-sm transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  backgroundColor: item.color ?? (isActive ? '#065f46' : barColor),
                }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
};

export const DonutShareChart: React.FC<{
  data: { label: string; value: number; color: string }[];
  centerLabel: string;
  centerValue: string;
  activeLabel?: string;
  onSelect?: (label: string) => void;
}> = ({ data, centerLabel, centerValue, activeLabel, onSelect }) => {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0);

  if (total <= 0) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        No data available for current filter selection.
      </div>
    );
  }

  const size = 184;
  const stroke = 26;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          {data.map((seg) => {
            const frac = seg.value / total;
            const dash = frac * circ;
            const gap = circ - dash;
            const currentOffset = offset;
            offset += dash;
            const isActive =
              hovered === seg.label ||
              (activeLabel && activeLabel !== 'ALL' && activeLabel === seg.label);
            const isDimmed =
              (activeLabel && activeLabel !== 'ALL' && activeLabel !== seg.label) ||
              (hovered && hovered !== seg.label);

            return (
              <circle
                key={seg.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isActive ? stroke + 4 : stroke}
                strokeDasharray={`${dash} ${gap}`}
                strokeDashoffset={-currentOffset}
                className="transition-all duration-200 cursor-pointer"
                style={{ opacity: isDimmed ? 0.38 : 1 }}
                onMouseEnter={() => setHovered(seg.label)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect?.(seg.label)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
            {centerLabel}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {centerValue}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {data.map((seg) => {
          const pct = (seg.value / total) * 100;
          const isSelected = activeLabel && activeLabel !== 'ALL' && activeLabel === seg.label;
          return (
            <button
              key={seg.label}
              type="button"
              onClick={() => onSelect?.(seg.label)}
              onMouseEnter={() => setHovered(seg.label)}
              onMouseLeave={() => setHovered(null)}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-xs transition-colors ${
                onSelect ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/70' : 'cursor-default'
              } ${isSelected ? 'bg-emerald-50/80 dark:bg-emerald-950/50' : ''}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-slate-700 dark:text-slate-300 font-medium truncate">
                  {seg.label}
                </span>
              </span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                {formatINRCompact(seg.value)}{' '}
                <span className="text-slate-400 dark:text-slate-500">({pct.toFixed(1)}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const MonthlyTrendChart: React.FC<{
  series: MonthlySeriesPoint[];
  selectedMonth: string;
  onSelectMonth?: (monthKey: string) => void;
  thresholdBounds?: {
    mean: number;
    upper: number;
    lower: number;
    statusMap: Record<string, 'spike' | 'dip' | 'margin_breach' | 'normal'>;
  };
}> = ({ series, selectedMonth, onSelectMonth, thresholdBounds }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (series.length === 0) {
    return (
      <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
        No monthly observations available for the selected filters.
      </div>
    );
  }

  const width = 760;
  const height = 260;
  const padL = 64;
  const padR = 24;
  const padT = 22;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxRev = Math.max(
    ...series.map((s) => s.revenue),
    thresholdBounds?.upper ?? 0,
    1
  );
  const stepUnit = maxRev > 1000000 ? 500000 : 100000;
  const yMax = Math.ceil((maxRev * 1.12) / stepUnit) * stepUnit;

  const getX = (i: number) =>
    series.length === 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW;
  const getY = (val: number) => padT + plotH - (val / yMax) * plotH;

  const revPath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.revenue).toFixed(1)}`)
    .join(' ');
  const profitPath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.profit).toFixed(1)}`)
    .join(' ');
  const areaPath = `${revPath} L ${getX(series.length - 1).toFixed(1)} ${(padT + plotH).toFixed(
    1
  )} L ${getX(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMax * t);
  const activePt = hoveredIdx !== null ? series[hoveredIdx] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#047857" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#047857" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => {
          const y = getY(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {tick === 0 ? '₹0' : formatINRCompact(tick)}
              </text>
            </g>
          );
        })}

        {/* Threshold Corridor Band */}
        {thresholdBounds && thresholdBounds.upper > thresholdBounds.lower && (
          <>
            <rect
              x={padL}
              y={getY(Math.min(yMax, thresholdBounds.upper))}
              width={plotW}
              height={Math.max(
                0,
                getY(Math.max(0, thresholdBounds.lower)) -
                  getY(Math.min(yMax, thresholdBounds.upper))
              )}
              className="fill-slate-100/70 dark:fill-slate-800/35"
            />
            <line
              x1={padL}
              y1={getY(Math.min(yMax, thresholdBounds.upper))}
              x2={width - padR}
              y2={getY(Math.min(yMax, thresholdBounds.upper))}
              stroke="#059669"
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity={0.65}
            />
            {thresholdBounds.lower > 0 && (
              <line
                x1={padL}
                y1={getY(thresholdBounds.lower)}
                x2={width - padR}
                y2={getY(thresholdBounds.lower)}
                stroke="#dc2626"
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity={0.65}
              />
            )}
          </>
        )}

        <path d={areaPath} fill="url(#revAreaGrad)" />
        <path d={revPath} fill="none" stroke="#047857" strokeWidth="2.25" />
        <path d={profitPath} fill="none" stroke="#2563eb" strokeWidth="1.75" strokeDasharray="4 3" />

        {series.map((pt, i) => {
          const cx = getX(i);
          const cy = getY(pt.revenue);
          const py = getY(pt.profit);
          const isSelected = selectedMonth === pt.monthKey;
          const isHovered = hoveredIdx === i;
          const showLabel = i % 2 === 0 || i === series.length - 1;
          const status = thresholdBounds?.statusMap[pt.monthKey] ?? 'normal';
          const isDip = status === 'dip';
          const isSpike = status === 'spike';

          return (
            <g key={pt.monthKey}>
              {pt.isPartial && (
                <rect
                  x={cx - 12}
                  y={padT}
                  width={24}
                  height={plotH}
                  className="fill-amber-200/45 dark:fill-amber-900/25"
                />
              )}
              {(isHovered || isSelected) && (
                <line
                  x1={cx}
                  y1={padT}
                  x2={cx}
                  y2={padT + plotH}
                  stroke="#94a3b8"
                  strokeDasharray="2 2"
                />
              )}

              {(isDip || isSpike) && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={8.5}
                  fill={isDip ? '#dc2626' : '#059669'}
                  fillOpacity={0.18}
                  stroke={isDip ? '#dc2626' : '#059669'}
                  strokeWidth="1.25"
                />
              )}

              <circle
                cx={cx}
                cy={cy}
                r={isHovered || isSelected ? 5 : isDip || isSpike || pt.isPartial ? 4.2 : 3}
                fill={
                  isDip
                    ? '#dc2626'
                    : isSpike
                      ? '#059669'
                      : pt.isPartial
                        ? '#d97706'
                        : '#047857'
                }
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle cx={cx} cy={py} r={isHovered ? 4 : 2.2} fill="#2563eb" />

              {showLabel && (
                <text
                  x={cx}
                  y={height - 14}
                  textAnchor="middle"
                  className={`text-[10px] font-mono ${
                    isDip
                      ? 'fill-rose-600 dark:fill-rose-400 font-semibold'
                      : pt.isPartial
                        ? 'fill-amber-700 dark:fill-amber-400 font-semibold'
                        : 'fill-slate-500 dark:fill-slate-400'
                  }`}
                >
                  {pt.label}
                  {pt.isPartial ? '*' : ''}
                </text>
              )}

              <rect
                x={cx - plotW / Math.max(series.length * 2, 1)}
                y={padT}
                width={plotW / Math.max(series.length, 1)}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => onSelectMonth?.(pt.monthKey)}
              />
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-700 inline-block" />
            <span>Revenue</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-blue-600 inline-block" />
            <span>Profit</span>
          </span>
          {thresholdBounds && (
            <>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600/20 border border-emerald-600 inline-block" />
                <span>Spike Flag</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600/20 border border-rose-600 inline-block" />
                <span>Dip Flag</span>
              </span>
            </>
          )}
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-amber-200 dark:bg-amber-900/60 border border-amber-500 inline-block rounded-xs" />
            <span>*Partial month</span>
          </span>
        </div>
        {activePt && (
          <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">
            {activePt.label}
            {activePt.isPartial ? ' (Partial)' : ''}: Rev {formatINRCompact(activePt.revenue)} ·
            Profit {formatINRCompact(activePt.profit)} · {activePt.orders} orders
          </div>
        )}
      </div>
    </div>
  );
};

export interface BuyerTreeCategoryNode {
  category: string;
  revenue: number;
  quantity: number;
  sharePct: number;
  color: string;
  products: {
    product: string;
    revenue: number;
    quantity: number;
    orders: number;
    sharePct: number;
    lastMonth: string;
    isTopProduct: boolean;
  }[];
}

export const BuyerPurchaseTreeChart: React.FC<{
  customerName: string;
  customerId: string;
  totalSpend: number;
  totalOrders: number;
  categories: BuyerTreeCategoryNode[];
  selectedProduct: string | null;
  onSelectProduct: (product: string | null) => void;
}> = ({
  customerName,
  customerId,
  totalSpend,
  totalOrders,
  categories,
  selectedProduct,
  onSelectProduct,
}) => {
  if (categories.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
        No category or product nodes available for this buyer.
      </div>
    );
  }

  // Build vertical leaf positions dynamically so branches never collide
  const leaves: {
    catIndex: number;
    cat: BuyerTreeCategoryNode;
    prod: BuyerTreeCategoryNode['products'][number];
    y: number;
  }[] = [];

  const rowHeight = 46;
  const catGap = 14;
  let currentY = 26;

  const categoryPositions: { cat: BuyerTreeCategoryNode; y: number }[] = [];

  categories.forEach((cat, catIdx) => {
    const startY = currentY;
    cat.products.forEach((prod) => {
      leaves.push({ catIndex: catIdx, cat, prod, y: currentY + rowHeight / 2 });
      currentY += rowHeight;
    });
    const endY = currentY - rowHeight;
    categoryPositions.push({ cat, y: (startY + rowHeight / 2 + (endY + rowHeight / 2)) / 2 });
    currentY += catGap;
  });

  const svgHeight = Math.max(260, currentY + 12);
  const svgWidth = 860;
  const rootX = 24;
  const rootW = 205;
  const rootY = svgHeight / 2;

  const catX = 325;
  const catW = 210;

  const prodX = 625;
  const prodW = 220;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full min-w-[720px] h-auto overflow-visible"
      >
        {/* Root -> Category Curves */}
        {categoryPositions.map(({ cat, y }) => {
          const x1 = rootX + rootW;
          const x2 = catX;
          const cx = (x1 + x2) / 2;
          const strokeW = Math.max(2, Math.min(10, (cat.sharePct / 100) * 14));
          return (
            <path
              key={`edge-root-${cat.category}`}
              d={`M ${x1} ${rootY} C ${cx} ${rootY}, ${cx} ${y}, ${x2} ${y}`}
              fill="none"
              stroke={cat.color}
              strokeOpacity={0.35}
              strokeWidth={strokeW}
            />
          );
        })}

        {/* Category -> Product Leaf Curves */}
        {leaves.map(({ catIndex, cat, prod, y }) => {
          const catY = categoryPositions[catIndex].y;
          const x1 = catX + catW;
          const x2 = prodX;
          const cx = (x1 + x2) / 2;
          const isSelected = selectedProduct === prod.product;
          const strokeW = Math.max(1.5, Math.min(7, (prod.sharePct / 100) * 12));
          return (
            <path
              key={`edge-prod-${cat.category}-${prod.product}`}
              d={`M ${x1} ${catY} C ${cx} ${catY}, ${cx} ${y}, ${x2} ${y}`}
              fill="none"
              stroke={cat.color}
              strokeOpacity={isSelected ? 0.9 : 0.35}
              strokeWidth={isSelected ? strokeW + 1.5 : strokeW}
            />
          );
        })}

        {/* Root Node (Person) */}
        <g transform={`translate(${rootX}, ${rootY - 40})`}>
          <rect
            width={rootW}
            height={80}
            rx={10}
            className="fill-emerald-950 dark:fill-emerald-900 stroke-emerald-700"
            strokeWidth={1.5}
          />
          <text x={14} y={24} className="fill-emerald-300 text-[10px] font-mono font-semibold">
            {customerId}
          </text>
          <text x={14} y={44} className="fill-white text-[14px] font-bold">
            {customerName.length > 20 ? customerName.slice(0, 19) + '…' : customerName}
          </text>
          <text x={14} y={64} className="fill-emerald-100 text-[11px] font-mono tabular-nums">
            {formatINR(totalSpend, 0)} · {totalOrders} orders
          </text>
        </g>

        {/* Level 1 Category Nodes */}
        {categoryPositions.map(({ cat, y }) => (
          <g key={`cat-${cat.category}`} transform={`translate(${catX}, ${y - 24})`}>
            <rect
              width={catW}
              height={48}
              rx={8}
              className="fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700"
              strokeWidth={1.25}
            />
            <rect x={0} y={0} width={5} height={48} rx={2} fill={cat.color} />
            <text
              x={14}
              y={20}
              className="fill-slate-900 dark:fill-slate-100 text-[12px] font-semibold"
            >
              {cat.category}
            </text>
            <text
              x={14}
              y={37}
              className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono tabular-nums"
            >
              {formatINRCompact(cat.revenue)} ({cat.sharePct.toFixed(1)}%) · {cat.quantity}u
            </text>
          </g>
        ))}

        {/* Level 2 Product Leaves */}
        {leaves.map(({ cat, prod, y }) => {
          const isSelected = selectedProduct === prod.product;
          return (
            <g
              key={`prod-${cat.category}-${prod.product}`}
              transform={`translate(${prodX}, ${y - 19})`}
              className="cursor-pointer"
              onClick={() => onSelectProduct(isSelected ? null : prod.product)}
            >
              <rect
                width={prodW}
                height={38}
                rx={7}
                className={
                  isSelected
                    ? 'fill-emerald-50 dark:fill-emerald-950/70 stroke-emerald-600'
                    : prod.isTopProduct
                      ? 'fill-amber-50/70 dark:fill-amber-950/30 stroke-amber-400 dark:stroke-amber-700'
                      : 'fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700 hover:stroke-slate-400'
                }
                strokeWidth={isSelected ? 1.75 : 1}
              />
              <text
                x={11}
                y={16}
                className="fill-slate-900 dark:fill-slate-100 text-[11px] font-semibold"
              >
                {prod.product.length > 22 ? prod.product.slice(0, 21) + '…' : prod.product}
                {prod.isTopProduct ? ' ★' : ''}
              </text>
              <text
                x={11}
                y={30}
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {formatINR(prod.revenue, 0)} · {prod.quantity}u · {prod.lastMonth}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const RfmScatterChart: React.FC<{
  customers: CustomerRfmRow[];
  profiles: ClusterProfile[];
  xAxis: 'recencyDays' | 'frequency';
  yAxis: 'monetary' | 'frequency';
}> = ({ customers, profiles, xAxis, yAxis }) => {
  const [hovered, setHovered] = useState<CustomerRfmRow | null>(null);
  const colorMap = new Map(profiles.map((p) => [p.clusterId, p.color]));

  const width = 560;
  const height = 280;
  const padL = 60;
  const padR = 20;
  const padT = 18;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxX = Math.max(...customers.map((c) => c[xAxis]), 1) * 1.08;
  const maxY = Math.max(...customers.map((c) => c[yAxis]), 1) * 1.08;

  const getX = (v: number) => padL + (v / maxX) * plotW;
  const getY = (v: number) => padT + plotH - (v / maxY) * plotH;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
          const yVal = maxY * t;
          const y = getY(yVal);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {yAxis === 'monetary' ? formatINRCompact(yVal) : Math.round(yVal)}
              </text>
            </g>
          );
        })}

        {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
          const xVal = maxX * t;
          const x = getX(xVal);
          return (
            <text
              key={idx}
              x={x}
              y={height - 16}
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
            >
              {Math.round(xVal)}
              {xAxis === 'recencyDays' ? 'd' : ''}
            </text>
          );
        })}

        <text
          x={padL + plotW / 2}
          y={height - 2}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[11px] font-medium"
        >
          {xAxis === 'recencyDays'
            ? 'Recency (days since last purchase — lower is more recent)'
            : 'Frequency (distinct orders)'}
        </text>

        {customers.map((c) => {
          const isHov = hovered?.customerId === c.customerId;
          return (
            <circle
              key={c.customerId}
              cx={getX(c[xAxis])}
              cy={getY(c[yAxis])}
              r={isHov ? 6 : 3.8}
              fill={colorMap.get(c.clusterId) ?? '#64748b'}
              fillOpacity={isHov ? 1 : 0.76}
              stroke="#ffffff"
              strokeWidth={isHov ? 1.5 : 0.75}
              className="cursor-pointer transition-all duration-100"
              onMouseEnter={() => setHovered(c)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}
      </svg>

      <div className="mt-2 min-h-[28px] flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>Each point represents 1 unique customer ({customers.length} total).</span>
        {hovered && (
          <span className="font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1 rounded">
            {hovered.customerName} ({hovered.customerId}) · {hovered.segmentLabel} · R=
            {hovered.recencyDays}d · F={hovered.frequency} · M={formatINRCompact(hovered.monetary)}
          </span>
        )}
      </div>
    </div>
  );
};

export const ElbowSilhouetteChart: React.FC<{
  data: ElbowPoint[];
  selectedK: number;
  onSelectK: (k: number) => void;
}> = ({ data, selectedK, onSelectK }) => {
  if (data.length === 0) return null;
  const maxWcss = Math.max(...data.map((d) => d.wcss), 1);

  return (
    <div className="space-y-3">
      {data.map((pt) => {
        const isSelected = pt.k === selectedK;
        const wcssPct = (pt.wcss / maxWcss) * 100;
        const silPct = Math.max(0, Math.min(100, pt.silhouette * 100));
        return (
          <button
            key={pt.k}
            type="button"
            onClick={() => onSelectK(pt.k)}
            className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
              isSelected
                ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 dark:border-emerald-500'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'
            }`}
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span
                className={`font-semibold ${
                  isSelected
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : 'text-slate-800 dark:text-slate-200'
                }`}
              >
                K = {pt.k} clusters {isSelected ? '(Active)' : ''}
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                WCSS: {formatNumber(pt.wcss, 1)} · Silhouette: {pt.silhouette.toFixed(3)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div
                className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden"
                title="Within-Cluster Sum of Squares"
              >
                <div className="h-full bg-slate-600 dark:bg-slate-400" style={{ width: `${wcssPct}%` }} />
              </div>
              <div
                className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden"
                title="Silhouette Score"
              >
                <div className="h-full bg-emerald-600" style={{ width: `${silPct}%` }} />
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export const ForecastTimelineChart: React.FC<{
  series: MonthlySeriesPoint[];
  target: 'revenue' | 'profit' | 'orders' | 'quantity';
  selectedModel: ModelEvaluation;
  baselineModel: ModelEvaluation;
  testStartMonth: string;
}> = ({ series, target, selectedModel, baselineModel, testStartMonth }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (series.length === 0) return null;

  const combined = [
    ...series.map((pt) => {
      const testMatch = selectedModel.testPredictions.find((t) => t.monthKey === pt.monthKey);
      const baseMatch = baselineModel.testPredictions.find((t) => t.monthKey === pt.monthKey);
      return {
        monthKey: pt.monthKey,
        label: pt.label,
        actual: pt[target] as number | null,
        predicted: testMatch ? testMatch.predicted : null,
        baseline: baseMatch ? baseMatch.predicted : null,
        lower95: null as number | null,
        upper95: null as number | null,
        isFuture: false,
      };
    }),
    ...selectedModel.futureForecasts.map((f, idx) => ({
      monthKey: f.monthKey,
      label: f.label,
      actual: null as number | null,
      predicted: f.predicted,
      baseline: baselineModel.futureForecasts[idx]?.predicted ?? null,
      lower95: f.lower95,
      upper95: f.upper95,
      isFuture: true,
    })),
  ];

  const allNumeric = combined.flatMap((c) =>
    [c.actual, c.predicted, c.baseline, c.upper95].filter((v): v is number => v !== null)
  );
  const maxVal = Math.max(...allNumeric, 1) * 1.1;

  const width = 820;
  const height = 270;
  const padL = 62;
  const padR = 24;
  const padT = 22;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const getX = (i: number) =>
    combined.length <= 1 ? padL + plotW / 2 : padL + (i / (combined.length - 1)) * plotW;
  const getY = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const formatVal = (v: number) =>
    target === 'revenue' || target === 'profit' ? formatINRCompact(v) : formatNumber(v, 0);

  const actualPts = combined
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.actual !== null);
  const actualPath = actualPts
    .map(({ c, i }, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(c.actual!).toFixed(1)}`)
    .join(' ');

  const testPts = combined
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !c.isFuture && c.predicted !== null);
  const testPath = testPts
    .map(({ c, i }, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(c.predicted!).toFixed(1)}`)
    .join(' ');

  const futurePts = combined
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.isFuture && c.predicted !== null);

  const lastActual = actualPts[actualPts.length - 1];
  const futureBridgePts = lastActual
    ? [{ c: { ...lastActual.c, predicted: lastActual.c.actual }, i: lastActual.i }, ...futurePts]
    : futurePts;

  const futurePath = futureBridgePts
    .map(({ c, i }, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(c.predicted!).toFixed(1)}`)
    .join(' ');

  const intervalPts = combined
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.isFuture && c.lower95 !== null && c.upper95 !== null);
  const ribbonPath =
    intervalPts.length > 0 && lastActual
      ? [
          `M ${getX(lastActual.i).toFixed(1)} ${getY(lastActual.c.actual!).toFixed(1)}`,
          ...intervalPts.map(({ c, i }) => `L ${getX(i).toFixed(1)} ${getY(c.upper95!).toFixed(1)}`),
          ...intervalPts
            .slice()
            .reverse()
            .map(({ c, i }) => `L ${getX(i).toFixed(1)} ${getY(c.lower95!).toFixed(1)}`),
          `L ${getX(lastActual.i).toFixed(1)} ${getY(lastActual.c.actual!).toFixed(1)} Z`,
        ].join(' ')
      : '';

  const testStartIdx = combined.findIndex((c) => c.monthKey === testStartMonth);
  const forecastStartIdx = combined.findIndex((c) => c.isFuture);
  const active = hoveredIdx !== null ? combined[hoveredIdx] : null;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
          const val = maxVal * t;
          const y = getY(val);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {val === 0 ? '0' : formatVal(val)}
              </text>
            </g>
          );
        })}

        {testStartIdx >= 0 && forecastStartIdx > testStartIdx && (
          <rect
            x={getX(testStartIdx)}
            y={padT}
            width={getX(forecastStartIdx - 1) - getX(testStartIdx)}
            height={plotH}
            className="fill-slate-100 dark:fill-slate-800/45"
          />
        )}

        {ribbonPath && <path d={ribbonPath} fill="#047857" fillOpacity="0.14" />}

        {testStartIdx >= 0 && (
          <g>
            <line
              x1={getX(testStartIdx)}
              y1={padT}
              x2={getX(testStartIdx)}
              y2={padT + plotH}
              stroke="#64748b"
              strokeDasharray="4 3"
            />
            <text
              x={getX(testStartIdx) + 4}
              y={padT + 11}
              className="fill-slate-600 dark:fill-slate-400 text-[10px] font-medium"
            >
              Holdout Test Window
            </text>
          </g>
        )}

        {forecastStartIdx >= 0 && (
          <g>
            <line
              x1={getX(forecastStartIdx - 1)}
              y1={padT}
              x2={getX(forecastStartIdx - 1)}
              y2={padT + plotH}
              stroke="#047857"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
            <text
              x={getX(forecastStartIdx - 1) + 4}
              y={padT + 23}
              className="fill-emerald-700 dark:fill-emerald-400 text-[10px] font-semibold"
            >
              Forecast Origin →
            </text>
          </g>
        )}

        <path d={actualPath} fill="none" className="stroke-slate-900 dark:stroke-slate-100" strokeWidth="2.2" />
        {testPath && (
          <path d={testPath} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="4 3" />
        )}
        {futurePath && (
          <path d={futurePath} fill="none" stroke="#047857" strokeWidth="2.4" strokeDasharray="5 3" />
        )}

        {combined.map((c, i) => {
          const cx = getX(i);
          const showLabel = i % 2 === 0 || i === combined.length - 1;
          return (
            <g key={c.monthKey}>
              {c.actual !== null && (
                <circle
                  cx={cx}
                  cy={getY(c.actual)}
                  r={hoveredIdx === i ? 4.5 : 2.8}
                  className="fill-slate-900 dark:fill-slate-100"
                />
              )}
              {!c.isFuture && c.predicted !== null && (
                <circle cx={cx} cy={getY(c.predicted)} r={hoveredIdx === i ? 4.5 : 3} fill="#d97706" />
              )}
              {c.isFuture && c.predicted !== null && (
                <circle cx={cx} cy={getY(c.predicted)} r={hoveredIdx === i ? 5 : 3.5} fill="#047857" />
              )}
              {showLabel && (
                <text
                  x={cx}
                  y={height - 14}
                  textAnchor="middle"
                  className={`text-[10px] font-mono ${
                    c.isFuture
                      ? 'fill-emerald-700 dark:fill-emerald-400 font-semibold'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }`}
                >
                  {c.label}
                </text>
              )}
              <rect
                x={cx - plotW / Math.max(combined.length * 2, 1)}
                y={padT}
                width={plotW / Math.max(combined.length, 1)}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-slate-900 dark:bg-slate-100 inline-block" />
            <span>Historical Actual</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-600 inline-block" />
            <span>Holdout Test Fit</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-emerald-700 inline-block" />
            <span>Future Forecast</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-2.5 bg-emerald-700/15 border border-emerald-700/35 inline-block rounded-xs" />
            <span>95% Prediction Interval</span>
          </span>
        </div>
        {active && (
          <div className="font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1 rounded">
            {active.label}:{' '}
            {active.actual !== null ? `Actual ${formatVal(active.actual)}` : ''}
            {active.predicted !== null
              ? `${active.actual !== null ? ' · ' : ''}Forecast ${formatVal(active.predicted)}`
              : ''}
            {active.lower95 !== null && active.upper95 !== null
              ? ` [95% PI: ${formatVal(active.lower95)} – ${formatVal(active.upper95)}]`
              : ''}
          </div>
        )}
      </div>
    </div>
  );
};

export interface CorrelationMatrixResult {
  labels: string[];
  matrix: number[][];
  sampleSize: number;
  strongestPositive: { a: string; b: string; r: number } | null;
  strongestNegative: { a: string; b: string; r: number } | null;
}

function pearsonR(xs: number[], ys: number[]): number {
  const validX: number[] = [];
  const validY: number[] = [];
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    const x = xs[i];
    const y = ys[i];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      validX.push(x);
      validY.push(y);
    }
  }
  const n = validX.length;
  if (n < 2) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += validX[i];
    sumY += validY[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = validX[i] - meanX;
    const dy = validY[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (!Number.isFinite(denom) || denom <= 1e-12) return 0;
  const r = num / denom;
  return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : 0;
}

export function computePearsonMatrix(
  rows: CleanTransactionRow[],
  granularity: 'orders' | 'monthly'
): CorrelationMatrixResult {
  let labels: string[] = [];
  let vectors: number[][] = [];
  let sampleSize = 0;

  const numOrZero = (v: number) => (Number.isFinite(v) ? v : 0);

  if (granularity === 'orders') {
    labels = ['Revenue', 'Profit', 'Quantity', 'Unit Price', 'Discount %', 'Total Cost'];
    vectors = [
      rows.map((r) => numOrZero(r.revenue)),
      rows.map((r) => numOrZero(r.profit)),
      rows.map((r) => numOrZero(r.quantity)),
      rows.map((r) => numOrZero(r.unitPrice)),
      rows.map((r) => numOrZero(r.discount) * 100),
      rows.map((r) => numOrZero(r.totalCost)),
    ];
    sampleSize = rows.length;
  } else {
    const monthMap = new Map<
      string,
      { revenue: number; profit: number; quantity: number; orders: Set<string>; discSum: number; count: number }
    >();
    for (const r of rows) {
      const cur = monthMap.get(r.monthKey) ?? {
        revenue: 0,
        profit: 0,
        quantity: 0,
        orders: new Set<string>(),
        discSum: 0,
        count: 0,
      };
      cur.revenue += numOrZero(r.revenue);
      cur.profit += numOrZero(r.profit);
      cur.quantity += numOrZero(r.quantity);
      cur.orders.add(r.orderId);
      cur.discSum += numOrZero(r.discount) * 100;
      cur.count += 1;
      monthMap.set(r.monthKey, cur);
    }
    const months = Array.from(monthMap.keys())
      .sort()
      .map((mk) => monthMap.get(mk)!);
    labels = ['Revenue', 'Profit', 'Quantity', 'Orders', 'Avg Disc %'];
    vectors = [
      months.map((m) => m.revenue),
      months.map((m) => m.profit),
      months.map((m) => m.quantity),
      months.map((m) => m.orders.size),
      months.map((m) => (m.count > 0 ? m.discSum / m.count : 0)),
    ];
    sampleSize = months.length;
  }

  const m = labels.length;
  const matrix: number[][] = Array.from({ length: m }, () => Array(m).fill(0));
  let strongestPositive: { a: string; b: string; r: number } | null = null;
  let strongestNegative: { a: string; b: string; r: number } | null = null;

  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      const r = i === j ? 1 : pearsonR(vectors[i], vectors[j]);
      const safeR = Number.isFinite(r) ? r : 0;
      matrix[i][j] = safeR;
      if (i < j) {
        if (safeR > 0.0001 && (!strongestPositive || safeR > strongestPositive.r)) {
          strongestPositive = { a: labels[i], b: labels[j], r: safeR };
        }
        if (safeR < -0.0001 && (!strongestNegative || safeR < strongestNegative.r)) {
          strongestNegative = { a: labels[i], b: labels[j], r: safeR };
        }
      }
    }
  }

  return { labels, matrix, sampleSize, strongestPositive, strongestNegative };
}

function classifyPearsonStrength(r: number): string {
  if (!Number.isFinite(r)) return 'No variance';
  const abs = Math.abs(r);
  if (abs >= 0.8) return r >= 0 ? 'Very strong positive' : 'Very strong inverse';
  if (abs >= 0.55) return r >= 0 ? 'Strong positive' : 'Strong inverse';
  if (abs >= 0.3) return r >= 0 ? 'Moderate positive' : 'Moderate inverse';
  if (abs >= 0.12) return r >= 0 ? 'Weak positive' : 'Weak inverse';
  if (abs < 0.001) return 'Zero variance / uncorrelated';
  return 'Negligible linear link';
}

export const PearsonCorrelationHeatmap: React.FC<{
  result: CorrelationMatrixResult;
}> = ({ result }) => {
  const { labels, matrix, sampleSize } = result;
  const n = labels.length;
  const [selectedPair, setSelectedPair] = useState<[number, number]>([0, 1]);

  if (n === 0 || sampleSize < 2) {
    return (
      <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
        At least 2 data points are required to compute Pearson correlation coefficients.
      </div>
    );
  }

  const safeRow = Math.min(selectedPair[0], n - 1);
  const safeCol = Math.min(selectedPair[1], n - 1);
  const activeR = matrix[safeRow]?.[safeCol] ?? 0;

  const padL = 88;
  const padT = 34;
  const cellW = 72;
  const cellH = 44;
  const gap = 4;
  const gridW = n * cellW + (n - 1) * gap;
  const gridH = n * cellH + (n - 1) * gap;
  const width = padL + gridW + 8;
  const height = padT + gridH + 10;

  const getCellStyle = (r: number, isDiag: boolean) => {
    if (isDiag) {
      return {
        bg: '#064e3b',
        textDark: false,
      };
    }
    const mag = Math.min(1, Math.abs(r));
    if (r >= 0.04) {
      const alpha = 0.12 + mag * 0.78;
      return {
        bg: `rgba(4, 120, 87, ${alpha.toFixed(2)})`,
        textDark: mag < 0.52,
      };
    }
    if (r <= -0.04) {
      const alpha = 0.12 + mag * 0.78;
      return {
        bg: `rgba(190, 18, 60, ${alpha.toFixed(2)})`,
        textDark: mag < 0.52,
      };
    }
    return {
      bg: 'rgba(148, 163, 184, 0.14)',
      textDark: true,
    };
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[440px] h-auto select-none"
        >
          {/* Column headers */}
          {labels.map((lbl, j) => {
            const x = padL + j * (cellW + gap) + cellW / 2;
            const isHighlighted = j === safeCol;
            return (
              <text
                key={`col-${lbl}`}
                x={x}
                y={20}
                textAnchor="middle"
                className={`text-[11px] font-semibold ${
                  isHighlighted
                    ? 'fill-emerald-800 dark:fill-emerald-400'
                    : 'fill-slate-600 dark:fill-slate-300'
                }`}
              >
                {lbl}
              </text>
            );
          })}

          {/* Rows */}
          {labels.map((rowLbl, i) => {
            const y = padT + i * (cellH + gap);
            const isRowActive = i === safeRow;
            return (
              <g key={`row-${rowLbl}`}>
                <text
                  x={padL - 10}
                  y={y + cellH / 2 + 4}
                  textAnchor="end"
                  className={`text-[11px] font-semibold ${
                    isRowActive
                      ? 'fill-emerald-800 dark:fill-emerald-400'
                      : 'fill-slate-700 dark:fill-slate-300'
                  }`}
                >
                  {rowLbl}
                </text>

                {labels.map((colLbl, j) => {
                  const x = padL + j * (cellW + gap);
                  const r = matrix[i][j];
                  const isDiag = i === j;
                  const isSelected = i === safeRow && j === safeCol;
                  const { bg, textDark } = getCellStyle(r, isDiag);

                  return (
                    <g
                      key={`cell-${i}-${j}`}
                      transform={`translate(${x}, ${y})`}
                      className="cursor-pointer"
                      onMouseEnter={() => setSelectedPair([i, j])}
                      onClick={() => setSelectedPair([i, j])}
                    >
                      <rect
                        width={cellW}
                        height={cellH}
                        rx={6}
                        fill={bg}
                        className={
                          isSelected
                            ? 'stroke-slate-900 dark:stroke-white'
                            : 'stroke-slate-200/70 dark:stroke-slate-700/70'
                        }
                        strokeWidth={isSelected ? 2 : 1}
                      />
                      <text
                        x={cellW / 2}
                        y={cellH / 2 + 4}
                        textAnchor="middle"
                        className={`text-[11px] font-mono tabular-nums font-semibold ${
                          textDark
                            ? 'fill-slate-900 dark:fill-slate-100'
                            : 'fill-white'
                        }`}
                      >
                        {r >= 0 ? `+${r.toFixed(2)}` : r.toFixed(2)}
                      </text>
                      <title>{`${rowLbl} × ${colLbl}: r = ${r.toFixed(3)}`}</title>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Color Scale Legend & Selected Cell Readout */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-mono">-1.0</span>
          <div
            className="w-28 h-2.5 rounded-xs border border-slate-200 dark:border-slate-700"
            style={{
              background:
                'linear-gradient(90deg, rgba(190,18,60,0.88) 0%, rgba(148,163,184,0.18) 50%, rgba(4,120,87,0.92) 100%)',
            }}
          />
          <span className="font-mono">+1.0</span>
          <span className="ml-1">Pearson r</span>
        </div>

        <div className="font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1 rounded text-[11px]">
          {labels[safeRow]} × {labels[safeCol]}: r ={' '}
          {activeR >= 0 ? `+${activeR.toFixed(3)}` : activeR.toFixed(3)} ·{' '}
          {classifyPearsonStrength(activeR)} (N={formatNumber(sampleSize)})
        </div>
      </div>
    </div>
  );
};


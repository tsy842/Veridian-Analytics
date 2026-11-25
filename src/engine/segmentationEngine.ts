import {
  CleanTransactionRow,
  ClusterProfile,
  ClusteringResult,
  CustomerRfmRow,
  ElbowPoint,
  ScalingMethod,
} from '../types/analytics';

const SEGMENT_COLORS = ['#1d4ed8', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0891b2'];

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function scaleFeature(values: number[], method: ScalingMethod): number[] {
  if (values.length === 0) return [];
  if (method === 'minmax') {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    return values.map((v) => (v - min) / range);
  }
  if (method === 'robust') {
    const sorted = [...values].sort((a, b) => a - b);
    const med = median(sorted);
    const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25) || 1;
    return values.map((v) => (v - med) / iqr);
  }
  // standard z-score
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance) || 1;
  return values.map((v) => (v - mean) / std);
}

function euclideanSq(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return sum;
}

function runKMeans(
  points: number[][],
  k: number,
  seed: number
): { assignments: number[]; wcss: number; iterations: number } {
  const n = points.length;
  if (n === 0 || k <= 0) return { assignments: [], wcss: 0, iterations: 0 };
  const safeK = Math.min(k, n);
  const dims = points[0].length;
  const rng = createRng(seed);

  // K-Means++ initialization
  const centroids: number[][] = [];
  centroids.push([...points[Math.floor(rng() * n)]]);

  while (centroids.length < safeK) {
    const dists = points.map((p) => {
      let minD = Infinity;
      for (const c of centroids) {
        const d = euclideanSq(p, c);
        if (d < minD) minD = d;
      }
      return minD;
    });
    const totalD = dists.reduce((s, d) => s + d, 0);
    if (totalD === 0) {
      centroids.push([...points[Math.floor(rng() * n)]]);
      continue;
    }
    let target = rng() * totalD;
    let chosen = 0;
    for (let i = 0; i < n; i++) {
      target -= dists[i];
      if (target <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push([...points[chosen]]);
  }

  let assignments = new Array(n).fill(0);
  let iterations = 0;

  for (let iter = 0; iter < 50; iter++) {
    iterations++;
    let changed = false;

    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < safeK; c++) {
        const d = euclideanSq(points[i], centroids[c]);
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }

    const sums = Array.from({ length: safeK }, () => new Array(dims).fill(0));
    const counts = new Array(safeK).fill(0);

    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      counts[c]++;
      for (let d = 0; d < dims; d++) {
        sums[c][d] += points[i][d];
      }
    }

    for (let c = 0; c < safeK; c++) {
      if (counts[c] > 0) {
        for (let d = 0; d < dims; d++) {
          centroids[c][d] = sums[c][d] / counts[c];
        }
      }
    }

    if (!changed) break;
  }

  let wcss = 0;
  for (let i = 0; i < n; i++) {
    wcss += euclideanSq(points[i], centroids[assignments[i]]);
  }

  return { assignments, wcss, iterations };
}

function computeSilhouette(points: number[][], assignments: number[], k: number): number {
  const n = points.length;
  if (n < 3 || k < 2) return 0;

  let totalSil = 0;
  let validCount = 0;

  for (let i = 0; i < n; i++) {
    const ownCluster = assignments[i];
    const clusterDists = new Map<number, { sum: number; count: number }>();

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const c = assignments[j];
      const dist = Math.sqrt(euclideanSq(points[i], points[j]));
      const entry = clusterDists.get(c) ?? { sum: 0, count: 0 };
      entry.sum += dist;
      entry.count += 1;
      clusterDists.set(c, entry);
    }

    const own = clusterDists.get(ownCluster);
    const a = own && own.count > 0 ? own.sum / own.count : 0;

    let b = Infinity;
    for (const [c, entry] of clusterDists.entries()) {
      if (c === ownCluster || entry.count === 0) continue;
      const meanD = entry.sum / entry.count;
      if (meanD < b) b = meanD;
    }

    if (!Number.isFinite(b) || (a === 0 && b === 0)) continue;
    totalSil += (b - a) / Math.max(a, b);
    validCount++;
  }

  return validCount > 0 ? totalSil / validCount : 0;
}

function assignProfileInterpretation(
  stats: { meanRecency: number; meanFrequency: number; meanMonetary: number },
  allStats: { meanRecency: number; meanFrequency: number; meanMonetary: number }[],
  rankByMonetary: number
): { label: string; recommendedAction: string; testMetric: string } {
  const medianR = median(allStats.map((s) => s.meanRecency));
  const medianF = median(allStats.map((s) => s.meanFrequency));
  const medianM = median(allStats.map((s) => s.meanMonetary));

  const isRecent = stats.meanRecency <= medianR;
  const isFrequent = stats.meanFrequency >= medianF;
  const isHighSpend = stats.meanMonetary >= medianM;

  if (rankByMonetary === 0 || (isRecent && isFrequent && isHighSpend)) {
    return {
      label: 'Champions (Power Shoppers)',
      recommendedAction:
        'Test priority service recognition and early-access loyalty benefits without unnecessary margin-eroding discounts.',
      testMetric: '90-day repeat purchase rate & incremental profit vs holdout control',
    };
  }
  if (isRecent && !isFrequent) {
    return {
      label: 'Recent / Developing Buyers',
      recommendedAction:
        'Test structured onboarding guides and relevant second-purchase accessory bundles.',
      testMetric: 'Second-order conversion rate within 45 days',
    };
  }
  if (!isRecent && (isHighSpend || isFrequent)) {
    return {
      label: 'At-Risk Former Value',
      recommendedAction:
        'Conduct service-quality review first, then test a measured re-engagement check-in message.',
      testMetric: 'Reactivation rate & churn reduction vs control',
    };
  }
  if (!isRecent && !isFrequent && !isHighSpend) {
    return {
      label: 'Dormant / Low Engagement',
      recommendedAction:
        'Use low-cost digital touchpoints and suppress high-frequency promotional fatigue.',
      testMetric: 'Cost per reactivated order & opt-out rate',
    };
  }
  return {
    label: 'Loyal Steady Customers',
    recommendedAction:
      'Maintain consistent category recommendations and periodic satisfaction feedback.',
    testMetric: 'Order frequency stability & category cross-sell share',
  };
}

export function runCustomerSegmentation(
  cleanRows: CleanTransactionRow[],
  k: number,
  scalingMethod: ScalingMethod,
  referenceDate = '2026-07-31',
  seed = 42
): ClusteringResult {
  if (cleanRows.length === 0) {
    return {
      customers: [],
      profiles: [],
      elbowData: [],
      activeSilhouette: 0,
      activeWcss: 0,
      iterations: 0,
      hasCustomerIds: false,
      isInferredBuyerKey: false,
      referenceDate,
      scalingMethod,
    };
  }

  const explicitCustomers = cleanRows.filter((r) => Boolean(r.customerId || r.customerName));
  const isInferredBuyerKey = explicitCustomers.length === 0;
  const rowsForRfm = isInferredBuyerKey ? cleanRows : explicitCustomers;

  const refMs = Date.parse(`${referenceDate}T00:00:00Z`);
  const byCustomer = new Map<
    string,
    {
      customerName: string;
      orders: Set<string>;
      monetary: number;
      lastDate: string;
      ageBand: string;
      catSpend: Map<string, number>;
      regCount: Map<string, number>;
      chanCount: Map<string, number>;
    }
  >();

  for (const r of rowsForRfm) {
    const inferredKey =
      r.city && r.salesRep && (r.city !== 'Mumbai' || r.salesRep !== 'Unassigned')
        ? `ACCT-${r.city.toUpperCase().slice(0, 4)}-${r.salesRep.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8)}`
        : `BUYER-${r.orderId}`;
    const inferredLabel =
      r.city && r.salesRep && (r.city !== 'Mumbai' || r.salesRep !== 'Unassigned')
        ? `${r.city} · ${r.salesRep}`
        : `Account ${r.orderId}`;

    const cid = r.customerId || (r.customerName ? `CUST-${r.customerName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}` : inferredKey);
    const cname = r.customerName || (r.customerId ? r.customerId : inferredLabel);

    const entry = byCustomer.get(cid) ?? {
      customerName: cname,
      orders: new Set<string>(),
      monetary: 0,
      lastDate: r.orderDate,
      ageBand: r.ageBand || 'Unspecified',
      catSpend: new Map<string, number>(),
      regCount: new Map<string, number>(),
      chanCount: new Map<string, number>(),
    };
    if (r.customerName && entry.customerName === cid) {
      entry.customerName = r.customerName;
    }
    entry.orders.add(r.orderId);
    entry.monetary += r.revenue;
    if (r.orderDate > entry.lastDate) entry.lastDate = r.orderDate;
    entry.catSpend.set(r.category, (entry.catSpend.get(r.category) ?? 0) + r.revenue);
    entry.regCount.set(r.region, (entry.regCount.get(r.region) ?? 0) + 1);
    entry.chanCount.set(r.salesChannel, (entry.chanCount.get(r.salesChannel) ?? 0) + 1);
    byCustomer.set(cid, entry);
  }

  const topKey = (m: Map<string, number>) => {
    let bestK = 'N/A';
    let bestV = -1;
    for (const [key, val] of m.entries()) {
      if (val > bestV) {
        bestV = val;
        bestK = key;
      }
    }
    return bestK;
  };

  const baseCustomers = Array.from(byCustomer.entries()).map(([customerId, d]) => {
    const lastMs = Date.parse(`${d.lastDate}T00:00:00Z`);
    const recencyDays = Math.max(0, Math.round((refMs - lastMs) / (1000 * 60 * 60 * 24)));
    const frequency = d.orders.size;
    const monetary = Math.round(d.monetary * 100) / 100;
    return {
      customerId,
      customerName: d.customerName,
      ageBand: d.ageBand,
      primaryRegion: topKey(d.regCount),
      preferredCategory: topKey(d.catSpend),
      preferredChannel: topKey(d.chanCount),
      lastPurchaseDate: d.lastDate,
      recencyDays,
      frequency,
      monetary,
      avgOrderValue: Math.round((monetary / Math.max(1, frequency)) * 100) / 100,
    };
  });

  const scaledR = scaleFeature(
    baseCustomers.map((c) => c.recencyDays),
    scalingMethod
  );
  const scaledF = scaleFeature(
    baseCustomers.map((c) => c.frequency),
    scalingMethod
  );
  // Log-dampen monetary lightly only when strictly positive before scaling? Keeping direct scaled monetary matches Chapter 3 spec transparently
  const scaledM = scaleFeature(
    baseCustomers.map((c) => c.monetary),
    scalingMethod
  );

  const featureVectors = baseCustomers.map((_, i) => [scaledR[i], scaledF[i], scaledM[i]]);

  // Compute Elbow & Silhouette for K = 2..6
  const elbowData: ElbowPoint[] = [];
  let activeRun = { assignments: new Array(baseCustomers.length).fill(0), wcss: 0, iterations: 0 };
  let activeSilhouette = 0;

  for (let candK = 2; candK <= 6; candK++) {
    const res = runKMeans(featureVectors, candK, seed);
    const sil = computeSilhouette(featureVectors, res.assignments, candK);
    elbowData.push({
      k: candK,
      wcss: Math.round(res.wcss * 100) / 100,
      silhouette: Math.round(sil * 1000) / 1000,
    });
    if (candK === k) {
      activeRun = res;
      activeSilhouette = sil;
    }
  }

  // Group into raw cluster buckets and compute raw statistics BEFORE labeling
  const rawClusterStats = Array.from({ length: k }, (_, cid) => {
    const members = baseCustomers.filter((_, idx) => activeRun.assignments[idx] === cid);
    const meanR = members.length
      ? members.reduce((s, m) => s + m.recencyDays, 0) / members.length
      : 0;
    const meanF = members.length
      ? members.reduce((s, m) => s + m.frequency, 0) / members.length
      : 0;
    const meanM = members.length
      ? members.reduce((s, m) => s + m.monetary, 0) / members.length
      : 0;
    return {
      cid,
      members,
      meanRecency: meanR,
      meanFrequency: meanF,
      meanMonetary: meanM,
    };
  }).filter((c) => c.members.length > 0);

  // Rank clusters by meanMonetary descending for consistent color/label assignment
  const sortedByMonetary = [...rawClusterStats].sort((a, b) => b.meanMonetary - a.meanMonetary);
  const rankMap = new Map<number, number>();
  sortedByMonetary.forEach((c, idx) => rankMap.set(c.cid, idx));

  const usedLabels = new Set<string>();
  const labelMap = new Map<number, { label: string; action: string; metric: string; color: string }>();

  sortedByMonetary.forEach((c, rankIdx) => {
    const interp = assignProfileInterpretation(c, sortedByMonetary, rankIdx);
    let finalLabel = interp.label;
    if (usedLabels.has(finalLabel)) {
      finalLabel = `${interp.label} · Tier ${rankIdx + 1}`;
    }
    usedLabels.add(finalLabel);
    labelMap.set(c.cid, {
      label: finalLabel,
      action: interp.recommendedAction,
      metric: interp.testMetric,
      color: SEGMENT_COLORS[rankIdx % SEGMENT_COLORS.length],
    });
  });

  const customers: CustomerRfmRow[] = baseCustomers.map((c, idx) => {
    const cid = activeRun.assignments[idx];
    const meta = labelMap.get(cid)!;
    return {
      ...c,
      clusterId: rankMap.get(cid) ?? cid,
      segmentLabel: meta.label,
      scaledR: Math.round(scaledR[idx] * 1000) / 1000,
      scaledF: Math.round(scaledF[idx] * 1000) / 1000,
      scaledM: Math.round(scaledM[idx] * 1000) / 1000,
    };
  });

  const profiles: ClusterProfile[] = sortedByMonetary.map((c, rankIdx) => {
    const meta = labelMap.get(c.cid)!;
    const catTotals = new Map<string, number>();
    const regTotals = new Map<string, number>();
    const ageDist: Record<string, number> = {};

    for (const m of c.members) {
      catTotals.set(m.preferredCategory, (catTotals.get(m.preferredCategory) ?? 0) + 1);
      regTotals.set(m.primaryRegion, (regTotals.get(m.primaryRegion) ?? 0) + 1);
      ageDist[m.ageBand] = (ageDist[m.ageBand] ?? 0) + 1;
    }

    return {
      clusterId: rankIdx,
      label: meta.label,
      color: meta.color,
      customerCount: c.members.length,
      sharePct: Math.round((c.members.length / baseCustomers.length) * 1000) / 10,
      meanRecency: Math.round(c.meanRecency * 10) / 10,
      medianRecency: Math.round(median(c.members.map((m) => m.recencyDays)) * 10) / 10,
      meanFrequency: Math.round(c.meanFrequency * 100) / 100,
      medianFrequency: Math.round(median(c.members.map((m) => m.frequency)) * 100) / 100,
      meanMonetary: Math.round(c.meanMonetary),
      medianMonetary: Math.round(median(c.members.map((m) => m.monetary))),
      totalRevenue: Math.round(c.members.reduce((s, m) => s + m.monetary, 0)),
      topCategory: topKey(catTotals),
      topRegion: topKey(regTotals),
      ageDistribution: ageDist,
      recommendedAction: meta.action,
      testMetric: meta.metric,
    };
  });

  return {
    customers,
    profiles,
    elbowData,
    activeSilhouette: Math.round(activeSilhouette * 1000) / 1000,
    activeWcss: Math.round(activeRun.wcss * 100) / 100,
    iterations: activeRun.iterations,
    hasCustomerIds: true,
    isInferredBuyerKey,
    referenceDate,
    scalingMethod,
  };
}

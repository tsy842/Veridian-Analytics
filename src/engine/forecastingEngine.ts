import {
  CleanTransactionRow,
  ForecastConfig,
  ForecastModelId,
  ForecastOutput,
  ModelEvaluation,
  MonthlySeriesPoint,
} from '../types/analytics';
import { addMonths, formatMonthLabel } from '../utils/formatters';

function getValue(p: MonthlySeriesPoint, target: ForecastConfig['target']): number {
  return p[target];
}

function computeMetrics(
  actuals: number[],
  preds: number[]
): { mae: number; rmse: number; mape: number; bias: number } {
  const n = actuals.length;
  if (n === 0) return { mae: 0, rmse: 0, mape: 0, bias: 0 };

  let absSum = 0;
  let sqSum = 0;
  let pctSum = 0;
  let pctCount = 0;
  let biasSum = 0;

  for (let i = 0; i < n; i++) {
    const err = preds[i] - actuals[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    biasSum += err;
    if (Math.abs(actuals[i]) > 1e-6) {
      pctSum += Math.abs(err / actuals[i]) * 100;
      pctCount++;
    }
  }

  return {
    mae: absSum / n,
    rmse: Math.sqrt(sqSum / n),
    mape: pctCount > 0 ? pctSum / pctCount : 0,
    bias: biasSum / n,
  };
}

function fitOLS(X: number[][], y: number[]): number[] {
  // Solve (X^T X + 1e-6 I) beta = X^T y via Gaussian elimination
  const n = X.length;
  const p = X[0].length;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }

  // Tiny ridge penalty on non-intercept features for stability on short series
  for (let j = 1; j < p; j++) {
    XtX[j][j] += 1e-3;
  }

  // Augmented matrix [XtX | Xty]
  const aug = XtX.map((row, i) => [...row, Xty[i]]);
  for (let col = 0; col < p; col++) {
    let maxRow = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[maxRow][col])) maxRow = r;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    const pivot = aug[col][col] || 1e-8;
    for (let j = col; j <= p; j++) aug[col][j] /= pivot;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= p; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row[p]);
}

export function runForecastingEngine(
  cleanRows: CleanTransactionRow[],
  config: ForecastConfig
): ForecastOutput {
  const availableCategories = Array.from(new Set(cleanRows.map((r) => r.category))).sort();
  const availableRegions = Array.from(new Set(cleanRows.map((r) => r.region))).sort();

  const scopedRows = cleanRows.filter((r) => {
    if (config.scopeCategory !== 'ALL' && r.category !== config.scopeCategory) return false;
    if (config.scopeRegion !== 'ALL' && r.region !== config.scopeRegion) return false;
    return true;
  });

  const monthlyMap = new Map<
    string,
    { revenue: number; profit: number; orderIds: Set<string>; quantity: number; isPartial: boolean }
  >();

  for (const r of scopedRows) {
    const entry = monthlyMap.get(r.monthKey) ?? {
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
    if (r.isPartialMonth) entry.isPartial = true;
    monthlyMap.set(r.monthKey, entry);
  }

  const allSeries: MonthlySeriesPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, val]) => ({
      monthKey,
      label: formatMonthLabel(monthKey),
      revenue: Math.round(val.revenue * 100) / 100,
      profit: Math.round(val.profit * 100) / 100,
      orders: val.orderIds.size,
      quantity: val.quantity,
      isPartial: val.isPartial,
    }));

  const excludedMonths: string[] = [];
  const activeSeries = allSeries.filter((p) => {
    if (config.excludePartialMonth && p.isPartial) {
      excludedMonths.push(p.monthKey);
      return false;
    }
    return true;
  });

  if (activeSeries.length < 4) {
    return {
      series: activeSeries,
      trainEndMonth: '',
      testStartMonth: '',
      testEndMonth: '',
      evaluations: [],
      bestModelId: 'naive',
      excludedMonths,
      availableCategories,
      availableRegions,
    };
  }

  const testLen = Math.min(config.testMonths, Math.max(1, activeSeries.length - 4));
  const splitIdx = activeSeries.length - testLen;
  const train = activeSeries.slice(0, splitIdx);
  const test = activeSeries.slice(splitIdx);

  const trainVals = train.map((p) => getValue(p, config.target));
  const testVals = test.map((p) => getValue(p, config.target));
  const allVals = activeSeries.map((p) => getValue(p, config.target));
  const lastMonthKey = activeSeries[activeSeries.length - 1].monthKey;

  const buildModelEval = (
    modelId: ForecastModelId,
    modelName: string,
    description: string,
    predictFn: (history: number[], historyMonths: string[], stepsAhead: number) => number[],
    baselineRmse?: number
  ): ModelEvaluation => {
    // Out-of-sample predictions on chronological test window (no test leakage!)
    const testPreds = predictFn(
      trainVals,
      train.map((t) => t.monthKey),
      testLen
    ).map((v) => Math.max(0, v));

    const metrics = computeMetrics(testVals, testPreds);
    const residualStd = Math.max(metrics.rmse, 1);

    // Refit on full activeSeries to project H future months
    const futureVals = predictFn(
      allVals,
      activeSeries.map((a) => a.monthKey),
      config.horizonMonths
    ).map((v) => Math.max(0, v));

    const futureForecasts = futureVals.map((pred, hIdx) => {
      const mKey = addMonths(lastMonthKey, hIdx + 1);
      // Prediction interval widens with sqrt(h)
      const margin = 1.96 * residualStd * Math.sqrt(1 + hIdx * 0.25);
      return {
        monthKey: mKey,
        label: formatMonthLabel(mKey),
        predicted: Math.round(pred * 100) / 100,
        lower95: Math.max(0, Math.round((pred - margin) * 100) / 100),
        upper95: Math.round((pred + margin) * 100) / 100,
      };
    });

    return {
      modelId,
      modelName,
      description,
      mae: Math.round(metrics.mae * 100) / 100,
      rmse: Math.round(metrics.rmse * 100) / 100,
      mape: Math.round(metrics.mape * 100) / 100,
      bias: Math.round(metrics.bias * 100) / 100,
      beatsBaseline: baselineRmse !== undefined ? metrics.rmse < baselineRmse : false,
      testPredictions: test.map((pt, i) => ({
        monthKey: pt.monthKey,
        actual: testVals[i],
        predicted: Math.round(testPreds[i] * 100) / 100,
        residual: Math.round((testVals[i] - testPreds[i]) * 100) / 100,
      })),
      futureForecasts,
    };
  };

  // 1. Naive Baseline (last observed value carried forward)
  const naiveEval = buildModelEval(
    'naive',
    'Naive Baseline (Last Value)',
    'Carries forward the final training observation as a transparent minimum benchmark.',
    (history, _months, steps) => {
      const last = history[history.length - 1] ?? 0;
      return Array.from({ length: steps }, () => last);
    }
  );

  // 2. Moving Average
  const w = Math.max(2, Math.min(config.maWindow, trainVals.length));
  const maEval = buildModelEval(
    'moving_avg',
    `Moving Average (${w}-Month)`,
    `Smooths local variance using the trailing ${w} chronological observations.`,
    (history, _months, steps) => {
      const buf = [...history];
      const out: number[] = [];
      for (let s = 0; s < steps; s++) {
        const slice = buf.slice(-w);
        const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
        out.push(avg);
        buf.push(avg);
      }
      return out;
    },
    naiveEval.rmse
  );

  // 3. Linear Regression (OLS trend + optional Fourier/Quarter seasonal terms)
  const regEval = buildModelEval(
    'linear_reg',
    config.includeSeasonalityInRegression
      ? 'OLS Regression (Trend + Seasonality)'
      : 'Linear Regression (OLS Trend)',
    config.includeSeasonalityInRegression
      ? 'Fits chronological time index plus harmonic sin/cos seasonal components on training history.'
      : 'Fits ordinary least-squares trend line y = a + b·t on chronological training history.',
    (history, months, steps) => {
      const buildFeatures = (t: number, monthKey: string) => {
        if (!config.includeSeasonalityInRegression) return [1, t];
        const m = Number(monthKey.slice(5, 7)) || 1;
        const angle = (2 * Math.PI * m) / 12;
        return [1, t, Math.sin(angle), Math.cos(angle)];
      };
      const X = history.map((_, idx) => buildFeatures(idx, months[idx]));
      const beta = fitOLS(X, history);
      const lastMonth = months[months.length - 1];
      const out: number[] = [];
      for (let s = 1; s <= steps; s++) {
        const f = buildFeatures(history.length - 1 + s, addMonths(lastMonth, s));
        const pred = f.reduce((acc, val, j) => acc + val * beta[j], 0);
        out.push(pred);
      }
      return out;
    },
    naiveEval.rmse
  );

  // 4. Double Exponential Smoothing (Holt's Linear Trend)
  const alpha = config.holtAlpha;
  const beta = config.holtBeta;
  const holtEval = buildModelEval(
    'holt_exp',
    `Exponential Smoothing (Holt α=${alpha.toFixed(1)}, β=${beta.toFixed(1)})`,
    'Applies exponentially decaying weights to recent observations while tracking local trend slope.',
    (history, _months, steps) => {
      let level = history[0];
      let trend = history.length > 1 ? history[1] - history[0] : 0;
      for (let i = 1; i < history.length; i++) {
        const prevLevel = level;
        level = alpha * history[i] + (1 - alpha) * (level + trend);
        trend = beta * (level - prevLevel) + (1 - beta) * trend;
      }
      return Array.from({ length: steps }, (_, s) => level + (s + 1) * trend);
    },
    naiveEval.rmse
  );

  const evaluations = [naiveEval, maEval, regEval, holtEval];
  const best = [...evaluations].sort((a, b) => a.rmse - b.rmse)[0];

  return {
    series: activeSeries,
    trainEndMonth: train[train.length - 1].monthKey,
    testStartMonth: test[0].monthKey,
    testEndMonth: test[test.length - 1].monthKey,
    evaluations,
    bestModelId: best.modelId,
    excludedMonths,
    availableCategories,
    availableRegions,
  };
}

export function exportForecastToCsv(
  forecast: ForecastOutput,
  selectedModel: ModelEvaluation,
  config: ForecastConfig
): string {
  const escape = (v: string | number | undefined) => {
    const s = String(v ?? '');
    return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  lines.push(
    [
      'Section',
      'Model / Scope',
      'Period / Month',
      'Target',
      'Actual',
      'Predicted',
      'Lower 95%',
      'Upper 95%',
      'MAE',
      'RMSE',
      'MAPE %',
      'Bias',
      'Beats Baseline',
    ].join(',')
  );

  const scopeStr = `${config.scopeCategory} / ${config.scopeRegion}`;

  for (const ev of forecast.evaluations) {
    lines.push(
      [
        'Model Benchmark',
        `${ev.modelName} (${scopeStr})`,
        `${forecast.testStartMonth} to ${forecast.testEndMonth}`,
        config.target,
        '',
        '',
        '',
        '',
        ev.mae.toFixed(2),
        ev.rmse.toFixed(2),
        ev.mape.toFixed(2),
        ev.bias.toFixed(2),
        ev.modelId === 'naive' ? 'Baseline' : ev.beatsBaseline ? 'Yes' : 'No',
      ]
        .map(escape)
        .join(',')
    );
  }

  for (const tp of selectedModel.testPredictions) {
    lines.push(
      [
        'Holdout Backtest',
        selectedModel.modelName,
        tp.monthKey,
        config.target,
        tp.actual.toFixed(2),
        tp.predicted.toFixed(2),
        '',
        '',
        '',
        '',
        '',
        tp.residual.toFixed(2),
        '',
      ]
        .map(escape)
        .join(',')
    );
  }

  for (const ff of selectedModel.futureForecasts) {
    lines.push(
      [
        'Future Projection',
        selectedModel.modelName,
        ff.monthKey,
        config.target,
        '',
        ff.predicted.toFixed(2),
        ff.lower95.toFixed(2),
        ff.upper95.toFixed(2),
        '',
        '',
        '',
        '',
        '',
      ]
        .map(escape)
        .join(',')
    );
  }

  return lines.join('\n');
}

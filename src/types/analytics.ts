export type WorkspaceTab =
  | 'overview'
  | 'pipeline'
  | 'sales'
  | 'customers'
  | 'segmentation'
  | 'forecasting';

export type CategoryName =
  | 'Electronics'
  | 'Furniture'
  | 'Accessories'
  | 'Office Supplies'
  | 'Lifestyle';

export type RegionName = 'West' | 'South' | 'East' | 'Central' | 'North';

export type ChannelName = 'Online' | 'Retail Store' | 'Wholesale';

export type AgeBand = '18-25' | '26-35' | '36-45' | '46+';

export interface RawTransactionRow {
  rowIndex: number;
  orderId: string;
  orderDate: string;
  product: string;
  category: string;
  region: string;
  city: string;
  salesChannel: string;
  salesRep: string;
  quantity: string | number;
  unitPrice: string | number;
  discount: string | number;
  revenue: string | number;
  unitCost: string | number;
  totalCost: string | number;
  profit: string | number;
  customerId?: string;
  customerName?: string;
  ageBand?: string;
  orderTime?: string;
}

export interface CleanTransactionRow {
  rowIndex: number;
  orderId: string;
  orderDate: string; // YYYY-MM-DD
  orderTime: string; // HH:MM
  monthKey: string; // YYYY-MM
  product: string;
  category: CategoryName | string;
  region: RegionName | string;
  city: string;
  salesChannel: ChannelName | string;
  salesRep: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  revenue: number;
  unitCost: number;
  totalCost: number;
  profit: number;
  customerId?: string;
  customerName?: string;
  ageBand?: AgeBand | string;
  isPartialMonth?: boolean;
}

export type ExceptionDisposition =
  | 'auto_corrected'
  | 'excluded_rule'
  | 'manual_review'
  | 'manually_approved'
  | 'manually_excluded';

export interface ExceptionRecord {
  id: string;
  rowIndex: number;
  orderId: string;
  field: string;
  ruleId: string;
  issueType:
    | 'Missing Key'
    | 'Exact Duplicate'
    | 'Inconsistent Category'
    | 'Invalid Date'
    | 'Invalid Numeric Range'
    | 'Revenue/Profit Mismatch';
  rawValue: string;
  suggestedValue: string;
  disposition: ExceptionDisposition;
  reason: string;
  rawRow: RawTransactionRow;
}

export interface ColumnProfile {
  column: string;
  expectedType: 'text' | 'date' | 'numeric' | 'currency' | 'percentage';
  nonNullCount: number;
  missingCount: number;
  distinctCount: number;
  sampleRange: string;
}

export interface PipelineRuleConfig {
  ruleVersion: string;
  trimAndMapCategories: boolean;
  removeExactDuplicates: boolean;
  enforceDateNormalization: boolean;
  enforceNumericRanges: boolean;
  flagRevenueReconciliationMismatch: boolean;
  holdMissingKeysForReview: boolean;
}

export interface PipelineRunLog {
  runId: string;
  timestamp: string;
  sourceName: string;
  ruleVersion: string;
  rowsReceived: number;
  rowsRetained: number;
  autoCorrectedCount: number;
  excludedRuleCount: number;
  manualReviewPendingCount: number;
  criticalFailure: boolean;
  validationSummary: {
    schemaValid: boolean;
    dateRange: string;
    distinctOrderIds: number;
    hasCustomerIds: boolean;
    reconciledRevenue: number;
    reconciledProfit: number;
  };
}

export interface PipelineOutput {
  cleanRows: CleanTransactionRow[];
  exceptions: ExceptionRecord[];
  profiles: ColumnProfile[];
  runLog: PipelineRunLog;
}

export interface DashboardFilters {
  region: string; // 'ALL' or RegionName
  category: string; // 'ALL' or CategoryName
  channel: string; // 'ALL' or ChannelName
  month: string; // 'ALL' or 'YYYY-MM'
  search: string;
}

export interface CustomerRfmRow {
  customerId: string;
  customerName: string;
  ageBand: string;
  primaryRegion: string;
  preferredCategory: string;
  preferredChannel: string;
  lastPurchaseDate: string;
  recencyDays: number;
  frequency: number;
  monetary: number;
  avgOrderValue: number;
  clusterId: number;
  segmentLabel: string;
  scaledR: number;
  scaledF: number;
  scaledM: number;
}

export interface ClusterProfile {
  clusterId: number;
  label: string;
  color: string;
  customerCount: number;
  sharePct: number;
  meanRecency: number;
  medianRecency: number;
  meanFrequency: number;
  medianFrequency: number;
  meanMonetary: number;
  medianMonetary: number;
  totalRevenue: number;
  topCategory: string;
  topRegion: string;
  ageDistribution: Record<string, number>;
  recommendedAction: string;
  testMetric: string;
}

export interface ElbowPoint {
  k: number;
  wcss: number;
  silhouette: number;
}

export type ScalingMethod = 'standard' | 'minmax' | 'robust';

export interface ClusteringResult {
  customers: CustomerRfmRow[];
  profiles: ClusterProfile[];
  elbowData: ElbowPoint[];
  activeSilhouette: number;
  activeWcss: number;
  iterations: number;
  hasCustomerIds: boolean;
  isInferredBuyerKey?: boolean;
  referenceDate: string;
  scalingMethod: ScalingMethod;
}

export type ForecastTarget = 'revenue' | 'profit' | 'orders' | 'quantity';

export type ForecastModelId = 'naive' | 'moving_avg' | 'linear_reg' | 'holt_exp';

export interface ForecastConfig {
  target: ForecastTarget;
  scopeCategory: string;
  scopeRegion: string;
  excludePartialMonth: boolean;
  testMonths: number; // 2..5
  horizonMonths: number; // 1..6
  maWindow: number; // 2..4
  holtAlpha: number; // 0.1..0.9
  holtBeta: number; // 0.1..0.9
  includeSeasonalityInRegression: boolean;
}

export interface MonthlySeriesPoint {
  monthKey: string;
  label: string;
  revenue: number;
  profit: number;
  orders: number;
  quantity: number;
  isPartial: boolean;
}

export interface ModelEvaluation {
  modelId: ForecastModelId;
  modelName: string;
  description: string;
  mae: number;
  rmse: number;
  mape: number;
  bias: number;
  beatsBaseline: boolean;
  testPredictions: { monthKey: string; actual: number; predicted: number; residual: number }[];
  futureForecasts: {
    monthKey: string;
    label: string;
    predicted: number;
    lower95: number;
    upper95: number;
  }[];
}

export interface ForecastOutput {
  series: MonthlySeriesPoint[];
  trainEndMonth: string;
  testStartMonth: string;
  testEndMonth: string;
  evaluations: ModelEvaluation[];
  bestModelId: ForecastModelId;
  excludedMonths: string[];
  availableCategories: string[];
  availableRegions: string[];
}

export interface ThresholdMonitorConfig {
  zThreshold: number; // e.g. 1.5 sigma
  minMonthlyRevenue: number; // INR floor
  minMarginPct: number; // % floor
  excludePartialFromBaseline: boolean;
}

export type AnomalyDirection = 'spike' | 'dip' | 'margin_breach';

export interface KpiAnomalyAlert {
  id: string;
  monthKey: string;
  label: string;
  metric: 'Revenue' | 'Profit Margin' | 'Order Volume';
  direction: AnomalyDirection;
  severity: 'critical' | 'warning' | 'opportunity';
  observedValue: number;
  baselineValue: number;
  deviationPct: number;
  zScore: number;
  isPartialMonth: boolean;
  message: string;
}

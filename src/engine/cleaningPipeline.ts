import {
  CleanTransactionRow,
  ColumnProfile,
  ExceptionRecord,
  PipelineOutput,
  PipelineRuleConfig,
  RawTransactionRow,
} from '../types/analytics';

export const DEFAULT_RULE_CONFIG: PipelineRuleConfig = {
  ruleVersion: 'v1.2.0',
  trimAndMapCategories: true,
  removeExactDuplicates: true,
  enforceDateNormalization: true,
  enforceNumericRanges: true,
  flagRevenueReconciliationMismatch: true,
  holdMissingKeysForReview: true,
};

const CATEGORY_MAP: Record<string, string> = {
  electronics: 'Electronics',
  electronic: 'Electronics',
  furniture: 'Furniture',
  furnitre: 'Furniture',
  accessories: 'Accessories',
  accessory: 'Accessories',
  'office supplies': 'Office Supplies',
  officesupplies: 'Office Supplies',
  lifestyle: 'Lifestyle',
  lifestyl: 'Lifestyle',
};

const CHANNEL_MAP: Record<string, string> = {
  online: 'Online',
  'retail store': 'Retail Store',
  retail: 'Retail Store',
  wholesale: 'Wholesale',
};

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function extractDateAndTime(raw: string): { datePart: string; timePart?: string } {
  const trimmed = String(raw ?? '').trim();
  const tsMatch = /^(.+?)[T\s]+(\d{1,2}:\d{2})(?::\d{2})?(?:\s*(AM|PM))?$/i.exec(trimmed);
  if (tsMatch) {
    let [hh, mm] = tsMatch[2].split(':').map(Number);
    const ampm = tsMatch[3]?.toUpperCase();
    if (ampm === 'PM' && hh < 12) hh += 12;
    if (ampm === 'AM' && hh === 12) hh = 0;
    return {
      datePart: tsMatch[1].trim(),
      timePart: `${String(Math.min(23, hh)).padStart(2, '0')}:${String(Math.min(59, mm)).padStart(2, '0')}`,
    };
  }
  return { datePart: trimmed };
}

function normalizeDate(raw: string): { iso: string | null; wasNormalized: boolean } {
  const { datePart: trimmed, timePart } = extractDateAndTime(raw);
  if (!trimmed) return { iso: null, wasNormalized: false };

  // ISO YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarDate(y, m, d)) {
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      return { iso, wasNormalized: Boolean(timePart) || iso !== trimmed };
    }
    return { iso: null, wasNormalized: false };
  }

  // YYYY.MM.DD or YYYY/MM/DD
  const ymdDot = /^(\d{4})[./](\d{1,2})[./](\d{1,2})$/.exec(trimmed);
  if (ymdDot) {
    const y = Number(ymdDot[1]);
    const m = Number(ymdDot[2]);
    const d = Number(ymdDot[3]);
    if (isValidCalendarDate(y, m, d)) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
    return { iso: null, wasNormalized: false };
  }

  // DD/MM/YYYY, DD-MM-YYYY, or MM/DD/YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(trimmed);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += 2000;

    // Disambiguate DD/MM vs MM/DD
    if (p2 > 12 && isValidCalendarDate(y, p1, p2)) {
      return {
        iso: `${y}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
    if (isValidCalendarDate(y, p2, p1)) {
      return {
        iso: `${y}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
    if (isValidCalendarDate(y, p1, p2)) {
      return {
        iso: `${y}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
    return { iso: null, wasNormalized: false };
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 15-Jan-2025)
  const dMonY = /^(\d{1,2})[\s-]([a-zA-Z]{3,9})[\s,-]+(\d{2,4})$/.exec(trimmed);
  if (dMonY) {
    const d = Number(dMonY[1]);
    const m = MONTH_NAME_MAP[dMonY[2].toLowerCase()];
    let y = Number(dMonY[3]);
    if (y < 100) y += 2000;
    if (m && isValidCalendarDate(y, m, d)) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
  }

  // MMM DD, YYYY (e.g. Jan 15, 2025)
  const monDY = /^([a-zA-Z]{3,9})\s+(\d{1,2}),?\s+(\d{2,4})$/.exec(trimmed);
  if (monDY) {
    const m = MONTH_NAME_MAP[monDY[1].toLowerCase()];
    const d = Number(monDY[2]);
    let y = Number(monDY[3]);
    if (y < 100) y += 2000;
    if (m && isValidCalendarDate(y, m, d)) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
  }

  // Compact YYYYMMDD
  const compactYmd = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (compactYmd) {
    const y = Number(compactYmd[1]);
    const m = Number(compactYmd[2]);
    const d = Number(compactYmd[3]);
    if (isValidCalendarDate(y, m, d)) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        wasNormalized: true,
      };
    }
  }

  // Excel serial number date (roughly years 1995–2064)
  if (/^\d{5}$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial >= 35000 && serial <= 60000) {
      const utcMs = (serial - 25569) * 86400 * 1000;
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) {
        return { iso: dt.toISOString().slice(0, 10), wasNormalized: true };
      }
    }
  }

  // YYYY-MM fallback
  const ymOnly = /^(\d{4})[-/](\d{1,2})$/.exec(trimmed);
  if (ymOnly) {
    const y = Number(ymOnly[1]);
    const m = Number(ymOnly[2]);
    if (isValidCalendarDate(y, m, 1)) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-01`,
        wasNormalized: true,
      };
    }
  }

  return { iso: null, wasNormalized: false };
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseNumeric(val: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  const rawStr = String(val ?? '').trim();
  if (!rawStr) return NaN;
  const lower = rawStr.toLowerCase();
  if (lower === '-' || lower === 'n/a' || lower === 'na' || lower === 'null' || lower === 'none' || lower === 'nil') {
    return NaN;
  }
  const hadPct = rawStr.includes('%');
  const isParenNeg = /^\(.*\)$/.test(rawStr);
  const cleaned = rawStr
    .replace(/^\((.*)\)$/, '$1')
    .replace(/(?:rs\.?|inr|usd|eur|gbp|\/-)/gi, '')
    .replace(/[₹$€£,%\s]/g, '')
    .trim();
  if (!cleaned || !/^[+-]?\d*(?:\.\d+)?$/.test(cleaned) || cleaned === '+' || cleaned === '-' || cleaned === '.') {
    return NaN;
  }
  let num = Number(cleaned);
  if (!Number.isFinite(num)) return NaN;
  if (isParenNeg && num > 0) num = -num;
  return hadPct ? num / 100 : num;
}

export function profileRawRows(rows: RawTransactionRow[]): ColumnProfile[] {
  const fields: { key: keyof RawTransactionRow; label: string; type: ColumnProfile['expectedType'] }[] = [
    { key: 'orderId', label: 'Order ID', type: 'text' },
    { key: 'orderDate', label: 'Order Date', type: 'date' },
    { key: 'product', label: 'Product', type: 'text' },
    { key: 'category', label: 'Category', type: 'text' },
    { key: 'region', label: 'Region', type: 'text' },
    { key: 'salesChannel', label: 'Sales Channel', type: 'text' },
    { key: 'quantity', label: 'Quantity', type: 'numeric' },
    { key: 'discount', label: 'Discount %', type: 'percentage' },
    { key: 'revenue', label: 'Revenue', type: 'currency' },
    { key: 'profit', label: 'Profit', type: 'currency' },
  ];

  return fields.map(({ key, label, type }) => {
    let missing = 0;
    const distinct = new Set<string>();
    const nums: number[] = [];
    const strs: string[] = [];

    for (const r of rows) {
      const rawVal = r[key];
      const str = String(rawVal ?? '').trim();
      if (!str) {
        missing++;
      } else {
        distinct.add(str);
        if (type === 'numeric' || type === 'currency' || type === 'percentage') {
          const n = parseNumeric(rawVal as string | number);
          if (Number.isFinite(n)) nums.push(n);
        } else {
          strs.push(str);
        }
      }
    }

    let sampleRange = '';
    if (nums.length > 0) {
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      sampleRange = `${min.toLocaleString('en-IN')} – ${max.toLocaleString('en-IN')}`;
    } else if (strs.length > 0) {
      const sorted = [...distinct].sort();
      sampleRange =
        sorted.length <= 3
          ? sorted.join(', ')
          : `${sorted[0]} … ${sorted[sorted.length - 1]}`;
    } else {
      sampleRange = 'No valid values';
    }

    return {
      column: label,
      expectedType: type,
      nonNullCount: rows.length - missing,
      missingCount: missing,
      distinctCount: distinct.size,
      sampleRange,
    };
  });
}

export function runCleaningPipeline(
  rawRows: RawTransactionRow[],
  rules: PipelineRuleConfig,
  sourceName: string,
  manualOverrides: Record<string, 'approve' | 'exclude'> = {}
): PipelineOutput {
  const profiles = profileRawRows(rawRows);
  const exceptions: ExceptionRecord[] = [];
  const cleanRows: CleanTransactionRow[] = [];
  const seenExactKeys = new Set<string>();

  let autoCorrectedCount = 0;
  let excludedRuleCount = 0;
  let manualReviewPendingCount = 0;

  if (rawRows.length === 0) {
    return {
      cleanRows: [],
      exceptions: [],
      profiles,
      runLog: {
        runId: `RUN-${Date.now().toString(36).toUpperCase()}`,
        timestamp: new Date().toISOString(),
        sourceName,
        ruleVersion: rules.ruleVersion,
        rowsReceived: 0,
        rowsRetained: 0,
        autoCorrectedCount: 0,
        excludedRuleCount: 0,
        manualReviewPendingCount: 0,
        criticalFailure: true,
        validationSummary: {
          schemaValid: false,
          dateRange: 'Empty input',
          distinctOrderIds: 0,
          hasCustomerIds: false,
          reconciledRevenue: 0,
          reconciledProfit: 0,
        },
      },
    };
  }

  for (const raw of rawRows) {
    const orderId = String(raw.orderId ?? '').trim();
    const product = String(raw.product ?? '').trim();
    const region = String(raw.region ?? '').trim();
    const city = String(raw.city ?? '').trim();
    const salesRep = String(raw.salesRep ?? '').trim();
    const rawCustomerId = raw.customerId ? String(raw.customerId).trim() : '';
    const rawCustomerName = raw.customerName ? String(raw.customerName).trim() : '';
    const customerId =
      rawCustomerId ||
      (rawCustomerName
        ? `CUST-${rawCustomerName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}`
        : undefined);
    const customerName = rawCustomerName || (rawCustomerId || undefined);
    const ageBand = raw.ageBand ? String(raw.ageBand).trim() : undefined;
    const rawTime = String(raw.orderTime ?? '').trim() || (extractDateAndTime(String(raw.orderDate ?? '')).timePart ?? '');
    const timeMatch = /^(\d{1,2}):(\d{2})/.exec(rawTime);
    const orderTime = timeMatch
      ? `${String(Math.min(23, Number(timeMatch[1]))).padStart(2, '0')}:${String(
          Math.min(59, Number(timeMatch[2]))
        ).padStart(2, '0')}`
      : '12:00';

    let category = String(raw.category ?? '').trim();
    let salesChannel = String(raw.salesChannel ?? '').trim();

    // Check R-06: Missing Primary Key (Order ID)
    if (!orderId && rules.holdMissingKeysForReview) {
      const excId = `EXC-${raw.rowIndex}-ORDERID`;
      const override = manualOverrides[excId];
      const disposition =
        override === 'approve'
          ? 'manually_approved'
          : override === 'exclude'
          ? 'manually_excluded'
          : 'manual_review';

      exceptions.push({
        id: excId,
        rowIndex: raw.rowIndex,
        orderId: '(Missing)',
        field: 'Order ID',
        ruleId: 'R-06',
        issueType: 'Missing Key',
        rawValue: '""',
        suggestedValue: `ORD-REV-${raw.rowIndex}`,
        disposition,
        reason: 'Missing required Order ID key; held for human verification rather than fabricating an identifier.',
        rawRow: raw,
      });

      if (disposition === 'manual_review') {
        manualReviewPendingCount++;
        continue;
      }
      if (disposition === 'manually_excluded') {
        excludedRuleCount++;
        continue;
      }
    }

    // Check R-01: Category & Channel Canonical Mapping
    if (rules.trimAndMapCategories) {
      const lowerCat = category.toLowerCase();
      const mappedCat = CATEGORY_MAP[lowerCat];
      if (mappedCat && mappedCat !== raw.category) {
        autoCorrectedCount++;
        exceptions.push({
          id: `EXC-${raw.rowIndex}-CAT`,
          rowIndex: raw.rowIndex,
          orderId: orderId || `ROW-${raw.rowIndex}`,
          field: 'Category',
          ruleId: 'R-01',
          issueType: 'Inconsistent Category',
          rawValue: String(raw.category),
          suggestedValue: mappedCat,
          disposition: 'auto_corrected',
          reason: 'Trimmed whitespace and mapped spelling/casing variant to canonical category.',
          rawRow: raw,
        });
        category = mappedCat;
      }

      const lowerChan = salesChannel.toLowerCase();
      const mappedChan = CHANNEL_MAP[lowerChan];
      if (mappedChan && mappedChan !== raw.salesChannel) {
        autoCorrectedCount++;
        exceptions.push({
          id: `EXC-${raw.rowIndex}-CHAN`,
          rowIndex: raw.rowIndex,
          orderId: orderId || `ROW-${raw.rowIndex}`,
          field: 'Sales Channel',
          ruleId: 'R-01',
          issueType: 'Inconsistent Category',
          rawValue: String(raw.salesChannel),
          suggestedValue: mappedChan,
          disposition: 'auto_corrected',
          reason: 'Standardized sales channel casing/whitespace using canonical channel dictionary.',
          rawRow: raw,
        });
        salesChannel = mappedChan;
      }
    }

    // Check R-03: Date Format Normalization & Validation
    let normalizedDate = String(raw.orderDate ?? '').trim();
    if (rules.enforceDateNormalization) {
      const parsed = normalizeDate(normalizedDate);
      if (!parsed.iso) {
        const excId = `EXC-${raw.rowIndex}-DATE`;
        const override = manualOverrides[excId];
        const disposition =
          override === 'approve'
            ? 'manually_approved'
            : override === 'exclude'
            ? 'manually_excluded'
            : 'manual_review';

        exceptions.push({
          id: excId,
          rowIndex: raw.rowIndex,
          orderId: orderId || `ROW-${raw.rowIndex}`,
          field: 'Order Date',
          ruleId: 'R-03',
          issueType: 'Invalid Date',
          rawValue: String(raw.orderDate),
          suggestedValue: 'Requires valid YYYY-MM-DD',
          disposition,
          reason: 'Unparseable or out-of-calendar date; flagged instead of guessing date.',
          rawRow: raw,
        });

        if (disposition !== 'manually_approved') {
          if (disposition === 'manual_review') manualReviewPendingCount++;
          else excludedRuleCount++;
          continue;
        }
      } else {
        if (parsed.wasNormalized) {
          autoCorrectedCount++;
          exceptions.push({
            id: `EXC-${raw.rowIndex}-DATENORM`,
            rowIndex: raw.rowIndex,
            orderId: orderId || `ROW-${raw.rowIndex}`,
            field: 'Order Date',
            ruleId: 'R-03',
            issueType: 'Invalid Date',
            rawValue: String(raw.orderDate),
            suggestedValue: parsed.iso,
            disposition: 'auto_corrected',
            reason: 'Converted locale date variant to ISO-8601 (YYYY-MM-DD).',
            rawRow: raw,
          });
        }
        normalizedDate = parsed.iso;
      }
    }

    const rawQty = parseNumeric(raw.quantity);
    let quantity = Number.isFinite(rawQty)
      ? rawQty
      : String(raw.quantity ?? '').trim() === ''
        ? 1
        : NaN;

    let unitPrice = parseNumeric(raw.unitPrice);
    let discount = parseNumeric(raw.discount);
    if (!Number.isFinite(discount)) {
      const discText = String(raw.discount ?? '').trim().toLowerCase();
      if (!discText || discText === '-' || discText === 'none' || discText === 'n/a' || discText === 'null') {
        discount = 0;
      }
    }
    if (Number.isFinite(discount) && discount > 1 && discount <= 100 && rules.trimAndMapCategories) {
      autoCorrectedCount++;
      exceptions.push({
        id: `EXC-${raw.rowIndex}-DISCPCT`,
        rowIndex: raw.rowIndex,
        orderId: orderId || `ROW-${raw.rowIndex}`,
        field: 'Discount %',
        ruleId: 'R-01',
        issueType: 'Inconsistent Category',
        rawValue: String(raw.discount),
        suggestedValue: (discount / 100).toFixed(2),
        disposition: 'auto_corrected',
        reason: 'Normalized whole-number percentage discount (0–100) to decimal ratio [0, 1].',
        rawRow: raw,
      });
      discount = discount / 100;
    }

    let revenue = parseNumeric(raw.revenue);
    if (!Number.isFinite(revenue) && Number.isFinite(unitPrice) && Number.isFinite(quantity)) {
      const d = Number.isFinite(discount) ? discount : 0;
      revenue = unitPrice * quantity * (1 - d);
    }
    let unitCost = parseNumeric(raw.unitCost);
    let totalCost = parseNumeric(raw.totalCost);
    let profit = parseNumeric(raw.profit);

    // Derive missing cost/profit safely when Revenue is valid so partial CSVs never produce NaN
    if (Number.isFinite(revenue)) {
      if (!Number.isFinite(totalCost) && Number.isFinite(profit)) {
        totalCost = revenue - profit;
      } else if (!Number.isFinite(profit) && Number.isFinite(totalCost)) {
        profit = revenue - totalCost;
      } else if (!Number.isFinite(totalCost) && !Number.isFinite(profit)) {
        totalCost = Math.round(revenue * 0.72 * 100) / 100;
        profit = Math.round((revenue - totalCost) * 100) / 100;
      }
    }

    // Check R-02: Exact Duplicate Detection respecting data grain
    const exactGrainKey = `${orderId}|${normalizedDate}|${product}|${quantity}|${revenue}`;
    if (rules.removeExactDuplicates && orderId && seenExactKeys.has(exactGrainKey)) {
      excludedRuleCount++;
      exceptions.push({
        id: `EXC-${raw.rowIndex}-DUP`,
        rowIndex: raw.rowIndex,
        orderId,
        field: 'Order ID + Line Grain',
        ruleId: 'R-02',
        issueType: 'Exact Duplicate',
        rawValue: `${orderId} · ${product} · ${revenue}`,
        suggestedValue: 'Remove exact duplicate extract',
        disposition: 'excluded_rule',
        reason: 'Exact repeat of Order ID, Date, Product, Quantity, and Revenue removed per deduplication rule.',
        rawRow: raw,
      });
      continue;
    }
    if (orderId) seenExactKeys.add(exactGrainKey);

    // Check R-04: Numeric Range Validation (Quantity > 0, 0 <= Discount <= 1, finite Revenue)
    if (rules.enforceNumericRanges) {
      if (
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        !Number.isFinite(discount) ||
        discount < 0 ||
        discount > 1 ||
        !Number.isFinite(revenue)
      ) {
        const excId = `EXC-${raw.rowIndex}-RANGE`;
        const override = manualOverrides[excId];
        const disposition =
          override === 'approve'
            ? 'manually_approved'
            : override === 'exclude'
            ? 'manually_excluded'
            : 'manual_review';

        const issueField = !Number.isFinite(revenue)
          ? 'Revenue'
          : !Number.isFinite(quantity) || quantity <= 0
            ? 'Quantity'
            : 'Discount %';
        const rawV =
          issueField === 'Revenue'
            ? String(raw.revenue)
            : issueField === 'Quantity'
              ? String(raw.quantity)
              : String(raw.discount);
        exceptions.push({
          id: excId,
          rowIndex: raw.rowIndex,
          orderId: orderId || `ROW-${raw.rowIndex}`,
          field: issueField,
          ruleId: 'R-04',
          issueType: 'Invalid Numeric Range',
          rawValue: rawV,
          suggestedValue:
            issueField === 'Revenue'
              ? 'Expected finite numeric amount'
              : issueField === 'Quantity'
                ? 'Expected integer > 0'
                : 'Expected ratio in [0, 1]',
          disposition,
          reason:
            issueField === 'Revenue'
              ? 'Unparseable or missing revenue amount; held instead of injecting NaN into totals.'
              : issueField === 'Quantity'
                ? 'Non-positive quantity detected; held for manual verification (possible return vs data entry error).'
                : 'Discount exceeds 100% (1.0); held for review before distorting net revenue.',
          rawRow: raw,
        });

        if (disposition !== 'manually_approved') {
          if (disposition === 'manual_review') manualReviewPendingCount++;
          else excludedRuleCount++;
          continue;
        }
      }
    }

    // Check R-05: Revenue / Profit Accounting Reconciliation
    if (rules.flagRevenueReconciliationMismatch) {
      const safeRevForCheck = Number.isFinite(revenue) ? revenue : 0;
      const safeCostForCheck = Number.isFinite(totalCost) ? totalCost : 0;
      const expectedProfit = safeRevForCheck - safeCostForCheck;
      const profitDiff = Math.abs(profit - expectedProfit);
      if (!Number.isFinite(profit) || !Number.isFinite(revenue) || profit > safeRevForCheck || profitDiff > 5) {
        const excId = `EXC-${raw.rowIndex}-RECON`;
        const override = manualOverrides[excId];
        const disposition =
          override === 'approve'
            ? 'manually_approved'
            : override === 'exclude'
            ? 'manually_excluded'
            : 'manual_review';

        exceptions.push({
          id: excId,
          rowIndex: raw.rowIndex,
          orderId: orderId || `ROW-${raw.rowIndex}`,
          field: 'Profit vs Revenue',
          ruleId: 'R-05',
          issueType: 'Revenue/Profit Mismatch',
          rawValue: `Rev ${Number.isFinite(revenue) ? revenue : 'NaN'} / Profit ${Number.isFinite(profit) ? profit : 'NaN'}`,
          suggestedValue: `Expected Profit ≈ ${expectedProfit.toFixed(2)}`,
          disposition,
          reason: 'Recorded Profit violates Revenue − Total Cost identity or exceeds Revenue.',
          rawRow: raw,
        });

        if (disposition !== 'manually_approved') {
          if (disposition === 'manual_review') manualReviewPendingCount++;
          else excludedRuleCount++;
          continue;
        }
      }
    }

    // Final NaN / Infinity zero-leak guard before pushing clean row
    quantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
    discount = Number.isFinite(discount) ? Math.max(0, Math.min(1, discount)) : 0;
    revenue = Number.isFinite(revenue) ? revenue : 0;
    unitPrice = Number.isFinite(unitPrice) ? unitPrice : revenue / quantity;
    totalCost = Number.isFinite(totalCost)
      ? totalCost
      : Number.isFinite(profit)
        ? revenue - profit
        : Math.round(revenue * 0.72 * 100) / 100;
    profit = Number.isFinite(profit) ? profit : revenue - totalCost;
    unitCost = Number.isFinite(unitCost) ? unitCost : totalCost / quantity;

    const monthKey = normalizedDate.slice(0, 7);
    cleanRows.push({
      rowIndex: raw.rowIndex,
      orderId: orderId || `ORD-REV-${raw.rowIndex}`,
      orderDate: normalizedDate,
      orderTime,
      monthKey,
      product,
      category,
      region,
      city,
      salesChannel,
      salesRep,
      quantity,
      unitPrice,
      discount,
      revenue,
      unitCost,
      totalCost,
      profit,
      customerId,
      customerName,
      ageBand,
      isPartialMonth: false,
    });
  }

  // Dynamically flag trailing partial month if its latest transaction day < 25
  if (cleanRows.length > 0) {
    let maxMonthKey = '';
    let maxDayInLastMonth = 0;
    for (const r of cleanRows) {
      if (r.monthKey > maxMonthKey) {
        maxMonthKey = r.monthKey;
        maxDayInLastMonth = Number(r.orderDate.slice(8, 10)) || 0;
      } else if (r.monthKey === maxMonthKey) {
        const d = Number(r.orderDate.slice(8, 10)) || 0;
        if (d > maxDayInLastMonth) maxDayInLastMonth = d;
      }
    }
    if (maxDayInLastMonth > 0 && maxDayInLastMonth < 25) {
      for (const r of cleanRows) {
        if (r.monthKey === maxMonthKey) r.isPartialMonth = true;
      }
    }
  }

  const dates = cleanRows.map((r) => r.orderDate).filter(Boolean).sort();
  const distinctOrders = new Set(cleanRows.map((r) => r.orderId)).size;
  const hasCustomerIds = cleanRows.some((r) => Boolean(r.customerId));
  const reconciledRevenue = cleanRows.reduce((s, r) => s + r.revenue, 0);
  const reconciledProfit = cleanRows.reduce((s, r) => s + r.profit, 0);

  return {
    cleanRows,
    exceptions,
    profiles,
    runLog: {
      runId: `RUN-${Math.abs(rawRows.length * 7919 + cleanRows.length).toString(36).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      sourceName,
      ruleVersion: rules.ruleVersion,
      rowsReceived: rawRows.length,
      rowsRetained: cleanRows.length,
      autoCorrectedCount,
      excludedRuleCount,
      manualReviewPendingCount,
      criticalFailure: cleanRows.length === 0,
      validationSummary: {
        schemaValid: true,
        dateRange: dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : 'N/A',
        distinctOrderIds: distinctOrders,
        hasCustomerIds,
        reconciledRevenue: Math.round(reconciledRevenue * 100) / 100,
        reconciledProfit: Math.round(reconciledProfit * 100) / 100,
      },
    },
  };
}

export function parseCsvToRawRows(csvText: string): { rows: RawTransactionRow[]; error?: string } {
  const cleanedText = csvText.replace(/^\uFEFF/, '');
  const firstLine = cleanedText.split(/\r?\n/)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter = tabCount > commaCount && tabCount >= semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const lines: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleanedText.length; i++) {
    const ch = cleanedText[i];
    const next = cleanedText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(current);
        current = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(current);
        lines.push(row);
        row = [];
        current = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(current);
        lines.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    lines.push(row);
  }

  const nonEmpty = lines.filter((l) => l.some((c) => c.trim().length > 0));
  if (nonEmpty.length < 2) {
    return { rows: [], error: 'CSV must include a header row and at least one transaction row.' };
  }

  const headers = nonEmpty[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findCol = (candidates: string[], avoidTerms: string[] = []) => {
    for (const c of candidates) {
      const exactIdx = headers.findIndex((h) => h === c);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const c of candidates) {
      const subIdx = headers.findIndex(
        (h) => !avoidTerms.some((bad) => h.includes(bad)) && h.includes(c)
      );
      if (subIdx !== -1) return subIdx;
    }
    return -1;
  };

  const idxOrder = findCol([
    'orderid', 'saleid', 'invoiceid', 'invoiceno', 'transactionid', 'txnid', 'receiptid', 'receiptno', 'admissionno', 'enrollmentno', 'bookingid',
  ]);
  const idxDate = findCol([
    'orderdate', 'admissiondate', 'enrollmentdate', 'saledate', 'deliverydate', 'bookingdate', 'transactiondate', 'purchasedate', 'invoicedate', 'paymentdate', 'feedate', 'salesdate', 'date', 'timestamp',
  ]);
  const idxTime = findCol(['ordertime', 'transactiontime', 'purchasetime', 'saletime', 'admissiontime', 'time']);
  const idxProduct = findCol(
    [
      'productname', 'product', 'carmodel', 'model', 'vehicle', 'course', 'program', 'degree', 'itemname', 'item', 'sku', 'service', 'description',
    ],
    ['id', 'code', 'price', 'cost', 'qty', 'category', 'date', 'time']
  );
  const idxCategory = findCol([
    'category', 'productcategory', 'vehiclesegment', 'vehicletype', 'fueltype', 'department', 'branch', 'stream', 'segment', 'group',
  ]);
  const idxRegion = findCol(['region', 'dealershipregion', 'campus', 'territory', 'zone', 'state', 'area']);
  const idxCity = findCol(['city', 'town', 'location', 'showroom', 'dealership', 'center']);
  const idxChannel = findCol(['saleschannel', 'admissionchannel', 'channel', 'platform', 'source', 'mode']);
  const idxRep = findCol(['salesrepresentative', 'salesexecutive', 'salesrep', 'counselor', 'advisor', 'rep', 'agent', 'cashier', 'staff']);
  const idxQty = findCol(['quantity', 'carssold', 'unitssold', 'vehicles', 'enrollments', 'qty', 'units', 'count']);
  const idxPrice = findCol(
    ['unitprice', 'saleprice', 'onroadprice', 'exshowroom', 'tuitionfee', 'admissionfee', 'price', 'rate', 'mrp'],
    ['cost', 'discount', 'tax', 'profit', 'margin', 'id']
  );
  const idxDisc = findCol(
    ['discountpct', 'discount', 'scholarship', 'concession', 'waiver', 'disc'],
    ['reason', 'code', 'type']
  );
  const idxRev = findCol(
    [
      'revenue', 'netrevenue', 'grosssales', 'totalrevenue', 'admissionfees', 'admissionfee', 'tuitionfee', 'feespaid', 'feeamount', 'fees', 'fee',
      'saleprice', 'onroadprice', 'bookingamount', 'totalamount', 'totalprice',
      'sales', 'collection', 'payment', 'income', 'amount', 'total', 'value',
    ],
    [
      'cost', 'qty', 'quantity', 'id', 'date', 'channel', 'rep', 'executive',
      'person', 'team', 'region', 'type', 'mode', 'tax', 'gst', 'discount',
      'unit', 'units', 'count', 'score', 'margin', 'profit', 'surplus',
    ]
  );
  const idxUnitCost = findCol(['unitcost', 'costprice']);
  const idxTotalCost = findCol(['totalcost', 'cogs', 'expense', 'cost'], ['unit', 'shipping', 'discount', 'id']);
  const idxProfit = findCol(['profit', 'dealerprofit', 'netprofit', 'surplus', 'marginamount', 'earnings']);
  const idxCust = findCol(
    [
      'customerid', 'studentid', 'rollno', 'enrollmentno', 'applicantid', 'ownerid', 'custid', 'buyerid', 'clientid', 'userid', 'memberid', 'accountid',
    ],
    ['order', 'sale', 'txn', 'transaction', 'invoice', 'product', 'item', 'course', 'model']
  );
  const idxCustName = findCol(
    [
      'customername', 'studentname', 'applicantname', 'buyername', 'ownername', 'clientname', 'candidate', 'student', 'customer', 'buyer', 'client', 'accountname', 'email', 'name',
    ],
    [
      'product', 'item', 'category', 'region', 'city', 'channel', 'rep', 'file',
      'course', 'model', 'company', 'department', 'campus', 'showroom', 'dealer',
      'branch', 'segment', 'vendor', 'supplier', 'school', 'college', 'university',
    ]
  );
  const idxAge = findCol(['ageband', 'agegroup', 'age']);

  if (idxDate === -1 || (idxRev === -1 && idxPrice === -1)) {
    return {
      rows: [],
      error: 'Missing required columns: Order Date and Revenue (or Unit Price) must be present.',
    };
  }

  const rows: RawTransactionRow[] = nonEmpty.slice(1).map((cols, i) => {
    const qtyRaw = idxQty >= 0 ? cols[idxQty] ?? '1' : '1';
    const qtyNum = parseNumeric(qtyRaw);
    const safeQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1;

    const discRaw = idxDisc >= 0 ? cols[idxDisc] ?? '0' : '0';
    let discNum = parseNumeric(discRaw);
    if (Number.isFinite(discNum) && discNum > 1 && discNum <= 100) discNum = discNum / 100;
    const safeDisc = Number.isFinite(discNum) && discNum >= 0 && discNum <= 1 ? discNum : 0;

    const priceNum = idxPrice >= 0 ? parseNumeric(cols[idxPrice] ?? '0') : NaN;
    const revRaw =
      idxRev >= 0
        ? cols[idxRev] ?? '0'
        : Number.isFinite(priceNum)
          ? (priceNum * safeQty * (1 - safeDisc)).toFixed(2)
          : '0';
    const revNum = parseNumeric(revRaw);
    const safeRev = Number.isFinite(revNum) ? revNum : 0;

    let totalCostStr = idxTotalCost >= 0 ? cols[idxTotalCost] ?? '0' : '';
    let profitStr = idxProfit >= 0 ? cols[idxProfit] ?? '0' : '';
    const rawUnitCostNum = idxUnitCost >= 0 ? parseNumeric(cols[idxUnitCost] ?? '') : NaN;

    if (idxProfit === -1 && idxTotalCost === -1) {
      const estCost = Number.isFinite(rawUnitCostNum) ? rawUnitCostNum * safeQty : safeRev * 0.72;
      totalCostStr = estCost.toFixed(2);
      profitStr = (safeRev - estCost).toFixed(2);
    } else if (idxProfit >= 0 && idxTotalCost === -1) {
      const pNum = parseNumeric(profitStr);
      totalCostStr = Number.isFinite(rawUnitCostNum)
        ? (rawUnitCostNum * safeQty).toFixed(2)
        : Number.isFinite(pNum)
          ? Math.max(0, safeRev - pNum).toFixed(2)
          : (safeRev * 0.72).toFixed(2);
    } else if (idxTotalCost >= 0 && idxProfit === -1) {
      const cNum = parseNumeric(totalCostStr);
      profitStr = Number.isFinite(cNum) ? (safeRev - cNum).toFixed(2) : (safeRev * 0.28).toFixed(2);
    }

    const totalCostNum = parseNumeric(totalCostStr);
    const unitCostStr =
      idxUnitCost >= 0
        ? cols[idxUnitCost] ?? '0'
        : Number.isFinite(totalCostNum)
          ? (totalCostNum / safeQty).toFixed(2)
          : '0';

    return {
      rowIndex: i + 1,
      orderId: idxOrder >= 0 ? (cols[idxOrder] ?? '') : `ORD-CSV-${String(i + 1).padStart(4, '0')}`,
      orderDate: cols[idxDate] ?? '',
      orderTime: idxTime >= 0 ? cols[idxTime] : undefined,
      product: idxProduct >= 0 ? cols[idxProduct] ?? 'General Product' : 'General Product',
      category: idxCategory >= 0 ? cols[idxCategory] ?? 'Electronics' : 'Electronics',
      region: idxRegion >= 0 ? cols[idxRegion] ?? 'West' : 'West',
      city: idxCity >= 0 ? cols[idxCity] ?? 'Mumbai' : 'Mumbai',
      salesChannel: idxChannel >= 0 ? cols[idxChannel] ?? 'Online' : 'Online',
      salesRep: idxRep >= 0 ? cols[idxRep] ?? 'Unassigned' : 'Unassigned',
      quantity: qtyRaw,
      unitPrice: idxPrice >= 0 ? cols[idxPrice] ?? revRaw : (safeRev / safeQty).toFixed(2),
      discount: discRaw,
      revenue: revRaw,
      unitCost: unitCostStr,
      totalCost: totalCostStr,
      profit: profitStr,
      customerId: idxCust >= 0 ? cols[idxCust] : undefined,
      customerName: idxCustName >= 0 ? cols[idxCustName] : undefined,
      ageBand: idxAge >= 0 ? cols[idxAge] : undefined,
    };
  });

  return { rows };
}

export function exportCleanRowsToCsv(rows: CleanTransactionRow[]): string {
  const headers = [
    'Order ID',
    'Order Date',
    'Order Time',
    'Customer ID',
    'Customer Name',
    'Age Band',
    'Product',
    'Category',
    'Region',
    'City',
    'Sales Channel',
    'Sales Representative',
    'Quantity',
    'Unit Price',
    'Discount %',
    'Revenue',
    'Unit Cost',
    'Total Cost',
    'Profit',
  ];
  const escape = (v: string | number | undefined) => {
    const s = String(v ?? '');
    return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.orderId,
        r.orderDate,
        r.orderTime,
        r.customerId ?? '',
        r.customerName ?? '',
        r.ageBand ?? '',
        r.product,
        r.category,
        r.region,
        r.city,
        r.salesChannel,
        r.salesRep,
        r.quantity,
        r.unitPrice.toFixed(2),
        r.discount.toFixed(2),
        r.revenue.toFixed(2),
        r.unitCost.toFixed(2),
        r.totalCost.toFixed(2),
        r.profit.toFixed(2),
      ]
        .map(escape)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function exportRawRowsToCsv(rows: RawTransactionRow[]): string {
  const headers = [
    'Order ID',
    'Order Date',
    'Order Time',
    'Customer ID',
    'Customer Name',
    'Age Band',
    'Product',
    'Category',
    'Region',
    'City',
    'Sales Channel',
    'Sales Representative',
    'Quantity',
    'Unit Price',
    'Discount %',
    'Revenue',
    'Unit Cost',
    'Total Cost',
    'Profit',
  ];
  const escape = (v: string | number | undefined) => {
    const s = String(v ?? '');
    return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.orderId,
        r.orderDate,
        r.orderTime ?? '',
        r.customerId ?? '',
        r.customerName ?? '',
        r.ageBand ?? '',
        r.product,
        r.category,
        r.region,
        r.city,
        r.salesChannel,
        r.salesRep,
        r.quantity,
        r.unitPrice,
        r.discount,
        r.revenue,
        r.unitCost,
        r.totalCost,
        r.profit,
      ]
        .map(escape)
        .join(',')
    );
  }
  return lines.join('\n');
}


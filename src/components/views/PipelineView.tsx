import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { exportCleanRowsToCsv, exportRawRowsToCsv } from '../../engine/cleaningPipeline';
import {
  ExceptionDisposition,
  PipelineOutput,
  PipelineRuleConfig,
  RawTransactionRow,
} from '../../types/analytics';
import { formatINR, formatNumber } from '../../utils/formatters';

interface PipelineViewProps {
  rawRows: RawTransactionRow[];
  pipeline: PipelineOutput;
  rules: PipelineRuleConfig;
  onUpdateRules: (next: PipelineRuleConfig) => void;
  onResolveException: (excId: string, action: 'approve' | 'exclude' | 'reset') => void;
  onBatchResolveExceptions: (action: 'approve_all' | 'exclude_all' | 'reset_all') => void;
  onUploadCsv: (csvText: string, fileName: string) => { ok: boolean; message: string };
  onResetDataset: () => void;
  sourceName: string;
}

export const PipelineView: React.FC<PipelineViewProps> = ({
  rawRows,
  pipeline,
  rules,
  onUpdateRules,
  onResolveException,
  onBatchResolveExceptions,
  onUploadCsv,
  onResetDataset,
  sourceName,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [excFilter, setExcFilter] = useState<
    'all' | 'manual_review' | 'auto_corrected' | 'excluded_rule'
  >('all');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const { runLog, profiles, exceptions, cleanRows } = pipeline;

  const filteredExceptions = exceptions.filter((e) => {
    if (excFilter === 'all') return true;
    if (excFilter === 'manual_review') {
      return (
        e.disposition === 'manual_review' ||
        e.disposition === 'manually_approved' ||
        e.disposition === 'manually_excluded'
      );
    }
    return e.disposition === excFilter;
  });

  const pendingReviewCount = exceptions.filter((e) => e.disposition === 'manual_review').length;
  const hasManualOverrides = exceptions.some(
    (e) => e.disposition === 'manually_approved' || e.disposition === 'manually_excluded'
  );
  const gatePassed = pendingReviewCount === 0 && !runLog.criticalFailure;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = onUploadCsv(text, file.name);
    setUploadStatus(res.message);
    e.target.value = '';
  };

  const handleDownloadCleanCsv = () => {
    const csv = exportCleanRowsToCsv(cleanRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veridian_cleaned_${runLog.runId.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadRawCsv = () => {
    const csv = exportRawRowsToCsv(rawRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `raw_uncleaned_${sourceName.endsWith('.csv') ? sourceName : 'staging.csv'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAuditJson = () => {
    const payload = {
      runLog,
      activeRules: rules,
      exceptionSummary: {
        totalFlagged: exceptions.length,
        autoCorrected: runLog.autoCorrectedCount,
        excludedByRule: runLog.excludedRuleCount,
        pendingManualReview: pendingReviewCount,
      },
      columnProfiles: profiles,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veridian_pipeline_audit_${runLog.runId.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderDispositionLabel = (d: ExceptionDisposition) => {
    switch (d) {
      case 'auto_corrected':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <Wrench className="w-3.5 h-3.5" /> Auto-Corrected
          </span>
        );
      case 'excluded_rule':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
            <ShieldAlert className="w-3.5 h-3.5" /> Excluded (Rule)
          </span>
        );
      case 'manual_review':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" /> Held for Review
          </span>
        );
      case 'manually_approved':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
            <CheckCircle2 className="w-3.5 h-3.5" /> Manually Approved
          </span>
        );
      case 'manually_excluded':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-400">
            <ShieldAlert className="w-3.5 h-3.5" /> Manually Excluded
          </span>
        );
    }
  };

  const stages = [
    { step: '01', name: 'Data Ingestion', detail: `${formatNumber(runLog.rowsReceived)} raw rows` },
    { step: '02', name: 'Schema Profiling', detail: `${profiles.length} active fields` },
    { step: '03', name: 'Rule Cleaning', detail: `${runLog.autoCorrectedCount} normalized` },
    {
      step: '04',
      name: 'Validation Gate',
      detail: gatePassed ? 'GATE PASSED (0 held)' : `${pendingReviewCount} held for review`,
    },
    { step: '05', name: 'Analytics Feed', detail: `${formatNumber(runLog.rowsRetained)} clean rows ready` },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Stage 01 · Source: {sourceName}</span>
            <span aria-hidden="true">·</span>
            <span>Ruleset {rules.ruleVersion}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                gatePassed
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-amber-700 dark:text-amber-400 font-semibold'
              }
            >
              {gatePassed
                ? 'Validation Gate: PASSED'
                : `Validation Gate: ${pendingReviewCount} Pending Review`}
            </span>
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            Automated Data Cleaning &amp; Reporting Pipeline
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Ingests raw CSV extracts, applies toggleable cleaning rules, quarantines anomalies for
            human sign-off, and exports clean datasets and automated audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            Upload Custom CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadRawCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Download Raw CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadAuditJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            Audit JSON
          </button>
          <button
            type="button"
            onClick={onResetDataset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Feed
          </button>
          <button
            type="button"
            onClick={handleDownloadCleanCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Cleaned CSV
          </button>
        </div>
      </div>

      {uploadStatus && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs px-4 py-2.5 rounded-lg flex items-center justify-between">
          <span>{uploadStatus}</span>
          <button
            type="button"
            onClick={() => setUploadStatus(null)}
            className="text-emerald-800 dark:text-emerald-300 font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 5-Stage Process Diagram Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {stages.map((st, idx) => (
            <div
              key={st.step}
              className="relative p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>STAGE {st.step}</span>
                {idx < stages.length - 1 && (
                  <span className="hidden sm:inline text-slate-400 dark:text-slate-500">→</span>
                )}
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {st.name}
              </div>
              <div
                className={`text-xs font-mono tabular-nums mt-1 ${
                  st.step === '04'
                    ? gatePassed
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-amber-700 dark:text-amber-400 font-semibold'
                    : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {st.detail}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rows Received (Raw)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatNumber(runLog.rowsReceived)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rows Retained (Clean)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatNumber(runLog.rowsRetained)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Auto-Corrected</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {formatNumber(runLog.autoCorrectedCount)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Excluded (Duplicates/Rules)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200 mt-1">
            {formatNumber(runLog.excludedRuleCount)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Held for Manual Review</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              pendingReviewCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatNumber(pendingReviewCount)}
          </div>
        </div>
      </div>

      {/* Rule Configuration + Run Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Versioned Cleaning Rules ({rules.ruleVersion})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
            Toggle rules to test their real-time effect on retained rows, BI totals, buyer trees,
            segments, and forecasts.
          </p>
          <div className="space-y-3">
            {[
              {
                key: 'trimAndMapCategories' as const,
                id: 'R-01',
                title: 'Canonical Category & Channel Mapping',
                desc: 'Trims whitespace and normalizes typos (e.g., "Furnitre" → "Furniture").',
              },
              {
                key: 'removeExactDuplicates' as const,
                id: 'R-02',
                title: 'Grain-Aware Exact Deduplication',
                desc: 'Removes exact repeated rows matching Order ID, Date, Product, Qty & Revenue.',
              },
              {
                key: 'enforceDateNormalization' as const,
                id: 'R-03',
                title: 'ISO Date Parsing & Validation',
                desc: 'Normalizes DD/MM/YYYY and YYYY.MM.DD; flags impossible calendar dates.',
              },
              {
                key: 'enforceNumericRanges' as const,
                id: 'R-04',
                title: 'Quantity (>0) & Discount [0, 1] Guard',
                desc: 'Holds negative quantities or >100% discounts for human verification.',
              },
              {
                key: 'flagRevenueReconciliationMismatch' as const,
                id: 'R-05',
                title: 'Profit vs Revenue Reconciliation',
                desc: 'Flags rows where Profit > Revenue or violates Revenue − Total Cost.',
              },
              {
                key: 'holdMissingKeysForReview' as const,
                id: 'R-06',
                title: 'Missing Primary Key Quarantine',
                desc: 'Holds rows missing Order ID instead of silently fabricating identifiers.',
              },
            ].map((rule) => (
              <label
                key={rule.key}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
              >
                <input
                  type="checkbox"
                  checked={rules[rule.key]}
                  onChange={(e) =>
                    onUpdateRules({ ...rules, [rule.key]: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-700 focus:ring-emerald-600"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-1.5">
                      {rule.id}
                    </span>
                    {rule.title}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rule.desc}</p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Raw Data Profiling Table */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Pre-Cleaning Source Profiling &amp; Run Summary
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Run ID: <span className="font-mono">{runLog.runId}</span> · Reconciled Revenue:{' '}
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {formatINR(runLog.validationSummary.reconciledRevenue, 2)}
                </span>{' '}
                · Distinct Orders:{' '}
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {formatNumber(runLog.validationSummary.distinctOrderIds)}
                </span>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Field</th>
                  <th className="py-2 px-3">Expected Type</th>
                  <th className="py-2 px-3 text-right">Non-Null</th>
                  <th className="py-2 px-3 text-right">Missing</th>
                  <th className="py-2 px-3 text-right">Distinct</th>
                  <th className="py-2 pl-3">Observed Range / Sample</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {profiles.map((p) => (
                  <tr key={p.column} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">
                      {p.column}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                      {p.expectedType}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(p.nonNullCount)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums ${
                        p.missingCount > 0
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {p.missingCount}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(p.distinctCount)}
                    </td>
                    <td className="py-2 pl-3 font-mono text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                      {p.sampleRange}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Exception Log & Manual Review Queue */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Audit Exception Log &amp; Human Review Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Approve or exclude held anomalies individually or in batch to update all downstream KPIs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            {pendingReviewCount > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onBatchResolveExceptions('approve_all')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Approve All Held ({pendingReviewCount})
                </button>
                <button
                  type="button"
                  onClick={() => onBatchResolveExceptions('exclude_all')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Exclude All Held
                </button>
              </>
            )}
            {hasManualOverrides && (
              <button
                type="button"
                onClick={() => onBatchResolveExceptions('reset_all')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Reset Overrides
              </button>
            )}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {[
                { id: 'all' as const, label: `All (${exceptions.length})` },
                {
                  id: 'manual_review' as const,
                  label: `Manual Queue (${
                    exceptions.filter((e) =>
                      ['manual_review', 'manually_approved', 'manually_excluded'].includes(
                        e.disposition
                      )
                    ).length
                  })`,
                },
                { id: 'auto_corrected' as const, label: `Auto-Fixed (${runLog.autoCorrectedCount})` },
                { id: 'excluded_rule' as const, label: `Excluded (${runLog.excludedRuleCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setExcFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    excFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredExceptions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No exceptions recorded under this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Row</th>
                  <th className="py-2.5 px-3">Order ID</th>
                  <th className="py-2.5 px-3">Rule · Issue</th>
                  <th className="py-2.5 px-3">Raw Value</th>
                  <th className="py-2.5 px-3">Treatment / Suggested</th>
                  <th className="py-2.5 px-3">Disposition</th>
                  <th className="py-2.5 pl-3 text-right no-print">Reviewer Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredExceptions.map((exc) => {
                  const isReviewable =
                    exc.disposition === 'manual_review' ||
                    exc.disposition === 'manually_approved' ||
                    exc.disposition === 'manually_excluded';
                  return (
                    <tr
                      key={exc.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top"
                    >
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        #{exc.rowIndex}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800 dark:text-slate-200">
                        {exc.orderId}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-emerald-700 dark:text-emerald-400 mr-1">
                            {exc.ruleId}
                          </span>
                          {exc.issueType}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs">
                          {exc.reason}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-rose-700 dark:text-rose-400">
                        {exc.rawValue}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                        {exc.suggestedValue}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderDispositionLabel(exc.disposition)}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap no-print">
                        {isReviewable ? (
                          <div className="inline-flex items-center gap-1.5">
                            {exc.disposition !== 'manually_approved' && (
                              <button
                                type="button"
                                onClick={() => onResolveException(exc.id, 'approve')}
                                className="px-2 py-1 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                              >
                                Approve Row
                              </button>
                            )}
                            {exc.disposition !== 'manually_excluded' && (
                              <button
                                type="button"
                                onClick={() => onResolveException(exc.id, 'exclude')}
                                className="px-2 py-1 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                Exclude
                              </button>
                            )}
                            {exc.disposition !== 'manual_review' && (
                              <button
                                type="button"
                                onClick={() => onResolveException(exc.id, 'reset')}
                                className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            Automated
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

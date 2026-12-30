import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileJson,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  CanonImportMode,
  CanonImportSummary,
  CanonSyncResult,
  CodexCanonSnapshot,
  DbSchemaReport,
} from '../types';

interface CanonSyncPanelProps {
  totalItemsCount: number;
  publishedItemsCount: number;
  versionsCount: number;
  onDataUpdated: (message: string) => Promise<void>;
}

export const CanonSyncPanel: React.FC<CanonSyncPanelProps> = ({
  totalItemsCount,
  publishedItemsCount,
  versionsCount,
  onDataUpdated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [includeNonPublished, setIncludeNonPublished] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isSyncingSeed, setIsSyncingSeed] = useState(false);
  const [syncResult, setSyncResult] = useState<CanonSyncResult | null>(null);

  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parsedSnapshot, setParsedSnapshot] = useState<CodexCanonSnapshot | null>(null);
  const [importMode, setImportMode] = useState<CanonImportMode>('additive');
  const [previewSummary, setPreviewSummary] = useState<CanonImportSummary | null>(null);
  const [appliedSummary, setAppliedSummary] = useState<CanonImportSummary | null>(null);
  const [isCheckingPreview, setIsCheckingPreview] = useState(false);
  const [isApplyingImport, setIsApplyingImport] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [schemaReport, setSchemaReport] = useState<DbSchemaReport | null>(null);
  const [isInspectingSchema, setIsInspectingSchema] = useState(false);
  const [schemaCopied, setSchemaCopied] = useState(false);
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});

  const handleExportSnapshot = async () => {
    setErrorMsg(null);
    setIsExporting(true);
    try {
      const res = await fetch(
        `/api/admin/canon/export?includeNonPublished=${includeNonPublished ? 'true' : 'false'}`,
        { credentials: 'include' }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Could not export canon snapshot.');
      }
      const snapshot = (await res.json()) as CodexCanonSnapshot;
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `codex-canon-snapshot-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const runDryRunPreview = async (
    snapshot: CodexCanonSnapshot,
    mode: CanonImportMode
  ) => {
    setErrorMsg(null);
    setAppliedSummary(null);
    setIsCheckingPreview(true);
    try {
      const res = await fetch('/api/admin/canon/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot, mode, dryRun: true }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        summary?: CanonImportSummary;
        error?: string;
      };
      if (!res.ok || !payload.summary) {
        throw new Error(payload.error || 'Could not preview snapshot.');
      }
      setPreviewSummary(payload.summary);
    } catch (err) {
      setPreviewSummary(null);
      setErrorMsg(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setIsCheckingPreview(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setAppliedSummary(null);
    setPreviewSummary(null);
    setSelectedFileName(file.name);

    try {
      const text = await file.text();
      const json = JSON.parse(text) as CodexCanonSnapshot;
      setParsedSnapshot(json);
      await runDryRunPreview(json, importMode);
    } catch {
      setParsedSnapshot(null);
      setErrorMsg('The selected file is not valid JSON.');
    }
  };

  const handleModeChange = async (nextMode: CanonImportMode) => {
    setImportMode(nextMode);
    if (parsedSnapshot) {
      await runDryRunPreview(parsedSnapshot, nextMode);
    }
  };

  const handleApplyImport = async () => {
    if (!parsedSnapshot) return;
    setErrorMsg(null);
    setIsApplyingImport(true);
    try {
      const res = await fetch('/api/admin/canon/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot: parsedSnapshot,
          mode: importMode,
          dryRun: false,
          batchLabel: selectedFileName ?? 'Canon Snapshot Import',
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        summary?: CanonImportSummary;
        error?: string;
      };
      if (!res.ok || !payload.summary) {
        throw new Error(payload.error || 'Snapshot import failed.');
      }
      setAppliedSummary(payload.summary);
      setPreviewSummary(null);
      await onDataUpdated(
        `Imported snapshot: +${payload.summary.itemsAdded} added, ${payload.summary.itemsUpdated} updated.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setIsApplyingImport(false);
    }
  };

  const handleSyncSeed = async () => {
    setErrorMsg(null);
    setSyncResult(null);
    setIsSyncingSeed(true);
    try {
      const res = await fetch('/api/admin/canon/sync-seed', {
        method: 'POST',
        credentials: 'include',
      });
      const payload = (await res.json().catch(() => ({}))) as {
        result?: CanonSyncResult;
        error?: string;
      };
      if (!res.ok || !payload.result) {
        throw new Error(payload.error || 'Could not sync bundled canon.');
      }
      setSyncResult(payload.result);
      await onDataUpdated(
        payload.result.itemsAdded > 0
          ? `Synced ${payload.result.itemsAdded} missing bundled canon item(s).`
          : 'All bundled canon items are already present.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Canon sync failed.');
    } finally {
      setIsSyncingSeed(false);
    }
  };

  const handleInspectSchema = async () => {
    setErrorMsg(null);
    setSchemaCopied(false);
    setIsInspectingSchema(true);
    try {
      const res = await fetch('/api/admin/db/schema', { credentials: 'include' });
      const payload = (await res.json().catch(() => ({}))) as DbSchemaReport & {
        error?: string;
      };
      if (!res.ok || !Array.isArray(payload.tables)) {
        throw new Error(payload.error || 'Could not inspect database schema.');
      }
      setSchemaReport(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Schema inspection failed.');
    } finally {
      setIsInspectingSchema(false);
    }
  };

  const handleCopySchemaJson = async () => {
    if (!schemaReport) return;
    setErrorMsg(null);
    try {
      await navigator.clipboard.writeText(JSON.stringify(schemaReport, null, 2));
      setSchemaCopied(true);
      window.setTimeout(() => setSchemaCopied(false), 2000);
    } catch {
      setErrorMsg('Could not copy schema JSON to clipboard. Use Download JSON instead.');
    }
  };

  const handleDownloadSchemaJson = () => {
    if (!schemaReport) return;
    const blob = new Blob([JSON.stringify(schemaReport, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = schemaReport.inspectedAt.slice(0, 10);
    a.href = url;
    a.download = `codex-db-schema-${schemaReport.environment}-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toggleTableExpanded = (tableName: string) => {
    setExpandedTables((prev) => ({ ...prev, [tableName]: !prev[tableName] }));
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
            Database Ruleset Items
          </p>
          <p className="mt-1 font-serif text-2xl font-bold text-[#1C1917] tabular-nums">
            {totalItemsCount}
          </p>
          <p className="text-xs text-[#6B6560]">
            {publishedItemsCount} Published · {totalItemsCount - publishedItemsCount} non-published
          </p>
        </div>

        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
            Ruleset Editions
          </p>
          <p className="mt-1 font-serif text-2xl font-bold text-[#1C1917] tabular-nums">
            {versionsCount}
          </p>
          <p className="text-xs text-[#6B6560]">Active, Draft &amp; Archived versions</p>
        </div>

        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
            Promotion Boundary
          </p>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
            <ShieldCheck className="h-4 w-4 text-[#800020]" />
            <span>Canon Only (No User PII)</span>
          </div>
          <p className="mt-0.5 text-xs text-[#6B6560]">
            User accounts &amp; sessions stay isolated per environment.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-3 text-xs text-[#991B1B]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Export Snapshot */}
        <section className="flex flex-col justify-between space-y-4 rounded-sm border border-[#EBE6DF] bg-white p-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[#800020]">
              <Download className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                1. Export Canon Snapshot
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#444444]">
              Download verified ruleset items, editions, changelogs, role definitions, and page access restrictions from this environment (for example, from <strong>Preview</strong> once your ruleset is ready to promote to <strong>Production</strong>).
            </p>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 text-xs text-[#1C1917]">
              <input
                type="checkbox"
                checked={includeNonPublished}
                onChange={(e) => setIncludeNonPublished(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#800020]"
              />
              <span>
                Include <span className="font-mono">Draft</span>,{' '}
                <span className="font-mono">Under Review</span>,{' '}
                <span className="font-mono">Approved</span>, and{' '}
                <span className="font-mono">Archived</span> items
                <span className="mt-0.5 block text-[11px] text-[#6B6560]">
                  Leave unchecked to export Published canon only.
                </span>
              </span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void handleExportSnapshot()}
            disabled={isExporting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[#800020] bg-[#800020] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016] disabled:opacity-50"
          >
            <FileJson className="h-4 w-4" />
            <span>
              {isExporting ? 'Preparing Snapshot...' : 'Download Canon Snapshot (.json)'}
            </span>
          </button>
        </section>

        {/* Import Snapshot */}
        <section className="space-y-4 rounded-sm border border-[#EBE6DF] bg-white p-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#800020]">
              <Upload className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                2. Import Canon Snapshot
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#444444]">
              Load a snapshot JSON file exported from Preview or another Codex environment. Every imported item lands as <span className="font-mono font-semibold text-[#1C1917]">Draft</span> in a tracked <span className="font-mono">import_batches</span> record, with a dry-run diff before anything is written.
            </p>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 text-xs text-[#1C1917]">
              <input
                type="radio"
                name="canon-import-mode"
                checked={importMode === 'additive'}
                onChange={() => void handleModeChange('additive')}
                className="mt-0.5 h-3.5 w-3.5 accent-[#800020]"
              />
              <span>
                <strong>Add Missing Only (Non-Destructive)</strong>
                <span className="mt-0.5 block text-[11px] text-[#6B6560]">
                  Inserts new records only; leaves all existing items and edits untouched.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 text-xs text-[#1C1917]">
              <input
                type="radio"
                name="canon-import-mode"
                checked={importMode === 'upsert'}
                onChange={() => void handleModeChange('upsert')}
                className="mt-0.5 h-3.5 w-3.5 accent-[#800020]"
              />
              <span>
                <strong>Update Existing + Add Missing</strong>
                <span className="mt-0.5 block text-[11px] text-[#6B6560]">
                  Inserts new items and updates matching rules/versions from the snapshot. Never deletes items or touches user accounts.
                </span>
              </span>
            </label>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#800020]/40"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>
              {selectedFileName ? `Selected: ${selectedFileName}` : 'Choose Snapshot JSON File...'}
            </span>
          </button>

          {isCheckingPreview && (
            <p className="font-mono text-[11px] text-[#6B6560]">
              Calculating dry-run diff against database...
            </p>
          )}

          {previewSummary && (
            <div className="space-y-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                Dry-Run Preview ({previewSummary.mode === 'additive' ? 'Add Missing' : 'Upsert'})
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs text-[#444444]">
                <div>
                  <span className="font-semibold text-[#1C1917]">Items:</span>{' '}
                  +{previewSummary.itemsAdded} new, ~{previewSummary.itemsUpdated} updated,{' '}
                  {previewSummary.itemsSkipped} skipped
                </div>
                <div>
                  <span className="font-semibold text-[#1C1917]">Versions:</span>{' '}
                  +{previewSummary.versionsAdded} new, ~{previewSummary.versionsUpdated} updated
                </div>
                <div>
                  <span className="font-semibold text-[#1C1917]">Changelogs:</span>{' '}
                  +{previewSummary.changelogsAdded} new, ~{previewSummary.changelogsUpdated} updated
                </div>
                <div>
                  <span className="font-semibold text-[#1C1917]">Roles:</span>{' '}
                  +{previewSummary.rolesAdded} new, ~{previewSummary.rolesUpdated} updated
                </div>
                <div className="col-span-2">
                  <span className="font-semibold text-[#1C1917]">Page Access:</span>{' '}
                  +{previewSummary.pageAccessAdded} new, ~{previewSummary.pageAccessUpdated} updated
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleApplyImport()}
                disabled={
                  isApplyingImport ||
                  (previewSummary.itemsAdded === 0 &&
                    previewSummary.itemsUpdated === 0 &&
                    previewSummary.versionsAdded === 0 &&
                    previewSummary.versionsUpdated === 0 &&
                    previewSummary.changelogsAdded === 0 &&
                    previewSummary.changelogsUpdated === 0 &&
                    previewSummary.rolesAdded === 0 &&
                    previewSummary.rolesUpdated === 0 &&
                    previewSummary.pageAccessAdded === 0 &&
                    previewSummary.pageAccessUpdated === 0)
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#800020] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#650016] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" />
                <span>
                  {isApplyingImport ? 'Applying Snapshot...' : 'Apply Snapshot to Database'}
                </span>
              </button>
            </div>
          )}

          {appliedSummary && (
            <div className="flex items-start gap-2.5 rounded-sm border border-[#16A34A]/30 bg-[#16A34A]/5 px-3.5 py-3 text-xs text-[#15803D]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Snapshot Applied</p>
                <p>
                  Items: +{appliedSummary.itemsAdded} added, ~{appliedSummary.itemsUpdated} updated,{' '}
                  {appliedSummary.itemsSkipped} unchanged
                  {(appliedSummary.pageAccessAdded > 0 || appliedSummary.pageAccessUpdated > 0) &&
                    ` · Page Access: +${appliedSummary.pageAccessAdded} added, ~${appliedSummary.pageAccessUpdated} updated`}
                  .
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bundled Canon Additive Sync */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-6">
        <div className="max-w-2xl space-y-1">
          <h2 className="font-serif text-lg font-semibold text-[#1C1917]">
            Sync Missing Bundled Canon Entries
          </h2>
          <p className="text-xs leading-relaxed text-[#6B6560]">
            Safely inserts any newly released built-in canon items or editions from the app codebase (<span className="font-mono">ON CONFLICT DO NOTHING</span>) without overwriting or removing existing database records.
          </p>
          {syncResult && (
            <p className="pt-1 font-mono text-[11px] text-[#800020]">
              Result: +{syncResult.itemsAdded} items, +{syncResult.versionsAdded} versions, +
              {syncResult.changelogsAdded} changelogs, +{syncResult.rolesAdded} roles added.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleSyncSeed()}
          disabled={isSyncingSeed}
          className="inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncingSeed ? 'animate-spin' : ''}`} />
          <span>{isSyncingSeed ? 'Syncing...' : 'Sync Missing Bundled Canon'}</span>
        </button>
      </section>

      {/* Read-Only Database Schema Inspector */}
      <section className="space-y-4 rounded-sm border border-[#EBE6DF] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1">
            <h2 className="font-serif text-lg font-semibold text-[#1C1917]">
              Database Schema Inspector (Read-Only)
            </h2>
            <p className="text-xs leading-relaxed text-[#6B6560]">
              Queries live table structure, columns, constraints, indexes, and row counts from{' '}
              <span className="font-mono">GET /api/admin/db/schema</span> without mutating the
              database or exposing any user rows or credentials.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {schemaReport && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopySchemaJson()}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#800020]/50 hover:text-[#800020]"
                >
                  {schemaCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#15803D]" />
                      <span className="text-[#15803D]">Copied JSON</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy JSON</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSchemaJson}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#800020]/50 hover:text-[#800020]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download JSON</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleInspectSchema()}
              disabled={isInspectingSchema}
              className="inline-flex items-center gap-2 rounded-sm bg-[#800020] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#650016] disabled:opacity-50"
            >
              <Database className={`h-3.5 w-3.5 ${isInspectingSchema ? 'animate-pulse' : ''}`} />
              <span>{isInspectingSchema ? 'Inspecting...' : 'Inspect Live Schema'}</span>
            </button>
          </div>
        </div>

        {schemaReport && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-2.5 font-mono text-[11px] text-[#444444]">
              <span>
                env: <strong className="text-[#1C1917]">{schemaReport.environment}</strong>
              </span>
              <span>
                schema: <strong className="text-[#1C1917]">{schemaReport.schema}</strong>
              </span>
              <span>
                tables: <strong className="text-[#1C1917] tabular-nums">{schemaReport.tableCount}</strong>
              </span>
              <span>
                total rows:{' '}
                <strong className="text-[#1C1917] tabular-nums">{schemaReport.totalRows}</strong>
              </span>
              <span className="text-[#6B6560]">
                checked: {new Date(schemaReport.inspectedAt).toLocaleString()}
              </span>
            </div>

            <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF]">
              {schemaReport.tables.map((table) => {
                const isExpanded = Boolean(expandedTables[table.name]);
                return (
                  <div key={table.name}>
                    <button
                      type="button"
                      onClick={() => toggleTableExpanded(table.name)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#FAF9F7]"
                    >
                      <div className="flex items-center gap-2">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#6B6560]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[#6B6560]" />
                        )}
                        <span className="font-mono text-xs font-semibold text-[#1C1917]">
                          {table.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#6B6560] tabular-nums">
                        <span>{table.rowCount} rows</span>
                        <span>{table.columns.length} cols</span>
                        <span>{table.constraints.length} constraints</span>
                        <span>{table.indexes.length} idx</span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="space-y-3 border-t border-[#EBE6DF] bg-[#FAF9F7] px-4 py-3 text-[11px]">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left font-mono">
                            <thead>
                              <tr className="border-b border-[#EBE6DF] text-[10px] uppercase tracking-wider text-[#6B6560]">
                                <th className="py-1 pr-4">Column</th>
                                <th className="py-1 pr-4">Type</th>
                                <th className="py-1 pr-4">Nullable</th>
                                <th className="py-1">Default</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EBE6DF]/60">
                              {table.columns.map((col) => (
                                <tr key={col.name}>
                                  <td className="py-1 pr-4 font-semibold text-[#1C1917]">
                                    {col.name}
                                  </td>
                                  <td className="py-1 pr-4 text-[#800020]">{col.udtName}</td>
                                  <td className="py-1 pr-4 text-[#6B6560]">
                                    {col.nullable ? 'yes' : 'no'}
                                  </td>
                                  <td className="py-1 text-[#6B6560]">
                                    {col.defaultValue ?? '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {table.constraints.length > 0 && (
                          <div className="space-y-1">
                            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                              Constraints
                            </p>
                            <ul className="space-y-0.5 font-mono text-[11px] text-[#444444]">
                              {table.constraints.map((con) => (
                                <li key={con.name} className="break-all">
                                  <span className="font-semibold text-[#1C1917]">{con.name}</span>:{' '}
                                  {con.definition}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {table.indexes.length > 0 && (
                          <div className="space-y-1">
                            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                              Indexes
                            </p>
                            <ul className="space-y-0.5 font-mono text-[11px] text-[#444444]">
                              {table.indexes.map((idx) => (
                                <li key={idx.name} className="break-all">
                                  <span className="font-semibold text-[#1C1917]">{idx.name}</span>:{' '}
                                  {idx.definition}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

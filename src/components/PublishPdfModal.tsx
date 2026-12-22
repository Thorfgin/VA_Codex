import React, { useEffect, useState } from 'react';
import { FileText, X, Check, Download } from 'lucide-react';
import { RoleDefinition, RulesetItem, User, hasPermission } from '../types';
import { PdfExportOptions, PdfExportResult, publishRulesToPdf } from '../utils/pdfExport';

interface PublishPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: RulesetItem[];
  currentUser: User;
  roleDefinitions?: RoleDefinition[];
}

export const PublishPdfModal: React.FC<PublishPdfModalProps> = ({
  isOpen,
  onClose,
  items,
  currentUser,
  roleDefinitions,
}) => {
  const canViewDrafts = hasPermission(currentUser, 'view_drafts', roleDefinitions);

  const [edition, setEdition] = useState<PdfExportOptions['edition']>('All');
  const [includeDrafts, setIncludeDrafts] = useState(false);
  const [includeEnglish, setIncludeEnglish] = useState(true);
  const [includeCoverSummary, setIncludeCoverSummary] = useState(true);
  const [result, setResult] = useState<PdfExportResult | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setResult(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const effectiveIncludeDrafts = canViewDrafts ? includeDrafts : false;

  const previewCount = items.filter((item) => {
    const editionMatch = edition === 'All' || item.version === edition;
    const draftMatch =
      effectiveIncludeDrafts || (item.status !== 'Draft' && item.status !== 'Under Review');
    return editionMatch && draftMatch;
  }).length;

  const handlePublish = () => {
    const exportResult = publishRulesToPdf(
      items,
      {
        edition,
        includeDrafts: effectiveIncludeDrafts,
        includeEnglish,
        includeCoverSummary,
      },
      currentUser.name
    );
    setResult(exportResult);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-pdf-title"
    >
      <div
        className="w-full max-w-lg rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#EBE6DF] px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] text-[#800020]">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h2 id="publish-pdf-title" className="font-serif text-2xl font-semibold text-[#1C1917]">
                Publish Rulebook PDF
              </h2>
              <p className="text-xs text-[#6B6560]">
                Generate a formatted Vortex Adventures reference document.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close publish dialog"
            className="rounded-sm p-1.5 text-[#6B6560] transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-6 px-6 py-6">
          {/* Edition selection */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6560]">
              Edition Scope
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['All', 'V06', 'V07-Draft'] as PdfExportOptions['edition'][]).map((option) => {
                const isSelected = edition === option;
                const disabled = option === 'V07-Draft' && !canViewDrafts;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={disabled}
                    onClick={() => setEdition(option)}
                    className={`rounded-sm border px-3 py-2.5 text-center text-xs font-medium transition-colors ${
                      isSelected
                        ? 'border-[#800020] bg-[#800020] text-white'
                        : disabled
                        ? 'cursor-not-allowed border-[#EBE6DF] bg-[#FAF9F7] text-[#A8A29E]'
                        : 'border-[#EBE6DF] bg-white text-[#1C1917] hover:border-[#800020]/50 hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {option === 'All' ? 'All Editions' : option}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Options */}
          <div className="space-y-3 border-t border-[#EBE6DF] pt-5">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={includeCoverSummary}
                onChange={(e) => setIncludeCoverSummary(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#800020]"
              />
              <div>
                <span className="block text-sm font-medium text-[#1C1917]">
                  Include cover summary &amp; counts
                </span>
                <span className="block text-xs text-[#6B6560]">
                  Adds an overview block with publication date, compiler name, and status totals.
                </span>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={includeEnglish}
                onChange={(e) => setIncludeEnglish(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#800020]"
              />
              <div>
                <span className="block text-sm font-medium text-[#1C1917]">
                  Include English subtexts
                </span>
                <span className="block text-xs text-[#6B6560]">
                  Prints bilingual English translations beneath each Dutch rule entry.
                </span>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 ${
                canViewDrafts ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
              }`}
            >
              <input
                type="checkbox"
                disabled={!canViewDrafts}
                checked={effectiveIncludeDrafts}
                onChange={(e) => setIncludeDrafts(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#800020]"
              />
              <div>
                <span className="block text-sm font-medium text-[#1C1917]">
                  Include Draft &amp; Under Review entries
                </span>
                <span className="block text-xs text-[#6B6560]">
                  {canViewDrafts
                    ? 'Appends unpublished committee proposals marked clearly in the PDF.'
                    : 'Requires committee, referee, moderator, or admin access to view drafts.'}
                </span>
              </div>
            </label>
          </div>

          {/* Preview readout */}
          <div className="flex items-center justify-between rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-3 text-xs">
            <span className="text-[#444444]">Entries included in this export</span>
            <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
              {previewCount} {previewCount === 1 ? 'ruling' : 'rulings'}
            </span>
          </div>

          {/* Success confirmation */}
          {result && (
            <div className="flex items-start gap-3 rounded-sm border border-[#16A34A]/30 bg-[#16A34A]/5 px-4 py-3 text-xs text-[#1C1917]">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
              <div className="space-y-0.5">
                <p className="font-semibold">PDF downloaded successfully</p>
                <p className="font-mono text-[11px] text-[#444444] tabular-nums">
                  {result.filename} · {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                  {result.itemCount} items
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-2 text-xs font-medium text-[#444444] transition-colors hover:border-[#1C1917]/30 hover:text-[#1C1917]"
          >
            {result ? 'Close' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handlePublish}
            disabled={previewCount === 0}
            className="inline-flex items-center gap-2 rounded-sm bg-[#800020] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#650016] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{result ? 'Download Again' : 'Generate & Download PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

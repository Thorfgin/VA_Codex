import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RotateCcw,
  Trash2,
  Check,
  X,
  ArrowRight,
  ChevronRight,
  Columns2,
  AlignLeft,
} from 'lucide-react';
import {
  ItemRevision,
  RevisionChangeType,
  RoleDefinition,
  RulesetChangelog,
  RulesetItem,
  RulesetVersion,
  User,
  canInspectItem,
  canRevertRevision,
  hasPermission,
  isItemOwner,
  isRefereeOnlyDraftViewer,
} from '../types';
import {
  computeWordDiff,
  isDeletionRevision,
  resolveProposalBaseline,
} from '../utils/wordDiff';

interface HistoryAuditViewProps {
  revisions: ItemRevision[];
  items?: RulesetItem[];
  rulesetVersions?: RulesetVersion[];
  changelogs: RulesetChangelog[];
  currentUser: User;
  roleDefinitions?: RoleDefinition[];
  onRevertRevision: (revisionId: string, reason: string) => void;
  onDeleteRevision: (revisionId: string) => void;
}

const CHANGE_BADGE: Record<RevisionChangeType, string> = {
  Created: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Approved: 'border-[#16A34A]/30 bg-[#FAF9F7] text-[#15803D]',
  Published: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  'Content Edit': 'border-[#D97706]/30 bg-[#FAF9F7] text-[#B45309]',
  'Status Change': 'border-[#D97706]/30 bg-[#FAF9F7] text-[#B45309]',
  Reverted: 'border-[#6B6560]/30 bg-[#FAF9F7] text-[#444444]',
  Deleted: 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#B91C1C]',
};

export const HistoryAuditView: React.FC<HistoryAuditViewProps> = ({
  revisions,
  items = [],
  rulesetVersions = [],
  changelogs,
  currentUser,
  roleDefinitions,
  onRevertRevision,
  onDeleteRevision,
}) => {
  const [viewMode, setViewMode] = useState<'ruleset' | 'items'>('items');
  const [search, setSearch] = useState('');
  const [versionFilter, setVersionFilter] = useState('All');
  const [changeFilter, setChangeFilter] = useState<'All' | RevisionChangeType>('All');
  const [authorFilter, setAuthorFilter] = useState('All');

  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [selectedChangelogId, setSelectedChangelogId] = useState<string | null>(null);
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>('split');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [revertReason, setRevertReason] = useState('');

  const canUndo = hasPermission(currentUser, 'undo_revisions', roleDefinitions);
  const canDelete = hasPermission(currentUser, 'delete_items', roleDefinitions);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);

  const visibleRevisions = useMemo(() => {
    const isCommitteeUser = currentUser.roles.includes('Committee');
    return revisions.filter((rev) => {
      if (rev.itemCode.toUpperCase().startsWith('VA-IMB-CUST-') && !isCommitteeUser) {
        return false;
      }
      const linkedItem = items.find((i) => i.id === rev.itemId);
      if (isRefereeOnly) {
        if (linkedItem) {
          return isItemOwner(linkedItem, currentUser, revisions);
        }
        const createdRev = revisions.find(
          (r) => r.itemId === rev.itemId && r.changeType === 'Created'
        );
        return createdRev ? createdRev.authorId === currentUser.id : rev.authorId === currentUser.id;
      }
      if (!linkedItem) return true;
      return canInspectItem(linkedItem, currentUser, roleDefinitions, revisions);
    });
  }, [revisions, items, isRefereeOnly, currentUser, roleDefinitions]);

  const visibleChangelogs = useMemo(() => {
    if (!isRefereeOnly) return changelogs;
    const ownedCodes = new Set(
      items
        .filter((i) => isItemOwner(i, currentUser, revisions))
        .map((i) => i.code)
    );
    return changelogs
      .map((chg) => {
        if (!chg.rulesetVersion.toLowerCase().includes('draft')) return chg;
        const filteredCodes = chg.changedItemCodes.filter((c) => ownedCodes.has(c));
        const filteredHighlights = chg.highlights.filter((h) => ownedCodes.has(h.code));
        if (filteredCodes.length === 0 && filteredHighlights.length === 0) return null;
        return {
          ...chg,
          changedItemCodes: filteredCodes,
          highlights: filteredHighlights,
        };
      })
      .filter((chg): chg is RulesetChangelog => chg !== null);
  }, [changelogs, isRefereeOnly, items, currentUser, revisions]);

  const selectedRevision = useMemo(
    () => visibleRevisions.find((r) => r.id === selectedRevisionId) ?? null,
    [visibleRevisions, selectedRevisionId]
  );

  const isSelectedRevisionRevertible = useMemo(() => {
    if (!selectedRevision) return false;
    return canRevertRevision(selectedRevision, revisions, items, rulesetVersions);
  }, [selectedRevision, revisions, items, rulesetVersions]);

  const selectedChangelog = useMemo(
    () => visibleChangelogs.find((c) => c.id === selectedChangelogId) ?? null,
    [visibleChangelogs, selectedChangelogId]
  );

  const revisionComparison = useMemo(() => {
    if (!selectedRevision) return null;
    const linkedItem = items.find((i) => i.id === selectedRevision.itemId) ?? null;
    const isDel = isDeletionRevision(selectedRevision, linkedItem);

    let before = selectedRevision.beforeValue ?? '';
    let after = selectedRevision.afterValue ?? '';
    let proposalNote = '';

    if (isDel) {
      if (!before) {
        const lookupItem: RulesetItem = linkedItem ?? {
          id: selectedRevision.itemId,
          code: selectedRevision.itemCode,
          titleNl: selectedRevision.itemTitle,
          titleEn: '',
          category: 'Spelregels',
          sourceBook: '',
          version: selectedRevision.rulesetVersion,
          status: 'Draft',
          contentNl: selectedRevision.afterValue ?? '',
          contentEn: '',
          tags: [],
          updatedAt: selectedRevision.createdAt,
          updatedBy: selectedRevision.authorName,
          votesFor: 0,
          votesAgainst: 0,
          votesAbstain: 0,
        };
        const baseline = resolveProposalBaseline(lookupItem, items, revisions);
        before = baseline.beforeNl || selectedRevision.afterValue || '';
      }
      if (selectedRevision.afterValue && selectedRevision.afterValue !== before) {
        proposalNote = selectedRevision.afterValue;
      } else if (linkedItem?.contentNl && linkedItem.contentNl !== before) {
        proposalNote = linkedItem.contentNl;
      }
      after = '';
    }

    const displaySummary =
      isDel && /^Proposed new draft ruling/i.test(selectedRevision.summary)
        ? `Proposed deletion of existing item (${selectedRevision.itemCode}).`
        : selectedRevision.summary;

    return {
      isDel,
      before,
      after,
      proposalNote,
      displaySummary,
      diff: before || after ? computeWordDiff(before, after) : null,
    };
  }, [selectedRevision, items, revisions]);

  const activeDiff = revisionComparison?.diff ?? null;

  useEffect(() => {
    const isModalOpen = Boolean(selectedRevisionId || selectedChangelogId);
    if (!isModalOpen) {
      setConfirmDeleteId(null);
      setRevertingId(null);
      setRevertReason('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRevisionId(null);
        setSelectedChangelogId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRevisionId, selectedChangelogId]);

  const versions = useMemo(
    () => [
      'All',
      ...Array.from(
        new Set([
          ...visibleRevisions.map((r) => r.rulesetVersion),
          ...visibleChangelogs.map((c) => c.rulesetVersion),
        ])
      ),
    ],
    [visibleRevisions, visibleChangelogs]
  );

  const authors = useMemo(
    () => ['All', ...Array.from(new Set(visibleRevisions.map((r) => r.authorName)))],
    [visibleRevisions]
  );

  const filteredRevisions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleRevisions.filter((rev) => {
      if (versionFilter !== 'All' && rev.rulesetVersion !== versionFilter) return false;
      if (changeFilter !== 'All' && rev.changeType !== changeFilter) return false;
      if (authorFilter !== 'All' && rev.authorName !== authorFilter) return false;
      if (!q) return true;
      return (
        rev.itemCode.toLowerCase().includes(q) ||
        rev.itemTitle.toLowerCase().includes(q) ||
        rev.summary.toLowerCase().includes(q) ||
        rev.authorName.toLowerCase().includes(q)
      );
    });
  }, [visibleRevisions, search, versionFilter, changeFilter, authorFilter]);

  const filteredChangelogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleChangelogs.filter((chg) => {
      if (versionFilter !== 'All' && chg.rulesetVersion !== versionFilter) return false;
      if (!q) return true;
      return (
        chg.rulesetVersion.toLowerCase().includes(q) ||
        chg.title.toLowerCase().includes(q) ||
        chg.summary.toLowerCase().includes(q) ||
        chg.changedItemCodes.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [visibleChangelogs, search, versionFilter]);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      {/* Compact Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#800020]">
            Version Control
          </p>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917] sm:text-4xl">
            History &amp; Audit
          </h1>
          <p className="mt-0.5 text-sm text-[#6B6560]">
            Select any entry to inspect its full details and comparison diff.
          </p>
        </div>

        <div className="inline-flex rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('items')}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'items'
                ? 'bg-white text-[#800020] shadow-sm'
                : 'text-[#6B6560] hover:text-[#1C1917]'
            }`}
          >
            Item Revisions
            <span className="ml-1.5 font-mono text-[10px] text-[#6B6560] tabular-nums">
              {filteredRevisions.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('ruleset')}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'ruleset'
                ? 'bg-white text-[#800020] shadow-sm'
                : 'text-[#6B6560] hover:text-[#1C1917]'
            }`}
          >
            Ruleset Changelogs
            <span className="ml-1.5 font-mono text-[10px] text-[#6B6560] tabular-nums">
              {filteredChangelogs.length}
            </span>
          </button>
        </div>
      </div>

      {/* Compact Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
        <div className={`relative ${viewMode === 'items' ? 'md:col-span-5' : 'md:col-span-8'}`}>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by code, summary, or author..."
            className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
          />
        </div>

        <div className={viewMode === 'items' ? 'md:col-span-2' : 'md:col-span-4'}>
          <select
            value={versionFilter}
            onChange={(e) => setVersionFilter(e.target.value)}
            aria-label="Filter by edition"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            {versions.map((v) => (
              <option key={v} value={v}>
                {v === 'All' ? 'All editions' : v}
              </option>
            ))}
          </select>
        </div>

        {viewMode === 'items' && (
          <>
            <div className="md:col-span-3">
              <select
                value={changeFilter}
                onChange={(e) => setChangeFilter(e.target.value as typeof changeFilter)}
                aria-label="Filter by change type"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
              >
                <option value="All">All change types</option>
                <option value="Created">Created</option>
                <option value="Content Edit">Content Edit</option>
                <option value="Status Change">Status Change</option>
                <option value="Approved">Approved</option>
                <option value="Published">Published</option>
                <option value="Reverted">Reverted</option>
                <option value="Deleted">Deleted</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
                aria-label="Filter by author"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
              >
                {authors.map((a) => (
                  <option key={a} value={a}>
                    {a === 'All' ? 'All authors' : a}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>

      {/* Compact Item Revisions Table */}
      {viewMode === 'items' ? (
        filteredRevisions.length === 0 ? (
          <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center">
            <p className="font-serif text-lg text-[#1C1917]">No revisions match your filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                  <th className="py-2.5 pl-4 pr-3 font-semibold">Rule</th>
                  <th className="px-3 py-2.5 font-semibold">Change</th>
                  <th className="px-3 py-2.5 font-semibold">Type</th>
                  <th className="px-3 py-2.5 font-semibold">Edition</th>
                  <th className="px-3 py-2.5 font-semibold">Author</th>
                  <th className="px-3 py-2.5 font-semibold">Date</th>
                  <th className="w-8 py-2.5 pr-3" aria-label="Open details" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DF]">
                {filteredRevisions.map((rev) => (
                  <tr
                    key={rev.id}
                    onClick={() => setSelectedRevisionId(rev.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRevisionId(rev.id);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`View details for ${rev.itemCode} revision ${rev.revisionNumber}`}
                    className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                  >
                    <td className="whitespace-nowrap py-2.5 pl-4 pr-3">
                      <span className="font-mono text-xs font-semibold text-[#800020]">
                        {rev.itemCode}
                      </span>
                      <span className="ml-1.5 font-mono text-[11px] text-[#6B6560] tabular-nums">
                        v{rev.revisionNumber}
                      </span>
                    </td>
                    <td className="max-w-xs px-3 py-2.5">
                      <p className="truncate font-medium text-[#1C1917] group-hover:text-[#800020]">
                        {rev.itemTitle}
                      </p>
                      <p className="truncate text-xs text-[#6B6560]">
                        {isDeletionRevision(
                          rev,
                          items.find((i) => i.id === rev.itemId) ?? null
                        ) && /^Proposed new draft ruling/i.test(rev.summary)
                          ? `Proposed deletion of existing item (${rev.itemCode}).`
                          : rev.summary}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${CHANGE_BADGE[rev.changeType]}`}
                        >
                          {rev.changeType}
                        </span>
                        {rev.reverted && (
                          <span className="rounded-sm border border-[#6B6560]/30 bg-[#FAF9F7] px-1.5 py-0.5 font-mono text-[10px] text-[#6B6560]">
                            Reverted
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[#6B6560]">
                      {rev.rulesetVersion}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-[#444444]">
                      {rev.authorName}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[#6B6560] tabular-nums">
                      {rev.createdAt.split(' ')[0]}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                      <ChevronRight className="ml-auto h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : /* Compact Ruleset Changelogs Table */
      filteredChangelogs.length === 0 ? (
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center">
          <p className="font-serif text-lg text-[#1C1917]">No changelogs match your filters</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                <th className="py-2.5 pl-4 pr-3 font-semibold">Edition</th>
                <th className="px-3 py-2.5 font-semibold">Title &amp; Summary</th>
                <th className="px-3 py-2.5 font-semibold">Highlights</th>
                <th className="px-3 py-2.5 font-semibold">Author</th>
                <th className="px-3 py-2.5 font-semibold">Released</th>
                <th className="w-8 py-2.5 pr-3" aria-label="Open details" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBE6DF]">
              {filteredChangelogs.map((chg) => (
                <tr
                  key={chg.id}
                  onClick={() => setSelectedChangelogId(chg.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedChangelogId(chg.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View changelog details for ${chg.rulesetVersion}`}
                  className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                >
                  <td className="whitespace-nowrap py-3 pl-4 pr-3 font-mono text-xs font-semibold text-[#800020]">
                    {chg.rulesetVersion}
                  </td>
                  <td className="max-w-md px-3 py-3">
                    <p className="truncate font-serif text-base font-semibold text-[#1C1917] group-hover:text-[#800020]">
                      {chg.title}
                    </p>
                    <p className="truncate text-xs text-[#6B6560]">{chg.summary}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs text-[#444444] tabular-nums">
                    {chg.highlights.length}{' '}
                    {chg.highlights.length === 1 ? 'change' : 'changes'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-[#444444]">
                    {chg.authorName}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-[#6B6560] tabular-nums">
                    {chg.releaseDate}
                  </td>
                  <td className="py-3 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                    <ChevronRight className="ml-auto h-4 w-4" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Item Revision Detail & Diff Modal */}
      {selectedRevision && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedRevisionId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revision-modal-title"
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-semibold text-[#800020]">
                    {selectedRevision.itemCode}
                  </span>
                  <span className="font-mono text-[#6B6560] tabular-nums">
                    v{selectedRevision.revisionNumber}
                  </span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="font-mono text-[#6B6560]">
                    {selectedRevision.rulesetVersion}
                  </span>
                  <span
                    className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${CHANGE_BADGE[selectedRevision.changeType]}`}
                  >
                    {selectedRevision.changeType}
                  </span>
                  {selectedRevision.reverted && (
                    <span className="rounded-sm border border-[#6B6560]/30 bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#6B6560]">
                      Reverted
                    </span>
                  )}
                </div>
                <h2
                  id="revision-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedRevision.itemTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRevisionId(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Summary */}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Change Summary
                  </p>
                  {revisionComparison?.isDel && (
                    <span className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B91C1C]">
                      Deletion Proposal
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-[#1C1917]">
                  {revisionComparison?.displaySummary ?? selectedRevision.summary}
                </p>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Author</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedRevision.authorName}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Roles</p>
                  <p className="mt-0.5 text-[#444444]">
                    {selectedRevision.authorRoles.join(', ')}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Edition</p>
                  <p className="mt-0.5 font-mono text-[#1C1917]">
                    {selectedRevision.rulesetVersion}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Timestamp</p>
                  <p className="mt-0.5 font-mono text-[#444444] tabular-nums">
                    {selectedRevision.createdAt}
                  </p>
                </div>
              </div>

              {selectedRevision.reverted && selectedRevision.revertedBy && (
                <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-xs text-[#6B6560]">
                  <p>
                    This revision was reverted by{' '}
                    <span className="font-medium text-[#1C1917]">{selectedRevision.revertedBy}</span>.
                  </p>
                  {selectedRevision.revertReason && (
                    <p className="mt-1 font-mono text-[11px] text-[#800020]">
                      Reason: {selectedRevision.revertReason}
                    </p>
                  )}
                </div>
              )}

              {/* Detailed Comparison / Diff */}
              {activeDiff ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        Detailed Comparison
                      </p>
                      <span className="font-mono text-[11px] tabular-nums">
                        <span className="text-[#B91C1C]">-{activeDiff.removedWords}</span>
                        <span className="mx-1 text-[#EBE6DF]">/</span>
                        <span className="text-[#15803D]">+{activeDiff.addedWords}</span>
                        <span className="ml-1 text-[#6B6560]">words</span>
                      </span>
                    </div>

                    <div className="inline-flex rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-0.5">
                      <button
                        type="button"
                        onClick={() => setDiffMode('split')}
                        className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          diffMode === 'split'
                            ? 'bg-white text-[#800020] shadow-sm'
                            : 'text-[#6B6560] hover:text-[#1C1917]'
                        }`}
                      >
                        <Columns2 className="h-3 w-3" />
                        <span>Side-by-side</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiffMode('unified')}
                        className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          diffMode === 'unified'
                            ? 'bg-white text-[#800020] shadow-sm'
                            : 'text-[#6B6560] hover:text-[#1C1917]'
                        }`}
                      >
                        <AlignLeft className="h-3 w-3" />
                        <span>Inline diff</span>
                      </button>
                    </div>
                  </div>

                  {diffMode === 'split' ? (
                    <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
                      <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5">
                        <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                          {revisionComparison?.isDel ? 'Before (Existing Item)' : 'Before'}
                        </p>
                        {revisionComparison?.before ? (
                          <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                            {activeDiff.tokens
                              .filter((t) => t.type !== 'added')
                              .map((t, idx) =>
                                t.type === 'removed' ? (
                                  <mark
                                    key={idx}
                                    className="rounded-sm bg-[#DC2626]/15 px-0.5 text-[#991B1B] line-through decoration-[#DC2626]/60"
                                  >
                                    {t.value}
                                  </mark>
                                ) : (
                                  <React.Fragment key={idx}>{t.value}</React.Fragment>
                                )
                              )}
                          </p>
                        ) : (
                          <p className="italic text-[#A8A29E]">No previous content (new entry)</p>
                        )}
                      </div>

                      <div className={`rounded-sm border p-3.5 ${
                        revisionComparison?.isDel
                          ? 'border-[#DC2626]/25 bg-[#FAF9F7]'
                          : 'border-[#16A34A]/25 bg-[#16A34A]/[0.03]'
                      }`}>
                        <p className={`mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                          revisionComparison?.isDel ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}>
                          {revisionComparison?.isDel ? 'After (Proposed Deletion)' : 'After'}
                        </p>
                        {revisionComparison?.after ? (
                          <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                            {activeDiff.tokens
                              .filter((t) => t.type !== 'removed')
                              .map((t, idx) =>
                                t.type === 'added' ? (
                                  <mark
                                    key={idx}
                                    className="rounded-sm bg-[#16A34A]/15 px-0.5 text-[#14532D]"
                                  >
                                    {t.value}
                                  </mark>
                                ) : (
                                  <React.Fragment key={idx}>{t.value}</React.Fragment>
                                )
                              )}
                          </p>
                        ) : (
                          <p className={`italic ${
                            revisionComparison?.isDel ? 'text-[#991B1B]' : 'text-[#A8A29E]'
                          }`}>
                            {revisionComparison?.isDel
                              ? 'Proposed for deletion — existing item will be removed.'
                              : 'Removed content'}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4 text-xs leading-relaxed text-[#444444]">
                      <p className="whitespace-pre-wrap">
                        {activeDiff.tokens.map((t, idx) => {
                          if (t.type === 'removed') {
                            return (
                              <del
                                key={idx}
                                className="rounded-sm bg-[#DC2626]/15 px-0.5 text-[#991B1B] decoration-[#DC2626]/70"
                              >
                                {t.value}
                              </del>
                            );
                          }
                          if (t.type === 'added') {
                            return (
                              <ins
                                key={idx}
                                className="rounded-sm bg-[#16A34A]/15 px-0.5 text-[#14532D] no-underline"
                              >
                                {t.value}
                              </ins>
                            );
                          }
                          return <React.Fragment key={idx}>{t.value}</React.Fragment>;
                        })}
                      </p>
                    </div>
                  )}

                  {revisionComparison?.isDel && revisionComparison.proposalNote && (
                    <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs">
                      <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        Proposal Note &amp; Linked Details
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                        {revisionComparison.proposalNote}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-6 text-center text-xs text-[#6B6560]">
                  No before/after text comparison recorded for this revision.
                </div>
              )}

              {/* Snapshot Fields (when available) */}
              {selectedRevision.previousSnapshot && (
                <div className="space-y-1.5 border-t border-[#EBE6DF] pt-4 text-xs">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    {isSelectedRevisionRevertible ? 'Revertible Snapshot' : 'Historical Snapshot'}
                  </p>
                  <p className="text-[#6B6560]">
                    Captured fields:{' '}
                    <span className="font-mono text-[#1C1917]">
                      {Object.keys(selectedRevision.previousSnapshot).join(', ')}
                    </span>
                  </p>
                  {!isSelectedRevisionRevertible && !selectedRevision.reverted && (
                    <p className="text-[11px] text-[#6B6560]">
                      Revert is only available on the latest iteration of the current version.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="space-y-3 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              {canUndo &&
                isSelectedRevisionRevertible &&
                revertingId === selectedRevision.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!revertReason.trim()) return;
                      onRevertRevision(selectedRevision.id, revertReason.trim());
                      setRevertingId(null);
                      setRevertReason('');
                      setSelectedRevisionId(null);
                    }}
                    className="space-y-2 rounded-sm border border-[#800020]/25 bg-white p-3"
                  >
                    <label
                      htmlFor="revert-reason-input"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]"
                    >
                      Reason for Revert (Required)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="revert-reason-input"
                        type="text"
                        autoFocus
                        value={revertReason}
                        onChange={(e) => setRevertReason(e.target.value)}
                        placeholder="Why is this revision being reverted?"
                        className="flex-1 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:bg-white focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRevertingId(null);
                            setRevertReason('');
                          }}
                          className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#444444] hover:text-[#1C1917]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!revertReason.trim()}
                          className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors ${
                            revertReason.trim()
                              ? 'bg-[#800020] text-white hover:bg-[#650016]'
                              : 'cursor-not-allowed bg-[#EBE6DF] text-[#A8A29E]'
                          }`}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Confirm Revert</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {canUndo &&
                    isSelectedRevisionRevertible &&
                    revertingId !== selectedRevision.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setRevertingId(selectedRevision.id);
                          setRevertReason('');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[#800020] bg-white px-3 py-1.5 text-xs font-semibold text-[#800020] transition-colors hover:bg-[#800020]/5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Revert Change</span>
                      </button>
                    )}

                {canDelete &&
                  (confirmDeleteId === selectedRevision.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRevision(selectedRevision.id);
                          setConfirmDeleteId(null);
                          setSelectedRevisionId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-sm bg-[#DC2626] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Confirm delete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#444444] hover:text-[#1C1917]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedRevision.id)}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Log</span>
                    </button>
                  ))}
              </div>

                <button
                  type="button"
                  onClick={() => setSelectedRevisionId(null)}
                  className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ruleset Changelog Detail Modal */}
      {selectedChangelog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedChangelogId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="changelog-modal-title"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div>
                <p className="font-mono text-xs font-semibold text-[#800020]">
                  {selectedChangelog.rulesetVersion}
                </p>
                <h2
                  id="changelog-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedChangelog.title}
                </h2>
                <p className="mt-1 font-mono text-[11px] text-[#6B6560] tabular-nums">
                  Released {selectedChangelog.releaseDate} · {selectedChangelog.authorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedChangelogId(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <p className="text-sm leading-relaxed text-[#444444]">{selectedChangelog.summary}</p>

              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Included Changes ({selectedChangelog.highlights.length})
                </p>
                <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                  {selectedChangelog.highlights.map((h) => (
                    <div
                      key={`${selectedChangelog.id}-${h.code}`}
                      className="space-y-1 px-4 py-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#800020]">{h.code}</span>
                        <span className="rounded-sm border border-[#EBE6DF] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#444444]">
                          {h.type}
                        </span>
                        <ArrowRight className="h-3 w-3 text-[#A8A29E]" />
                        <span className="text-[#6B6560]">{h.category}</span>
                      </div>
                      <p className="text-[#444444]">{h.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setSelectedChangelogId(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

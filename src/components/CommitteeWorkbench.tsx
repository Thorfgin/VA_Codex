import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Check,
  X,
  ThumbsUp,
  ThumbsDown,
  Minus,
  MessageSquare,
  ShieldAlert,
  Trash2,
  Search,
  ChevronRight,
  Columns2,
} from 'lucide-react';
import {
  CommitteeComment,
  ItemRevision,
  RoleDefinition,
  RuleCategory,
  RuleItemKind,
  RuleStatus,
  RulesetItem,
  User,
  canInspectItem,
  hasPermission,
  isItemOwner,
  isRefereeOnlyDraftViewer,
} from '../types';
import {
  computeWordDiff,
  isDeletionProposal,
  resolveProposalBaseline,
} from '../utils/wordDiff';
import {
  findAffectedMundaneItemsForMaterialProposal,
  findLinkedMaterialsForRuleItem,
} from '../utils/craftingMaterials';
import {
  renderFormattedParagraph,
  stripParagraphMarkup,
} from '../utils/paragraphMarkup';
import { ParagraphMarkupFields } from './ParagraphMarkupFields';

interface CommitteeWorkbenchProps {
  items: RulesetItem[];
  comments: CommitteeComment[];
  revisions?: ItemRevision[];
  users?: User[];
  currentUser: User;
  roleDefinitions?: RoleDefinition[];
  focusedItemId?: string | null;
  openCreateSignal?: number;
  onCreateItem: (draft: {
    code: string;
    titleNl: string;
    titleEn: string;
    category: RuleCategory;
    sourceBook: string;
    version: string;
    contentNl: string;
    contentEn: string;
    tags: string[];
  }) => string;
  onUpdateItem: (
    itemId: string,
    updates: Partial<RulesetItem>,
    changeSummary: string
  ) => void;
  onChangeStatus: (itemId: string, newStatus: RuleStatus) => void;
  onVote: (itemId: string, vote: 'for' | 'against' | 'abstain') => void;
  onAddComment: (itemId: string, content: string) => void;
  onRedactComment: (commentId: string, updatedContent: string, reason: string) => void;
  onDeleteComment: (commentId: string) => void;
  onDeleteItem: (itemId: string) => void;
}

const CATEGORIES: RuleCategory[] = [
  'Spelregels',
  'Armour',
  'Vaardigheden',
  'Spreuken & Technieken',
  'Alchemie',
  'Ambacht & Imbues',
  'Landerijen & Legers',
];

const STATUS_BADGE: Record<RuleStatus, string> = {
  Published: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Approved: 'border-[#16A34A]/30 bg-[#FAF9F7] text-[#15803D]',
  'Under Review': 'border-[#D97706]/30 bg-[#D97706]/5 text-[#B45309]',
  Draft: 'border-[#D97706]/30 bg-[#FAF9F7] text-[#B45309]',
  Archived: 'border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]',
};

export const CommitteeWorkbench: React.FC<CommitteeWorkbenchProps> = ({
  items,
  comments,
  revisions = [],
  users = [],
  currentUser,
  roleDefinitions,
  focusedItemId,
  openCreateSignal = 0,
  onCreateItem,
  onUpdateItem,
  onChangeStatus,
  onVote,
  onAddComment,
  onRedactComment,
  onDeleteComment,
  onDeleteItem,
}) => {
  const canPropose = hasPermission(currentUser, 'propose_rules', roleDefinitions);
  const canEdit = hasPermission(currentUser, 'edit_rules', roleDefinitions);
  const canApprove = hasPermission(currentUser, 'approve_rules', roleDefinitions);
  const canPublish = hasPermission(currentUser, 'publish_ruleset', roleDefinitions);
  const canVote = hasPermission(currentUser, 'vote_review', roleDefinitions);
  const canComment = hasPermission(currentUser, 'comment_review', roleDefinitions);
  const canModerate = hasPermission(currentUser, 'moderate_comments', roleDefinitions);
  const canViewDrafts = hasPermission(currentUser, 'view_drafts', roleDefinitions);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);
  const isModOrAdmin =
    hasPermission(currentUser, 'delete_items', roleDefinitions) ||
    currentUser.roles.includes('Moderator') ||
    currentUser.roles.includes('Admin');

  const visibleItems = useMemo(() => {
    if (isRefereeOnly) {
      return items.filter((i) => isItemOwner(i, currentUser, revisions));
    }
    return items.filter((i) =>
      canInspectItem(i, currentUser, roleDefinitions, revisions)
    );
  }, [items, isRefereeOnly, currentUser, roleDefinitions, revisions]);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | RuleCategory>('All');
  const [kindFilter, setKindFilter] = useState<'All' | RuleItemKind>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | RuleStatus>('All');
  const [editionFilter, setEditionFilter] = useState('All');

  // Modals
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showProposalDiff, setShowProposalDiff] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Proposal form state
  const [newCode, setNewCode] = useState('');
  const [newTitleNl, setNewTitleNl] = useState('');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newCategory, setNewCategory] = useState<RuleCategory>('Spelregels');
  const [newSourceBook, setNewSourceBook] = useState('Spelregels V07-Draft');
  const [newVersion, setNewVersion] = useState('V07-Draft');
  const [newContentNl, setNewContentNl] = useState('');
  const [newContentEn, setNewContentEn] = useState('');
  const [newTags, setNewTags] = useState('');

  // Edit form state
  const [editTitleNl, setEditTitleNl] = useState('');
  const [editTitleEn, setEditTitleEn] = useState('');
  const [editContentNl, setEditContentNl] = useState('');
  const [editContentEn, setEditContentEn] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editSummary, setEditSummary] = useState('');

  // Comments & Moderation state
  const [commentText, setCommentText] = useState('');
  const [redactingId, setRedactingId] = useState<string | null>(null);
  const [redactContent, setRedactContent] = useState('');
  const [redactReason, setRedactReason] = useState('');

  useEffect(() => {
    if (focusedItemId) {
      setSelectedId(focusedItemId);
      setIsCreating(false);
      setIsEditing(false);
      setShowProposalDiff(true);
    }
  }, [focusedItemId]);

  useEffect(() => {
    if (openCreateSignal > 0 && canPropose) {
      setIsCreating(true);
      setSelectedId(null);
      setIsEditing(false);
    }
  }, [openCreateSignal, canPropose]);

  useEffect(() => {
    const isModalOpen = Boolean(selectedId || isCreating);
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedId(null);
        setIsCreating(false);
        setIsEditing(false);
        setRedactingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, isCreating]);

  const editions = useMemo(
    () => ['All', ...Array.from(new Set(visibleItems.map((i) => i.version)))],
    [visibleItems]
  );

  const commentCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of comments) {
      map[c.itemId] = (map[c.itemId] ?? 0) + 1;
    }
    return map;
  }, [comments]);

  const getProposerInfo = (item: RulesetItem) => {
    const createdRev = revisions.find(
      (r) => r.itemId === item.id && r.changeType === 'Created'
    );
    const ownerUser =
      (item.createdById && users.find((u) => u.id === item.createdById)) ||
      (createdRev?.authorId && users.find((u) => u.id === createdRev.authorId)) ||
      users.find((u) => u.name === item.updatedBy) ||
      null;
    const name = createdRev?.authorName ?? ownerUser?.name ?? item.updatedBy;
    const roles =
      createdRev?.authorRoles && createdRev.authorRoles.length > 0
        ? createdRev.authorRoles
        : ownerUser?.roles ?? [];
    const timestamp = createdRev?.createdAt ?? item.updatedAt;
    return { name, roles, timestamp };
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleItems.filter((i) => {
      if (categoryFilter !== 'All' && i.category !== categoryFilter) return false;
      if (kindFilter !== 'All' && (i.itemKind ?? 'rule') !== kindFilter) return false;
      if (statusFilter !== 'All' && i.status !== statusFilter) return false;
      if (editionFilter !== 'All' && i.version !== editionFilter) return false;
      if (!q) return true;
      const proposer = getProposerInfo(i);
      return (
        i.code.toLowerCase().includes(q) ||
        i.titleNl.toLowerCase().includes(q) ||
        i.titleEn.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.updatedBy.toLowerCase().includes(q) ||
        proposer.name.toLowerCase().includes(q) ||
        i.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [visibleItems, search, categoryFilter, kindFilter, statusFilter, editionFilter, revisions, users]);

  const selectedItem = useMemo(
    () => visibleItems.find((i) => i.id === selectedId) ?? null,
    [visibleItems, selectedId]
  );

  const selectedProposer = useMemo(
    () => (selectedItem ? getProposerInfo(selectedItem) : null),
    [selectedItem, revisions, users]
  );

  const isSelectedDeletion = useMemo(
    () => (selectedItem ? isDeletionProposal(selectedItem) : false),
    [selectedItem]
  );

  const isSelectedSkillPoints = useMemo(
    () => (selectedItem ? selectedItem.code.toUpperCase().startsWith('VA-SKPT-') : false),
    [selectedItem]
  );

  const isSelectedSkillPointsHeader = useMemo(() => {
    if (!selectedItem) return false;
    const upper = selectedItem.code.toUpperCase();
    return (
      upper.startsWith('VA-SKPT-HDR-') ||
      (upper.startsWith('VA-SKPT-EDIT-') && selectedItem.tags.includes('Header'))
    );
  }, [selectedItem]);

  const isSelectedSkillPointsParagraphEdit = useMemo(() => {
    if (!selectedItem) return false;
    const upper = selectedItem.code.toUpperCase();
    return (
      upper.startsWith('VA-SKPT-') &&
      !isSelectedSkillPointsHeader &&
      !upper.startsWith('VA-SKPT-REORDER-') &&
      !isSelectedDeletion
    );
  }, [selectedItem, isSelectedSkillPointsHeader, isSelectedDeletion]);

  const selectedProposalBaseline = useMemo(
    () => (selectedItem ? resolveProposalBaseline(selectedItem, items, revisions) : null),
    [selectedItem, items, revisions]
  );

  const selectedProposalDiff = useMemo(() => {
    if (!selectedItem || selectedItem.status !== 'Under Review') return null;
    const beforeNl = selectedProposalBaseline?.beforeNl ?? '';
    const beforeEn = selectedProposalBaseline?.beforeEn ?? '';
    const afterNl = isSelectedDeletion ? '' : selectedItem.contentNl;
    const afterEn = isSelectedDeletion ? '' : selectedItem.contentEn;
    return {
      beforeNl,
      beforeEn,
      nl: computeWordDiff(beforeNl, afterNl),
      en: beforeEn || afterEn ? computeWordDiff(beforeEn, afterEn) : null,
    };
  }, [selectedItem, selectedProposalBaseline, isSelectedDeletion]);

  const selectedLinkedMaterials = useMemo(
    () => (selectedItem ? findLinkedMaterialsForRuleItem(selectedItem) : []),
    [selectedItem]
  );

  const selectedAffectedMundaneItems = useMemo(
    () => (selectedItem ? findAffectedMundaneItemsForMaterialProposal(selectedItem, items) : []),
    [selectedItem, items]
  );

  const itemComments = useMemo(() => {
    if (!selectedItem) return [];
    return comments.filter((c) => c.itemId === selectedItem.id);
  }, [comments, selectedItem]);

  const closeDetailModal = () => {
    setSelectedId(null);
    setIsEditing(false);
    setRedactingId(null);
    setConfirmDeleteId(null);
    setCommentText('');
  };

  const beginEdit = (item: RulesetItem) => {
    if (item.status !== 'Draft') return;
    setEditTitleNl(item.titleNl);
    setEditTitleEn(item.titleEn);
    setEditContentNl(item.contentNl);
    setEditContentEn(item.contentEn);
    setEditTags(item.tags.join(', '));
    setEditSummary('');
    setIsEditing(true);
  };

  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitleNl.trim() || !newContentNl.trim()) return;
    const code =
      newCode.trim().toUpperCase() || `VA-PROP-${String(items.length + 1).padStart(2, '0')}`;
    const createdId = onCreateItem({
      code,
      titleNl: newTitleNl.trim(),
      titleEn: newTitleEn.trim() || newTitleNl.trim(),
      category: newCategory,
      sourceBook: newSourceBook.trim() || 'Committee Proposal',
      version: newVersion.trim() || 'V07-Draft',
      contentNl: newContentNl.trim(),
      contentEn: newContentEn.trim() || newContentNl.trim(),
      tags: newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setIsCreating(false);
    setSelectedId(createdId);
    setNewCode('');
    setNewTitleNl('');
    setNewTitleEn('');
    setNewContentNl('');
    setNewContentEn('');
    setNewTags('');
  };

  const submitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || selectedItem.status !== 'Draft' || !editContentNl.trim()) return;
    const summarizeSp = (text: string, max = 48) => {
      const clean = stripParagraphMarkup(text).replace(/\s+/g, ' ').trim();
      if (!clean) return 'Untitled';
      return clean.length > max ? `${clean.slice(0, max)}…` : clean;
    };
    const nextTitleNl =
      isSelectedSkillPointsParagraphEdit && editTitleNl === selectedItem.titleNl
        ? summarizeSp(editContentNl.trim(), 48)
        : editTitleNl.trim();
    const nextTitleEn =
      isSelectedSkillPointsParagraphEdit && editTitleEn === selectedItem.titleEn
        ? summarizeSp(editContentEn.trim() || editContentNl.trim(), 48)
        : editTitleEn.trim();
    if (!nextTitleNl) return;

    onUpdateItem(
      selectedItem.id,
      {
        titleNl: nextTitleNl,
        titleEn: nextTitleEn,
        contentNl: editContentNl.trim(),
        contentEn: editContentEn.trim(),
        tags: editTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      },
      editSummary.trim() || 'Updated bilingual rule wording'
    );
    setIsEditing(false);
  };

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedItem ||
      !commentText.trim() ||
      selectedItem.status === 'Published' ||
      selectedItem.status === 'Archived'
    ) {
      return;
    }
    onAddComment(selectedItem.id, commentText.trim());
    setCommentText('');
  };

  const userVote = selectedItem?.votedBy?.[currentUser.id];
  const totalVotes = selectedItem
    ? selectedItem.votesFor + selectedItem.votesAgainst + selectedItem.votesAbstain
    : 0;

  const isSelectedItemOwner = useMemo(
    () => (selectedItem ? isItemOwner(selectedItem, currentUser, revisions) : false),
    [selectedItem, currentUser, revisions]
  );

  const canEditSelectedProposal = canEdit || isSelectedItemOwner;

  const isRefereeOwnerWorkflow =
    currentUser.roles.includes('Referee') && isSelectedItemOwner;

  const canDeleteSelectedProposal = useMemo(() => {
    if (!selectedItem) return false;
    const isCreator = isItemOwner(selectedItem, currentUser, revisions);

    if (
      isModOrAdmin &&
      (selectedItem.status === 'Draft' ||
        selectedItem.status === 'Under Review' ||
        selectedItem.status === 'Archived')
    ) {
      return true;
    }
    return isCreator && selectedItem.status === 'Draft';
  }, [selectedItem, revisions, currentUser, isModOrAdmin]);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      {/* Compact Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#800020]">
            Review &amp; Drafting
          </p>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917] sm:text-4xl">
            Committee Workbench
          </h1>
          <p className="mt-0.5 text-sm text-[#6B6560]">
            Select any ruling to inspect, vote, discuss, edit, or move its status.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <span className="font-mono text-xs text-[#6B6560] tabular-nums">
            {filteredItems.length} {filteredItems.length === 1 ? 'ruling' : 'rulings'}
          </span>
          {canPropose && (
            <button
              type="button"
              onClick={() => {
                setIsCreating(true);
                setSelectedId(null);
                setIsEditing(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-sm bg-[#800020] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#650016]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Propose New Rule</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by code, title, tag, or user..."
            className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
            aria-label="Filter by item type"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All types</option>
            <option value="rule">Rules</option>
            <option value="combat_call">Combat Calls</option>
            <option value="game_signal">Game Signals</option>
            <option value="herb">Herbs</option>
            <option value="alchemy_recipe">Alchemy Recipes</option>
            <option value="crafting_material">Crafting Materials</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
            aria-label="Filter by category"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter by status"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All statuses</option>
            {canViewDrafts && <option value="Draft">Draft</option>}
            {canViewDrafts && <option value="Under Review">Under Review</option>}
            <option value="Approved">Approved</option>
            <option value="Published">Published</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={editionFilter}
            onChange={(e) => setEditionFilter(e.target.value)}
            aria-label="Filter by edition"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            {editions.map((ed) => (
              <option key={ed} value={ed}>
                {ed === 'All' ? 'All editions' : ed}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Compact Rulings Table */}
      {filteredItems.length === 0 ? (
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center">
          <p className="font-serif text-lg text-[#1C1917]">
            {isRefereeOnly && visibleItems.length === 0
              ? 'No proposals assigned to you yet'
              : 'No rulings match your filters'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                <th className="py-2.5 pl-4 pr-3 font-semibold">Rule</th>
                <th className="px-3 py-2.5 font-semibold">Ruling</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Category</th>
                <th className="px-3 py-2.5 font-semibold">Votes &amp; Notes</th>
                <th className="px-3 py-2.5 font-semibold">Edition</th>
                <th className="px-3 py-2.5 font-semibold">Updated</th>
                <th className="w-8 py-2.5 pr-3" aria-label="Open ruling" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBE6DF]">
              {filteredItems.map((item) => {
                const cCount = commentCounts[item.id] ?? 0;
                return (
                  <tr
                    key={item.id}
                    onClick={() => {
                      setSelectedId(item.id);
                      setIsEditing(false);
                      setIsCreating(false);
                      setShowProposalDiff(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(item.id);
                        setIsEditing(false);
                        setIsCreating(false);
                        setShowProposalDiff(true);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`Open review modal for ${item.code} ${item.titleNl}`}
                    className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                  >
                    <td className="whitespace-nowrap py-2.5 pl-4 pr-3 font-mono text-xs font-semibold text-[#800020]">
                      {item.code}
                    </td>
                    <td className="max-w-xs px-3 py-2.5">
                      <p className="truncate font-medium text-[#1C1917] group-hover:text-[#800020]">
                        {item.titleNl}
                      </p>
                      <p className="truncate text-xs text-[#6B6560]">
                        {item.titleEn || item.contentNl}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-[#444444]">
                      <span>{item.category}</span>
                      {item.itemKind && item.itemKind !== 'rule' && (
                        <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                          {item.itemKind === 'combat_call'
                            ? 'Combat Call'
                            : item.itemKind === 'game_signal'
                            ? 'Game Signal'
                            : item.itemKind === 'herb'
                            ? 'Herb'
                            : item.itemKind === 'alchemy_recipe'
                            ? 'Alchemy Recipe'
                            : item.itemKind === 'crafting_material'
                            ? 'Crafting Material'
                            : item.itemKind.replace(/_/g, ' ')}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] tabular-nums">
                      <span className="text-[#15803D]">+{item.votesFor}</span>
                      <span className="mx-1 text-[#EBE6DF]">/</span>
                      <span className="text-[#B91C1C]">-{item.votesAgainst}</span>
                      <span className="ml-2.5 inline-flex items-center gap-1 text-[#6B6560]">
                        <MessageSquare className="h-3 w-3" />
                        {cCount}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[#6B6560]">
                      {item.version}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[#6B6560] tabular-nums">
                      {item.updatedAt}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                      <ChevronRight className="ml-auto h-4 w-4" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Propose New Rule Modal */}
      {isCreating && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setIsCreating(false)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-rule-modal-title"
            onSubmit={submitCreate}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#800020]">
                  New Draft Proposal
                </p>
                <h2
                  id="create-rule-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  Propose a New Rule or Change
                </h2>
                <p className="text-xs text-[#6B6560]">
                  Starts as <span className="font-mono">Draft</span> and is logged in Revision History.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Rule Code</label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="VA-CORE-05"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as RuleCategory)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Target Edition</label>
                  <input
                    type="text"
                    value={newVersion}
                    onChange={(e) => setNewVersion(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Dutch Title (required)
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitleNl}
                    onChange={(e) => setNewTitleNl(e.target.value)}
                    placeholder="e.g. Aanpassing schildgrootte"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    English Subtitle
                  </label>
                  <input
                    type="text"
                    value={newTitleEn}
                    onChange={(e) => setNewTitleEn(e.target.value)}
                    placeholder="e.g. Shield size clarification"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#444444]">
                  Dutch Rule Text (required)
                </label>
                <textarea
                  required
                  rows={4}
                  value={newContentNl}
                  onChange={(e) => setNewContentNl(e.target.value)}
                  placeholder="Write the proposed rule wording..."
                  className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#444444]">
                  English Translation / Subtext
                </label>
                <textarea
                  rows={3}
                  value={newContentEn}
                  onChange={(e) => setNewContentEn(e.target.value)}
                  placeholder="Optional English summary..."
                  className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Source Book</label>
                  <input
                    type="text"
                    value={newSourceBook}
                    onChange={(e) => setNewSourceBook(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="combat, shields, moots"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#444444] hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
              >
                Submit Draft Proposal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ruling Review & Discussion Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={closeDetailModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ruling-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-semibold text-[#800020]">
                    {selectedItem.code}
                  </span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="font-mono text-[#6B6560]">{selectedItem.version}</span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="text-[#6B6560]">{selectedItem.category}</span>
                  <span
                    className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE[selectedItem.status]}`}
                  >
                    {selectedItem.status}
                  </span>
                </div>
                <h2
                  id="ruling-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedItem.titleNl}
                </h2>
                {selectedItem.titleEn && (
                  <p className="text-xs italic text-[#6B6560]">{selectedItem.titleEn}</p>
                )}
                {selectedProposer && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-[#6B6560]">Proposed by</span>
                    <span className="font-semibold text-[#1C1917]">{selectedProposer.name}</span>
                    {selectedProposer.roles.length > 0 && (
                      <span className="font-mono text-[10px] text-[#800020]">
                        {selectedProposer.roles.join(' · ')}
                      </span>
                    )}
                    {selectedProposer.timestamp && (
                      <span className="font-mono text-[10px] text-[#6B6560] tabular-nums">
                        {selectedProposer.timestamp}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Rule Text OR Edit Form */}
              {isEditing ? (
                <form
                  onSubmit={submitEdit}
                  className="space-y-4 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4"
                >
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                    Editing Ruling
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444444]">
                        Dutch Title
                      </label>
                      <input
                        type="text"
                        required
                        value={editTitleNl}
                        onChange={(e) => setEditTitleNl(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444444]">
                        English Subtitle
                      </label>
                      <input
                        type="text"
                        value={editTitleEn}
                        onChange={(e) => setEditTitleEn(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                  </div>
                  {isSelectedSkillPointsParagraphEdit ? (
                    <ParagraphMarkupFields
                      contentNl={editContentNl}
                      contentEn={editContentEn}
                      onChangeNl={setEditContentNl}
                      onChangeEn={setEditContentEn}
                      idPrefix="wb-sp-edit"
                      requiredEn={false}
                    />
                  ) : (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#444444]">
                          Dutch Rule Body
                        </label>
                        <textarea
                          rows={4}
                          required
                          value={editContentNl}
                          onChange={(e) => setEditContentNl(e.target.value)}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#444444]">
                          English Translation
                        </label>
                        <textarea
                          rows={3}
                          value={editContentEn}
                          onChange={(e) => setEditContentEn(e.target.value)}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444444]">
                        Tags (comma separated)
                      </label>
                      <input
                        type="text"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444444]">
                        Revision Note (for History)
                      </label>
                      <input
                        type="text"
                        value={editSummary}
                        onChange={(e) => setEditSummary(e.target.value)}
                        placeholder="What changed and why?"
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#444444]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save Revision</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3 text-sm leading-relaxed">
                  {isSelectedDeletion && (
                    <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/[0.04] px-3.5 py-2.5 text-xs text-[#991B1B]">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                        Deletion Proposal — Existing Item Removal
                      </p>
                      <p className="mt-0.5 text-[#444444]">
                        This proposal requests removing the existing item from the ruleset. The current item text is shown as <span className="font-medium">Before</span> and proposed removal as <span className="font-medium">After</span>.
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        {isSelectedDeletion ? 'Existing Item & Removal (NL)' : 'Ruling Text (NL)'}
                      </p>
                      {selectedItem.status === 'Under Review' && selectedProposalDiff && (
                        <div className="flex items-center gap-2.5">
                          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                            <span className="font-semibold text-[#15803D]">
                              +{selectedProposalDiff.nl.addedWords}
                            </span>
                            <span className="font-semibold text-[#B91C1C]">
                              −{selectedProposalDiff.nl.removedWords}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowProposalDiff((prev) => !prev)}
                            aria-pressed={showProposalDiff}
                            className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              showProposalDiff
                                ? 'border-[#800020] bg-[#800020] text-white hover:bg-[#650016]'
                                : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020] hover:text-[#800020]'
                            }`}
                          >
                            <Columns2 className="h-3 w-3" />
                            <span>{showProposalDiff ? 'Hide Diff' : 'Show Diff'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedItem.status === 'Under Review' &&
                    showProposalDiff &&
                    selectedProposalDiff ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                          <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5">
                            <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                              {isSelectedDeletion ? 'Before (Existing Item)' : 'Before'}
                            </p>
                            {selectedProposalDiff.beforeNl ? (
                              <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                                {selectedProposalDiff.nl.tokens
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
                            isSelectedDeletion
                              ? 'border-[#DC2626]/25 bg-[#FAF9F7]'
                              : 'border-[#16A34A]/25 bg-[#16A34A]/[0.03]'
                          }`}>
                            <p className={`mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                              isSelectedDeletion ? 'text-[#B91C1C]' : 'text-[#15803D]'
                            }`}>
                              {isSelectedDeletion ? 'After (Proposed Deletion)' : 'Proposed'}
                            </p>
                            {!isSelectedDeletion && selectedItem.contentNl ? (
                              <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                                {selectedProposalDiff.nl.tokens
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
                              <p className={`italic ${isSelectedDeletion ? 'text-[#991B1B]' : 'text-[#A8A29E]'}`}>
                                {isSelectedDeletion
                                  ? 'Proposed for deletion — existing item will be removed.'
                                  : 'Removed content'}
                              </p>
                            )}
                          </div>
                        </div>

                        {isSelectedSkillPoints && !isSelectedDeletion && selectedItem.contentNl && (
                          <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                            <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                              Formatted Preview (NL)
                            </p>
                            <p className="whitespace-pre-line text-sm leading-relaxed text-[#1C1917]">
                              {renderFormattedParagraph(selectedItem.contentNl)}
                            </p>
                          </div>
                        )}

                        {isSelectedDeletion && selectedItem.contentNl && (
                          <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs">
                            <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                              Proposal Note &amp; Linked Details (NL)
                            </p>
                            <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                              {isSelectedSkillPoints
                                ? renderFormattedParagraph(selectedItem.contentNl)
                                : selectedItem.contentNl}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : isSelectedDeletion && selectedProposalBaseline?.beforeNl ? (
                      <div className="space-y-3">
                        <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5">
                          <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                            Existing Item Proposed for Deletion
                          </p>
                          <p className="whitespace-pre-wrap leading-relaxed text-[#991B1B] line-through decoration-[#DC2626]/50">
                            {isSelectedSkillPoints
                              ? renderFormattedParagraph(selectedProposalBaseline.beforeNl)
                              : selectedProposalBaseline.beforeNl}
                          </p>
                        </div>
                        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs">
                          <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                            Proposal Note &amp; Linked Details (NL)
                          </p>
                          <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                            {isSelectedSkillPoints
                              ? renderFormattedParagraph(selectedItem.contentNl)
                              : selectedItem.contentNl}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap text-[#1C1917]">
                        {isSelectedSkillPoints
                          ? renderFormattedParagraph(selectedItem.contentNl)
                          : selectedItem.contentNl}
                      </p>
                    )}
                  </div>

                  {selectedItem.contentEn && (
                    <div className="border-t border-[#EBE6DF] pt-3">
                      <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        {isSelectedDeletion
                          ? 'Existing Item & Removal (EN)'
                          : isSelectedSkillPoints && !isSelectedSkillPointsHeader
                          ? 'Ruling Text (EN)'
                          : 'English Subtext'}
                      </p>
                      {selectedItem.status === 'Under Review' &&
                      showProposalDiff &&
                      selectedProposalDiff?.en ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 text-sm italic md:grid-cols-2">
                            <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5">
                              <p className="mb-2 font-mono text-[10px] font-semibold not-italic uppercase tracking-wider text-[#B91C1C]">
                                {isSelectedDeletion ? 'Before (Existing Item)' : 'Before'}
                              </p>
                              {selectedProposalDiff.beforeEn ? (
                                <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                                  {selectedProposalDiff.en.tokens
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
                                <p className="text-[#A8A29E]">No previous content (new entry)</p>
                              )}
                            </div>

                            <div className={`rounded-sm border p-3.5 ${
                              isSelectedDeletion
                                ? 'border-[#DC2626]/25 bg-[#FAF9F7]'
                                : 'border-[#16A34A]/25 bg-[#16A34A]/[0.03]'
                            }`}>
                              <p className={`mb-2 font-mono text-[10px] font-semibold not-italic uppercase tracking-wider ${
                                isSelectedDeletion ? 'text-[#B91C1C]' : 'text-[#15803D]'
                              }`}>
                                {isSelectedDeletion ? 'After (Proposed Deletion)' : 'Proposed'}
                              </p>
                              {!isSelectedDeletion && selectedItem.contentEn ? (
                                <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                                  {selectedProposalDiff.en.tokens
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
                                <p className={isSelectedDeletion ? 'text-[#991B1B]' : 'text-[#A8A29E]'}>
                                  {isSelectedDeletion
                                    ? 'Proposed for deletion — existing item will be removed.'
                                    : 'Removed content'}
                                </p>
                              )}
                            </div>
                          </div>

                          {isSelectedSkillPoints && !isSelectedDeletion && selectedItem.contentEn && (
                            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 not-italic">
                              <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                Formatted Preview (EN)
                              </p>
                              <p className="whitespace-pre-line text-sm leading-relaxed text-[#1C1917]">
                                {renderFormattedParagraph(selectedItem.contentEn)}
                              </p>
                            </div>
                          )}

                          {isSelectedDeletion && selectedItem.contentEn && (
                            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs not-italic">
                              <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                Proposal Note &amp; Linked Details (EN)
                              </p>
                              <p className="whitespace-pre-wrap italic leading-relaxed text-[#444444]">
                                {isSelectedSkillPoints
                                  ? renderFormattedParagraph(selectedItem.contentEn)
                                  : selectedItem.contentEn}
                              </p>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p
                          className={`whitespace-pre-wrap ${
                            isSelectedSkillPoints && !isSelectedSkillPointsHeader
                              ? 'text-[#1C1917]'
                              : 'italic text-[#444444]'
                          }`}
                        >
                          {isSelectedSkillPoints
                            ? renderFormattedParagraph(selectedItem.contentEn)
                            : selectedItem.contentEn}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {selectedLinkedMaterials.length > 0 && !isEditing && (
                <div className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Linked Crafting Materials ({selectedLinkedMaterials.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedLinkedMaterials.map((mat) => (
                      <div
                        key={mat.name}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-[#1C1917]">{mat.name}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="text-[#6B6560]">{mat.requiredSkill}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="font-mono text-[11px] text-[#800020] tabular-nums">
                          {mat.inspirationCost} Insp, +{mat.imbueCap} Cap
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedAffectedMundaneItems.length > 0 && !isEditing && (
                <div className={`space-y-2 rounded-sm border p-3.5 ${
                  isSelectedDeletion
                    ? 'border-[#D97706]/40 bg-[#D97706]/[0.05]'
                    : 'border-[#EBE6DF] bg-[#FAF9F7]'
                }`}>
                  <p className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    isSelectedDeletion ? 'text-[#B45309]' : 'text-[#6B6560]'
                  }`}>
                    {isSelectedDeletion
                      ? `Affected / Linked Mundane Items (${selectedAffectedMundaneItems.length})`
                      : `Linked Mundane Items Using This Material (${selectedAffectedMundaneItems.length})`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedAffectedMundaneItems.map((rec) => (
                      <div
                        key={rec.key}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-mono text-[10px] font-semibold text-[#800020]">
                          {rec.code}
                        </span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="font-semibold text-[#1C1917]">{rec.name}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="text-[#6B6560]">{rec.requiredSkill}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="font-mono text-[11px] text-[#444444]">{rec.cost}</span>
                        {rec.source === 'proposal' && (
                          <span className="ml-1.5 rounded-sm border border-[#D97706]/30 bg-[#D97706]/10 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-[#B45309]">
                            {rec.proposalStatus ?? 'Proposal'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadata Grid (same chrome as History modal) */}
              <div className="grid grid-cols-2 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Source Book</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedItem.sourceBook}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Updated By</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedItem.updatedBy}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Updated</p>
                  <p className="mt-0.5 font-mono text-[#444444] tabular-nums">
                    {selectedItem.updatedAt}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Tags</p>
                  <p className="mt-0.5 truncate text-[#444444]">
                    {selectedItem.tags.length > 0 ? selectedItem.tags.join(', ') : '—'}
                  </p>
                </div>
              </div>

              {/* Workflow Status Transitions */}
              {(canApprove || canPublish || isRefereeOwnerWorkflow) && (
                <div className="space-y-2 border-t border-[#EBE6DF] pt-4">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Workflow Status
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(['Draft', 'Under Review', 'Approved', 'Published', 'Archived'] as RuleStatus[]).map(
                      (status) => {
                        const isCurrent = selectedItem.status === status;
                        const canRefereeDraftToggle =
                          isRefereeOwnerWorkflow &&
                          (selectedItem.status === 'Draft' || selectedItem.status === 'Under Review') &&
                          (status === 'Draft' || status === 'Under Review');
                        const locked =
                          !canApprove && !canPublish
                            ? !canRefereeDraftToggle
                            : (status === 'Published' || status === 'Archived') && !canPublish;
                        return (
                          <button
                            key={status}
                            type="button"
                            disabled={isCurrent || locked}
                            onClick={() => {
                              if (status !== 'Draft') setIsEditing(false);
                              onChangeStatus(selectedItem.id, status);
                            }}
                            className={`rounded-sm border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              isCurrent
                                ? 'border-[#800020] bg-[#800020] text-white'
                                : locked
                                ? 'cursor-not-allowed border-[#EBE6DF] bg-[#FAF9F7] text-[#A8A29E]'
                                : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020]/50 hover:text-[#800020]'
                            }`}
                          >
                            {status}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              {/* Committee Vote Tally (shown only in Under Review and Approved) */}
              {(selectedItem.status === 'Under Review' || selectedItem.status === 'Approved') && (
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#EBE6DF] pt-4">
                  <div className="space-y-0.5">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      Committee Vote Tally
                    </p>
                    <p className="font-mono text-xs text-[#444444] tabular-nums">
                      <span className="text-[#15803D]">{selectedItem.votesFor} Approve</span> ·{' '}
                      <span className="text-[#B91C1C]">{selectedItem.votesAgainst} Oppose</span> ·{' '}
                      {selectedItem.votesAbstain} Abstain ({totalVotes} total)
                    </p>
                  </div>

                  {canVote && selectedItem.status === 'Under Review' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onVote(selectedItem.id, 'for')}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
                          userVote === 'for'
                            ? 'border-[#16A34A] bg-[#16A34A] text-white'
                            : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#16A34A]/50 hover:text-[#15803D]'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onVote(selectedItem.id, 'against')}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
                          userVote === 'against'
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#DC2626]/50 hover:text-[#DC2626]'
                        }`}
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        <span>Oppose</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onVote(selectedItem.id, 'abstain')}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
                          userVote === 'abstain'
                            ? 'border-[#6B6560] bg-[#6B6560] text-white'
                            : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#6B6560]/50'
                        }`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                        <span>Abstain</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Review Commentary & Moderation (hidden when Archived) */}
              {selectedItem.status !== 'Archived' ? (
                <div className="space-y-3 border-t border-[#EBE6DF] pt-4">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-3.5 w-3.5 text-[#800020]" />
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      Review Commentary ({itemComments.length})
                    </p>
                  </div>

                  {itemComments.length === 0 ? (
                    <p className="text-xs italic text-[#6B6560]">
                      No comments on this ruling yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                      {itemComments.map((cmt) => (
                        <div key={cmt.id} className="space-y-1.5 p-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#1C1917]">{cmt.authorName}</span>
                              <span className="font-mono text-[10px] text-[#800020]">
                                {cmt.authorRoles.join(' · ')}
                              </span>
                              <span className="font-mono text-[10px] text-[#6B6560] tabular-nums">
                                {cmt.createdAt}
                              </span>
                            </div>

                            {canModerate && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRedactingId(cmt.id);
                                    setRedactContent(cmt.content);
                                    setRedactReason(cmt.moderatedReason ?? '');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-0.5 text-[10px] text-[#B45309] hover:border-[#D97706]/50"
                                >
                                  <ShieldAlert className="h-3 w-3" />
                                  <span>{cmt.moderated ? 'Edit Redaction' : 'Redact'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteComment(cmt.id)}
                                  aria-label="Delete comment"
                                  className="rounded-sm border border-[#EBE6DF] bg-white p-1 text-[#6B6560] hover:text-[#DC2626]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {redactingId !== cmt.id && (
                            <p
                              className={`whitespace-pre-wrap leading-relaxed ${
                                cmt.moderated &&
                                cmt.content.startsWith('[') &&
                                cmt.content.endsWith(']')
                                  ? 'italic text-[#6B6560]'
                                  : 'text-[#444444]'
                              }`}
                            >
                              {cmt.content}
                            </p>
                          )}

                          {cmt.moderated && cmt.moderatedReason && redactingId !== cmt.id && (
                            <p className="font-mono text-[10px] text-[#B45309]">
                              Moderated by {cmt.moderatedBy}: {cmt.moderatedReason}
                            </p>
                          )}

                          {redactingId === cmt.id && (
                            <div className="mt-1 space-y-2 rounded-sm border border-[#D97706]/30 bg-[#FAF9F7] p-3">
                              <div>
                                <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                  Edit Comment Message
                                </label>
                                <textarea
                                  rows={3}
                                  value={redactContent}
                                  onChange={(e) => setRedactContent(e.target.value)}
                                  placeholder="Edit or redact parts of the comment (leave empty to replace with [Comment redacted by Moderator])..."
                                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                  Moderation Reason
                                </label>
                                <input
                                  type="text"
                                  value={redactReason}
                                  onChange={(e) => setRedactReason(e.target.value)}
                                  placeholder="Reason for redaction or edit..."
                                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs focus:border-[#800020] focus:outline-none"
                                />
                              </div>
                              <div className="flex justify-end gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setRedactingId(null)}
                                  className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-[11px] font-medium text-[#444444]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onRedactComment(
                                      cmt.id,
                                      redactContent,
                                      redactReason.trim() || 'Edited by Moderator.'
                                    );
                                    setRedactingId(null);
                                  }}
                                  className="rounded-sm bg-[#D97706] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B45309]"
                                >
                                  Apply
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canComment && (
                    <form onSubmit={submitComment} className="space-y-2">
                      <textarea
                        rows={2}
                        disabled={selectedItem.status === 'Published'}
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder={
                          selectedItem.status === 'Published'
                            ? 'Comments are closed for published rulings.'
                            : 'Add feedback, edge cases, or suggestions for this ruling...'
                        }
                        className={`w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm focus:outline-none ${
                          selectedItem.status === 'Published'
                            ? 'cursor-not-allowed bg-[#FAF9F7] text-[#A8A29E] placeholder:text-[#A8A29E]'
                            : 'bg-white text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020]'
                        }`}
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={
                            selectedItem.status === 'Published' || !commentText.trim()
                          }
                          className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            selectedItem.status === 'Published'
                              ? 'cursor-not-allowed border border-[#EBE6DF] bg-[#FAF9F7] text-[#A8A29E]'
                              : 'bg-[#1C1917] text-white hover:bg-[#800020] disabled:opacity-40'
                          }`}
                        >
                          Post Comment
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                canComment && (
                  <div className="flex justify-end border-t border-[#EBE6DF] pt-4">
                    <button
                      type="button"
                      disabled
                      className="cursor-not-allowed rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3.5 py-1.5 text-xs font-semibold text-[#A8A29E]"
                    >
                      Post Comment
                    </button>
                  </div>
                )
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {canEditSelectedProposal && !isEditing && (
                  <button
                    type="button"
                    disabled={selectedItem.status !== 'Draft'}
                    onClick={() => beginEdit(selectedItem)}
                    title={
                      selectedItem.status !== 'Draft'
                        ? 'Editing is only available while the ruling is in Draft status'
                        : 'Edit Ruling'
                    }
                    className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selectedItem.status === 'Draft'
                        ? 'border-[#800020] bg-white text-[#800020] hover:bg-[#800020]/5'
                        : 'cursor-not-allowed border-[#EBE6DF] bg-[#FAF9F7] text-[#A8A29E]'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Ruling</span>
                  </button>
                )}

                {canDeleteSelectedProposal &&
                  !isEditing &&
                  (confirmDeleteId === selectedItem.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteItem(selectedItem.id);
                          closeDetailModal();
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
                      onClick={() => setConfirmDeleteId(selectedItem.id)}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Proposal</span>
                    </button>
                  ))}
              </div>

              <button
                type="button"
                onClick={closeDetailModal}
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

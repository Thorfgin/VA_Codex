import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  RotateCcw,
  Trash2,
  Check,
  X,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns2,
  AlignLeft,
} from 'lucide-react';
import {
  ChangelogSortKey,
  ItemRevision,
  PaginatedChangelogsResponse,
  PaginatedRevisionsResponse,
  RevisionChangeType,
  RevisionDetailResponse,
  RevisionSortKey,
  RoleDefinition,
  RulesetChangelog,
  RulesetItem,
  RulesetVersion,
  SubcategoryAccessRule,
  User,
  canInspectCustomImbues,
  canInspectItem,
  canRevertRevision,
  hasPermission,
  isItemOwner,
  isRefereeOnlyDraftViewer,
} from '../types';
import {
  ProposalBaselineDomainData,
  computeWordDiff,
  isDeletionRevision,
  resolveProposalBaseline,
} from '../utils/wordDiff';
import {
  ActiveTableViewBar,
  GroupOption,
  HeaderContextMenuState,
  SortColumnOption,
  SortState,
  SortableHeaderCell,
  TableHeaderContextMenu,
  cycleSortState,
  usePersistedTableView,
} from './TableHeaderControls';

type PageSizeOption = 10 | 25 | 50 | 100 | 250;
type RevisionGroupBy = 'none' | 'changeType' | 'edition' | 'author';
type ChangelogGroupBy = 'none' | 'edition' | 'author';

const PAGE_SIZE_OPTIONS: Array<{ value: PageSizeOption; label: string }> = [
  { value: 10, label: '10' },
  { value: 25, label: '25' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 250, label: '250' },
];

const REVISION_SORT_COLUMNS: SortColumnOption<RevisionSortKey>[] = [
  { key: 'itemCode', label: 'Rule' },
  { key: 'itemTitle', label: 'Change' },
  { key: 'changeType', label: 'Type' },
  { key: 'rulesetVersion', label: 'Edition' },
  { key: 'authorName', label: 'Author' },
  { key: 'createdAt', label: 'Date' },
];

const REVISION_GROUP_OPTIONS: GroupOption<RevisionGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'changeType', label: 'Change Type' },
  { value: 'edition', label: 'Edition' },
  { value: 'author', label: 'Author' },
];

const CHANGELOG_SORT_COLUMNS: SortColumnOption<ChangelogSortKey>[] = [
  { key: 'rulesetVersion', label: 'Edition' },
  { key: 'title', label: 'Title & Summary' },
  { key: 'highlights', label: 'Highlights' },
  { key: 'authorName', label: 'Author' },
  { key: 'releaseDate', label: 'Released' },
];

const CHANGELOG_GROUP_OPTIONS: GroupOption<ChangelogGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'edition', label: 'Edition' },
  { value: 'author', label: 'Author' },
];

const CHANGE_TYPE_ORDER: Record<RevisionChangeType, number> = {
  Created: 1,
  'Content Edit': 2,
  'Status Change': 3,
  Approved: 4,
  Published: 5,
  Reverted: 6,
  Deleted: 7,
};

// Persist facet lists across tab unmounts so switching back sends includeFacets=0.
const revFacetsCache = new Map<string, { versions: string[]; authors: string[] }>();
const chgFacetsCache = new Map<string, string[]>();

const CHANGE_BADGE: Record<RevisionChangeType, string> = {
  Created: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Approved: 'border-[#16A34A]/30 bg-[#FAF9F7] text-[#15803D]',
  Published: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  'Content Edit': 'border-[#D97706]/30 bg-[#FAF9F7] text-[#B45309]',
  'Status Change': 'border-[#D97706]/30 bg-[#FAF9F7] text-[#B45309]',
  Reverted: 'border-[#6B6560]/30 bg-[#FAF9F7] text-[#444444]',
  Deleted: 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#B91C1C]',
};

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

interface HistoryAuditViewProps {
  revisions: ItemRevision[];
  items?: RulesetItem[];
  rulesetVersions?: RulesetVersion[];
  changelogs: RulesetChangelog[];
  currentUser: User;
  roleDefinitions?: RoleDefinition[];
  subcategoryAccessRules?: SubcategoryAccessRule[];
  dbConfigured?: boolean;
  refreshSignal?: number;
  domainData?: ProposalBaselineDomainData;
  onRevertRevision: (
    revisionId: string,
    reason: string,
    targetRevision?: ItemRevision,
    revertibleHint?: boolean
  ) => void;
  onDeleteRevision: (revisionId: string) => void;
}

export const HistoryAuditView: React.FC<HistoryAuditViewProps> = ({
  revisions,
  items = [],
  rulesetVersions = [],
  changelogs,
  currentUser,
  roleDefinitions,
  subcategoryAccessRules,
  dbConfigured = false,
  refreshSignal = 0,
  domainData,
  onRevertRevision,
  onDeleteRevision,
}) => {
  const useServerMode = Boolean(dbConfigured);

  const [viewMode, setViewMode] = useState<'ruleset' | 'items'>('items');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [versionFilter, setVersionFilter] = useState('All');
  const [changeFilter, setChangeFilter] = useState<'All' | RevisionChangeType>('All');
  const [authorFilter, setAuthorFilter] = useState('All');

  // Item Revisions table state (sort, group, context menu, pagination - persisted in localStorage)
  const {
    sortState: revSortState,
    setSortState: setRevSortState,
    groupBy: revGroupBy,
    setGroupBy: setRevGroupBy,
    collapsedGroups: revCollapsedGroups,
    setCollapsedGroups: setRevCollapsedGroups,
    pageSize: revPageSize,
    setPageSize: setRevPageSize,
  } = usePersistedTableView<RevisionSortKey, RevisionGroupBy>({
    storageKey: 'codex_table_view_history_revisions',
    sortColumns: REVISION_SORT_COLUMNS,
    groupOptions: REVISION_GROUP_OPTIONS,
    defaultGroupBy: 'none',
    defaultPageSize: 25,
  });
  const [revHeaderMenu, setRevHeaderMenu] =
    useState<HeaderContextMenuState<RevisionSortKey> | null>(null);
  const [revPage, setRevPage] = useState<number>(1);
  const [revServerResponse, setRevServerResponse] =
    useState<PaginatedRevisionsResponse | null>(null);
  const [revLoading, setRevLoading] = useState(false);
  const [revError, setRevError] = useState<string | null>(null);

  // Ruleset Changelogs table state (sort, group, context menu, pagination - persisted in localStorage)
  const {
    sortState: chgSortState,
    setSortState: setChgSortState,
    groupBy: chgGroupBy,
    setGroupBy: setChgGroupBy,
    collapsedGroups: chgCollapsedGroups,
    setCollapsedGroups: setChgCollapsedGroups,
    pageSize: chgPageSize,
    setPageSize: setChgPageSize,
  } = usePersistedTableView<ChangelogSortKey, ChangelogGroupBy>({
    storageKey: 'codex_table_view_history_changelogs',
    sortColumns: CHANGELOG_SORT_COLUMNS,
    groupOptions: CHANGELOG_GROUP_OPTIONS,
    defaultGroupBy: 'none',
    defaultPageSize: 25,
  });
  const [chgHeaderMenu, setChgHeaderMenu] =
    useState<HeaderContextMenuState<ChangelogSortKey> | null>(null);
  const [chgPage, setChgPage] = useState<number>(1);
  const [chgServerResponse, setChgServerResponse] =
    useState<PaginatedChangelogsResponse | null>(null);
  const [chgLoading, setChgLoading] = useState(false);
  const [chgError, setChgError] = useState<string | null>(null);

  const hasLoadedRevInitial = useRef(false);
  const hasLoadedChgInitial = useRef(false);
  const facetKey = `${currentUser.id}:${refreshSignal}`;
  const [cachedRevVersions, setCachedRevVersions] = useState<string[] | null>(
    () => revFacetsCache.get(facetKey)?.versions ?? null
  );
  const [cachedRevAuthors, setCachedRevAuthors] = useState<string[] | null>(
    () => revFacetsCache.get(facetKey)?.authors ?? null
  );
  const [cachedChgVersions, setCachedChgVersions] = useState<string[] | null>(
    () => chgFacetsCache.get(facetKey) ?? null
  );

  // Modals
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [revDetailData, setRevDetailData] = useState<RevisionDetailResponse | null>(null);
  const [revDetailLoading, setRevDetailLoading] = useState(false);
  const [revDetailError, setRevDetailError] = useState<string | null>(null);
  const [selectedChangelogId, setSelectedChangelogId] = useState<string | null>(null);
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>('split');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [revertReason, setRevertReason] = useState('');

  const canUndo = hasPermission(currentUser, 'undo_revisions', roleDefinitions);
  const canDelete = hasPermission(currentUser, 'delete_items', roleDefinitions);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);

  // Debounce search text
  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Reset pagination on filter/sort/pageSize changes
  useEffect(() => {
    setRevPage(1);
  }, [debouncedSearch, versionFilter, changeFilter, authorFilter, revSortState, revPageSize]);

  useEffect(() => {
    setChgPage(1);
  }, [debouncedSearch, versionFilter, chgSortState, chgPageSize]);

  // Fetch paginated revisions from /api/revisions when backed by PostgreSQL
  useEffect(() => {
    if (!useServerMode) return;
    if (viewMode !== 'items' && hasLoadedRevInitial.current) return;

    const controller = new AbortController();
    setRevLoading(true);
    setRevError(null);

    const params = new URLSearchParams();
    params.set('page', String(revPage));
    params.set('limit', String(revPageSize));
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (versionFilter !== 'All') params.set('version', versionFilter);
    if (changeFilter !== 'All') params.set('changeType', changeFilter);
    if (authorFilter !== 'All') params.set('author', authorFilter);
    if (revSortState) {
      params.set('sortKey', revSortState.key);
      params.set('sortDir', revSortState.direction);
    }

    const shouldFetchFacets = !revFacetsCache.has(facetKey);
    if (!shouldFetchFacets) {
      params.set('includeFacets', '0');
    }

    fetch(`/api/revisions?${params.toString()}`, {
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as Partial<PaginatedRevisionsResponse> & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(body.error || 'Failed to load revision history.');
        }
        return body as PaginatedRevisionsResponse;
      })
      .then((data) => {
        hasLoadedRevInitial.current = true;
        if (
          shouldFetchFacets &&
          ((data.versions?.length ?? 0) > 0 || (data.authors?.length ?? 0) > 0)
        ) {
          if (revFacetsCache.size > 16) revFacetsCache.clear();
          const versions = data.versions ?? [];
          const authors = data.authors ?? [];
          revFacetsCache.set(facetKey, { versions, authors });
          if (versions.length) setCachedRevVersions(versions);
          if (authors.length) setCachedRevAuthors(authors);
        } else if (!shouldFetchFacets) {
          const cached = revFacetsCache.get(facetKey);
          if (cached) {
            if (cached.versions.length) setCachedRevVersions(cached.versions);
            if (cached.authors.length) setCachedRevAuthors(cached.authors);
          }
        }
        setRevServerResponse(data);
        setRevError(null);
        if (data.page !== revPage) {
          setRevPage(data.page);
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setRevError(err instanceof Error ? err.message : 'Failed to load revision history.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRevLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    useServerMode,
    currentUser.id,
    viewMode,
    revPage,
    revPageSize,
    debouncedSearch,
    versionFilter,
    changeFilter,
    authorFilter,
    revSortState,
    refreshSignal,
  ]);

  // Fetch paginated changelogs from /api/changelogs when backed by PostgreSQL
  useEffect(() => {
    if (!useServerMode) return;
    if (viewMode !== 'ruleset' && hasLoadedChgInitial.current) return;

    const controller = new AbortController();
    setChgLoading(true);
    setChgError(null);

    const params = new URLSearchParams();
    params.set('page', String(chgPage));
    params.set('limit', String(chgPageSize));
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (versionFilter !== 'All') params.set('version', versionFilter);
    if (chgSortState) {
      params.set('sortKey', chgSortState.key);
      params.set('sortDir', chgSortState.direction);
    }

    const shouldFetchFacets = !chgFacetsCache.has(facetKey);
    if (!shouldFetchFacets) {
      params.set('includeFacets', '0');
    }

    fetch(`/api/changelogs?${params.toString()}`, {
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as Partial<PaginatedChangelogsResponse> & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(body.error || 'Failed to load ruleset changelogs.');
        }
        return body as PaginatedChangelogsResponse;
      })
      .then((data) => {
        hasLoadedChgInitial.current = true;
        if (shouldFetchFacets && (data.versions?.length ?? 0) > 0) {
          if (chgFacetsCache.size > 16) chgFacetsCache.clear();
          chgFacetsCache.set(facetKey, data.versions);
          setCachedChgVersions(data.versions);
        } else if (!shouldFetchFacets) {
          const cached = chgFacetsCache.get(facetKey);
          if (cached) setCachedChgVersions(cached);
        }
        setChgServerResponse(data);
        setChgError(null);
        if (data.page !== chgPage) {
          setChgPage(data.page);
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setChgError(err instanceof Error ? err.message : 'Failed to load ruleset changelogs.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setChgLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    useServerMode,
    currentUser.id,
    viewMode,
    chgPage,
    chgPageSize,
    debouncedSearch,
    versionFilter,
    chgSortState,
    refreshSignal,
  ]);

  // Fetch per-revision detail + revert eligibility when modal opens in server mode
  useEffect(() => {
    if (!useServerMode || !selectedRevisionId) {
      setRevDetailData(null);
      setRevDetailError(null);
      setRevDetailLoading(false);
      return;
    }

    const controller = new AbortController();
    setRevDetailLoading(true);
    setRevDetailError(null);

    fetch(`/api/revisions/${encodeURIComponent(selectedRevisionId)}`, {
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as Partial<RevisionDetailResponse> & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(body.error || 'Failed to load revision details.');
        }
        return body as RevisionDetailResponse;
      })
      .then((data) => {
        setRevDetailData(data);
        setRevDetailError(null);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setRevDetailError(err instanceof Error ? err.message : 'Failed to load revision details.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRevDetailLoading(false);
        }
      });

    return () => controller.abort();
  }, [useServerMode, selectedRevisionId, refreshSignal]);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items]
  );

  // Client-side visibility (used when !dbConfigured and as initial fallback)
  const visibleRevisions = useMemo(() => {
    if (useServerMode) return [];
    const canViewCustomImbues = canInspectCustomImbues(currentUser, subcategoryAccessRules);
    return revisions.filter((rev) => {
      if (rev.itemCode.toUpperCase().startsWith('VA-IMB-CUST-') && !canViewCustomImbues) {
        return false;
      }
      const linkedItem = itemById.get(rev.itemId);
      if (
        linkedItem &&
        !canInspectItem(linkedItem, currentUser, roleDefinitions, revisions, subcategoryAccessRules)
      ) {
        return false;
      }
      if (isRefereeOnly) {
        if (linkedItem) {
          return isItemOwner(linkedItem, currentUser, revisions);
        }
        const createdRev = revisions.find(
          (r) => r.itemId === rev.itemId && r.changeType === 'Created'
        );
        return createdRev ? createdRev.authorId === currentUser.id : rev.authorId === currentUser.id;
      }
      return true;
    });
  }, [
    useServerMode,
    revisions,
    itemById,
    isRefereeOnly,
    currentUser,
    roleDefinitions,
    subcategoryAccessRules,
  ]);

  const visibleChangelogs = useMemo(() => {
    if (useServerMode) return [];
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
  }, [useServerMode, changelogs, isRefereeOnly, items, currentUser, revisions]);

  const localVersions = useMemo(() => {
    if (useServerMode) return ['All'];
    return [
      'All',
      ...Array.from(
        new Set([
          ...visibleRevisions.map((r) => r.rulesetVersion),
          ...visibleChangelogs.map((c) => c.rulesetVersion),
        ])
      ),
    ];
  }, [useServerMode, visibleRevisions, visibleChangelogs]);

  const versions = useMemo(() => {
    if (!useServerMode) return localVersions;
    const revList = revServerResponse?.versions?.length
      ? revServerResponse.versions
      : cachedRevVersions ?? [];
    const chgList = chgServerResponse?.versions?.length
      ? chgServerResponse.versions
      : cachedChgVersions ?? [];
    const merged = Array.from(
      new Set([
        ...revList.filter((v) => v !== 'All'),
        ...chgList.filter((v) => v !== 'All'),
      ])
    ).sort((a, b) => a.localeCompare(b, 'nl', { numeric: true, sensitivity: 'base' }));
    return merged.length > 0 ? ['All', ...merged] : localVersions;
  }, [
    useServerMode,
    revServerResponse,
    chgServerResponse,
    cachedRevVersions,
    cachedChgVersions,
    localVersions,
  ]);

  const localAuthors = useMemo(() => {
    if (useServerMode) return ['All'];
    return ['All', ...Array.from(new Set(visibleRevisions.map((r) => r.authorName)))];
  }, [useServerMode, visibleRevisions]);

  const authors = useServerMode
    ? (revServerResponse?.authors?.length
        ? revServerResponse.authors
        : cachedRevAuthors) ?? localAuthors
    : localAuthors;

  // Client filtering + sorting + pagination for Item Revisions
  const filteredRevisionsLocal = useMemo(() => {
    if (useServerMode) return revServerResponse?.revisions ?? [];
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
  }, [
    useServerMode,
    revServerResponse,
    visibleRevisions,
    search,
    versionFilter,
    changeFilter,
    authorFilter,
  ]);

  const sortedRevisions = useMemo(() => {
    if (useServerMode) return filteredRevisionsLocal;
    if (!revSortState) return filteredRevisionsLocal;
    const { key, direction } = revSortState;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredRevisionsLocal].sort((a, b) => {
      let cmp = 0;
      if (key === 'itemCode') {
        cmp = a.itemCode.localeCompare(b.itemCode, 'nl', { numeric: true, sensitivity: 'base' });
        if (cmp === 0) cmp = a.revisionNumber - b.revisionNumber;
      } else if (key === 'itemTitle') {
        cmp = a.itemTitle.localeCompare(b.itemTitle, 'nl', { sensitivity: 'base' });
      } else if (key === 'changeType') {
        cmp = (CHANGE_TYPE_ORDER[a.changeType] ?? 99) - (CHANGE_TYPE_ORDER[b.changeType] ?? 99);
      } else if (key === 'rulesetVersion') {
        cmp = a.rulesetVersion.localeCompare(b.rulesetVersion, 'nl', {
          numeric: true,
          sensitivity: 'base',
        });
      } else if (key === 'authorName') {
        cmp = a.authorName.localeCompare(b.authorName, 'nl', { sensitivity: 'base' });
      } else if (key === 'createdAt') {
        const ta = Date.parse(a.createdAt.replace(' ', 'T'));
        const tb = Date.parse(b.createdAt.replace(' ', 'T'));
        if (!Number.isNaN(ta) && !Number.isNaN(tb)) {
          cmp = ta - tb;
        } else {
          cmp = a.createdAt.localeCompare(b.createdAt, 'nl', { sensitivity: 'base' });
        }
        if (cmp === 0) cmp = a.revisionNumber - b.revisionNumber;
      }
      if (cmp === 0) {
        cmp = a.itemCode.localeCompare(b.itemCode, 'nl', { numeric: true, sensitivity: 'base' });
      }
      return cmp * dir;
    });
  }, [useServerMode, filteredRevisionsLocal, revSortState]);

  const revTotalCount = useServerMode
    ? revServerResponse?.total ?? 0
    : sortedRevisions.length;
  const revTotalPages = useServerMode
    ? revServerResponse?.totalPages ?? 1
    : Math.max(1, Math.ceil(revTotalCount / revPageSize));
  const safeRevPage = useServerMode
    ? revServerResponse?.page ?? revPage
    : Math.min(Math.max(1, revPage), revTotalPages);
  const revPageStart = revTotalCount === 0 ? 0 : (safeRevPage - 1) * revPageSize;

  const paginatedRevisions = useMemo(() => {
    if (useServerMode) return sortedRevisions;
    return sortedRevisions.slice(revPageStart, Math.min(revPageStart + revPageSize, revTotalCount));
  }, [useServerMode, sortedRevisions, revPageStart, revPageSize, revTotalCount]);

  const revPageEnd = useServerMode
    ? Math.min(revPageStart + paginatedRevisions.length, revTotalCount)
    : Math.min(revPageStart + revPageSize, revTotalCount);

  const groupedRevisions = useMemo(() => {
    if (revGroupBy === 'none') return null;
    const buckets = new Map<
      string,
      { label: string; order: number; rows: ItemRevision[] }
    >();
    const pushRow = (key: string, label: string, order: number, row: ItemRevision) => {
      const existing = buckets.get(key);
      if (existing) existing.rows.push(row);
      else buckets.set(key, { label, order, rows: [row] });
    };
    for (const rev of paginatedRevisions) {
      if (revGroupBy === 'changeType') {
        pushRow(
          rev.changeType,
          rev.changeType,
          CHANGE_TYPE_ORDER[rev.changeType] ?? 99,
          rev
        );
      } else if (revGroupBy === 'edition') {
        pushRow(rev.rulesetVersion, rev.rulesetVersion, 1, rev);
      } else if (revGroupBy === 'author') {
        pushRow(rev.authorName, rev.authorName, 1, rev);
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { numeric: true, sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [paginatedRevisions, revGroupBy]);

  // Client filtering + sorting + pagination for Ruleset Changelogs
  const filteredChangelogsLocal = useMemo(() => {
    if (useServerMode) return chgServerResponse?.changelogs ?? [];
    const q = search.trim().toLowerCase();
    return visibleChangelogs.filter((chg) => {
      if (versionFilter !== 'All' && chg.rulesetVersion !== versionFilter) return false;
      if (!q) return true;
      return (
        chg.rulesetVersion.toLowerCase().includes(q) ||
        chg.title.toLowerCase().includes(q) ||
        chg.summary.toLowerCase().includes(q) ||
        chg.authorName.toLowerCase().includes(q) ||
        chg.changedItemCodes.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [useServerMode, chgServerResponse, visibleChangelogs, search, versionFilter]);

  const sortedChangelogs = useMemo(() => {
    if (useServerMode) return filteredChangelogsLocal;
    if (!chgSortState) return filteredChangelogsLocal;
    const { key, direction } = chgSortState;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredChangelogsLocal].sort((a, b) => {
      let cmp = 0;
      if (key === 'rulesetVersion') {
        cmp = a.rulesetVersion.localeCompare(b.rulesetVersion, 'nl', {
          numeric: true,
          sensitivity: 'base',
        });
      } else if (key === 'title') {
        cmp = a.title.localeCompare(b.title, 'nl', { sensitivity: 'base' });
      } else if (key === 'highlights') {
        cmp = a.highlights.length - b.highlights.length;
      } else if (key === 'authorName') {
        cmp = a.authorName.localeCompare(b.authorName, 'nl', { sensitivity: 'base' });
      } else if (key === 'releaseDate') {
        const ta = Date.parse(a.releaseDate);
        const tb = Date.parse(b.releaseDate);
        if (!Number.isNaN(ta) && !Number.isNaN(tb)) {
          cmp = ta - tb;
        } else {
          cmp = a.releaseDate.localeCompare(b.releaseDate, 'nl', { sensitivity: 'base' });
        }
      }
      if (cmp === 0) {
        cmp = a.rulesetVersion.localeCompare(b.rulesetVersion, 'nl', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      return cmp * dir;
    });
  }, [useServerMode, filteredChangelogsLocal, chgSortState]);

  const chgTotalCount = useServerMode
    ? chgServerResponse?.total ?? 0
    : sortedChangelogs.length;
  const chgTotalPages = useServerMode
    ? chgServerResponse?.totalPages ?? 1
    : Math.max(1, Math.ceil(chgTotalCount / chgPageSize));
  const safeChgPage = useServerMode
    ? chgServerResponse?.page ?? chgPage
    : Math.min(Math.max(1, chgPage), chgTotalPages);
  const chgPageStart = chgTotalCount === 0 ? 0 : (safeChgPage - 1) * chgPageSize;

  const paginatedChangelogs = useMemo(() => {
    if (useServerMode) return sortedChangelogs;
    return sortedChangelogs.slice(chgPageStart, Math.min(chgPageStart + chgPageSize, chgTotalCount));
  }, [useServerMode, sortedChangelogs, chgPageStart, chgPageSize, chgTotalCount]);

  const chgPageEnd = useServerMode
    ? Math.min(chgPageStart + paginatedChangelogs.length, chgTotalCount)
    : Math.min(chgPageStart + chgPageSize, chgTotalCount);

  const groupedChangelogs = useMemo(() => {
    if (chgGroupBy === 'none') return null;
    const buckets = new Map<
      string,
      { label: string; order: number; rows: RulesetChangelog[] }
    >();
    const pushRow = (key: string, label: string, order: number, row: RulesetChangelog) => {
      const existing = buckets.get(key);
      if (existing) existing.rows.push(row);
      else buckets.set(key, { label, order, rows: [row] });
    };
    for (const chg of paginatedChangelogs) {
      if (chgGroupBy === 'edition') {
        pushRow(chg.rulesetVersion, chg.rulesetVersion, 1, chg);
      } else if (chgGroupBy === 'author') {
        pushRow(chg.authorName, chg.authorName, 1, chg);
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { numeric: true, sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [paginatedChangelogs, chgGroupBy]);

  // Active detail resolution
  const activeRevDetail =
    selectedRevisionId && revDetailData?.revision.id === selectedRevisionId
      ? revDetailData
      : null;

  const selectedRevision = useMemo(() => {
    if (!selectedRevisionId) return null;
    if (activeRevDetail) return activeRevDetail.revision;
    if (useServerMode) {
      return (
        revisions.find((r) => r.id === selectedRevisionId) ??
        paginatedRevisions.find((r) => r.id === selectedRevisionId) ??
        null
      );
    }
    return (
      paginatedRevisions.find((r) => r.id === selectedRevisionId) ??
      visibleRevisions.find((r) => r.id === selectedRevisionId) ??
      null
    );
  }, [
    selectedRevisionId,
    activeRevDetail,
    useServerMode,
    revisions,
    paginatedRevisions,
    visibleRevisions,
  ]);

  const isSelectedRevisionRevertible = useMemo(() => {
    if (!selectedRevision) return false;
    if (activeRevDetail) return activeRevDetail.isRevertible;
    return canRevertRevision(selectedRevision, revisions, items, rulesetVersions);
  }, [selectedRevision, activeRevDetail, revisions, items, rulesetVersions]);

  const selectedChangelog = useMemo(() => {
    if (!selectedChangelogId) return null;
    return (
      paginatedChangelogs.find((c) => c.id === selectedChangelogId) ??
      (useServerMode ? changelogs : visibleChangelogs).find(
        (c) => c.id === selectedChangelogId
      ) ??
      null
    );
  }, [selectedChangelogId, useServerMode, paginatedChangelogs, changelogs, visibleChangelogs]);

  const revisionComparison = useMemo(() => {
    if (!selectedRevision) return null;
    const linkedItem =
      activeRevDetail?.linkedItem ??
      itemById.get(selectedRevision.itemId) ??
      null;
    const relatedPool = activeRevDetail
      ? [
          ...(activeRevDetail.linkedItem ? [activeRevDetail.linkedItem] : []),
          ...activeRevDetail.relatedItems,
          ...items,
        ]
      : items;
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
        const baseline = resolveProposalBaseline(
          lookupItem,
          relatedPool,
          revisions,
          domainData
        );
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
  }, [selectedRevision, activeRevDetail, itemById, items, revisions, domainData]);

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

  const activeRevSortLabel = revSortState
    ? REVISION_SORT_COLUMNS.find((c) => c.key === revSortState.key)?.label ?? null
    : null;
  const activeRevGroupLabel =
    revGroupBy !== 'none'
      ? REVISION_GROUP_OPTIONS.find((g) => g.value === revGroupBy)?.label ?? null
      : null;
  const allRevGroupsCollapsed =
    Boolean(groupedRevisions?.length) &&
    groupedRevisions!.every((g) => revCollapsedGroups.has(g.key));

  const activeChgSortLabel = chgSortState
    ? CHANGELOG_SORT_COLUMNS.find((c) => c.key === chgSortState.key)?.label ?? null
    : null;
  const activeChgGroupLabel =
    chgGroupBy !== 'none'
      ? CHANGELOG_GROUP_OPTIONS.find((g) => g.value === chgGroupBy)?.label ?? null
      : null;
  const allChgGroupsCollapsed =
    Boolean(groupedChangelogs?.length) &&
    groupedChangelogs!.every((g) => chgCollapsedGroups.has(g.key));

  const revPageNumbers = useMemo(
    () => buildPageNumbers(safeRevPage, revTotalPages),
    [safeRevPage, revTotalPages]
  );
  const chgPageNumbers = useMemo(
    () => buildPageNumbers(safeChgPage, chgTotalPages),
    [safeChgPage, chgTotalPages]
  );

  const openRevHeaderMenu = (
    e: React.MouseEvent,
    columnKey: RevisionSortKey,
    columnLabel: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setChgHeaderMenu(null);
    setRevHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
  };

  const openChgHeaderMenu = (
    e: React.MouseEvent,
    columnKey: ChangelogSortKey,
    columnLabel: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setRevHeaderMenu(null);
    setChgHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
  };

  const handleSetRevGroupBy = (next: RevisionGroupBy) => {
    setRevGroupBy(next);
    setRevCollapsedGroups(new Set());
  };

  const handleSetChgGroupBy = (next: ChangelogGroupBy) => {
    setChgGroupBy(next);
    setChgCollapsedGroups(new Set());
  };

  const toggleRevGroupCollapse = (key: string) => {
    setRevCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleChgGroupCollapse = (key: string) => {
    setChgCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const activePageSize = viewMode === 'items' ? revPageSize : chgPageSize;
  const activeLoading = viewMode === 'items' ? revLoading : chgLoading;
  const activeTotalCount = viewMode === 'items' ? revTotalCount : chgTotalCount;

  const setActivePageSize = (nextSize: PageSizeOption) => {
    if (viewMode === 'items') setRevPageSize(nextSize);
    else setChgPageSize(nextSize);
  };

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

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <span className="font-mono text-xs text-[#6B6560] tabular-nums">
            {activeTotalCount}{' '}
            {viewMode === 'items'
              ? activeTotalCount === 1
                ? 'revision'
                : 'revisions'
              : activeTotalCount === 1
              ? 'changelog'
              : 'changelogs'}
            {activeLoading ? ' · Loading…' : ''}
          </span>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#6B6560]">
            <span>Max rows:</span>
            <select
              value={String(activePageSize)}
              onChange={(e) => setActivePageSize(Number(e.target.value) as PageSizeOption)}
              aria-label="Maximum number of history records shown per page"
              className="rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={String(opt.value)} value={String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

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
                {useServerMode
                  ? revServerResponse?.total ?? visibleRevisions.length
                  : revTotalCount}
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
                {useServerMode
                  ? chgServerResponse?.total ?? visibleChangelogs.length
                  : chgTotalCount}
              </span>
            </button>
          </div>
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

      {viewMode === 'items' ? (
        <>
          <ActiveTableViewBar
            sortLabel={activeRevSortLabel}
            sortDirection={revSortState?.direction ?? null}
            groupLabel={activeRevGroupLabel}
            groupCount={groupedRevisions?.length ?? 0}
            allCollapsed={allRevGroupsCollapsed}
            onClearSort={() => setRevSortState(null)}
            onClearGroup={() => handleSetRevGroupBy('none')}
            onToggleCollapseAll={() => {
              if (!groupedRevisions) return;
              setRevCollapsedGroups(
                allRevGroupsCollapsed
                  ? new Set()
                  : new Set(groupedRevisions.map((g) => g.key))
              );
            }}
            onResetAll={() => {
              setRevSortState(null);
              handleSetRevGroupBy('none');
            }}
          />

          {revError && (
            <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-2.5 text-xs text-[#991B1B]">
              {revError}
            </div>
          )}

          {revTotalCount === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center">
              <p className="font-serif text-lg text-[#1C1917]">
                {revLoading ? 'Loading revisions…' : 'No revisions match your filters'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <SortableHeaderCell
                        columnKey="itemCode"
                        label="Rule"
                        sortState={revSortState}
                        onToggleSort={(k) =>
                          setRevSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openRevHeaderMenu}
                        className="py-2.5 pl-4 pr-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="itemTitle"
                        label="Change"
                        sortState={revSortState}
                        onToggleSort={(k) =>
                          setRevSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openRevHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="changeType"
                        label="Type"
                        sortState={revSortState}
                        onToggleSort={(k) =>
                          setRevSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openRevHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="rulesetVersion"
                        label="Edition"
                        sortState={revSortState}
                        onToggleSort={(k) =>
                          setRevSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openRevHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="authorName"
                        label="Author"
                        sortState={revSortState}
                        onToggleSort={(k) =>
                          setRevSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openRevHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="createdAt"
                        label="Date"
                        sortState={revSortState}
                        onToggleSort={(k) =>
                          setRevSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openRevHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <th className="w-8 py-2.5 pr-3" aria-label="Open details" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {(() => {
                      const renderRevisionRow = (rev: ItemRevision) => (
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
                                itemById.get(rev.itemId) ?? null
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
                      );

                      return groupedRevisions
                        ? groupedRevisions.map((group) => {
                            const isCollapsed = revCollapsedGroups.has(group.key);
                            return (
                              <React.Fragment key={group.key}>
                                <tr className="bg-[#FAF9F7]">
                                  <td colSpan={7} className="p-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleRevGroupCollapse(group.key)}
                                      aria-expanded={!isCollapsed}
                                      className="flex w-full items-center justify-between px-4 py-1.5 text-left transition-colors hover:bg-[#FAF9F7]/60"
                                    >
                                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1C1917]">
                                        {isCollapsed ? (
                                          <ChevronRight className="h-3.5 w-3.5 text-[#6B6560]" />
                                        ) : (
                                          <ChevronDown className="h-3.5 w-3.5 text-[#6B6560]" />
                                        )}
                                        <span>{group.label}</span>
                                      </span>
                                      <span className="font-mono text-[10px] tabular-nums text-[#6B6560]">
                                        {group.rows.length}{' '}
                                        {group.rows.length === 1 ? 'revision' : 'revisions'}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                                {!isCollapsed && group.rows.map(renderRevisionRow)}
                              </React.Fragment>
                            );
                          })
                        : paginatedRevisions.map(renderRevisionRow);
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Revisions Pagination Footer */}
              <div className="flex flex-col items-center justify-between gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-2.5 text-xs text-[#6B6560] sm:flex-row">
                <span className="font-mono tabular-nums">
                  Showing{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {revPageStart + 1}–{revPageEnd}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {revTotalCount}
                  </strong>{' '}
                  {revTotalCount === 1 ? 'revision' : 'revisions'}
                </span>

                {revTotalPages > 1 && (
                  <nav
                    aria-label="Item revisions pagination"
                    className="flex flex-wrap items-center gap-1 font-mono"
                  >
                    <button
                      type="button"
                      onClick={() => setRevPage(1)}
                      disabled={safeRevPage <= 1}
                      aria-label="First page"
                      title="First page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevPage((p) => Math.max(1, p - 1))}
                      disabled={safeRevPage <= 1}
                      aria-label="Previous page"
                      title="Previous page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>

                    {revPageNumbers.map((token, idx) =>
                      token === 'ellipsis' ? (
                        <span
                          key={`rev-ellipsis-${idx}`}
                          className="px-1.5 text-[#A8A29E]"
                          aria-hidden="true"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={token}
                          type="button"
                          onClick={() => setRevPage(token)}
                          aria-current={token === safeRevPage ? 'page' : undefined}
                          className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-sm border px-2 text-xs tabular-nums transition-colors ${
                            token === safeRevPage
                              ? 'border-[#800020] bg-[#800020] font-semibold text-white'
                              : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020]/50 hover:text-[#800020]'
                          }`}
                        >
                          {token}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => setRevPage((p) => Math.min(revTotalPages, p + 1))}
                      disabled={safeRevPage >= revTotalPages}
                      aria-label="Next page"
                      title="Next page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevPage(revTotalPages)}
                      disabled={safeRevPage >= revTotalPages}
                      aria-label="Last page"
                      title="Last page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronsRight className="h-3.5 w-3.5" />
                    </button>
                  </nav>
                )}

                <label className="inline-flex items-center gap-1.5">
                  <span>Per page:</span>
                  <select
                    value={String(revPageSize)}
                    onChange={(e) => setRevPageSize(Number(e.target.value) as PageSizeOption)}
                    aria-label="Revisions per page"
                    className="rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    {PAGE_SIZE_OPTIONS.map((opt) => (
                      <option key={String(opt.value)} value={String(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <ActiveTableViewBar
            sortLabel={activeChgSortLabel}
            sortDirection={chgSortState?.direction ?? null}
            groupLabel={activeChgGroupLabel}
            groupCount={groupedChangelogs?.length ?? 0}
            allCollapsed={allChgGroupsCollapsed}
            onClearSort={() => setChgSortState(null)}
            onClearGroup={() => handleSetChgGroupBy('none')}
            onToggleCollapseAll={() => {
              if (!groupedChangelogs) return;
              setChgCollapsedGroups(
                allChgGroupsCollapsed
                  ? new Set()
                  : new Set(groupedChangelogs.map((g) => g.key))
              );
            }}
            onResetAll={() => {
              setChgSortState(null);
              handleSetChgGroupBy('none');
            }}
          />

          {chgError && (
            <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-2.5 text-xs text-[#991B1B]">
              {chgError}
            </div>
          )}

          {chgTotalCount === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center">
              <p className="font-serif text-lg text-[#1C1917]">
                {chgLoading ? 'Loading changelogs…' : 'No changelogs match your filters'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <SortableHeaderCell
                        columnKey="rulesetVersion"
                        label="Edition"
                        sortState={chgSortState}
                        onToggleSort={(k) =>
                          setChgSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openChgHeaderMenu}
                        className="py-2.5 pl-4 pr-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="title"
                        label="Title & Summary"
                        sortState={chgSortState}
                        onToggleSort={(k) =>
                          setChgSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openChgHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="highlights"
                        label="Highlights"
                        sortState={chgSortState}
                        onToggleSort={(k) =>
                          setChgSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openChgHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="authorName"
                        label="Author"
                        sortState={chgSortState}
                        onToggleSort={(k) =>
                          setChgSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openChgHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="releaseDate"
                        label="Released"
                        sortState={chgSortState}
                        onToggleSort={(k) =>
                          setChgSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openChgHeaderMenu}
                        className="px-3 py-2.5 font-semibold"
                      />
                      <th className="w-8 py-2.5 pr-3" aria-label="Open details" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {(() => {
                      const renderChangelogRow = (chg: RulesetChangelog) => (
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
                      );

                      return groupedChangelogs
                        ? groupedChangelogs.map((group) => {
                            const isCollapsed = chgCollapsedGroups.has(group.key);
                            return (
                              <React.Fragment key={group.key}>
                                <tr className="bg-[#FAF9F7]">
                                  <td colSpan={6} className="p-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleChgGroupCollapse(group.key)}
                                      aria-expanded={!isCollapsed}
                                      className="flex w-full items-center justify-between px-4 py-1.5 text-left transition-colors hover:bg-[#FAF9F7]/60"
                                    >
                                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1C1917]">
                                        {isCollapsed ? (
                                          <ChevronRight className="h-3.5 w-3.5 text-[#6B6560]" />
                                        ) : (
                                          <ChevronDown className="h-3.5 w-3.5 text-[#6B6560]" />
                                        )}
                                        <span>{group.label}</span>
                                      </span>
                                      <span className="font-mono text-[10px] tabular-nums text-[#6B6560]">
                                        {group.rows.length}{' '}
                                        {group.rows.length === 1 ? 'changelog' : 'changelogs'}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                                {!isCollapsed && group.rows.map(renderChangelogRow)}
                              </React.Fragment>
                            );
                          })
                        : paginatedChangelogs.map(renderChangelogRow);
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Changelogs Pagination Footer */}
              <div className="flex flex-col items-center justify-between gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-2.5 text-xs text-[#6B6560] sm:flex-row">
                <span className="font-mono tabular-nums">
                  Showing{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {chgPageStart + 1}–{chgPageEnd}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {chgTotalCount}
                  </strong>{' '}
                  {chgTotalCount === 1 ? 'changelog' : 'changelogs'}
                </span>

                {chgTotalPages > 1 && (
                  <nav
                    aria-label="Ruleset changelogs pagination"
                    className="flex flex-wrap items-center gap-1 font-mono"
                  >
                    <button
                      type="button"
                      onClick={() => setChgPage(1)}
                      disabled={safeChgPage <= 1}
                      aria-label="First page"
                      title="First page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setChgPage((p) => Math.max(1, p - 1))}
                      disabled={safeChgPage <= 1}
                      aria-label="Previous page"
                      title="Previous page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>

                    {chgPageNumbers.map((token, idx) =>
                      token === 'ellipsis' ? (
                        <span
                          key={`chg-ellipsis-${idx}`}
                          className="px-1.5 text-[#A8A29E]"
                          aria-hidden="true"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={token}
                          type="button"
                          onClick={() => setChgPage(token)}
                          aria-current={token === safeChgPage ? 'page' : undefined}
                          className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-sm border px-2 text-xs tabular-nums transition-colors ${
                            token === safeChgPage
                              ? 'border-[#800020] bg-[#800020] font-semibold text-white'
                              : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020]/50 hover:text-[#800020]'
                          }`}
                        >
                          {token}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => setChgPage((p) => Math.min(chgTotalPages, p + 1))}
                      disabled={safeChgPage >= chgTotalPages}
                      aria-label="Next page"
                      title="Next page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setChgPage(chgTotalPages)}
                      disabled={safeChgPage >= chgTotalPages}
                      aria-label="Last page"
                      title="Last page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronsRight className="h-3.5 w-3.5" />
                    </button>
                  </nav>
                )}

                <label className="inline-flex items-center gap-1.5">
                  <span>Per page:</span>
                  <select
                    value={String(chgPageSize)}
                    onChange={(e) => setChgPageSize(Number(e.target.value) as PageSizeOption)}
                    aria-label="Changelogs per page"
                    className="rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    {PAGE_SIZE_OPTIONS.map((opt) => (
                      <option key={String(opt.value)} value={String(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
        </>
      )}

      <TableHeaderContextMenu
        menu={revHeaderMenu}
        sortState={revSortState}
        sortColumns={REVISION_SORT_COLUMNS}
        groupBy={revGroupBy}
        groupOptions={REVISION_GROUP_OPTIONS}
        noneGroupValue="none"
        onSetSort={setRevSortState}
        onSetGroupBy={handleSetRevGroupBy}
        onExpandAllGroups={() => setRevCollapsedGroups(new Set())}
        onCollapseAllGroups={() => {
          if (!groupedRevisions) return;
          setRevCollapsedGroups(new Set(groupedRevisions.map((g) => g.key)));
        }}
        onResetAll={() => {
          setRevSortState(null);
          handleSetRevGroupBy('none');
        }}
        onClose={() => setRevHeaderMenu(null)}
      />

      <TableHeaderContextMenu
        menu={chgHeaderMenu}
        sortState={chgSortState}
        sortColumns={CHANGELOG_SORT_COLUMNS}
        groupBy={chgGroupBy}
        groupOptions={CHANGELOG_GROUP_OPTIONS}
        noneGroupValue="none"
        onSetSort={setChgSortState}
        onSetGroupBy={handleSetChgGroupBy}
        onExpandAllGroups={() => setChgCollapsedGroups(new Set())}
        onCollapseAllGroups={() => {
          if (!groupedChangelogs) return;
          setChgCollapsedGroups(new Set(groupedChangelogs.map((g) => g.key)));
        }}
        onResetAll={() => {
          setChgSortState(null);
          handleSetChgGroupBy('none');
        }}
        onClose={() => setChgHeaderMenu(null)}
      />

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
              {revDetailError && (
                <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs text-[#991B1B]">
                  {revDetailError}
                </div>
              )}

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
                  {revDetailLoading && (
                    <span className="font-mono text-[10px] text-[#6B6560]">
                      Loading full context…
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

                      <div
                        className={`rounded-sm border p-3.5 ${
                          revisionComparison?.isDel
                            ? 'border-[#DC2626]/25 bg-[#FAF9F7]'
                            : 'border-[#16A34A]/25 bg-[#16A34A]/[0.03]'
                        }`}
                      >
                        <p
                          className={`mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                            revisionComparison?.isDel ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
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
                          <p
                            className={`italic ${
                              revisionComparison?.isDel ? 'text-[#991B1B]' : 'text-[#A8A29E]'
                            }`}
                          >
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
                      onRevertRevision(
                        selectedRevision.id,
                        revertReason.trim(),
                        selectedRevision,
                        isSelectedRevisionRevertible
                      );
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

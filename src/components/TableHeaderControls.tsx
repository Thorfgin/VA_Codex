import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  RotateCcw,
  X,
} from 'lucide-react';

export type SortDirection = 'asc' | 'desc';

export type PageSizeOption = 10 | 25 | 50 | 100 | 250;

export const VALID_PAGE_SIZES: readonly PageSizeOption[] = [10, 25, 50, 100, 250];

export const TABLE_PAGE_SIZE_OPTIONS: Array<{ value: PageSizeOption; label: string }> = [
  { value: 10, label: '10' },
  { value: 25, label: '25' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 250, label: '250' },
];

export interface SortState<K extends string = string> {
  key: K;
  direction: SortDirection;
}

export interface SortColumnOption<K extends string = string> {
  key: K;
  label: string;
}

export interface GroupOption<G extends string = string> {
  value: G;
  label: string;
}

export interface HeaderContextMenuState<K extends string = string> {
  x: number;
  y: number;
  columnKey: K;
  columnLabel: string;
}

interface InternalPersistedTableViewState<K extends string, G extends string> {
  sortState: SortState<K> | null;
  groupBy: G;
  collapsedGroups: Set<string>;
  pageSize: PageSizeOption;
}

function normalizePageSize(
  raw: unknown,
  fallback: PageSizeOption
): PageSizeOption {
  const num = typeof raw === 'number' ? raw : Number(raw);
  return (VALID_PAGE_SIZES as readonly number[]).includes(num)
    ? (num as PageSizeOption)
    : fallback;
}

function readStoredTableView<K extends string, G extends string>(
  storageKey: string,
  sortColumns: readonly SortColumnOption<K>[],
  groupOptions: readonly GroupOption<G>[],
  defaultGroupBy: G,
  defaultPageSize: PageSizeOption
): InternalPersistedTableViewState<K, G> {
  const defaults: InternalPersistedTableViewState<K, G> = {
    sortState: null,
    groupBy: defaultGroupBy,
    collapsedGroups: new Set<string>(),
    pageSize: defaultPageSize,
  };

  if (typeof window === 'undefined') {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const validSortKeys = new Set<string>(sortColumns.map((c) => c.key));
    const validGroupValues = new Set<string>(groupOptions.map((g) => g.value));

    let sortState: SortState<K> | null = null;
    if (
      parsed.sortState &&
      typeof parsed.sortState === 'object' &&
      !Array.isArray(parsed.sortState)
    ) {
      const candidate = parsed.sortState as { key?: unknown; direction?: unknown };
      if (
        typeof candidate.key === 'string' &&
        validSortKeys.has(candidate.key) &&
        (candidate.direction === 'asc' || candidate.direction === 'desc')
      ) {
        sortState = {
          key: candidate.key as K,
          direction: candidate.direction,
        };
      }
    }

    const groupBy: G =
      typeof parsed.groupBy === 'string' && validGroupValues.has(parsed.groupBy)
        ? (parsed.groupBy as G)
        : defaultGroupBy;

    const collapsedGroups = new Set<string>();
    if (Array.isArray(parsed.collapsedGroups)) {
      for (const entry of parsed.collapsedGroups.slice(0, 500)) {
        if (typeof entry === 'string') {
          collapsedGroups.add(entry);
        }
      }
    }

    const pageSize = normalizePageSize(parsed.pageSize, defaultPageSize);

    return { sortState, groupBy, collapsedGroups, pageSize };
  } catch {
    return defaults;
  }
}

function writeStoredTableView<K extends string, G extends string>(
  storageKey: string,
  state: InternalPersistedTableViewState<K, G>
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload = {
      sortState: state.sortState,
      groupBy: state.groupBy,
      collapsedGroups: Array.from(state.collapsedGroups).slice(0, 500),
      pageSize: state.pageSize,
    };
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors cleanly
  }
}

export interface UsePersistedTableViewOptions<K extends string, G extends string> {
  storageKey: string;
  sortColumns: readonly SortColumnOption<K>[];
  groupOptions: readonly GroupOption<G>[];
  defaultGroupBy: G;
  defaultPageSize?: PageSizeOption;
}

export interface UsePersistedTableViewResult<K extends string, G extends string> {
  sortState: SortState<K> | null;
  setSortState: React.Dispatch<React.SetStateAction<SortState<K> | null>>;
  groupBy: G;
  setGroupBy: React.Dispatch<React.SetStateAction<G>>;
  collapsedGroups: Set<string>;
  setCollapsedGroups: React.Dispatch<React.SetStateAction<Set<string>>>;
  pageSize: PageSizeOption;
  setPageSize: React.Dispatch<React.SetStateAction<PageSizeOption>>;
}

export function usePersistedTableView<K extends string, G extends string>({
  storageKey,
  sortColumns,
  groupOptions,
  defaultGroupBy,
  defaultPageSize = 25,
}: UsePersistedTableViewOptions<K, G>): UsePersistedTableViewResult<K, G> {
  const [loadedKey, setLoadedKey] = useState(storageKey);
  const [viewState, setViewState] = useState<InternalPersistedTableViewState<K, G>>(() =>
    readStoredTableView(storageKey, sortColumns, groupOptions, defaultGroupBy, defaultPageSize)
  );

  if (loadedKey !== storageKey) {
    setLoadedKey(storageKey);
    setViewState(
      readStoredTableView(storageKey, sortColumns, groupOptions, defaultGroupBy, defaultPageSize)
    );
  }

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    writeStoredTableView(storageKey, viewState);
  }, [loadedKey, storageKey, viewState]);

  const setSortState: React.Dispatch<React.SetStateAction<SortState<K> | null>> = useCallback(
    (action) => {
      setViewState((prev) => ({
        ...prev,
        sortState: typeof action === 'function' ? action(prev.sortState) : action,
      }));
    },
    []
  );

  const setGroupBy: React.Dispatch<React.SetStateAction<G>> = useCallback((action) => {
    setViewState((prev) => ({
      ...prev,
      groupBy: typeof action === 'function' ? action(prev.groupBy) : action,
    }));
  }, []);

  const setCollapsedGroups: React.Dispatch<React.SetStateAction<Set<string>>> = useCallback(
    (action) => {
      setViewState((prev) => ({
        ...prev,
        collapsedGroups: typeof action === 'function' ? action(prev.collapsedGroups) : action,
      }));
    },
    []
  );

  const setPageSize: React.Dispatch<React.SetStateAction<PageSizeOption>> = useCallback(
    (action) => {
      setViewState((prev) => {
        const nextRaw = typeof action === 'function' ? action(prev.pageSize) : action;
        return {
          ...prev,
          pageSize: normalizePageSize(nextRaw, defaultPageSize),
        };
      });
    },
    [defaultPageSize]
  );

  return {
    sortState: viewState.sortState,
    setSortState,
    groupBy: viewState.groupBy,
    setGroupBy,
    collapsedGroups: viewState.collapsedGroups,
    setCollapsedGroups,
    pageSize: viewState.pageSize,
    setPageSize,
  };
}

/**
 * Cycles column sort: Default (null) -> Ascending (Up) -> Descending (Down) -> Default (null).
 */
export function cycleSortState<K extends string>(
  current: SortState<K> | null,
  key: K
): SortState<K> | null {
  if (!current || current.key !== key) {
    return { key, direction: 'asc' };
  }
  if (current.direction === 'asc') {
    return { key, direction: 'desc' };
  }
  return null;
}

interface SortableHeaderCellProps<K extends string> {
  columnKey: K;
  label: string;
  sortState: SortState<K> | null;
  onToggleSort: (key: K) => void;
  onOpenContextMenu: (
    event: React.MouseEvent,
    columnKey: K,
    columnLabel: string
  ) => void;
  className?: string;
}

export function SortableHeaderCell<K extends string>({
  columnKey,
  label,
  sortState,
  onToggleSort,
  onOpenContextMenu,
  className = '',
}: SortableHeaderCellProps<K>) {
  const activeDirection =
    sortState && sortState.key === columnKey ? sortState.direction : null;

  const ariaSort: 'ascending' | 'descending' | 'none' =
    activeDirection === 'asc'
      ? 'ascending'
      : activeDirection === 'desc'
      ? 'descending'
      : 'none';

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      onOpenContextMenu(
        {
          preventDefault: () => {},
          stopPropagation: () => {},
          clientX: rect.left + Math.min(rect.width / 2, 80),
          clientY: rect.bottom + 4,
        } as React.MouseEvent,
        columnKey,
        label
      );
    }
  };

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      onContextMenu={(e) => onOpenContextMenu(e, columnKey, label)}
      className={`select-none ${className}`}
    >
      <button
        type="button"
        onClick={() => onToggleSort(columnKey)}
        onKeyDown={handleKeyDown}
        title="Click to sort (Up / Down / Default) · Right-click for menu"
        className={`group/sort inline-flex items-center gap-1 rounded-sm py-0.5 text-left transition-colors hover:text-[#1C1917] focus:outline-none ${
          activeDirection ? 'text-[#800020] hover:text-[#800020]' : ''
        }`}
      >
        <span>{label}</span>
        {activeDirection === 'asc' ? (
          <ArrowUp className="h-3 w-3 shrink-0 text-[#800020]" aria-hidden="true" />
        ) : activeDirection === 'desc' ? (
          <ArrowDown className="h-3 w-3 shrink-0 text-[#800020]" aria-hidden="true" />
        ) : (
          <ArrowUpDown
            className="h-3 w-3 shrink-0 text-[#A8A29E] opacity-60 transition-opacity group-hover/sort:opacity-100"
            aria-hidden="true"
          />
        )}
      </button>
    </th>
  );
}

interface TableHeaderContextMenuProps<K extends string, G extends string> {
  menu: HeaderContextMenuState<K> | null;
  sortState: SortState<K> | null;
  sortColumns: SortColumnOption<K>[];
  groupBy: G;
  groupOptions: GroupOption<G>[];
  noneGroupValue: G;
  onSetSort: (next: SortState<K> | null) => void;
  onSetGroupBy: (next: G) => void;
  onExpandAllGroups?: () => void;
  onCollapseAllGroups?: () => void;
  onResetAll: () => void;
  onClose: () => void;
}

export function TableHeaderContextMenu<K extends string, G extends string>({
  menu,
  sortState,
  sortColumns,
  groupBy,
  groupOptions,
  noneGroupValue,
  onSetSort,
  onSetGroupBy,
  onExpandAllGroups,
  onCollapseAllGroups,
  onResetAll,
  onClose,
}: TableHeaderContextMenuProps<K, G>) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: menu?.x ?? 0,
    top: menu?.y ?? 0,
  });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const padding = 10;
    const width = el?.offsetWidth ?? 232;
    const height = el?.offsetHeight ?? 320;
    const maxLeft = Math.max(padding, window.innerWidth - width - padding);
    const maxTop = Math.max(padding, window.innerHeight - height - padding);
    setCoords({
      left: Math.min(Math.max(padding, menu.x), maxLeft),
      top: Math.min(Math.max(padding, menu.y), maxTop),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    const handleCloseOnViewportChange = () => onClose();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleCloseOnViewportChange, true);
    window.addEventListener('resize', handleCloseOnViewportChange);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleCloseOnViewportChange, true);
      window.removeEventListener('resize', handleCloseOnViewportChange);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const isThisColumnAsc =
    sortState?.key === menu.columnKey && sortState.direction === 'asc';
  const isThisColumnDesc =
    sortState?.key === menu.columnKey && sortState.direction === 'desc';
  const isDefaultOrder = !sortState;
  const hasGrouping = groupBy !== noneGroupValue;
  const hasActiveCustomization = Boolean(sortState) || hasGrouping;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Column options for ${menu.columnLabel}`}
      style={{ left: coords.left, top: coords.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 w-60 rounded-sm border border-[#EBE6DF] bg-white py-1.5 text-xs text-[#444444] shadow-xl"
    >
      {/* Current column sort actions */}
      <div className="px-3 pb-1 pt-0.5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
          {menu.columnLabel}
        </p>
      </div>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onSetSort({ key: menu.columnKey, direction: 'asc' });
          onClose();
        }}
        className="flex w-full items-center justify-between px-3 py-1.5 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
      >
        <span className="inline-flex items-center gap-2">
          <ArrowUp className="h-3.5 w-3.5 text-[#6B6560]" />
          <span>Sort Ascending (Up)</span>
        </span>
        {isThisColumnAsc && <Check className="h-3.5 w-3.5 text-[#800020]" />}
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onSetSort({ key: menu.columnKey, direction: 'desc' });
          onClose();
        }}
        className="flex w-full items-center justify-between px-3 py-1.5 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
      >
        <span className="inline-flex items-center gap-2">
          <ArrowDown className="h-3.5 w-3.5 text-[#6B6560]" />
          <span>Sort Descending (Down)</span>
        </span>
        {isThisColumnDesc && <Check className="h-3.5 w-3.5 text-[#800020]" />}
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onSetSort(null);
          onClose();
        }}
        className="flex w-full items-center justify-between px-3 py-1.5 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
      >
        <span className="inline-flex items-center gap-2">
          <ArrowUpDown className="h-3.5 w-3.5 text-[#6B6560]" />
          <span>Default Order</span>
        </span>
        {isDefaultOrder && <Check className="h-3.5 w-3.5 text-[#800020]" />}
      </button>

      {/* Sort By any column */}
      <div className="my-1.5 border-t border-[#EBE6DF]" />
      <div className="px-3 pb-1">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
          Sort By
        </p>
      </div>
      <div className="max-h-40 overflow-y-auto">
        {sortColumns.map((col) => {
          const isColActive = sortState?.key === col.key;
          return (
            <button
              key={col.key}
              type="button"
              role="menuitem"
              onClick={() => {
                onSetSort(
                  isColActive
                    ? {
                        key: col.key,
                        direction: sortState.direction === 'asc' ? 'desc' : 'asc',
                      }
                    : { key: col.key, direction: 'asc' }
                );
                onClose();
              }}
              className={`flex w-full items-center justify-between px-3 py-1 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917] ${
                isColActive ? 'font-medium text-[#800020]' : ''
              }`}
            >
              <span>{col.label}</span>
              {isColActive &&
                (sortState.direction === 'asc' ? (
                  <ArrowUp className="h-3 w-3 text-[#800020]" />
                ) : (
                  <ArrowDown className="h-3 w-3 text-[#800020]" />
                ))}
            </button>
          );
        })}
      </div>

      {/* Group By options */}
      <div className="my-1.5 border-t border-[#EBE6DF]" />
      <div className="px-3 pb-1">
        <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
          <Layers className="h-3 w-3" />
          <span>Group By</span>
        </p>
      </div>
      {groupOptions.map((opt) => {
        const isSelected = groupBy === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="menuitem"
            onClick={() => {
              onSetGroupBy(opt.value);
              onClose();
            }}
            className={`flex w-full items-center justify-between px-3 py-1 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917] ${
              isSelected ? 'font-medium text-[#800020]' : ''
            }`}
          >
            <span>{opt.label}</span>
            {isSelected && <Check className="h-3.5 w-3.5 text-[#800020]" />}
          </button>
        );
      })}

      {/* Expand / Collapse all when grouped */}
      {hasGrouping && onExpandAllGroups && onCollapseAllGroups && (
        <>
          <div className="my-1.5 border-t border-[#EBE6DF]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onExpandAllGroups();
              onClose();
            }}
            className="flex w-full items-center gap-2 px-3 py-1 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
          >
            <ChevronDown className="h-3.5 w-3.5 text-[#6B6560]" />
            <span>Expand all groups</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCollapseAllGroups();
              onClose();
            }}
            className="flex w-full items-center gap-2 px-3 py-1 text-left transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
          >
            <ChevronRight className="h-3.5 w-3.5 text-[#6B6560]" />
            <span>Collapse all groups</span>
          </button>
        </>
      )}

      {/* Reset sort & grouping */}
      {hasActiveCustomization && (
        <>
          <div className="my-1.5 border-t border-[#EBE6DF]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onResetAll();
              onClose();
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#6B6560] transition-colors hover:bg-[#FAF9F7] hover:text-[#800020]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset sort &amp; grouping</span>
          </button>
        </>
      )}
    </div>
  );
}

interface ActiveTableViewBarProps {
  sortLabel?: string | null;
  sortDirection?: SortDirection | null;
  groupLabel?: string | null;
  groupCount?: number;
  allCollapsed?: boolean;
  onClearSort: () => void;
  onClearGroup: () => void;
  onToggleCollapseAll?: () => void;
  onResetAll: () => void;
}

export const ActiveTableViewBar: React.FC<ActiveTableViewBarProps> = ({
  sortLabel,
  sortDirection,
  groupLabel,
  groupCount = 0,
  allCollapsed = false,
  onClearSort,
  onClearGroup,
  onToggleCollapseAll,
  onResetAll,
}) => {
  if (!sortLabel && !groupLabel) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-1.5 text-[11px] text-[#444444]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {sortLabel && sortDirection && (
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[#6B6560]">Sorted by:</span>
            <span className="font-medium text-[#1C1917]">
              {sortLabel} {sortDirection === 'asc' ? '↑' : '↓'}
            </span>
            <button
              type="button"
              onClick={onClearSort}
              aria-label="Clear sorting"
              className="rounded-sm p-0.5 text-[#6B6560] transition-colors hover:bg-white hover:text-[#800020]"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        )}
        {groupLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[#6B6560]">Grouped by:</span>
            <span className="font-medium text-[#1C1917]">
              {groupLabel}
              {groupCount > 0 ? ` (${groupCount})` : ''}
            </span>
            <button
              type="button"
              onClick={onClearGroup}
              aria-label="Clear grouping"
              className="rounded-sm p-0.5 text-[#6B6560] transition-colors hover:bg-white hover:text-[#800020]"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        )}
      </div>

      <div className="flex items-center gap-3">
        {groupLabel && onToggleCollapseAll && groupCount > 1 && (
          <button
            type="button"
            onClick={onToggleCollapseAll}
            className="text-[#6B6560] underline-offset-2 transition-colors hover:text-[#800020] hover:underline"
          >
            {allCollapsed ? 'Expand all' : 'Collapse all'}
          </button>
        )}
        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex items-center gap-1 font-medium text-[#6B6560] transition-colors hover:text-[#800020]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
};

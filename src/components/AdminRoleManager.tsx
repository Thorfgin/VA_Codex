import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  X,
  Search,
  Users,
  ShieldCheck,
  Plus,
  Trash2,
  UserX,
  UserCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Database,
  ClipboardList,
  RefreshCw,
  Lock,
  Globe,
  Pencil,
} from 'lucide-react';
import {
  ALL_PERMISSIONS,
  ALL_PERMISSION_LABELS,
  AdminAuditLog,
  AdminUserSortKey,
  PERMISSION_GROUPS,
  PaginatedAdminUsersResponse,
  Permission,
  RULES_SUBCATEGORY_OPTIONS,
  Role,
  RoleDefinition,
  RulesetItem,
  RulesetVersion,
  SubcategoryAccessRule,
  User,
  UserStatus,
  canManageRoleDefinition,
  canManageTargetUser,
  getManageablePermissions,
  getUserPermissions,
  normalizeAllowedRoles,
} from '../types';
import { CanonSyncPanel } from './CanonSyncPanel';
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
type AdminUserGroupBy = 'none' | 'status' | 'role';

const PAGE_SIZE_OPTIONS: Array<{ value: PageSizeOption; label: string }> = [
  { value: 10, label: '10' },
  { value: 25, label: '25' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 250, label: '250' },
];

const ADMIN_USER_SORT_COLUMNS: SortColumnOption<AdminUserSortKey>[] = [
  { key: 'name', label: 'Name' },
  { key: 'plin', label: 'PLIN' },
  { key: 'status', label: 'Status' },
  { key: 'roles', label: 'Assigned Roles' },
  { key: 'perms', label: 'Access' },
];

const ADMIN_USER_GROUP_OPTIONS: GroupOption<AdminUserGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'status', label: 'Status' },
  { value: 'role', label: 'Primary Role' },
];

const USER_STATUS_ORDER: Record<UserStatus, number> = {
  Active: 1,
  Inactive: 2,
  Denied: 3,
  Pending: 4,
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

interface AdminRoleManagerProps {
  users: User[];
  roleDefinitions: RoleDefinition[];
  items: RulesetItem[];
  versions: RulesetVersion[];
  currentUser: User;
  subcategoryAccessRules?: SubcategoryAccessRule[];
  dbConfigured?: boolean;
  refreshSignal?: number;
  onApproveUser: (userId: string) => void;
  onDenyUser: (userId: string) => void;
  onDeactivateUser: (userId: string, userName?: string) => void;
  onReactivateUser: (userId: string, userName?: string) => void;
  onUpdateUserPlin: (userId: string, plin: string) => Promise<boolean>;
  onDeleteUser: (userId: string, userName?: string) => Promise<boolean>;
  onToggleUserRole: (userId: string, role: Role) => void;
  onToggleRolePermission: (roleName: string, permission: Permission) => void;
  onCreateRole: (
    name: string,
    description: string,
    permissions: Permission[]
  ) => Promise<{
    ok: boolean;
    message?: string;
  }>;
  onUpdateRoleDescription: (roleName: string, description: string) => void;
  onDeleteRole: (roleName: string) => void;
  onSubcategoryAccessChanged?: (rules: SubcategoryAccessRule[]) => void;
  onCanonUpdated: (message: string) => Promise<void>;
}

const STATUS_STYLE: Record<UserStatus, string> = {
  Active: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Pending: 'border-[#D97706]/30 bg-[#D97706]/5 text-[#B45309]',
  Inactive: 'border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]',
  Denied: 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#B91C1C]',
};

const AUDIT_ACTION_LABELS: Record<AdminAuditLog['action'], string> = {
  user_approved: 'Approved User',
  user_denied: 'Denied User',
  user_deactivated: 'Deactivated User',
  user_reactivated: 'Reactivated User',
  user_deleted: 'Deleted User',
  user_plin_updated: 'Updated PLIN',
  user_roles_changed: 'Updated Roles',
  role_created: 'Created Role',
  role_updated: 'Updated Role',
  role_deleted: 'Deleted Role',
  subcategory_access_updated: 'Updated Subcategory Access',
  subcategory_access_removed: 'Removed Subcategory Rule',
};

export const AdminRoleManager: React.FC<AdminRoleManagerProps> = ({
  users,
  roleDefinitions,
  items,
  versions,
  currentUser,
  subcategoryAccessRules = [],
  dbConfigured = false,
  refreshSignal = 0,
  onApproveUser,
  onDenyUser,
  onDeactivateUser,
  onReactivateUser,
  onUpdateUserPlin,
  onDeleteUser,
  onToggleUserRole,
  onToggleRolePermission,
  onCreateRole,
  onUpdateRoleDescription,
  onDeleteRole,
  onSubcategoryAccessChanged,
  onCanonUpdated,
}) => {
  const useServerMode = Boolean(dbConfigured);
  const [adminTab, setAdminTab] = useState<'users' | 'roles' | 'access' | 'audit' | 'canon'>('users');
  const isFullAdmin = currentUser.roles.includes('Admin');
  const [accessModalMode, setAccessModalMode] = useState<'create' | 'edit' | null>(null);
  const [modalSubcategoryKey, setModalSubcategoryKey] = useState('');
  const [modalAllowedRoles, setModalAllowedRoles] = useState<Role[]>(['Admin']);
  const [isSavingAccess, setIsSavingAccess] = useState(false);
  const [accessFeedback, setAccessFeedback] = useState<string | null>(null);

  const availablePublicSubcategories = useMemo(() => {
    const restrictedKeys = new Set(subcategoryAccessRules.map((r) => r.subcategoryKey));
    return RULES_SUBCATEGORY_OPTIONS.filter((opt) => !restrictedKeys.has(opt.key));
  }, [subcategoryAccessRules]);

  const sortedRoleDefinitions = useMemo(() => {
    return [...roleDefinitions].sort((a, b) => {
      if (a.name === 'Admin') return -1;
      if (b.name === 'Admin') return 1;
      return a.name.localeCompare(b.name);
    });
  }, [roleDefinitions]);

  const openCreateAccessModal = () => {
    setAccessFeedback(null);
    setAccessModalMode('create');
    setModalSubcategoryKey(availablePublicSubcategories[0]?.key ?? '');
    setModalAllowedRoles(['Admin']);
  };

  const openEditAccessModal = (rule: SubcategoryAccessRule) => {
    setAccessFeedback(null);
    setAccessModalMode('edit');
    setModalSubcategoryKey(rule.subcategoryKey);
    setModalAllowedRoles(normalizeAllowedRoles(rule.allowedRoles));
  };

  const closeAccessModal = () => {
    if (isSavingAccess) return;
    setAccessModalMode(null);
    setModalSubcategoryKey('');
    setModalAllowedRoles(['Admin']);
  };

  const toggleModalRole = (roleName: Role) => {
    if (roleName === 'Admin') return; // Admin is always included
    setModalAllowedRoles((prev) => {
      const next = prev.includes(roleName)
        ? prev.filter((r) => r !== roleName)
        : [...prev, roleName];
      return normalizeAllowedRoles(next);
    });
  };

  useEffect(() => {
    if (!accessModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingAccess) {
        setAccessModalMode(null);
        setModalSubcategoryKey('');
        setModalAllowedRoles(['Admin']);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accessModalMode, isSavingAccess]);

  const handleSaveAccessRule = async () => {
    if (!modalSubcategoryKey) {
      setAccessFeedback('Please select a subcategory.');
      return;
    }
    setIsSavingAccess(true);
    setAccessFeedback(null);
    try {
      const allowedRoles = normalizeAllowedRoles(modalAllowedRoles);
      const res = await fetch('/api/admin/subcategory-access', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subcategoryKey: modalSubcategoryKey, allowedRoles }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        rules?: SubcategoryAccessRule[];
        error?: string;
      };
      if (!res.ok) {
        setAccessFeedback(body.error || 'Could not save subcategory access rule.');
        return;
      }
      if (Array.isArray(body.rules)) {
        onSubcategoryAccessChanged?.(body.rules);
      }
      setAccessModalMode(null);
      setModalSubcategoryKey('');
      setModalAllowedRoles(['Admin']);
    } finally {
      setIsSavingAccess(false);
    }
  };

  const handleDeleteAccessRule = async (subcategoryKey: string) => {
    setIsSavingAccess(true);
    setAccessFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/subcategory-access/${encodeURIComponent(subcategoryKey)}`,
        { method: 'DELETE' }
      );
      const body = (await res.json().catch(() => ({}))) as {
        rules?: SubcategoryAccessRule[];
        error?: string;
      };
      if (!res.ok) {
        setAccessFeedback(body.error || 'Could not delete rule.');
        return;
      }
      if (Array.isArray(body.rules)) {
        onSubcategoryAccessChanged?.(body.rules);
      }
      if (accessModalMode === 'edit' && modalSubcategoryKey === subcategoryKey) {
        setAccessModalMode(null);
        setModalSubcategoryKey('');
        setModalAllowedRoles(['Admin']);
      }
    } finally {
      setIsSavingAccess(false);
    }
  };
  const manageablePerms = useMemo(
    () => getManageablePermissions(currentUser, roleDefinitions),
    [currentUser, roleDefinitions]
  );

  // User Management filters
  const [nameQuery, setNameQuery] = useState('');
  const [debouncedNameQuery, setDebouncedNameQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | UserStatus>('All');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [confirmDenyId, setConfirmDenyId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [plinDraft, setPlinDraft] = useState('');
  const [isSavingPlin, setIsSavingPlin] = useState(false);

  // User Table sort, grouping, context menu & pagination (persisted in localStorage)
  const {
    sortState,
    setSortState,
    groupBy,
    setGroupBy,
    collapsedGroups,
    setCollapsedGroups,
    pageSize,
    setPageSize,
  } = usePersistedTableView<AdminUserSortKey, AdminUserGroupBy>({
    storageKey: 'codex_table_view_admin_users',
    sortColumns: ADMIN_USER_SORT_COLUMNS,
    groupOptions: ADMIN_USER_GROUP_OPTIONS,
    defaultGroupBy: 'none',
    defaultPageSize: 25,
  });
  const [headerMenu, setHeaderMenu] =
    useState<HeaderContextMenuState<AdminUserSortKey> | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [serverResponse, setServerResponse] =
    useState<PaginatedAdminUsersResponse | null>(null);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Roles & Permissions state
  const [selectedRoleName, setSelectedRoleName] = useState<string>(
    roleDefinitions[0]?.name ?? 'Admin'
  );
  const [roleDescDraft, setRoleDescDraft] = useState('');
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [isSavingNewRole, setIsSavingNewRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<Permission[]>(['view_drafts', 'comment_review']);
  const [createError, setCreateError] = useState<string | null>(null);
  const [confirmDeleteRole, setConfirmDeleteRole] = useState<string | null>(null);

  // Admin Audit Log state
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditReloadNonce, setAuditReloadNonce] = useState(0);

  // Debounce search text
  useEffect(() => {
    if (!nameQuery.trim()) {
      setDebouncedNameQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedNameQuery(nameQuery);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [nameQuery]);

  // Reset to page 1 when filters, sort, or page size change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedNameQuery, roleFilter, statusFilter, sortState, pageSize]);

  // Fetch paginated member slice from /api/admin/users when backed by PostgreSQL
  useEffect(() => {
    if (!useServerMode) return;
    const controller = new AbortController();
    setIsLoadingPage(true);
    setPageError(null);

    const params = new URLSearchParams();
    params.set('page', String(currentPage));
    params.set('limit', String(pageSize));
    if (debouncedNameQuery.trim()) params.set('q', debouncedNameQuery.trim());
    if (roleFilter !== 'All') params.set('role', roleFilter);
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (sortState) {
      params.set('sortKey', sortState.key);
      params.set('sortDir', sortState.direction);
    }

    fetch(`/api/admin/users?${params.toString()}`, {
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as Partial<PaginatedAdminUsersResponse> & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(body.error || 'Failed to load member directory.');
        }
        return body as PaginatedAdminUsersResponse;
      })
      .then((data) => {
        setServerResponse(data);
        setPageError(null);
        if (data.page !== currentPage) {
          setCurrentPage(data.page);
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setPageError(err instanceof Error ? err.message : 'Failed to load member directory.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingPage(false);
        }
      });

    return () => controller.abort();
  }, [
    useServerMode,
    currentPage,
    pageSize,
    debouncedNameQuery,
    roleFilter,
    statusFilter,
    sortState,
    refreshSignal,
  ]);

  // Fetch Admin Audit Log when viewing the Audit Log tab
  useEffect(() => {
    if (!useServerMode || adminTab !== 'audit') return;
    const controller = new AbortController();
    setIsLoadingAudit(true);
    setAuditError(null);

    fetch('/api/admin/audit', {
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          logs?: AdminAuditLog[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(body.error || 'Failed to load admin audit log.');
        }
        return Array.isArray(body.logs) ? body.logs : [];
      })
      .then((logs) => {
        setAuditLogs(logs);
        setAuditError(null);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setAuditError(err instanceof Error ? err.message : 'Failed to load admin audit log.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingAudit(false);
        }
      });

    return () => controller.abort();
  }, [useServerMode, adminTab, refreshSignal, auditReloadNonce]);

  const localPendingUsers = useMemo(
    () => users.filter((u) => u.status === 'Pending'),
    [users]
  );

  const pendingUsers =
    useServerMode && serverResponse ? serverResponse.pendingUsers : localPendingUsers;

  const localRoleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of users) {
      if (u.status === 'Pending') continue;
      for (const r of u.roles) {
        counts[r] = (counts[r] ?? 0) + 1;
      }
    }
    return counts;
  }, [users]);

  const roleCounts =
    useServerMode && serverResponse ? serverResponse.roleCounts : localRoleCounts;

  const filteredUsersLocal = useMemo(() => {
    if (useServerMode) return serverResponse?.users ?? [];
    const q = nameQuery.trim().toLowerCase();
    return users
      .filter((u) => statusFilter === 'Pending' || u.status !== 'Pending')
      .filter((u) => {
        if (roleFilter !== 'All' && !u.roles.includes(roleFilter)) return false;
        if (statusFilter !== 'All' && u.status !== statusFilter) return false;
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.plin?.toLowerCase().includes(q) ?? false)
        );
      });
  }, [useServerMode, serverResponse, users, nameQuery, roleFilter, statusFilter]);

  const sortedUsers = useMemo(() => {
    if (useServerMode) return filteredUsersLocal;
    if (!sortState) {
      return [...filteredUsersLocal].sort((a, b) =>
        a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' })
      );
    }
    const { key, direction } = sortState;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredUsersLocal].sort((a, b) => {
      let cmp = 0;
      if (key === 'name') {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
        if (cmp === 0) cmp = a.email.localeCompare(b.email, 'nl', { sensitivity: 'base' });
      } else if (key === 'plin') {
        const pa = (a.plin ?? '').trim();
        const pb = (b.plin ?? '').trim();
        if (!pa && !pb) {
          cmp = 0;
        } else if (!pa) {
          return 1;
        } else if (!pb) {
          return -1;
        } else {
          cmp = pa.localeCompare(pb, 'nl', { numeric: true, sensitivity: 'base' });
        }
      } else if (key === 'status') {
        cmp = (USER_STATUS_ORDER[a.status] ?? 99) - (USER_STATUS_ORDER[b.status] ?? 99);
      } else if (key === 'roles') {
        cmp = a.roles.join(', ').localeCompare(b.roles.join(', '), 'nl', {
          sensitivity: 'base',
        });
      } else if (key === 'perms') {
        const ca = getUserPermissions(a.roles, roleDefinitions).length;
        const cb = getUserPermissions(b.roles, roleDefinitions).length;
        cmp = ca - cb;
      }
      if (cmp === 0) {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      return cmp * dir;
    });
  }, [useServerMode, filteredUsersLocal, sortState, roleDefinitions]);

  const totalUsersCount = useServerMode
    ? serverResponse?.total ?? 0
    : sortedUsers.length;
  const totalPages = useServerMode
    ? serverResponse?.totalPages ?? 1
    : Math.max(1, Math.ceil(totalUsersCount / pageSize));
  const safePage = useServerMode
    ? serverResponse?.page ?? currentPage
    : Math.min(Math.max(1, currentPage), totalPages);
  const pageStartIndex = totalUsersCount === 0 ? 0 : (safePage - 1) * pageSize;

  const paginatedUsers = useMemo(() => {
    if (useServerMode) return sortedUsers;
    return sortedUsers.slice(pageStartIndex, Math.min(pageStartIndex + pageSize, totalUsersCount));
  }, [useServerMode, sortedUsers, pageStartIndex, pageSize, totalUsersCount]);

  const pageEndIndex = useServerMode
    ? Math.min(pageStartIndex + paginatedUsers.length, totalUsersCount)
    : Math.min(pageStartIndex + pageSize, totalUsersCount);

  const groupedUsers = useMemo(() => {
    if (groupBy === 'none') return null;
    const buckets = new Map<
      string,
      { label: string; order: number; rows: User[] }
    >();
    const pushRow = (key: string, label: string, order: number, user: User) => {
      const existing = buckets.get(key);
      if (existing) existing.rows.push(user);
      else buckets.set(key, { label, order, rows: [user] });
    };
    for (const u of paginatedUsers) {
      if (groupBy === 'status') {
        pushRow(u.status, u.status, USER_STATUS_ORDER[u.status] ?? 99, u);
      } else if (groupBy === 'role') {
        const primary = u.roles[0] ?? 'Player';
        pushRow(primary, primary, 1, u);
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { numeric: true, sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [paginatedUsers, groupBy]);

  const activeSortLabel = sortState
    ? ADMIN_USER_SORT_COLUMNS.find((c) => c.key === sortState.key)?.label ?? null
    : null;
  const activeGroupLabel =
    groupBy !== 'none'
      ? ADMIN_USER_GROUP_OPTIONS.find((g) => g.value === groupBy)?.label ?? null
      : null;
  const allGroupsCollapsed =
    Boolean(groupedUsers?.length) &&
    groupedUsers!.every((g) => collapsedGroups.has(g.key));

  const openHeaderMenu = (
    e: React.MouseEvent,
    columnKey: AdminUserSortKey,
    columnLabel: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
  };

  const handleSetGroupBy = (next: AdminUserGroupBy) => {
    setGroupBy(next);
    setCollapsedGroups(new Set());
  };

  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const pageNumbers = useMemo(
    () => buildPageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  const selectedRole =
    roleDefinitions.find((r) => r.name === selectedRoleName) ?? roleDefinitions[0];

  useEffect(() => {
    setRoleDescDraft(selectedRole?.description ?? '');
  }, [selectedRole?.name, selectedRole?.description]);

  const handleToggleNewRolePerm = (perm: Permission) => {
    if (!manageablePerms.has(perm)) return;
    setNewRolePerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleCreateRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmed = newRoleName.trim();
    if (trimmed.length < 2) {
      setCreateError('Role name must be at least 2 characters.');
      return;
    }
    const allowedSelectedPerms = newRolePerms.filter((p) => manageablePerms.has(p));
    setIsSavingNewRole(true);
    try {
      const result = await onCreateRole(
        trimmed,
        newRoleDescription.trim(),
        allowedSelectedPerms
      );
      if (!result.ok) {
        setCreateError(result.message ?? 'Could not create role.');
        return;
      }
      setSelectedRoleName(trimmed);
      setIsCreatingRole(false);
      setNewRoleName('');
      setNewRoleDescription('');
      setNewRolePerms(
        (['view_drafts', 'comment_review'] as Permission[]).filter((p) =>
          manageablePerms.has(p)
        )
      );
    } finally {
      setIsSavingNewRole(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="space-y-1">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#800020]">
          Administration
        </p>
        <h1 className="font-serif text-4xl font-bold text-[#1C1917]">Admin Panel</h1>
        <p className="text-sm text-[#6B6560]">
          Manage member accounts, filter by role, deactivate access, and customize role permissions.
        </p>
      </div>

      {/* Admin Sub-Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[#EBE6DF]">
        <button
          type="button"
          onClick={() => setAdminTab('users')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            adminTab === 'users'
              ? 'border-[#800020] text-[#800020]'
              : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>User Management</span>
          {pendingUsers.length > 0 && (
            <span className="rounded-sm border border-[#D97706]/30 bg-[#D97706]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B45309] tabular-nums">
              {pendingUsers.length} pending
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setAdminTab('roles')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            adminTab === 'roles'
              ? 'border-[#800020] text-[#800020]'
              : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Roles &amp; Permissions</span>
          <span className="font-mono text-[11px] text-[#6B6560] tabular-nums">
            {roleDefinitions.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab('audit')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            adminTab === 'audit'
              ? 'border-[#800020] text-[#800020]'
              : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          <span>Audit Log</span>
        </button>

        {isFullAdmin && (
          <button
            type="button"
            onClick={() => setAdminTab('access')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              adminTab === 'access'
                ? 'border-[#800020] text-[#800020]'
                : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
            }`}
          >
            <Lock className="h-4 w-4" />
            <span>Page Access</span>
            {subcategoryAccessRules.length > 0 && (
              <span className="ml-0.5 rounded-sm bg-[#800020]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#800020] tabular-nums">
                {subcategoryAccessRules.length}
              </span>
            )}
          </button>
        )}

        {isFullAdmin && (
          <button
            type="button"
            onClick={() => setAdminTab('canon')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              adminTab === 'canon'
                ? 'border-[#800020] text-[#800020]'
                : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
            }`}
          >
            <Database className="h-4 w-4" />
            <span>Canon Sync &amp; Snapshots</span>
          </button>
        )}
      </div>

      {/* TAB 1: USER MANAGEMENT */}
      {adminTab === 'users' && (
        <div className="space-y-8">
          {/* Pending Registrations */}
          {pendingUsers.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Pending Access Requests ({pendingUsers.length})
              </h2>
              <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#D97706]/30 bg-[#FAF9F7]">
                {pendingUsers.map((user) => (
                  <div
                    key={user.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div>
                      <p className="font-semibold text-[#1C1917]">{user.name}</p>
                      <p className="text-xs text-[#6B6560]">
                        {user.email}
                        {user.plin ? ` · PLIN ${user.plin}` : ''} · Requested {user.createdAt}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDenyId(null);
                          onApproveUser(user.id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-sm bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#15803D]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      {confirmDenyId === user.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDenyUser(user.id);
                              setConfirmDenyId(null);
                            }}
                            className="rounded-sm bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C]"
                          >
                            Confirm Deny
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDenyId(null)}
                            aria-label="Cancel denial"
                            className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#6B6560] hover:text-[#1C1917]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDenyId(user.id)}
                          className="inline-flex items-center gap-1.5 rounded-sm border border-[#DC2626]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#DC2626]/5"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Deny</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Search & Filter Bar */}
          <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A29E]" />
              <input
                type="text"
                value={nameQuery}
                onChange={(e) => setNameQuery(e.target.value)}
                placeholder="Filter by name, email, or PLIN..."
                aria-label="Filter users by name"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white py-2 pl-9 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter users by role"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
              >
                <option value="All">All roles</option>
                {roleDefinitions.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'All' | UserStatus)}
                aria-label="Filter users by status"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
              >
                <option value="All">All statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Denied">Denied</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>

          {/* Count, Max rows & Reset */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B6560]">
            <span className="font-mono tabular-nums">
              {totalUsersCount} {totalUsersCount === 1 ? 'user' : 'users'}
              {isLoadingPage ? ' · Loading…' : ''}
            </span>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5">
                <span>Max rows:</span>
                <select
                  value={String(pageSize)}
                  onChange={(e) => setPageSize(Number(e.target.value) as PageSizeOption)}
                  aria-label="Maximum number of users shown per page"
                  className="rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  {PAGE_SIZE_OPTIONS.map((opt) => (
                    <option key={String(opt.value)} value={String(opt.value)}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {(nameQuery || roleFilter !== 'All' || statusFilter !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setNameQuery('');
                    setRoleFilter('All');
                    setStatusFilter('All');
                  }}
                  className="font-medium text-[#800020] hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          <ActiveTableViewBar
            sortLabel={activeSortLabel}
            sortDirection={sortState?.direction ?? null}
            groupLabel={activeGroupLabel}
            groupCount={groupedUsers?.length ?? 0}
            allCollapsed={allGroupsCollapsed}
            onClearSort={() => setSortState(null)}
            onClearGroup={() => handleSetGroupBy('none')}
            onToggleCollapseAll={() => {
              if (!groupedUsers) return;
              setCollapsedGroups(
                allGroupsCollapsed
                  ? new Set()
                  : new Set(groupedUsers.map((g) => g.key))
              );
            }}
            onResetAll={() => {
              setSortState(null);
              handleSetGroupBy('none');
            }}
          />

          {pageError && (
            <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-2.5 text-xs text-[#991B1B]">
              {pageError}
            </div>
          )}

          {/* Users Grid / Table */}
          {totalUsersCount === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center text-sm text-[#6B6560]">
              {isLoadingPage ? 'Loading users…' : 'No users match the selected filters.'}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <SortableHeaderCell
                        columnKey="name"
                        label="Name"
                        sortState={sortState}
                        onToggleSort={(k) =>
                          setSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openHeaderMenu}
                        className="px-4 py-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="plin"
                        label="PLIN"
                        sortState={sortState}
                        onToggleSort={(k) =>
                          setSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openHeaderMenu}
                        className="px-4 py-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="status"
                        label="Status"
                        sortState={sortState}
                        onToggleSort={(k) =>
                          setSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openHeaderMenu}
                        className="px-4 py-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="roles"
                        label="Assigned Roles"
                        sortState={sortState}
                        onToggleSort={(k) =>
                          setSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openHeaderMenu}
                        className="px-4 py-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="perms"
                        label="Access"
                        sortState={sortState}
                        onToggleSort={(k) =>
                          setSortState((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openHeaderMenu}
                        className="px-4 py-3 font-semibold"
                      />
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {(() => {
                      const renderUserRow = (user: User) => {
                        const isSelf = user.id === currentUser.id;
                        const canManageUser = canManageTargetUser(
                          currentUser,
                          user,
                          roleDefinitions
                        );
                        const effectivePerms = getUserPermissions(user.roles, roleDefinitions);
                        const isExpanded = expandedUserId === user.id;
                        const plinDirty = plinDraft.trim() !== (user.plin ?? '');
                        return (
                          <React.Fragment key={user.id}>
                            <tr className="transition-colors hover:bg-[#FAF9F7]/60">
                              <td className="px-4 py-3.5 align-top">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-[#1C1917]">{user.name}</span>
                                  {isSelf && (
                                    <span className="rounded-sm border border-[#800020]/25 bg-[#800020]/5 px-1.5 py-0.5 font-mono text-[10px] text-[#800020]">
                                      You
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#6B6560]">{user.email}</p>
                                <p className="mt-0.5 font-mono text-[10px] text-[#A8A29E] tabular-nums">
                                  Joined {user.createdAt}
                                  {user.lastActive ? ` · Active ${user.lastActive}` : ''}
                                </p>
                              </td>

                              <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-xs text-[#444444] tabular-nums">
                                {user.plin || '—'}
                              </td>

                              <td className="whitespace-nowrap px-4 py-3.5 align-top">
                                <span
                                  className={`inline-block rounded-sm border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[user.status]}`}
                                >
                                  {user.status}
                                </span>
                              </td>

                              <td className="px-4 py-3.5 align-top">
                                <div className="flex flex-wrap gap-1.5">
                                  {user.roles.map((role) => (
                                    <span
                                      key={role}
                                      className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[11px] text-[#1C1917]"
                                    >
                                      {role}
                                    </span>
                                  ))}
                                </div>
                              </td>

                              <td className="whitespace-nowrap px-4 py-3.5 align-top">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isExpanded) {
                                      setExpandedUserId(null);
                                      setConfirmDeleteUserId(null);
                                    } else {
                                      setExpandedUserId(user.id);
                                      setPlinDraft(user.plin ?? '');
                                      setConfirmDeleteUserId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs font-medium text-[#444444] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                                >
                                  <span className="font-mono tabular-nums">
                                    {effectivePerms.length} perms
                                  </span>
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 transition-transform ${
                                      isExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                              </td>

                              <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                                <div className="inline-flex items-center gap-1.5">
                                  {!canManageUser ? (
                                    <span className="text-[11px] text-[#A8A29E]">Protected</span>
                                  ) : user.status === 'Pending' ? (
                                    <button
                                      type="button"
                                      onClick={() => onApproveUser(user.id)}
                                      className="inline-flex items-center gap-1 rounded-sm bg-[#16A34A] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#15803D]"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>Approve</span>
                                    </button>
                                  ) : user.status === 'Active' ? (
                                    isSelf ? (
                                      <span className="text-[11px] text-[#A8A29E]">Current user</span>
                                    ) : confirmDeactivateId === user.id ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onDeactivateUser(user.id, user.name);
                                            setConfirmDeactivateId(null);
                                          }}
                                          className="rounded-sm bg-[#DC2626] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeactivateId(null)}
                                          aria-label="Cancel deactivation"
                                          className="rounded-sm border border-[#EBE6DF] bg-white p-1 text-[#6B6560] hover:text-[#1C1917]"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeactivateId(user.id)}
                                        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] transition-colors hover:border-[#DC2626]/40 hover:bg-[#DC2626]/5"
                                      >
                                        <UserX className="h-3.5 w-3.5" />
                                        <span>Deactivate</span>
                                      </button>
                                    )
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => onReactivateUser(user.id, user.name)}
                                      className="inline-flex items-center gap-1 rounded-sm border border-[#16A34A]/30 bg-[#16A34A]/5 px-2.5 py-1 text-xs font-medium text-[#15803D] transition-colors hover:bg-[#16A34A]/10"
                                    >
                                      <UserCheck className="h-3.5 w-3.5" />
                                      <span>Reactivate</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-[#FAF9F7]">
                                <td colSpan={6} className="space-y-4 px-5 py-4">
                                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                                    <div className="lg:col-span-8">
                                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                        Edit Assigned Roles
                                      </p>
                                      <div className="flex flex-wrap gap-2">
                                        {roleDefinitions.map((roleDef) => {
                                          const checked = user.roles.includes(roleDef.name);
                                          const guardSelfAdmin =
                                            isSelf && roleDef.name === 'Admin' && checked;
                                          const canAssignRole = canManageRoleDefinition(
                                            currentUser,
                                            roleDef.name,
                                            roleDefinitions
                                          );
                                          const disabled =
                                            !canManageUser || !canAssignRole || guardSelfAdmin;
                                          return (
                                            <label
                                              key={roleDef.name}
                                              title={
                                                disabled
                                                  ? 'Locked: exceeds your assignable role level or self-Admin guard.'
                                                  : undefined
                                              }
                                              className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs transition-colors ${
                                                checked
                                                  ? 'border-[#800020]/50 bg-white font-medium text-[#800020]'
                                                  : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020]/30'
                                              } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                                            >
                                              <input
                                                type="checkbox"
                                                checked={checked}
                                                disabled={disabled}
                                                onChange={() => onToggleUserRole(user.id, roleDef.name)}
                                                className="h-3.5 w-3.5 accent-[#800020]"
                                              />
                                              <span>{roleDef.name}</span>
                                            </label>
                                          );
                                        })}
                                      </div>
                                    </div>

                                    <div className="lg:col-span-4">
                                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                        Player Identifier (PLIN)
                                      </p>
                                      <form
                                        onSubmit={async (e) => {
                                          e.preventDefault();
                                          if (!canManageUser || isSavingPlin) return;
                                          setIsSavingPlin(true);
                                          try {
                                            await onUpdateUserPlin(user.id, plinDraft);
                                          } finally {
                                            setIsSavingPlin(false);
                                          }
                                        }}
                                        className="flex items-center gap-2"
                                      >
                                        <input
                                          type="text"
                                          value={plinDraft}
                                          maxLength={32}
                                          disabled={!canManageUser || isSavingPlin}
                                          onChange={(e) => setPlinDraft(e.target.value)}
                                          placeholder="e.g. VA-0104"
                                          aria-label={`PLIN for ${user.name}`}
                                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 font-mono text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none disabled:bg-[#FAF9F7] disabled:text-[#A8A29E]"
                                        />
                                        <button
                                          type="submit"
                                          disabled={!canManageUser || !plinDirty || isSavingPlin}
                                          className="shrink-0 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016] disabled:cursor-not-allowed disabled:opacity-45"
                                        >
                                          {isSavingPlin ? 'Saving…' : 'Save'}
                                        </button>
                                      </form>
                                    </div>
                                  </div>

                                  <div className="border-t border-[#EBE6DF] pt-3">
                                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                      Effective Cumulative Permissions ({effectivePerms.length})
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {effectivePerms.map((perm) => (
                                        <span
                                          key={perm}
                                          className="rounded-sm border border-[#EBE6DF] bg-white px-2 py-0.5 text-[10px] text-[#444444]"
                                        >
                                          {ALL_PERMISSION_LABELS[perm]}
                                        </span>
                                      ))}
                                    </div>
                                  </div>

                                  {canManageUser && !isSelf && user.status !== 'Active' && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EBE6DF] pt-3">
                                      <p className="text-xs text-[#6B6560]">
                                        Account is currently <span className="font-semibold">{user.status}</span> and can be permanently removed.
                                      </p>
                                      {confirmDeleteUserId === user.id ? (
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              const ok = await onDeleteUser(user.id, user.name);
                                              if (ok) {
                                                setConfirmDeleteUserId(null);
                                                setExpandedUserId(null);
                                              }
                                            }}
                                            className="rounded-sm bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                                          >
                                            Confirm Permanent Delete
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteUserId(null)}
                                            className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#6B6560] hover:text-[#1C1917]"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteUserId(user.id)}
                                          className="inline-flex items-center gap-1.5 rounded-sm border border-[#DC2626]/40 bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#DC2626]/5"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          <span>Delete Account</span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      };

                      return groupedUsers
                        ? groupedUsers.map((group) => {
                            const isCollapsed = collapsedGroups.has(group.key);
                            return (
                              <React.Fragment key={group.key}>
                                <tr className="bg-[#FAF9F7]">
                                  <td colSpan={6} className="p-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleGroupCollapse(group.key)}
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
                                        {group.rows.length === 1 ? 'user' : 'users'}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                                {!isCollapsed && group.rows.map(renderUserRow)}
                              </React.Fragment>
                            );
                          })
                        : paginatedUsers.map(renderUserRow);
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Users Pagination Footer */}
              <div className="flex flex-col items-center justify-between gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-2.5 text-xs text-[#6B6560] sm:flex-row">
                <span className="font-mono tabular-nums">
                  Showing{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {pageStartIndex + 1}–{pageEndIndex}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {totalUsersCount}
                  </strong>{' '}
                  {totalUsersCount === 1 ? 'user' : 'users'}
                </span>

                {totalPages > 1 && (
                  <nav
                    aria-label="Users pagination"
                    className="flex flex-wrap items-center gap-1 font-mono"
                  >
                    <button
                      type="button"
                      onClick={() => setCurrentPage(1)}
                      disabled={safePage <= 1}
                      aria-label="First page"
                      title="First page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={safePage <= 1}
                      aria-label="Previous page"
                      title="Previous page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>

                    {pageNumbers.map((token, idx) =>
                      token === 'ellipsis' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-1.5 text-[#A8A29E]"
                          aria-hidden="true"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={token}
                          type="button"
                          onClick={() => setCurrentPage(token)}
                          aria-current={token === safePage ? 'page' : undefined}
                          className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-sm border px-2 text-xs tabular-nums transition-colors ${
                            token === safePage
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
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safePage >= totalPages}
                      aria-label="Next page"
                      title="Next page"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[#EBE6DF] bg-white text-[#444444] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#EBE6DF] disabled:hover:text-[#444444]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={safePage >= totalPages}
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
                    value={String(pageSize)}
                    onChange={(e) => setPageSize(Number(e.target.value) as PageSizeOption)}
                    aria-label="Users per page"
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

          <TableHeaderContextMenu
            menu={headerMenu}
            sortState={sortState}
            sortColumns={ADMIN_USER_SORT_COLUMNS}
            groupBy={groupBy}
            groupOptions={ADMIN_USER_GROUP_OPTIONS}
            noneGroupValue="none"
            onSetSort={setSortState}
            onSetGroupBy={handleSetGroupBy}
            onExpandAllGroups={() => setCollapsedGroups(new Set())}
            onCollapseAllGroups={() => {
              if (!groupedUsers) return;
              setCollapsedGroups(new Set(groupedUsers.map((g) => g.key)));
            }}
            onResetAll={() => {
              setSortState(null);
              handleSetGroupBy('none');
            }}
            onClose={() => setHeaderMenu(null)}
          />
        </div>
      )}

      {/* TAB 2: ROLES & PERMISSIONS */}
      {adminTab === 'roles' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left role selector list */}
          <aside className="space-y-3 lg:col-span-4">
            <button
              type="button"
              onClick={() => {
                setIsCreatingRole(true);
                setCreateError(null);
                setNewRolePerms((prev) => prev.filter((p) => manageablePerms.has(p)));
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#800020] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create New Role</span>
            </button>

            <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-white">
              {roleDefinitions.map((roleDef) => {
                const isSelected = !isCreatingRole && selectedRole?.name === roleDef.name;
                const assignedCount = roleCounts[roleDef.name] ?? 0;
                return (
                  <button
                    key={roleDef.name}
                    type="button"
                    onClick={() => {
                      setSelectedRoleName(roleDef.name);
                      setIsCreatingRole(false);
                      setConfirmDeleteRole(null);
                    }}
                    className={`block w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected ? 'bg-[#FAF9F7]' : 'hover:bg-[#FAF9F7]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-serif text-xl font-semibold ${
                          isSelected ? 'text-[#800020]' : 'text-[#1C1917]'
                        }`}
                      >
                        {roleDef.name}
                      </span>
                      <span className="rounded-sm border border-[#EBE6DF] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#6B6560]">
                        {roleDef.isSystem ? 'Built-in' : 'Custom'}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[#6B6560] tabular-nums">
                      {roleDef.permissions.length} permissions · {assignedCount}{' '}
                      {assignedCount === 1 ? 'user' : 'users'}
                    </p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right role editor / composer */}
          <section className="lg:col-span-8">
            {isCreatingRole ? (
              <form
                onSubmit={handleCreateRoleSubmit}
                className="space-y-5 rounded-sm border border-[#EBE6DF] bg-white p-6"
              >
                <div className="flex items-start justify-between border-b border-[#EBE6DF] pb-4">
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                      Create Custom Role
                    </h2>
                    <p className="text-xs text-[#6B6560]">
                      Define a role name, summary, and the exact permissions it grants.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCreatingRole(false)}
                    aria-label="Cancel creating role"
                    className="rounded-sm p-1 text-[#6B6560] hover:bg-[#FAF9F7]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {createError && (
                  <p className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs text-[#B91C1C]">
                    {createError}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="new-role-name"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Role Name
                    </label>
                    <input
                      id="new-role-name"
                      type="text"
                      required
                      maxLength={60}
                      value={newRoleName}
                      onChange={(e) => setNewRoleName(e.target.value)}
                      placeholder="e.g. Lorekeeper"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-role-desc"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Description
                    </label>
                    <input
                      id="new-role-desc"
                      type="text"
                      maxLength={300}
                      value={newRoleDescription}
                      onChange={(e) => setNewRoleDescription(e.target.value)}
                      placeholder="What does this role do?"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-4 border-t border-[#EBE6DF] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#6B6560]">
                    Permissions ({newRolePerms.length} selected)
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {PERMISSION_GROUPS.map((group) => (
                      <div
                        key={group.label}
                        className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5"
                      >
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                          {group.label}
                        </p>
                        {group.permissions.map((perm) => {
                          const permAllowed = manageablePerms.has(perm);
                          return (
                            <label
                              key={perm}
                              className={`flex items-center gap-2 text-xs ${
                                permAllowed
                                  ? 'cursor-pointer text-[#444444]'
                                  : 'cursor-not-allowed text-[#A8A29E]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={newRolePerms.includes(perm)}
                                disabled={!permAllowed}
                                onChange={() => handleToggleNewRolePerm(perm)}
                                className="h-3.5 w-3.5 accent-[#800020]"
                              />
                              <span>{ALL_PERMISSION_LABELS[perm]}</span>
                            </label>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-[#EBE6DF] pt-4">
                  <button
                    type="button"
                    onClick={() => setIsCreatingRole(false)}
                    disabled={isSavingNewRole}
                    className="rounded-sm border border-[#EBE6DF] px-4 py-2 text-xs font-medium text-[#444444] hover:bg-[#FAF9F7]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingNewRole}
                    className="rounded-sm bg-[#800020] px-4 py-2 text-xs font-semibold text-white hover:bg-[#650016] disabled:opacity-50"
                  >
                    {isSavingNewRole ? 'Creating…' : 'Save Role'}
                  </button>
                </div>
              </form>
            ) : selectedRole ? (
              (() => {
                const canManageSelectedRole = canManageRoleDefinition(
                  currentUser,
                  selectedRole.name,
                  roleDefinitions
                );
                const roleDescDirty =
                  roleDescDraft.trim() !== selectedRole.description.trim();
                return (
                  <div className="space-y-6 rounded-sm border border-[#EBE6DF] bg-white p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EBE6DF] pb-4">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2.5">
                          <h2 className="font-serif text-3xl font-bold text-[#1C1917]">
                            {selectedRole.name}
                          </h2>
                          <span className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[10px] text-[#6B6560]">
                            {selectedRole.isSystem ? 'Built-in role' : 'Custom role'}
                          </span>
                          {!canManageSelectedRole && (
                            <span className="rounded-sm border border-[#D97706]/30 bg-[#D97706]/5 px-2 py-0.5 font-mono text-[10px] text-[#B45309]">
                              Read-only
                            </span>
                          )}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!canManageSelectedRole || !roleDescDirty) return;
                            onUpdateRoleDescription(selectedRole.name, roleDescDraft.trim());
                          }}
                          className="flex max-w-xl items-center gap-2"
                        >
                          <input
                            type="text"
                            maxLength={300}
                            value={roleDescDraft}
                            disabled={!canManageSelectedRole}
                            onChange={(e) => setRoleDescDraft(e.target.value)}
                            aria-label="Role description"
                            placeholder="Add a role description..."
                            className="w-full rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2.5 py-1.5 text-sm text-[#444444] transition-colors focus:border-[#800020] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                          />
                          {canManageSelectedRole && roleDescDirty && (
                            <button
                              type="submit"
                              className="shrink-0 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
                            >
                              Save
                            </button>
                          )}
                        </form>
                      </div>

                      {!selectedRole.isSystem &&
                        canManageSelectedRole &&
                        (confirmDeleteRole === selectedRole.name ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteRole(selectedRole.name);
                                setConfirmDeleteRole(null);
                                setSelectedRoleName(roleDefinitions[0]?.name ?? 'Admin');
                              }}
                              className="rounded-sm bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              Delete Role
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRole(null)}
                              className="rounded-sm border border-[#EBE6DF] px-2.5 py-1.5 text-xs text-[#6B6560]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRole(selectedRole.name)}
                            className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] transition-colors hover:border-[#DC2626]/40 hover:bg-[#DC2626]/5"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        ))}
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-baseline justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#6B6560]">
                          Permissions Matrix
                        </p>
                        <span className="font-mono text-xs text-[#800020] tabular-nums">
                          {selectedRole.permissions.length} enabled
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {PERMISSION_GROUPS.map((group) => (
                          <div
                            key={group.label}
                            className="space-y-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4"
                          >
                            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                              {group.label}
                            </p>
                            {group.permissions.map((perm) => {
                              const enabled = selectedRole.permissions.includes(perm);
                              const lockAdminManage =
                                selectedRole.name === 'Admin' &&
                                perm === 'manage_users' &&
                                enabled;
                              const lockHigherPerm =
                                !canManageSelectedRole || !manageablePerms.has(perm);
                              const isDisabled = lockAdminManage || lockHigherPerm;
                              return (
                                <label
                                  key={perm}
                                  className={`flex items-start gap-2.5 text-xs ${
                                    isDisabled
                                      ? 'cursor-not-allowed text-[#6B6560] opacity-75'
                                      : 'cursor-pointer text-[#1C1917]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={enabled}
                                    disabled={isDisabled}
                                    onChange={() =>
                                      onToggleRolePermission(selectedRole.name, perm)
                                    }
                                    className="mt-0.5 h-3.5 w-3.5 accent-[#800020]"
                                  />
                                  <span>
                                    {ALL_PERMISSION_LABELS[perm]}
                                    {lockAdminManage && (
                                      <span className="ml-1 font-mono text-[10px] text-[#6B6560]">
                                        (locked)
                                      </span>
                                    )}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : null}
          </section>
        </div>
      )}

      {/* TAB 3: ADMIN & RBAC AUDIT LOG */}
      {adminTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Account &amp; Role Audit Log
              </h2>
              <p className="text-xs text-[#6B6560]">
                Recent approvals, status changes, PLIN edits, account deletions, and role updates.
              </p>
            </div>
            {useServerMode && (
              <button
                type="button"
                onClick={() => setAuditReloadNonce((n) => n + 1)}
                disabled={isLoadingAudit}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#444444] transition-colors hover:border-[#800020]/40 hover:text-[#800020] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {!useServerMode ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-sm text-[#6B6560]">
              Admin audit entries are recorded once connected to PostgreSQL.
            </div>
          ) : auditError ? (
            <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-3 text-xs text-[#991B1B]">
              {auditError}
            </div>
          ) : isLoadingAudit && auditLogs.length === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-sm text-[#6B6560]">
              Loading audit entries…
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-sm text-[#6B6560]">
              No account or role administration events recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                    <th className="px-4 py-3 font-semibold">Actor</th>
                    <th className="px-4 py-3 font-semibold">Action</th>
                    <th className="px-4 py-3 font-semibold">Target</th>
                    <th className="px-4 py-3 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {auditLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#FAF9F7]/60">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-[#6B6560] tabular-nums">
                        {entry.createdAt}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-[#1C1917]">
                        {entry.actorName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#800020]">
                          {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-[#1C1917]">
                        {entry.targetLabel}
                      </td>
                      <td className="px-4 py-3 text-[#444444]">{entry.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: SUBCATEGORY ROLE BASED ACCESS (Admin Only) */}
      {adminTab === 'access' && isFullAdmin && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EBE6DF] pb-4">
            <div className="space-y-1">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Subcategory Role Based Access
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-[#6B6560]">
                All subcategories are public by default. Add a rule to restrict a subcategory to
                specific roles—Administrators are always included automatically, and restricted tabs
                are hidden from everyone else.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] text-[#6B6560] tabular-nums">
                {subcategoryAccessRules.length}{' '}
                {subcategoryAccessRules.length === 1 ? 'rule' : 'rules'}
              </span>
              <button
                type="button"
                disabled={
                  !useServerMode || availablePublicSubcategories.length === 0 || isSavingAccess
                }
                onClick={openCreateAccessModal}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#66001A] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Rule</span>
              </button>
            </div>
          </div>

          {accessFeedback && !accessModalMode && (
            <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-2.5 text-xs text-[#B91C1C]">
              {accessFeedback}
            </div>
          )}

          {!useServerMode && (
            <p className="text-[11px] italic text-[#6B6560]">
              Database connection required to persist Subcategory Role Based Access rules.
            </p>
          )}

          {subcategoryAccessRules.length === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-12 text-center">
              <Globe className="mx-auto h-6 w-6 text-[#800020]/70" />
              <h3 className="mt-2 font-serif text-lg font-semibold text-[#1C1917]">
                All subcategories are public
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#6B6560]">
                Click Add Rule to restrict a subcategory to specific roles.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    <th className="px-4 py-3">Subcategory</th>
                    <th className="px-4 py-3">Allowed Roles</th>
                    <th className="px-4 py-3">Updated By</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {subcategoryAccessRules.map((rule) => {
                    const meta = RULES_SUBCATEGORY_OPTIONS.find(
                      (o) => o.key === rule.subcategoryKey
                    );
                    const normalizedRoles = normalizeAllowedRoles(rule.allowedRoles);
                    return (
                      <tr key={rule.subcategoryKey} className="align-middle hover:bg-[#FAF9F7]/60">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#1C1917]">
                            {meta ? `${meta.group} — ${meta.label}` : rule.subcategoryKey}
                          </div>
                          <div className="font-mono text-[10px] text-[#8C847B]">
                            {rule.subcategoryKey}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {normalizedRoles.map((role) => (
                              <span
                                key={role}
                                className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium ${
                                  role === 'Admin'
                                    ? 'border-[#800020]/30 bg-[#800020]/5 text-[#800020]'
                                    : 'border-[#EBE6DF] bg-[#FAF9F7] text-[#1C1917]'
                                }`}
                              >
                                {role}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#6B6560]">{rule.updatedByName}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isSavingAccess || !useServerMode}
                              onClick={() => openEditAccessModal(rule)}
                              className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/50 hover:text-[#800020] disabled:opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSavingAccess || !useServerMode}
                              onClick={() => void handleDeleteAccessRule(rule.subcategoryKey)}
                              className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/50 hover:text-[#B91C1C] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Add / Edit Subcategory Role Based Access Modal */}
          {accessModalMode && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
              onClick={closeAccessModal}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="subcategory-rbac-modal-title"
                className="w-full max-w-lg rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between border-b border-[#EBE6DF] bg-[#FAF9F7] px-5 py-4">
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#800020]">
                      Subcategory Role Based Access
                    </p>
                    <h3
                      id="subcategory-rbac-modal-title"
                      className="mt-0.5 font-serif text-xl font-semibold text-[#1C1917]"
                    >
                      {accessModalMode === 'create' ? 'Add Access Rule' : 'Edit Access Rule'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingAccess}
                    onClick={closeAccessModal}
                    aria-label="Close modal"
                    className="rounded-sm p-1 text-[#6B6560] transition-colors hover:bg-[#EBE6DF]/50 hover:text-[#1C1917] disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-5 p-5">
                  {accessFeedback && (
                    <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-3.5 py-2 text-xs text-[#B91C1C]">
                      {accessFeedback}
                    </div>
                  )}

                  {/* Subcategory Selection */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rbac-subcategory-select"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]"
                    >
                      Subcategory
                    </label>
                    {accessModalMode === 'create' ? (
                      <select
                        id="rbac-subcategory-select"
                        value={modalSubcategoryKey}
                        disabled={isSavingAccess}
                        onChange={(e) => setModalSubcategoryKey(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none disabled:opacity-60"
                      >
                        <option value="">Select a public subcategory...</option>
                        {availablePublicSubcategories.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.group} — {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      (() => {
                        const meta = RULES_SUBCATEGORY_OPTIONS.find(
                          (o) => o.key === modalSubcategoryKey
                        );
                        return (
                          <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2">
                            <div className="text-xs font-medium text-[#1C1917]">
                              {meta ? `${meta.group} — ${meta.label}` : modalSubcategoryKey}
                            </div>
                            <div className="font-mono text-[10px] text-[#8C847B]">
                              {modalSubcategoryKey}
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>

                  {/* Role Multiselect */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        Allowed Roles
                      </span>
                      <span className="text-[11px] text-[#6B6560]">
                        {modalAllowedRoles.length}{' '}
                        {modalAllowedRoles.length === 1 ? 'role' : 'roles'} selected
                      </span>
                    </div>
                    <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                      {sortedRoleDefinitions.map((roleDef) => {
                        const isAdminRole = roleDef.name === 'Admin';
                        const checked = isAdminRole || modalAllowedRoles.includes(roleDef.name);
                        return (
                          <label
                            key={roleDef.name}
                            className={`flex items-start gap-3 rounded-sm border px-3 py-2.5 text-xs transition-colors ${
                              isAdminRole
                                ? 'cursor-default border-[#800020]/30 bg-[#800020]/[0.04]'
                                : checked
                                  ? 'cursor-pointer border-[#800020]/40 bg-[#FAF9F7]'
                                  : 'cursor-pointer border-[#EBE6DF] bg-white hover:bg-[#FAF9F7]/70'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isAdminRole || isSavingAccess}
                              onChange={() => toggleModalRole(roleDef.name)}
                              className="mt-0.5 h-3.5 w-3.5 rounded-sm border-[#D6CFC5] text-[#800020] focus:ring-[#800020] disabled:opacity-75"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`font-semibold ${
                                    isAdminRole ? 'text-[#800020]' : 'text-[#1C1917]'
                                  }`}
                                >
                                  {roleDef.name}
                                </span>
                                {isAdminRole && (
                                  <span className="rounded-sm bg-[#800020]/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#800020]">
                                    Always included
                                  </span>
                                )}
                              </div>
                              {roleDef.description && (
                                <p className="mt-0.5 text-[11px] leading-snug text-[#6B6560]">
                                  {roleDef.description}
                                </p>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EBE6DF] bg-[#FAF9F7] px-5 py-3.5">
                  <div>
                    {accessModalMode === 'edit' && (
                      <button
                        type="button"
                        disabled={isSavingAccess}
                        onClick={() => void handleDeleteAccessRule(modalSubcategoryKey)}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[#DC2626]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#DC2626]/5 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Rule</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSavingAccess}
                      onClick={closeAccessModal}
                      className="rounded-sm border border-[#EBE6DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:text-[#1C1917] disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!modalSubcategoryKey || isSavingAccess}
                      onClick={() => void handleSaveAccessRule()}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{accessModalMode === 'create' ? 'Save Rule' : 'Save Changes'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CANON SYNC & SNAPSHOTS (Admin Only) */}
      {adminTab === 'canon' && isFullAdmin && (
        <CanonSyncPanel
          totalItemsCount={items.length}
          publishedItemsCount={items.filter((i) => i.status === 'Published').length}
          versionsCount={versions.length}
          onDataUpdated={onCanonUpdated}
        />
      )}
    </div>
  );
};

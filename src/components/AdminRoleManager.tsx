import React, { useMemo, useState } from 'react';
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
  Database,
} from 'lucide-react';
import {
  ALL_PERMISSION_LABELS,
  PERMISSION_GROUPS,
  Permission,
  Role,
  RoleDefinition,
  RulesetItem,
  RulesetVersion,
  User,
  UserStatus,
  getUserPermissions,
} from '../types';
import { CanonSyncPanel } from './CanonSyncPanel';

interface AdminRoleManagerProps {
  users: User[];
  roleDefinitions: RoleDefinition[];
  items: RulesetItem[];
  versions: RulesetVersion[];
  currentUser: User;
  onApproveUser: (userId: string) => void;
  onDenyUser: (userId: string) => void;
  onDeactivateUser: (userId: string) => void;
  onReactivateUser: (userId: string) => void;
  onToggleUserRole: (userId: string, role: Role) => void;
  onToggleRolePermission: (roleName: string, permission: Permission) => void;
  onCreateRole: (name: string, description: string, permissions: Permission[]) => {
    ok: boolean;
    message?: string;
  };
  onUpdateRoleDescription: (roleName: string, description: string) => void;
  onDeleteRole: (roleName: string) => void;
  onCanonUpdated: (message: string) => Promise<void>;
}

const STATUS_STYLE: Record<UserStatus, string> = {
  Active: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Pending: 'border-[#D97706]/30 bg-[#D97706]/5 text-[#B45309]',
  Inactive: 'border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]',
  Denied: 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#B91C1C]',
};

export const AdminRoleManager: React.FC<AdminRoleManagerProps> = ({
  users,
  roleDefinitions,
  items,
  versions,
  currentUser,
  onApproveUser,
  onDenyUser,
  onDeactivateUser,
  onReactivateUser,
  onToggleUserRole,
  onToggleRolePermission,
  onCreateRole,
  onUpdateRoleDescription,
  onDeleteRole,
  onCanonUpdated,
}) => {
  const [adminTab, setAdminTab] = useState<'users' | 'roles' | 'canon'>('users');
  const isFullAdmin = currentUser.roles.includes('Admin');

  // User Management filters
  const [nameQuery, setNameQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | UserStatus>('All');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);

  // Roles & Permissions state
  const [selectedRoleName, setSelectedRoleName] = useState<string>(
    roleDefinitions[0]?.name ?? 'Admin'
  );
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<Permission[]>(['view_drafts', 'comment_review']);
  const [createError, setCreateError] = useState<string | null>(null);
  const [confirmDeleteRole, setConfirmDeleteRole] = useState<string | null>(null);

  const pendingUsers = useMemo(() => users.filter((u) => u.status === 'Pending'), [users]);

  const filteredUsers = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    return users
      .filter((u) => u.status !== 'Pending')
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
  }, [users, nameQuery, roleFilter, statusFilter]);

  const selectedRole =
    roleDefinitions.find((r) => r.name === selectedRoleName) ?? roleDefinitions[0];

  const handleToggleNewRolePerm = (perm: Permission) => {
    setNewRolePerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleCreateRoleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmed = newRoleName.trim();
    if (trimmed.length < 2) {
      setCreateError('Role name must be at least 2 characters.');
      return;
    }
    const result = onCreateRole(trimmed, newRoleDescription.trim(), newRolePerms);
    if (!result.ok) {
      setCreateError(result.message ?? 'Could not create role.');
      return;
    }
    setSelectedRoleName(trimmed);
    setIsCreatingRole(false);
    setNewRoleName('');
    setNewRoleDescription('');
    setNewRolePerms(['view_drafts', 'comment_review']);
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
      <div className="flex gap-1 border-b border-[#EBE6DF]">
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
                        onClick={() => onApproveUser(user.id)}
                        className="inline-flex items-center gap-1.5 rounded-sm bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#15803D]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDenyUser(user.id)}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[#DC2626]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#DC2626]/5"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Deny</span>
                      </button>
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
              </select>
            </div>
          </div>

          {/* Count + Reset */}
          <div className="flex items-center justify-between text-xs text-[#6B6560]">
            <span className="font-mono tabular-nums">
              Showing {filteredUsers.length} {filteredUsers.length === 1 ? 'user' : 'users'}
            </span>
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

          {/* Users Grid / Table */}
          <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] text-xs text-[#6B6560]">
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">PLIN</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Assigned Roles</th>
                  <th className="px-4 py-3 font-medium">Access</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DF]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#6B6560]">
                      No users match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => {
                    const isSelf = user.id === currentUser.id;
                    const effectivePerms = getUserPermissions(user.roles, roleDefinitions);
                    const isExpanded = expandedUserId === user.id;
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
                              onClick={() => setExpandedUserId(isExpanded ? null : user.id)}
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
                              {user.status === 'Active' ? (
                                isSelf ? (
                                  <span className="text-[11px] text-[#A8A29E]">Current user</span>
                                ) : confirmDeactivateId === user.id ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeactivateUser(user.id);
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
                                  onClick={() => onReactivateUser(user.id)}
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
                              <div>
                                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                                  Edit Assigned Roles
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {roleDefinitions.map((roleDef) => {
                                    const checked = user.roles.includes(roleDef.name);
                                    const guardSelfAdmin =
                                      isSelf && roleDef.name === 'Admin' && checked;
                                    return (
                                      <label
                                        key={roleDef.name}
                                        className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs transition-colors ${
                                          checked
                                            ? 'border-[#800020]/50 bg-white font-medium text-[#800020]'
                                            : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020]/30'
                                        } ${guardSelfAdmin ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'}`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          disabled={guardSelfAdmin}
                                          onChange={() => onToggleUserRole(user.id, roleDef.name)}
                                          className="h-3.5 w-3.5 accent-[#800020]"
                                        />
                                        <span>{roleDef.name}</span>
                                      </label>
                                    );
                                  })}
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
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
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
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#800020] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create New Role</span>
            </button>

            <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-white">
              {roleDefinitions.map((roleDef) => {
                const isSelected = !isCreatingRole && selectedRole?.name === roleDef.name;
                const assignedCount = users.filter(
                  (u) => u.roles.includes(roleDef.name) && u.status !== 'Pending'
                ).length;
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
                        {group.permissions.map((perm) => (
                          <label
                            key={perm}
                            className="flex cursor-pointer items-center gap-2 text-xs text-[#444444]"
                          >
                            <input
                              type="checkbox"
                              checked={newRolePerms.includes(perm)}
                              onChange={() => handleToggleNewRolePerm(perm)}
                              className="h-3.5 w-3.5 accent-[#800020]"
                            />
                            <span>{ALL_PERMISSION_LABELS[perm]}</span>
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-[#EBE6DF] pt-4">
                  <button
                    type="button"
                    onClick={() => setIsCreatingRole(false)}
                    className="rounded-sm border border-[#EBE6DF] px-4 py-2 text-xs font-medium text-[#444444] hover:bg-[#FAF9F7]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-sm bg-[#800020] px-4 py-2 text-xs font-semibold text-white hover:bg-[#650016]"
                  >
                    Save Role
                  </button>
                </div>
              </form>
            ) : selectedRole ? (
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
                    </div>
                    <input
                      type="text"
                      value={selectedRole.description}
                      onChange={(e) => onUpdateRoleDescription(selectedRole.name, e.target.value)}
                      aria-label="Role description"
                      placeholder="Add a role description..."
                      className="w-full max-w-xl rounded-sm border border-transparent bg-[#FAF9F7] px-2.5 py-1.5 text-sm text-[#444444] transition-colors hover:border-[#EBE6DF] focus:border-[#800020] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {!selectedRole.isSystem && (
                    confirmDeleteRole === selectedRole.name ? (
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
                    )
                  )}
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
                            selectedRole.name === 'Admin' && perm === 'manage_users' && enabled;
                          return (
                            <label
                              key={perm}
                              className={`flex items-start gap-2.5 text-xs ${
                                lockAdminManage
                                  ? 'cursor-not-allowed text-[#6B6560]'
                                  : 'cursor-pointer text-[#1C1917]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={enabled}
                                disabled={lockAdminManage}
                                onChange={() => onToggleRolePermission(selectedRole.name, perm)}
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
            ) : null}
          </section>
        </div>
      )}

      {/* TAB 3: CANON SYNC & SNAPSHOTS (Admin Only) */}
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

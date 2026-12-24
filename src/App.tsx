import React, { useEffect, useState } from 'react';
import {
  CommitteeComment,
  DEFAULT_ROLE_DEFINITIONS,
  ItemRevision,
  Permission,
  Role,
  RuleCategory,
  RoleDefinition,
  RuleStatus,
  RulesetItem,
  User,
  canAccessCommitteePage,
  canAccessHistoryPage,
  canInspectItem,
  canRevertRevision,
  hasPermission,
  hasRole,
  isItemOwner,
} from './types';
import {
  INITIAL_COMMENTS,
  INITIAL_ITEM_REVISIONS,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_USERS,
  INITIAL_VERSIONS,
} from './data/larpData';
import { NavTab, Navbar } from './components/Navbar';
import { DashboardView } from './components/DashboardView';
import { RulesKnowledgeBase, RulesSubTab } from './components/RulesKnowledgeBase';
import { CommitteeWorkbench } from './components/CommitteeWorkbench';
import { HistoryAuditView } from './components/HistoryAuditView';
import { AdminRoleManager } from './components/AdminRoleManager';
import { AuthModal } from './components/AuthModal';
import { PublishPdfModal } from './components/PublishPdfModal';
import { VaCrestLogo } from './components/VaCrestLogo';
import { isDeletionProposal, resolveProposalBaseline } from './utils/wordDiff';

const STORAGE_KEY = 'codex_va_state_v1';

interface PersistedState {
  users: User[];
  currentUserId: string | null;
  items: RulesetItem[];
  comments: CommitteeComment[];
  revisions: ItemRevision[];
  roleDefinitions: RoleDefinition[];
  pdfAdminMigrated?: boolean;
}

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function loadState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error('empty');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const rawRoles =
      Array.isArray(parsed.roleDefinitions) && parsed.roleDefinitions.length > 0
        ? parsed.roleDefinitions
        : DEFAULT_ROLE_DEFINITIONS;
    const roleDefinitions = parsed.pdfAdminMigrated
      ? rawRoles
      : rawRoles.map((roleDef) => {
          if (roleDef.name === 'Admin') return roleDef;
          const nextPerms = roleDef.permissions.filter((p) => p !== 'export_pdf');
          const nextDesc =
            roleDef.name === 'Player' &&
            roleDef.description ===
              'Standard member access to published rules, calculators, comments, and PDF export.'
              ? 'Standard member access to published rules, calculators, and comments.'
              : roleDef.description;
          return { ...roleDef, permissions: nextPerms, description: nextDesc };
        });
    return {
      users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : INITIAL_USERS,
      currentUserId:
        parsed.currentUserId !== undefined ? parsed.currentUserId : INITIAL_USERS[0].id,
      items: Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : INITIAL_RULES_ITEMS,
      comments: Array.isArray(parsed.comments) ? parsed.comments : INITIAL_COMMENTS,
      revisions: Array.isArray(parsed.revisions) ? parsed.revisions : INITIAL_ITEM_REVISIONS,
      roleDefinitions,
      pdfAdminMigrated: true,
    };
  } catch {
    return {
      users: INITIAL_USERS,
      currentUserId: INITIAL_USERS[0].id,
      items: INITIAL_RULES_ITEMS,
      comments: INITIAL_COMMENTS,
      revisions: INITIAL_ITEM_REVISIONS,
      roleDefinitions: DEFAULT_ROLE_DEFINITIONS,
      pdfAdminMigrated: true,
    };
  }
}

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadState());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [rulesSubTab, setRulesSubTab] = useState<RulesSubTab>('general');
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [openCreateSignal, setOpenCreateSignal] = useState(0);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isPdfOpen, setIsPdfOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('codex_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    try {
      window.localStorage.setItem('codex_theme', isDarkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [isDarkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => setToast(message);

  const currentUser =
    state.users.find((u) => u.id === state.currentUserId && u.status === 'Active') ?? null;

  // Redirect off restricted tabs if switched persona lacks access
  useEffect(() => {
    if (!currentUser) return;
    if (
      activeTab === 'admin' &&
      !hasPermission(currentUser, 'manage_users', state.roleDefinitions)
    ) {
      setActiveTab('dashboard');
    } else if (
      activeTab === 'committee' &&
      !canAccessCommitteePage(currentUser, state.roleDefinitions)
    ) {
      setActiveTab('dashboard');
    } else if (
      activeTab === 'history' &&
      !canAccessHistoryPage(currentUser, state.roleDefinitions)
    ) {
      setActiveTab('dashboard');
    }
  }, [activeTab, currentUser, state.roleDefinitions]);

  // Clear one-shot Committee modal triggers when leaving the Committee tab
  useEffect(() => {
    if (activeTab !== 'committee') {
      setFocusedItemId(null);
      setOpenCreateSignal(0);
    }
  }, [activeTab]);

  const nextRevNumber = (itemId: string): number => {
    const existing = state.revisions.filter((r) => r.itemId === itemId);
    if (existing.length === 0) return 1;
    return Math.max(...existing.map((r) => r.revisionNumber)) + 1;
  };

  // Auth Handlers
  const handleSignIn = (user: User) => {
    setState((prev) => ({ ...prev, currentUserId: user.id }));
    setIsAuthOpen(false);
    setIsPdfOpen(false);
    notify(`Signed in as ${user.name}.`);
  };

  const handleRegister = (
    name: string,
    email: string,
    plin?: string
  ): { ok: boolean; message: string } => {
    const duplicate = state.users.some((u) => u.email.toLowerCase() === email.toLowerCase());
    if (duplicate) {
      return { ok: false, message: 'An account with this email address already exists.' };
    }
    const newUser: User = {
      id: `u-${Date.now()}`,
      name,
      email,
      plin,
      roles: ['Player'],
      status: 'Pending',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setState((prev) => ({ ...prev, users: [newUser, ...prev.users] }));
    return {
      ok: true,
      message: 'Registration received. A Moderator or Admin can approve it in the Admin panel.',
    };
  };

  const handleSignOut = () => {
    setState((prev) => ({ ...prev, currentUserId: null }));
    setIsPdfOpen(false);
    setActiveTab('dashboard');
  };

  // Admin / Multi-Role Handlers
  const handleApproveUser = (userId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Active' } : u)),
    }));
    notify('Account approved and activated.');
  };

  const handleDenyUser = (userId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Denied' } : u)),
    }));
    notify('Account request denied.');
  };

  const handleDeactivateUser = (userId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    if (userId === currentUser.id) return;
    const target = state.users.find((u) => u.id === userId);
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Inactive' } : u)),
    }));
    notify(target ? `${target.name} has been deactivated.` : 'User deactivated.');
  };

  const handleReactivateUser = (userId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    const target = state.users.find((u) => u.id === userId);
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Active' } : u)),
    }));
    notify(target ? `${target.name} has been reactivated.` : 'User reactivated.');
  };

  const handleToggleUserRole = (userId: string, role: Role) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => {
        if (u.id !== userId) return u;
        if (u.id === currentUser.id && role === 'Admin' && u.roles.includes('Admin')) return u;
        const exists = u.roles.includes(role);
        let nextRoles = exists ? u.roles.filter((r) => r !== role) : [...u.roles, role];
        if (nextRoles.length === 0) nextRoles = ['Player'];
        return { ...u, roles: nextRoles };
      }),
    }));
  };

  const handleToggleRolePermission = (roleName: string, permission: Permission) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    if (roleName === 'Admin' && permission === 'manage_users') return;
    setState((prev) => ({
      ...prev,
      roleDefinitions: prev.roleDefinitions.map((def) => {
        if (def.name !== roleName) return def;
        const hasPerm = def.permissions.includes(permission);
        const nextPermissions = hasPerm
          ? def.permissions.filter((p) => p !== permission)
          : [...def.permissions, permission];
        return { ...def, permissions: nextPermissions };
      }),
    }));
  };

  const handleCreateRole = (
    name: string,
    description: string,
    permissions: Permission[]
  ): { ok: boolean; message?: string } => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) {
      return { ok: false, message: 'You do not have permission to create roles.' };
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      return { ok: false, message: 'Please enter a role name.' };
    }
    const duplicate = state.roleDefinitions.some(
      (def) => def.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, message: `A role named "${trimmedName}" already exists.` };
    }
    const newRole: RoleDefinition = {
      name: trimmedName,
      description: description.trim() || 'Custom role configured in the Admin Panel.',
      permissions,
      isSystem: false,
    };
    setState((prev) => ({
      ...prev,
      roleDefinitions: [...prev.roleDefinitions, newRole],
    }));
    notify(`Created role "${trimmedName}".`);
    return { ok: true };
  };

  const handleUpdateRoleDescription = (roleName: string, description: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      roleDefinitions: prev.roleDefinitions.map((def) =>
        def.name === roleName ? { ...def, description } : def
      ),
    }));
  };

  const handleDeleteRole = (roleName: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    const target = state.roleDefinitions.find((def) => def.name === roleName);
    if (!target || target.isSystem) return;
    setState((prev) => ({
      ...prev,
      roleDefinitions: prev.roleDefinitions.filter((def) => def.name !== roleName),
      users: prev.users.map((u) => {
        if (!u.roles.includes(roleName)) return u;
        const remaining = u.roles.filter((r) => r !== roleName);
        return { ...u, roles: remaining.length > 0 ? remaining : ['Player'] };
      }),
    }));
    notify(`Deleted role "${roleName}".`);
  };

  // Rule Proposal, Editing, Status, Voting & Deletion
  const handleCreateItem = (draft: {
    code: string;
    titleNl: string;
    titleEn: string;
    category: RuleCategory;
    sourceBook: string;
    version: string;
    contentNl: string;
    contentEn: string;
    tags: string[];
  }): string => {
    const id = `rule-${Date.now()}`;
    if (!currentUser) return id;
    const stamp = new Date().toISOString().slice(0, 10);
    const newItem: RulesetItem = {
      id,
      code: draft.code,
      titleNl: draft.titleNl,
      titleEn: draft.titleEn,
      category: draft.category,
      sourceBook: draft.sourceBook,
      version: draft.version,
      status: 'Draft',
      contentNl: draft.contentNl,
      contentEn: draft.contentEn,
      tags: draft.tags,
      updatedAt: stamp,
      updatedBy: currentUser.name,
      createdById: currentUser.id,
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      votedBy: {},
    };
    const isDel = isDeletionProposal(newItem);
    const baseline = isDel
      ? resolveProposalBaseline(newItem, state.items, state.revisions)
      : null;
    const rev: ItemRevision = {
      id: `rev-${Date.now()}`,
      itemId: id,
      itemCode: newItem.code,
      itemTitle: newItem.titleNl,
      rulesetVersion: newItem.version,
      revisionNumber: 1,
      changeType: 'Created',
      summary: isDel
        ? `Proposed deletion of existing item (${newItem.code}).`
        : `Proposed new draft ruling (${newItem.code}).`,
      beforeValue: isDel ? baseline?.beforeNl || newItem.contentNl : undefined,
      afterValue: isDel ? '' : newItem.contentNl,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorRoles: currentUser.roles,
      createdAt: nowStamp(),
    };
    setState((prev) => ({
      ...prev,
      items: [newItem, ...prev.items],
      revisions: [rev, ...prev.revisions],
    }));
    notify(
      isDel
        ? `Deletion proposal ${newItem.code} submitted to the Committee Workbench.`
        : `Draft ${newItem.code} submitted to the Committee Workbench.`
    );
    return id;
  };

  const handleUpdateItem = (
    itemId: string,
    updates: Partial<RulesetItem>,
    changeSummary: string
  ) => {
    if (!currentUser) return;
    const target = state.items.find((i) => i.id === itemId);
    if (!target || target.status !== 'Draft') return;
    const isOwner = isItemOwner(target, currentUser, state.revisions);
    if (!hasPermission(currentUser, 'edit_rules', state.roleDefinitions) && !isOwner) return;

    const hadVotes =
      target.votesFor > 0 ||
      target.votesAgainst > 0 ||
      target.votesAbstain > 0 ||
      Object.keys(target.votedBy ?? {}).length > 0;

    const rev: ItemRevision = {
      id: `rev-${Date.now()}`,
      itemId: target.id,
      itemCode: target.code,
      itemTitle: updates.titleNl ?? target.titleNl,
      rulesetVersion: target.version,
      revisionNumber: nextRevNumber(target.id),
      changeType: 'Content Edit',
      summary: hadVotes ? `${changeSummary} (Vote tally reset)` : changeSummary,
      beforeValue: target.contentNl,
      afterValue: updates.contentNl ?? target.contentNl,
      previousSnapshot: {
        titleNl: target.titleNl,
        titleEn: target.titleEn,
        contentNl: target.contentNl,
        contentEn: target.contentEn,
        tags: target.tags,
        ...(hadVotes
          ? {
              votesFor: target.votesFor,
              votesAgainst: target.votesAgainst,
              votesAbstain: target.votesAbstain,
              votedBy: target.votedBy,
            }
          : {}),
      },
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorRoles: currentUser.roles,
      createdAt: nowStamp(),
    };

    const stamp = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              ...updates,
              votesFor: 0,
              votesAgainst: 0,
              votesAbstain: 0,
              votedBy: {},
              updatedAt: stamp,
              updatedBy: currentUser.name,
            }
          : item
      ),
      revisions: [rev, ...prev.revisions],
    }));
    notify(
      hadVotes
        ? `Saved revision for ${target.code} and reset vote tally.`
        : `Saved revision for ${target.code}.`
    );
  };

  const handleChangeStatus = (itemId: string, newStatus: RuleStatus) => {
    if (!currentUser) return;
    if (
      (newStatus === 'Published' || newStatus === 'Archived') &&
      !hasPermission(currentUser, 'publish_ruleset', state.roleDefinitions)
    ) {
      return;
    }
    const target = state.items.find((i) => i.id === itemId);
    if (!target || target.status === newStatus) return;

    const canRefereeTransitionDraftReview =
      currentUser.roles.includes('Referee') &&
      isItemOwner(target, currentUser, state.revisions) &&
      (target.status === 'Draft' || target.status === 'Under Review') &&
      (newStatus === 'Draft' || newStatus === 'Under Review');

    if (
      !canRefereeTransitionDraftReview &&
      !hasPermission(currentUser, 'approve_rules', state.roleDefinitions) &&
      !hasPermission(currentUser, 'publish_ruleset', state.roleDefinitions)
    ) {
      return;
    }

    const changeType =
      newStatus === 'Approved'
        ? 'Approved'
        : newStatus === 'Published'
        ? 'Published'
        : 'Status Change';

    const rev: ItemRevision = {
      id: `rev-${Date.now()}`,
      itemId: target.id,
      itemCode: target.code,
      itemTitle: target.titleNl,
      rulesetVersion: target.version,
      revisionNumber: nextRevNumber(target.id),
      changeType,
      summary: `Status changed from ${target.status} to ${newStatus}.`,
      beforeValue: target.status,
      afterValue: newStatus,
      previousSnapshot: { status: target.status },
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorRoles: currentUser.roles,
      createdAt: nowStamp(),
    };

    const stamp = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? { ...i, status: newStatus, updatedAt: stamp, updatedBy: currentUser.name }
          : i
      ),
      revisions: [rev, ...prev.revisions],
    }));
    notify(`${target.code} moved to ${newStatus}.`);
  };

  const handleVote = (itemId: string, vote: 'for' | 'against' | 'abstain') => {
    if (!currentUser || !hasPermission(currentUser, 'vote_review', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId || item.status !== 'Under Review') return item;
        const votedBy = { ...(item.votedBy ?? {}) };
        const previous = votedBy[currentUser.id];
        let votesFor = item.votesFor;
        let votesAgainst = item.votesAgainst;
        let votesAbstain = item.votesAbstain;

        if (previous === 'for') votesFor = Math.max(0, votesFor - 1);
        if (previous === 'against') votesAgainst = Math.max(0, votesAgainst - 1);
        if (previous === 'abstain') votesAbstain = Math.max(0, votesAbstain - 1);

        if (previous === vote) {
          delete votedBy[currentUser.id];
        } else {
          votedBy[currentUser.id] = vote;
          if (vote === 'for') votesFor += 1;
          if (vote === 'against') votesAgainst += 1;
          if (vote === 'abstain') votesAbstain += 1;
        }
        return { ...item, votesFor, votesAgainst, votesAbstain, votedBy };
      }),
    }));
  };

  const handleDeleteItem = (itemId: string) => {
    if (!currentUser) return;
    const target = state.items.find((i) => i.id === itemId);
    if (!target) return;

    const isModOrAdmin =
      hasPermission(currentUser, 'delete_items', state.roleDefinitions) ||
      currentUser.roles.includes('Moderator') ||
      currentUser.roles.includes('Admin');
    const createdRev = state.revisions.find(
      (r) => r.itemId === target.id && r.changeType === 'Created'
    );
    const isCreator =
      target.createdById === currentUser.id ||
      createdRev?.authorId === currentUser.id ||
      (!target.createdById && !createdRev && target.updatedBy === currentUser.name);

    const canDeleteProposal =
      (isModOrAdmin &&
        (target.status === 'Draft' ||
          target.status === 'Under Review' ||
          target.status === 'Archived')) ||
      (isCreator && target.status === 'Draft');

    if (!canDeleteProposal) return;

    const rev: ItemRevision = {
      id: `rev-${Date.now()}`,
      itemId: target.id,
      itemCode: target.code,
      itemTitle: target.titleNl,
      rulesetVersion: target.version,
      revisionNumber: nextRevNumber(target.id),
      changeType: 'Deleted',
      summary: `Removed ${target.code} from active catalog.`,
      beforeValue: target.contentNl,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorRoles: currentUser.roles,
      createdAt: nowStamp(),
    };
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== itemId),
      comments: prev.comments.filter((c) => c.itemId !== itemId),
      revisions: [rev, ...prev.revisions],
    }));
    notify(`Deleted ${target.code}.`);
  };

  // Comments & Moderation
  const handleAddComment = (itemId: string, content: string) => {
    if (!currentUser || !hasPermission(currentUser, 'comment_review', state.roleDefinitions)) return;
    const target = state.items.find((i) => i.id === itemId);
    if (
      !target ||
      target.status === 'Published' ||
      target.status === 'Archived' ||
      !canInspectItem(target, currentUser, state.roleDefinitions, state.revisions)
    ) {
      return;
    }
    const cmt: CommitteeComment = {
      id: `cmt-${Date.now()}`,
      itemId,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorRoles: currentUser.roles,
      content,
      createdAt: nowStamp(),
    };
    setState((prev) => ({ ...prev, comments: [...prev.comments, cmt] }));
  };

  const handleRedactComment = (
    commentId: string,
    updatedContent: string,
    reason: string
  ) => {
    if (!currentUser || !hasPermission(currentUser, 'moderate_comments', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      comments: prev.comments.map((c) =>
        c.id === commentId
          ? {
              ...c,
              originalContent: c.originalContent ?? c.content,
              content: updatedContent.trim() || '[Comment redacted by Moderator]',
              moderated: true,
              moderatedBy: currentUser.name,
              moderatedReason: reason,
              moderatedAt: nowStamp(),
            }
          : c
      ),
    }));
    notify('Comment moderated.');
  };

  const handleDeleteComment = (commentId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'moderate_comments', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      comments: prev.comments.filter((c) => c.id !== commentId),
    }));
    notify('Comment deleted.');
  };

  // History Revert & Delete
  const handleRevertRevision = (revisionId: string, reason: string) => {
    if (!currentUser || !hasPermission(currentUser, 'undo_revisions', state.roleDefinitions)) return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) return;
    const targetRev = state.revisions.find((r) => r.id === revisionId);
    if (
      !targetRev ||
      !canRevertRevision(targetRev, state.revisions, state.items, INITIAL_VERSIONS)
    ) {
      return;
    }

    const revertEntry: ItemRevision = {
      id: `rev-${Date.now()}`,
      itemId: targetRev.itemId,
      itemCode: targetRev.itemCode,
      itemTitle: targetRev.itemTitle,
      rulesetVersion: targetRev.rulesetVersion,
      revisionNumber: nextRevNumber(targetRev.itemId),
      changeType: 'Reverted',
      summary: `Reverted changes from revision v${targetRev.revisionNumber}. Reason: ${trimmedReason}`,
      beforeValue: targetRev.afterValue,
      afterValue: targetRev.beforeValue,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorRoles: currentUser.roles,
      createdAt: nowStamp(),
      revertReason: trimmedReason,
    };

    const stamp = new Date().toISOString().slice(0, 10);
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === targetRev.itemId
          ? {
              ...item,
              ...targetRev.previousSnapshot,
              updatedAt: stamp,
              updatedBy: currentUser.name,
            }
          : item
      ),
      revisions: [
        revertEntry,
        ...prev.revisions.map((r) =>
          r.id === revisionId
            ? {
                ...r,
                reverted: true,
                revertedBy: currentUser.name,
                revertReason: trimmedReason,
              }
            : r
        ),
      ],
    }));
    notify(`Reverted ${targetRev.itemCode} to before v${targetRev.revisionNumber}.`);
  };

  const handleDeleteRevision = (revisionId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'delete_items', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      revisions: prev.revisions.filter((r) => r.id !== revisionId),
    }));
    notify('Revision entry deleted.');
  };

  // Cross-tab helpers
  const handleSelectTab = (tab: NavTab) => {
    setFocusedItemId(null);
    setOpenCreateSignal(0);
    setActiveTab(tab);
  };

  const openRulesSubTab = (subTab: string) => {
    setFocusedItemId(null);
    setOpenCreateSignal(0);
    setRulesSubTab((subTab === 'rules' ? 'general' : subTab) as RulesSubTab);
    setActiveTab('rules');
  };

  const openSuggestModal = () => {
    setFocusedItemId(null);
    setActiveTab('committee');
    setOpenCreateSignal((n) => n + 1);
  };

  const openEditInWorkbench = (item: RulesetItem) => {
    setOpenCreateSignal(0);
    setFocusedItemId(item.id);
    setActiveTab('committee');
  };

  // Full Account Gate when signed out
  if (!currentUser) {
    return (
      <AuthModal
        isOpen={true}
        fullGate={true}
        users={state.users}
        onSignIn={handleSignIn}
        onRegister={handleRegister}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white font-sans text-[#444444]">
      <Navbar
        currentUser={currentUser}
        allUsers={state.users}
        roleDefinitions={state.roleDefinitions}
        activeTab={activeTab}
        setActiveTab={handleSelectTab}
        onOpenPdfModal={() => {
          if (
            hasRole(currentUser, 'Admin') &&
            hasPermission(currentUser, 'export_pdf', state.roleDefinitions)
          ) {
            setIsPdfOpen(true);
          }
        }}
        onOpenAuth={() => setIsAuthOpen(true)}
        onSwitchUser={handleSignIn}
        onSignOut={handleSignOut}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
      />

      <main className="flex-1">
        {activeTab === 'dashboard' && (
          <DashboardView
            versions={INITIAL_VERSIONS}
            items={state.items}
            revisions={state.revisions}
            currentUser={currentUser}
            roleDefinitions={state.roleDefinitions}
            setActiveTab={handleSelectTab}
            onOpenRulesSubTab={openRulesSubTab}
            onOpenSuggestModal={openSuggestModal}
          />
        )}

        {activeTab === 'rules' && (
          <RulesKnowledgeBase
            items={state.items}
            revisions={state.revisions}
            currentUser={currentUser}
            roleDefinitions={state.roleDefinitions}
            initialSubTab={rulesSubTab}
            onOpenSuggest={openSuggestModal}
            onEditItem={openEditInWorkbench}
            onCreateItem={handleCreateItem}
            onUpdateItem={handleUpdateItem}
          />
        )}

        {activeTab === 'committee' && canAccessCommitteePage(currentUser, state.roleDefinitions) && (
          <CommitteeWorkbench
            items={state.items}
            comments={state.comments}
            revisions={state.revisions}
            users={state.users}
            currentUser={currentUser}
            roleDefinitions={state.roleDefinitions}
            focusedItemId={focusedItemId}
            openCreateSignal={openCreateSignal}
            onCreateItem={handleCreateItem}
            onUpdateItem={handleUpdateItem}
            onChangeStatus={handleChangeStatus}
            onVote={handleVote}
            onAddComment={handleAddComment}
            onRedactComment={handleRedactComment}
            onDeleteComment={handleDeleteComment}
            onDeleteItem={handleDeleteItem}
          />
        )}

        {activeTab === 'history' && canAccessHistoryPage(currentUser, state.roleDefinitions) && (
          <HistoryAuditView
            revisions={state.revisions}
            items={state.items}
            rulesetVersions={INITIAL_VERSIONS}
            changelogs={INITIAL_RULESET_CHANGELOGS}
            currentUser={currentUser}
            roleDefinitions={state.roleDefinitions}
            onRevertRevision={handleRevertRevision}
            onDeleteRevision={handleDeleteRevision}
          />
        )}

        {activeTab === 'admin' && hasPermission(currentUser, 'manage_users', state.roleDefinitions) && (
          <AdminRoleManager
            users={state.users}
            roleDefinitions={state.roleDefinitions}
            currentUser={currentUser}
            onApproveUser={handleApproveUser}
            onDenyUser={handleDenyUser}
            onDeactivateUser={handleDeactivateUser}
            onReactivateUser={handleReactivateUser}
            onToggleUserRole={handleToggleUserRole}
            onToggleRolePermission={handleToggleRolePermission}
            onCreateRole={handleCreateRole}
            onUpdateRoleDescription={handleUpdateRoleDescription}
            onDeleteRole={handleDeleteRole}
          />
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="mt-16 border-t border-[#EBE6DF] bg-[#FAF9F7]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-3 px-4 py-6 text-center text-xs text-[#6B6560] sm:grid-cols-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-center gap-2.5 sm:justify-self-start">
            <VaCrestLogo size={20} />
            <span className="font-serif text-sm font-semibold text-[#1C1917]">CODEX</span>
            <span>·</span>
            <span>Vortex Adventures Ruleset Hub</span>
          </div>
          <p className="sm:justify-self-center">Design by Deprecated Dodo™</p>
          <p className="sm:justify-self-end sm:text-right">
            Changes are saved locally in this browser for UI review.
          </p>
        </div>
      </footer>

      {/* Ephemeral Toast Notice */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-sm border border-[#EBE6DF] bg-[#1C1917] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* Account Switcher Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        users={state.users}
        onSignIn={handleSignIn}
        onRegister={handleRegister}
      />

      {/* Configurable PDF Export Modal */}
      {hasRole(currentUser, 'Admin') &&
        hasPermission(currentUser, 'export_pdf', state.roleDefinitions) && (
          <PublishPdfModal
            isOpen={isPdfOpen}
            onClose={() => setIsPdfOpen(false)}
            items={state.items}
            currentUser={currentUser}
            roleDefinitions={state.roleDefinitions}
          />
        )}
    </div>
  );
}

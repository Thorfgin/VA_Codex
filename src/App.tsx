import React, { useCallback, useEffect, useState } from 'react';
import {
  AlchemyRecipe,
  CombatCall,
  CommitteeComment,
  CraftingMaterial,
  DEFAULT_ROLE_DEFINITIONS,
  DEFAULT_SUBCATEGORY_ACCESS_RULES,
  GameSignal,
  HerbInfo,
  ImbueInscription,
  ItemRevision,
  LandInfo,
  MundaneCraftRecipe,
  PeopleInfo,
  Permission,
  Role,
  RoleDefinition,
  RuleCategory,
  RuleStatus,
  RulesetChangelog,
  RulesetItem,
  RulesetVersion,
  SubcategoryAccessRule,
  User,
  canAccessCommitteePage,
  canAccessHistoryPage,
  canInspectItem,
  canRevertRevision,
  hasPermission,
  isItemOwner,
} from './types';
import {
  ALCHEMY_RECIPES,
  COMBAT_CALLS,
  CRAFTING_MATERIALS,
  GAME_SIGNALS,
  HERBS_DATA,
  IMBUE_INSCRIPTIONS,
  INITIAL_ITEM_REVISIONS,
  INITIAL_LANDS,
  INITIAL_PEOPLES,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_VERSIONS,
  MUNDANE_CRAFT_RECIPES,
} from './data/larpData';
import { MOCK_SKILLS, SkillEntry } from './data/skills';
import { buildSpellDefinitionSeeds } from './data/spellDefinitionsSeed';
import {
  INITIAL_SPELL_TECHNIQUES,
  SpellTechniqueEntry,
} from './data/spellTechniquesSeed';
import {
  ContentBlockEntry,
  ContentPageEntry,
  INITIAL_CONTENT_PAGES,
  buildDefaultContentBlockEntries,
} from './data/contentPagesSeed';
import {
  DefinitionPageEntry,
  INITIAL_DEFINITION_PAGES,
} from './data/definitionPagesSeed';
import type { SpellTypeEntry } from './data/spellTypes';
import { NavTab, Navbar } from './components/Navbar';
import { DashboardView } from './components/DashboardView';
import { RulesKnowledgeBase, RulesSubTab } from './components/RulesKnowledgeBase';
import { CommitteeWorkbench } from './components/CommitteeWorkbench';
import { HistoryAuditView } from './components/HistoryAuditView';
import { AdminRoleManager } from './components/AdminRoleManager';
import {
  AuthModal,
  AuthProviderOption,
  PendingAuthNotice,
} from './components/AuthModal';
import { PublishPdfModal } from './components/PublishPdfModal';
import { MaintenancePage } from './components/MaintenancePage';
import { LegalPages, LegalPageType } from './components/LegalPages';
import { VaCrestLogo } from './components/VaCrestLogo';
import { isDeletionProposal, resolveProposalBaseline } from './utils/wordDiff';

function resolveLegalPageFromPath(pathname: string): LegalPageType | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/privacy' || normalized === '/privacy-policy') return 'privacy';
  if (normalized === '/terms' || normalized === '/terms-of-service') return 'terms';
  return null;
}

interface AppState {
  dbConfigured: boolean;
  authProviders: AuthProviderOption[];
  currentUser: User | null;
  pendingNotice: PendingAuthNotice | null;
  users: User[];
  versions: RulesetVersion[];
  changelogs: RulesetChangelog[];
  items: RulesetItem[];
  combatCalls: CombatCall[];
  gameSignals: GameSignal[];
  herbs: HerbInfo[];
  alchemyRecipes: AlchemyRecipe[];
  craftingMaterials: CraftingMaterial[];
  craftingRecipes: MundaneCraftRecipe[];
  skills: SkillEntry[];
  definitionPages: DefinitionPageEntry[];
  spellDefinitions: SpellTypeEntry[];
  spellTechniques: SpellTechniqueEntry[];
  contentPages: ContentPageEntry[];
  contentBlocks: ContentBlockEntry[];
  imbues: ImbueInscription[];
  lands: LandInfo[];
  peoples: PeopleInfo[];
  comments: CommitteeComment[];
  revisions: ItemRevision[];
  roleDefinitions: RoleDefinition[];
  subcategoryAccessRules: SubcategoryAccessRule[];
}

const DEFAULT_SPELL_DEFINITION_ENTRIES: SpellTypeEntry[] =
  buildSpellDefinitionSeeds().map((row) => ({
    id: row.id,
    definitionGroup: row.definitionGroup,
    name: row.name,
    nameEn: row.nameEn,
    ruleCategory: row.ruleCategory,
    summaryNl: row.summaryNl,
    summaryEn: row.summaryEn,
    descriptionNl: row.descriptionNl,
    descriptionEn: row.descriptionEn,
    code: row.code,
  }));

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function createInitialState(): AppState {
  return {
    dbConfigured: false,
    authProviders: [{ id: 'google', label: 'Google', configured: false }],
    currentUser: null,
    pendingNotice: null,
    users: [],
    versions: INITIAL_VERSIONS,
    changelogs: INITIAL_RULESET_CHANGELOGS,
    items: INITIAL_RULES_ITEMS.filter((item) =>
      canInspectItem(item, null, DEFAULT_ROLE_DEFINITIONS, INITIAL_ITEM_REVISIONS)
    ),
    combatCalls: COMBAT_CALLS,
    gameSignals: GAME_SIGNALS,
    herbs: HERBS_DATA,
    alchemyRecipes: ALCHEMY_RECIPES,
    craftingMaterials: CRAFTING_MATERIALS,
    craftingRecipes: MUNDANE_CRAFT_RECIPES,
    skills: MOCK_SKILLS,
    definitionPages: INITIAL_DEFINITION_PAGES,
    spellDefinitions: DEFAULT_SPELL_DEFINITION_ENTRIES,
    spellTechniques: INITIAL_SPELL_TECHNIQUES,
    contentPages: INITIAL_CONTENT_PAGES,
    contentBlocks: buildDefaultContentBlockEntries(),
    imbues: IMBUE_INSCRIPTIONS,
    lands: INITIAL_LANDS,
    peoples: INITIAL_PEOPLES,
    comments: [],
    revisions: [],
    roleDefinitions: DEFAULT_ROLE_DEFINITIONS,
    subcategoryAccessRules: DEFAULT_SUBCATEGORY_ACCESS_RULES,
  };
}

export default function App() {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [rulesSubTab, setRulesSubTab] = useState<RulesSubTab>('general');
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [openCreateSignal, setOpenCreateSignal] = useState(0);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isPdfOpen, setIsPdfOpen] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [maintenance, setMaintenance] = useState<{
    active: boolean;
    message: string | null;
  } | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [legalPage, setLegalPage] = useState<LegalPageType | null>(() =>
    resolveLegalPageFromPath(window.location.pathname)
  );
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('codex_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handlePopState = () => {
      setLegalPage(resolveLegalPageFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (legalPage === 'privacy') {
      document.title = 'Privacy Policy · Codex — Vortex Adventures';
    } else if (legalPage === 'terms') {
      document.title = 'Terms of Service · Codex — Vortex Adventures';
    } else {
      document.title = 'Codex • Vortex Adventures Ruleset Hub';
    }
  }, [legalPage]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    try {
      window.localStorage.setItem('codex_theme', isDarkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [isDarkMode]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const [workbenchRefreshSignal, setWorkbenchRefreshSignal] = useState(0);
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState(0);
  const [adminRefreshSignal, setAdminRefreshSignal] = useState(0);

  const notify = useCallback((message: string) => setToast(message), []);

  const refreshBootstrap = useCallback(async (): Promise<AppState | null> => {
    const enterMaintenance = (msg?: string | null) => {
      setIsAuthOpen(false);
      setMaintenance({
        active: true,
        message:
          msg ||
          'Backend and database updates are currently running. This page will automatically reload as soon as everything is ready.',
      });
    };

    const statusTimer = window.setTimeout(async () => {
      try {
        const statusRes = await fetch('/api/status', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (!statusRes.ok) return;
        const ct = statusRes.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return;
        const statusData = (await statusRes.json()) as {
          maintenance?: boolean;
          message?: string | null;
        };
        if (statusData.maintenance) {
          enterMaintenance(statusData.message);
        }
      } catch {
        // Ignore transient status poll failure while bootstrap finishes
      }
    }, 1200);

    try {
      const response = await fetch('/api/bootstrap', {
        cache: 'no-store',
        credentials: 'include',
      });
      window.clearTimeout(statusTimer);
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/json')) {
        const errBody = contentType.includes('application/json')
          ? ((await response.json().catch(() => ({}))) as {
              error?: string;
              maintenance?: boolean;
            })
          : null;
        if (
          errBody?.maintenance ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504 ||
          !contentType.includes('application/json')
        ) {
          enterMaintenance(errBody?.error);
          return null;
        }
        setBootstrapError(
          errBody?.error ||
            'Codex could not load right now. Please try again in a moment.'
        );
        return null;
      }
      const data = (await response.json()) as Partial<AppState>;
      setBootstrapError(null);
      setMaintenance(null);
      const nextState: AppState = {
        dbConfigured: Boolean(data.dbConfigured),
        authProviders: Array.isArray(data.authProviders)
          ? data.authProviders
          : [{ id: 'google', label: 'Google', configured: false }],
        currentUser: data.currentUser ?? null,
        pendingNotice: data.pendingNotice ?? null,
        users: Array.isArray(data.users) ? data.users : [],
        versions:
          Array.isArray(data.versions) && data.versions.length > 0
            ? data.versions
            : INITIAL_VERSIONS,
        changelogs:
          Array.isArray(data.changelogs) && data.changelogs.length > 0
            ? data.changelogs
            : INITIAL_RULESET_CHANGELOGS,
        items: Array.isArray(data.items) ? data.items : [],
        combatCalls: Array.isArray(data.combatCalls) ? data.combatCalls : COMBAT_CALLS,
        gameSignals: Array.isArray(data.gameSignals) ? data.gameSignals : GAME_SIGNALS,
        herbs: Array.isArray(data.herbs) ? data.herbs : HERBS_DATA,
        alchemyRecipes: Array.isArray(data.alchemyRecipes) ? data.alchemyRecipes : ALCHEMY_RECIPES,
        craftingMaterials: Array.isArray(data.craftingMaterials)
          ? data.craftingMaterials
          : CRAFTING_MATERIALS,
        craftingRecipes: Array.isArray(data.craftingRecipes)
          ? data.craftingRecipes
          : MUNDANE_CRAFT_RECIPES,
        skills: Array.isArray(data.skills) ? data.skills : MOCK_SKILLS,
        definitionPages: Array.isArray(data.definitionPages)
          ? data.definitionPages
          : INITIAL_DEFINITION_PAGES,
        spellDefinitions: Array.isArray(data.spellDefinitions)
          ? data.spellDefinitions
          : DEFAULT_SPELL_DEFINITION_ENTRIES,
        spellTechniques: Array.isArray(data.spellTechniques)
          ? data.spellTechniques
          : INITIAL_SPELL_TECHNIQUES,
        contentPages: Array.isArray(data.contentPages)
          ? data.contentPages
          : INITIAL_CONTENT_PAGES,
        contentBlocks: Array.isArray(data.contentBlocks)
          ? data.contentBlocks
          : buildDefaultContentBlockEntries(),
        imbues: Array.isArray(data.imbues) ? data.imbues : IMBUE_INSCRIPTIONS,
        lands: Array.isArray(data.lands) ? data.lands : INITIAL_LANDS,
        peoples: Array.isArray(data.peoples) ? data.peoples : INITIAL_PEOPLES,
        comments: Array.isArray(data.comments) ? data.comments : [],
        revisions: Array.isArray(data.revisions) ? data.revisions : [],
        roleDefinitions:
          Array.isArray(data.roleDefinitions) && data.roleDefinitions.length > 0
            ? data.roleDefinitions
            : DEFAULT_ROLE_DEFINITIONS,
        subcategoryAccessRules: Array.isArray(data.subcategoryAccessRules)
          ? data.subcategoryAccessRules
          : DEFAULT_SUBCATEGORY_ACCESS_RULES,
      };
      setState(nextState);
      if (nextState.pendingNotice && !nextState.currentUser) {
        setIsAuthOpen(true);
      }
      return nextState;
    } catch {
      window.clearTimeout(statusTimer);
      enterMaintenance();
      return null;
    } finally {
      setIsBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    void refreshBootstrap();
  }, [refreshBootstrap]);

  const currentUser =
    state.currentUser && state.currentUser.status === 'Active' ? state.currentUser : null;

  // Redirect off restricted tabs if visitor or role lacks access
  useEffect(() => {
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

  const runMutation = useCallback(
    async (
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      body?: unknown,
      successMessage?: string,
      options?: { skipBootstrapRefresh?: boolean }
    ): Promise<Record<string, unknown> | null> => {
      try {
        const res = await fetch(url, {
          method,
          credentials: 'include',
          headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          notify(typeof data.error === 'string' ? data.error : 'Request failed.');
          if (res.status === 401 || !options?.skipBootstrapRefresh) {
            await refreshBootstrap();
          }
          setWorkbenchRefreshSignal((n) => n + 1);
          setHistoryRefreshSignal((n) => n + 1);
          setAdminRefreshSignal((n) => n + 1);
          return null;
        }
        if (!options?.skipBootstrapRefresh) {
          await refreshBootstrap();
        }
        setWorkbenchRefreshSignal((n) => n + 1);
        setHistoryRefreshSignal((n) => n + 1);
        setAdminRefreshSignal((n) => n + 1);
        if (successMessage) notify(successMessage);
        return data;
      } catch {
        notify('Network error while saving changes.');
        return null;
      }
    },
    [notify, refreshBootstrap]
  );

  const nextRevNumber = (itemId: string): number => {
    const existing = state.revisions.filter((r) => r.itemId === itemId);
    if (existing.length === 0) return 1;
    return Math.max(...existing.map((r) => r.revisionNumber)) + 1;
  };

  // Auth Handlers
  const handleAuthCompleted = useCallback(async () => {
    const next = await refreshBootstrap();
    if (next?.currentUser) {
      setIsAuthOpen(false);
      setIsPdfOpen(false);
      notify(`Signed in as ${next.currentUser.name}.`);
    } else if (next?.pendingNotice) {
      setIsAuthOpen(true);
    }
  }, [notify, refreshBootstrap]);

  const handleClearPendingNotice = useCallback(() => {
    setState((prev) => ({ ...prev, pendingNotice: null }));
    void fetch('/api/auth/clear-notice', { method: 'POST', credentials: 'include' });
  }, []);

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => null);
    setIsPdfOpen(false);
    setActiveTab('dashboard');
    await refreshBootstrap();
    notify('Signed out.');
  };

  // Admin / Multi-Role Handlers
  const handleApproveUser = (userId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Active' } : u)),
    }));
    void runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}/status`,
      'PATCH',
      { status: 'Active' },
      'Account approved and activated.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleDenyUser = (userId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Denied' } : u)),
    }));
    void runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}/status`,
      'PATCH',
      { status: 'Denied' },
      'Account request denied.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleDeactivateUser = (userId: string, userName?: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    if (userId === currentUser.id) return;
    const resolvedName = userName ?? state.users.find((u) => u.id === userId)?.name;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Inactive' } : u)),
    }));
    void runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}/status`,
      'PATCH',
      { status: 'Inactive' },
      resolvedName ? `${resolvedName} has been deactivated.` : 'User deactivated.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleReactivateUser = (userId: string, userName?: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    const resolvedName = userName ?? state.users.find((u) => u.id === userId)?.name;
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, status: 'Active' } : u)),
    }));
    void runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}/status`,
      'PATCH',
      { status: 'Active' },
      resolvedName ? `${resolvedName} has been reactivated.` : 'User reactivated.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleUpdateUserPlin = async (
    userId: string,
    plin: string
  ): Promise<boolean> => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) {
      return false;
    }
    const trimmed = plin.trim();
    if (!state.dbConfigured) {
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId ? { ...u, plin: trimmed || undefined } : u
        ),
      }));
      notify(trimmed ? 'PLIN updated.' : 'PLIN cleared.');
      return true;
    }
    const result = await runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}/plin`,
      'PATCH',
      { plin: trimmed },
      trimmed ? 'PLIN updated.' : 'PLIN cleared.',
      { skipBootstrapRefresh: userId !== currentUser.id }
    );
    return Boolean(result);
  };

  const handleDeleteUser = async (
    userId: string,
    userName?: string
  ): Promise<boolean> => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) {
      return false;
    }
    if (userId === currentUser.id) return false;
    const resolvedName = userName ?? state.users.find((u) => u.id === userId)?.name;
    if (!state.dbConfigured) {
      setState((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
      }));
      notify(resolvedName ? `Deleted account for ${resolvedName}.` : 'Account deleted.');
      return true;
    }
    const result = await runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}`,
      'DELETE',
      undefined,
      resolvedName ? `Deleted account for ${resolvedName}.` : 'Account deleted.',
      { skipBootstrapRefresh: true }
    );
    return Boolean(result);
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
    void runMutation(
      `/api/admin/users/${encodeURIComponent(userId)}/roles`,
      'PATCH',
      { role },
      undefined,
      { skipBootstrapRefresh: state.dbConfigured && userId !== currentUser.id }
    );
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
    void runMutation(`/api/admin/roles/${encodeURIComponent(roleName)}`, 'PATCH', {
      togglePermission: permission,
    });
  };

  const handleCreateRole = async (
    name: string,
    description: string,
    permissions: Permission[]
  ): Promise<{ ok: boolean; message?: string }> => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) {
      return { ok: false, message: 'You do not have permission to create roles.' };
    }
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      return { ok: false, message: 'Role name must be at least 2 characters.' };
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

    if (!state.dbConfigured) {
      setState((prev) => ({
        ...prev,
        roleDefinitions: [...prev.roleDefinitions, newRole],
      }));
      notify(`Created role "${trimmedName}".`);
      return { ok: true };
    }

    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          description: newRole.description,
          permissions,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          await refreshBootstrap();
        }
        return {
          ok: false,
          message: typeof data.error === 'string' ? data.error : 'Failed to create role.',
        };
      }
      await refreshBootstrap();
      setAdminRefreshSignal((n) => n + 1);
      notify(`Created role "${trimmedName}".`);
      return { ok: true };
    } catch {
      return { ok: false, message: 'Network error while creating role.' };
    }
  };

  const handleUpdateRoleDescription = (roleName: string, description: string) => {
    if (!currentUser || !hasPermission(currentUser, 'manage_users', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      roleDefinitions: prev.roleDefinitions.map((def) =>
        def.name === roleName ? { ...def, description } : def
      ),
    }));
    void runMutation(`/api/admin/roles/${encodeURIComponent(roleName)}`, 'PATCH', {
      description,
    });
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
    void runMutation(
      `/api/admin/roles/${encodeURIComponent(roleName)}`,
      'DELETE',
      undefined,
      `Deleted role "${roleName}".`
    );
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
  }): string | Promise<string> => {
    const tempId = `rule-${Date.now()}`;
    if (!currentUser || !hasPermission(currentUser, 'propose_rules', state.roleDefinitions)) {
      setIsAuthOpen(true);
      return tempId;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const newItem: RulesetItem = {
      id: tempId,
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
      ? resolveProposalBaseline(newItem, state.items, state.revisions, {
          skills: state.skills,
          spellDefinitions: state.spellDefinitions,
          spellTechniques: state.spellTechniques,
          contentBlocks: state.contentBlocks,
          imbues: state.imbues,
        })
      : null;
    const rev: ItemRevision = {
      id: `rev-${Date.now()}`,
      itemId: tempId,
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

    return runMutation(
      '/api/items',
      'POST',
      draft,
      isDel
        ? `Deletion proposal ${newItem.code} submitted to the Committee Workbench.`
        : `Draft ${newItem.code} submitted to the Committee Workbench.`,
      { skipBootstrapRefresh: state.dbConfigured }
    ).then((created) => {
      if (created && typeof created.id === 'string') {
        const realId = created.id;
        const createdItem = created.item as RulesetItem | undefined;
        const createdRev = created.revision as ItemRevision | undefined;
        setState((prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === tempId ? (createdItem ?? { ...it, id: realId }) : it
          ),
          revisions: prev.revisions.map((r) =>
            r.itemId === tempId ? (createdRev ?? { ...r, itemId: realId }) : r
          ),
        }));
        setFocusedItemId((prevFocused) => (prevFocused === tempId ? realId : prevFocused));
        return realId;
      }
      return tempId;
    });
  };

  const handleUpdateItem = (
    itemId: string,
    updates: Partial<RulesetItem>,
    changeSummary: string,
    targetItem?: RulesetItem
  ) => {
    if (!currentUser) return;
    const target = state.items.find((i) => i.id === itemId) ?? targetItem;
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
    setState((prev) => {
      const existsInState = prev.items.some((i) => i.id === itemId);
      const updatedTarget: RulesetItem = {
        ...target,
        ...updates,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
        updatedAt: stamp,
        updatedBy: currentUser.name,
      };
      return {
        ...prev,
        items: existsInState
          ? prev.items.map((item) => (item.id === itemId ? updatedTarget : item))
          : [updatedTarget, ...prev.items],
        revisions: [rev, ...prev.revisions],
      };
    });

    void runMutation(
      `/api/items/${encodeURIComponent(itemId)}`,
      'PATCH',
      { updates, changeSummary },
      hadVotes
        ? `Saved revision for ${target.code} and reset vote tally.`
        : `Saved revision for ${target.code}.`,
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleChangeStatus = (
    itemId: string,
    newStatus: RuleStatus,
    targetItem?: RulesetItem
  ) => {
    if (!currentUser) return;
    if (
      (newStatus === 'Published' || newStatus === 'Archived') &&
      !hasPermission(currentUser, 'publish_ruleset', state.roleDefinitions)
    ) {
      return;
    }
    const target = state.items.find((i) => i.id === itemId) ?? targetItem;
    if (!target || target.status === newStatus) return;

    const canProposerTransitionDraftReview =
      hasPermission(currentUser, 'propose_rules', state.roleDefinitions) &&
      isItemOwner(target, currentUser, state.revisions) &&
      (target.status === 'Draft' || target.status === 'Under Review') &&
      (newStatus === 'Draft' || newStatus === 'Under Review');

    if (
      !canProposerTransitionDraftReview &&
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
    setState((prev) => {
      const existsInState = prev.items.some((i) => i.id === itemId);
      const updatedTarget: RulesetItem = {
        ...target,
        status: newStatus,
        updatedAt: stamp,
        updatedBy: currentUser.name,
      };
      return {
        ...prev,
        items: existsInState
          ? prev.items.map((i) => (i.id === itemId ? updatedTarget : i))
          : [updatedTarget, ...prev.items],
        revisions: [rev, ...prev.revisions],
      };
    });

    const affectsPublishedCatalog =
      newStatus === 'Published' || target.status === 'Published';

    void runMutation(
      `/api/items/${encodeURIComponent(itemId)}/status`,
      'PATCH',
      { status: newStatus },
      `${target.code} moved to ${newStatus}.`,
      { skipBootstrapRefresh: state.dbConfigured && !affectsPublishedCatalog }
    );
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
    void runMutation(
      `/api/items/${encodeURIComponent(itemId)}/vote`,
      'POST',
      { vote },
      undefined,
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleDeleteItem = (itemId: string, targetItem?: RulesetItem) => {
    if (!currentUser) return;
    const target = state.items.find((i) => i.id === itemId) ?? targetItem;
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

    void runMutation(
      `/api/items/${encodeURIComponent(itemId)}`,
      'DELETE',
      undefined,
      `Deleted ${target.code}.`,
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  // Comments & Moderation
  const handleAddComment = (
    itemId: string,
    content: string,
    targetItem?: RulesetItem
  ) => {
    if (!currentUser || !hasPermission(currentUser, 'comment_review', state.roleDefinitions)) return;
    const target = state.items.find((i) => i.id === itemId) ?? targetItem;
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
    void runMutation(
      `/api/items/${encodeURIComponent(itemId)}/comments`,
      'POST',
      { content },
      undefined,
      { skipBootstrapRefresh: state.dbConfigured }
    );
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
    void runMutation(
      `/api/comments/${encodeURIComponent(commentId)}`,
      'PATCH',
      { content: updatedContent, reason },
      'Comment moderated.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const handleDeleteComment = (commentId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'moderate_comments', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      comments: prev.comments.filter((c) => c.id !== commentId),
    }));
    void runMutation(
      `/api/comments/${encodeURIComponent(commentId)}`,
      'DELETE',
      undefined,
      'Comment deleted.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  // History Revert & Delete
  const handleRevertRevision = (
    revisionId: string,
    reason: string,
    targetRevision?: ItemRevision,
    revertibleHint?: boolean
  ) => {
    if (!currentUser || !hasPermission(currentUser, 'undo_revisions', state.roleDefinitions)) return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) return;
    const targetRev = state.revisions.find((r) => r.id === revisionId) ?? targetRevision;
    const isRevertible =
      revertibleHint ??
      (targetRev
        ? canRevertRevision(targetRev, state.revisions, state.items, state.versions)
        : false);
    if (!targetRev || !isRevertible) {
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

    void runMutation(
      `/api/revisions/${encodeURIComponent(revisionId)}/revert`,
      'POST',
      { reason: trimmedReason },
      `Reverted ${targetRev.itemCode} to before v${targetRev.revisionNumber}.`
    );
  };

  const handleDeleteRevision = (revisionId: string) => {
    if (!currentUser || !hasPermission(currentUser, 'delete_items', state.roleDefinitions)) return;
    setState((prev) => ({
      ...prev,
      revisions: prev.revisions.filter((r) => r.id !== revisionId),
    }));
    void runMutation(
      `/api/revisions/${encodeURIComponent(revisionId)}`,
      'DELETE',
      undefined,
      'Revision entry deleted.',
      { skipBootstrapRefresh: state.dbConfigured }
    );
  };

  const clearLegalPathIfActive = useCallback(() => {
    if (resolveLegalPageFromPath(window.location.pathname) !== null) {
      window.history.pushState({}, '', '/');
    }
    setLegalPage(null);
  }, []);

  const openLegalPage = useCallback((page: LegalPageType) => {
    const targetPath = page === 'privacy' ? '/privacy' : '/terms';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setLegalPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Cross-tab helpers
  const handleSelectTab = (tab: NavTab) => {
    clearLegalPathIfActive();
    setFocusedItemId(null);
    setOpenCreateSignal(0);
    setActiveTab(tab);
  };

  const openRulesSubTab = (subTab: string) => {
    clearLegalPathIfActive();
    setFocusedItemId(null);
    setOpenCreateSignal(0);
    setRulesSubTab((subTab === 'rules' ? 'general' : subTab) as RulesSubTab);
    setActiveTab('rules');
  };

  const openSuggestModal = () => {
    if (!currentUser || !hasPermission(currentUser, 'propose_rules', state.roleDefinitions)) {
      setIsAuthOpen(true);
      return;
    }
    clearLegalPathIfActive();
    setFocusedItemId(null);
    setActiveTab('committee');
    setOpenCreateSignal((n) => n + 1);
  };

  const openEditInWorkbench = (item: RulesetItem) => {
    if (!currentUser || !canAccessCommitteePage(currentUser, state.roleDefinitions)) {
      setIsAuthOpen(true);
      return;
    }
    clearLegalPathIfActive();
    setOpenCreateSignal(0);
    setFocusedItemId(item.id);
    setActiveTab('committee');
  };

  if (maintenance?.active) {
    return (
      <MaintenancePage
        message={maintenance.message}
        onRecovered={() => window.location.reload()}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white font-sans text-[#444444]">
      <Navbar
        currentUser={currentUser}
        roleDefinitions={state.roleDefinitions}
        activeTab={activeTab}
        setActiveTab={handleSelectTab}
        onOpenPdfModal={() => {
          if (
            currentUser &&
            hasPermission(currentUser, 'export_pdf', state.roleDefinitions)
          ) {
            setIsPdfOpen(true);
          }
        }}
        onOpenAuth={() => setIsAuthOpen(true)}
        onSignOut={() => {
          void handleSignOut();
        }}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
      />

      <main className="flex-1">
        {legalPage ? (
          <LegalPages
            page={legalPage}
            onNavigateLegal={openLegalPage}
            onBackHome={() => {
              handleSelectTab('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                versions={state.versions}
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
                combatCalls={state.combatCalls}
                gameSignals={state.gameSignals}
                herbs={state.herbs}
                alchemyRecipes={state.alchemyRecipes}
                craftingMaterials={state.craftingMaterials}
                craftingRecipes={state.craftingRecipes}
                skills={state.skills}
                definitionPages={state.definitionPages}
                spellDefinitions={state.spellDefinitions}
                spellTechniques={state.spellTechniques}
                contentPages={state.contentPages}
                contentBlocks={state.contentBlocks}
                imbues={state.imbues}
                lands={state.lands}
                peoples={state.peoples}
                revisions={state.revisions}
                currentUser={currentUser}
                roleDefinitions={state.roleDefinitions}
                subcategoryAccessRules={state.subcategoryAccessRules}
                initialSubTab={rulesSubTab}
                onOpenSuggest={openSuggestModal}
                onEditItem={openEditInWorkbench}
                onCreateItem={handleCreateItem}
                onUpdateItem={handleUpdateItem}
              />
            )}

            {activeTab === 'committee' &&
              currentUser &&
              canAccessCommitteePage(currentUser, state.roleDefinitions) && (
                <CommitteeWorkbench
                  items={state.items}
                  comments={state.comments}
                  revisions={state.revisions}
                  users={state.users}
                  currentUser={currentUser}
                  roleDefinitions={state.roleDefinitions}
                  subcategoryAccessRules={state.subcategoryAccessRules}
                  dbConfigured={state.dbConfigured}
                  refreshSignal={workbenchRefreshSignal}
                  focusedItemId={focusedItemId}
                  openCreateSignal={openCreateSignal}
                  domainData={{
                    skills: state.skills,
                    spellDefinitions: state.spellDefinitions,
                    spellTechniques: state.spellTechniques,
                    contentBlocks: state.contentBlocks,
                    imbues: state.imbues,
                  }}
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

            {activeTab === 'history' &&
              currentUser &&
              canAccessHistoryPage(currentUser, state.roleDefinitions) && (
                <HistoryAuditView
                  revisions={state.revisions}
                  items={state.items}
                  rulesetVersions={state.versions}
                  changelogs={state.changelogs}
                  currentUser={currentUser}
                  roleDefinitions={state.roleDefinitions}
                  dbConfigured={state.dbConfigured}
                  refreshSignal={historyRefreshSignal}
                  domainData={{
                    skills: state.skills,
                    spellDefinitions: state.spellDefinitions,
                    spellTechniques: state.spellTechniques,
                    contentBlocks: state.contentBlocks,
                    imbues: state.imbues,
                  }}
                  onRevertRevision={handleRevertRevision}
                  onDeleteRevision={handleDeleteRevision}
                />
              )}

            {activeTab === 'admin' &&
              currentUser &&
              hasPermission(currentUser, 'manage_users', state.roleDefinitions) && (
                <AdminRoleManager
                  users={state.users}
                  roleDefinitions={state.roleDefinitions}
                  items={state.items}
                  versions={state.versions}
                  currentUser={currentUser}
                  subcategoryAccessRules={state.subcategoryAccessRules}
                  dbConfigured={state.dbConfigured}
                  refreshSignal={adminRefreshSignal}
                  onApproveUser={handleApproveUser}
                  onDenyUser={handleDenyUser}
                  onDeactivateUser={handleDeactivateUser}
                  onReactivateUser={handleReactivateUser}
                  onUpdateUserPlin={handleUpdateUserPlin}
                  onDeleteUser={handleDeleteUser}
                  onToggleUserRole={handleToggleUserRole}
                  onToggleRolePermission={handleToggleRolePermission}
                  onCreateRole={handleCreateRole}
                  onUpdateRoleDescription={handleUpdateRoleDescription}
                  onDeleteRole={handleDeleteRole}
                  onSubcategoryAccessChanged={(rules) => {
                    setState((prev) => ({ ...prev, subcategoryAccessRules: rules }));
                  }}
                  onCanonUpdated={async (msg) => {
                    await refreshBootstrap();
                    notify(msg);
                  }}
                />
              )}
          </>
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
          <nav
            aria-label="Legal"
            className="flex items-center justify-center gap-4 sm:justify-self-end"
          >
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                openLegalPage('privacy');
              }}
              className={`transition-colors hover:text-[#800020] ${
                legalPage === 'privacy' ? 'font-semibold text-[#800020]' : ''
              }`}
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                openLegalPage('terms');
              }}
              className={`transition-colors hover:text-[#800020] ${
                legalPage === 'terms' ? 'font-semibold text-[#800020]' : ''
              }`}
            >
              Terms of Service
            </a>
          </nav>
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

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        isLoading={isBootstrapping}
        dbConfigured={state.dbConfigured}
        authProviders={state.authProviders}
        apiError={bootstrapError}
        pendingNotice={state.pendingNotice}
        onClearNotice={handleClearPendingNotice}
        onAuthCompleted={handleAuthCompleted}
        onOpenLegal={(page) => {
          setIsAuthOpen(false);
          openLegalPage(page);
        }}
      />

      {/* Configurable PDF Export Modal */}
      {currentUser &&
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

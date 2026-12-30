export type Role = string;

export type Permission =
  | 'propose_rules'
  | 'edit_rules'
  | 'approve_rules'
  | 'publish_ruleset'
  | 'view_drafts'
  | 'vote_review'
  | 'comment_review'
  | 'manage_users'
  | 'moderate_comments'
  | 'undo_revisions'
  | 'delete_items'
  | 'export_pdf';

export interface RoleDefinition {
  name: Role;
  description: string;
  permissions: Permission[];
  isSystem?: boolean;
}

export const ALL_PERMISSIONS: Permission[] = [
  'propose_rules',
  'edit_rules',
  'approve_rules',
  'publish_ruleset',
  'view_drafts',
  'vote_review',
  'comment_review',
  'manage_users',
  'moderate_comments',
  'undo_revisions',
  'delete_items',
  'export_pdf',
];

export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  {
    label: 'Rules & Drafting',
    permissions: ['propose_rules', 'edit_rules', 'view_drafts', 'export_pdf'],
  },
  {
    label: 'Committee Review',
    permissions: ['vote_review', 'comment_review', 'approve_rules', 'publish_ruleset'],
  },
  {
    label: 'Moderation & Audit',
    permissions: ['moderate_comments', 'undo_revisions', 'delete_items'],
  },
  {
    label: 'Administration',
    permissions: ['manage_users'],
  },
];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  Admin: [...ALL_PERMISSIONS],
  Committee: [
    'propose_rules',
    'edit_rules',
    'approve_rules',
    'view_drafts',
    'vote_review',
    'comment_review',
  ],
  Referee: ['propose_rules', 'view_drafts', 'comment_review'],
  Moderator: [
    'view_drafts',
    'comment_review',
    'manage_users',
    'moderate_comments',
    'undo_revisions',
    'delete_items',
  ],
  Player: ['comment_review'],
};

export const ALL_ROLES: Role[] = ['Admin', 'Committee', 'Referee', 'Moderator', 'Player'];

export const DEFAULT_ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    name: 'Admin',
    description: 'Full access to ruleset editions, user accounts, roles, and moderation.',
    permissions: [...ROLE_PERMISSIONS.Admin],
    isSystem: true,
  },
  {
    name: 'Committee',
    description: 'Drafts, edits, reviews, votes on, and approves ruleset changes.',
    permissions: [...ROLE_PERMISSIONS.Committee],
    isSystem: true,
  },
  {
    name: 'Referee',
    description: 'Spelleider role able to inspect drafts, suggest rulings, and add feedback.',
    permissions: [...ROLE_PERMISSIONS.Referee],
    isSystem: true,
  },
  {
    name: 'Moderator',
    description: 'Approves registrations, moderates comments, reverts revisions, and cleans up entries.',
    permissions: [...ROLE_PERMISSIONS.Moderator],
    isSystem: true,
  },
  {
    name: 'Player',
    description: 'Standard member access to published rules, calculators, and comments.',
    permissions: [...ROLE_PERMISSIONS.Player],
    isSystem: true,
  },
];

export const ALL_PERMISSION_LABELS: Record<Permission, string> = {
  propose_rules: 'Propose Drafts & Suggestions',
  edit_rules: 'Edit Ruleset Items',
  approve_rules: 'Approve & Publish Transitions',
  publish_ruleset: 'Promote & Release Editions',
  view_drafts: 'Inspect Draft & Review Canon',
  vote_review: 'Cast Committee Review Votes',
  comment_review: 'Post Review Commentary',
  manage_users: 'Approve Accounts & Assign Roles',
  moderate_comments: 'Redact & Moderate Comments',
  undo_revisions: 'Revert Item Revisions',
  delete_items: 'Delete Erroneous Items & Logs',
  export_pdf: 'Publish Rulebook PDFs',
};

export function getUserPermissions(
  roles: Role[],
  roleDefinitions?: RoleDefinition[]
): Permission[] {
  const set = new Set<Permission>();
  const defs = roleDefinitions ?? DEFAULT_ROLE_DEFINITIONS;
  for (const role of roles) {
    const match = defs.find((d) => d.name === role);
    const perms = match ? match.permissions : ROLE_PERMISSIONS[role] ?? [];
    for (const perm of perms) {
      set.add(perm);
    }
  }
  return Array.from(set);
}

export function hasRole(user: User | null | undefined, role: Role): boolean {
  if (!user) return false;
  return user.roles.includes(role);
}

export function hasAnyRole(user: User | null | undefined, roles: Role[]): boolean {
  if (!user) return false;
  return roles.some((role) => user.roles.includes(role));
}

export function hasPermission(
  user: User | null | undefined,
  permission: Permission,
  roleDefinitions?: RoleDefinition[]
): boolean {
  if (!user) return false;
  return getUserPermissions(user.roles, roleDefinitions).includes(permission);
}

export function getManageablePermissions(
  actor: User | null | undefined,
  roleDefinitions?: RoleDefinition[]
): Set<Permission> {
  if (!actor) return new Set();
  if (hasRole(actor, 'Admin')) {
    return new Set(ALL_PERMISSIONS);
  }
  return new Set(getUserPermissions(actor.roles, roleDefinitions));
}

export function canManageRoleDefinition(
  actor: User | null | undefined,
  targetRoleName: Role,
  roleDefinitions?: RoleDefinition[]
): boolean {
  if (!actor || !hasPermission(actor, 'manage_users', roleDefinitions)) return false;
  if (hasRole(actor, 'Admin')) return true;
  if (targetRoleName === 'Admin') return false;
  const defs = roleDefinitions ?? DEFAULT_ROLE_DEFINITIONS;
  const targetDef = defs.find((d) => d.name === targetRoleName);
  const targetPerms = targetDef
    ? targetDef.permissions
    : ROLE_PERMISSIONS[targetRoleName] ?? [];
  const actorPerms = getManageablePermissions(actor, defs);
  return targetPerms.every((p) => actorPerms.has(p));
}

export function canManageTargetUser(
  actor: User | null | undefined,
  targetUser: Pick<User, 'id' | 'roles'> | null | undefined,
  roleDefinitions?: RoleDefinition[]
): boolean {
  if (!actor || !targetUser || !hasPermission(actor, 'manage_users', roleDefinitions)) {
    return false;
  }
  if (hasRole(actor, 'Admin')) return true;
  if (targetUser.roles.includes('Admin')) return false;
  const actorPerms = getManageablePermissions(actor, roleDefinitions);
  const targetPerms = getUserPermissions(targetUser.roles, roleDefinitions);
  return targetPerms.every((p) => actorPerms.has(p));
}

export function isRefereeOnlyDraftViewer(
  user: User | null | undefined,
  roleDefinitions?: RoleDefinition[]
): boolean {
  if (!user) return false;
  if (!hasPermission(user, 'view_drafts', roleDefinitions)) return false;
  const perms = getUserPermissions(user.roles, roleDefinitions);
  const elevatedReviewOrAdminPerms: Permission[] = [
    'edit_rules',
    'approve_rules',
    'publish_ruleset',
    'vote_review',
    'moderate_comments',
    'undo_revisions',
    'delete_items',
    'manage_users',
  ];
  return !elevatedReviewOrAdminPerms.some((p) => perms.includes(p));
}

export function isItemOwner(
  item: RulesetItem,
  user: User | null | undefined,
  revisions: ItemRevision[] = []
): boolean {
  if (!user) return false;
  if (item.createdById === user.id) return true;
  const createdRevision = revisions.find(
    (r) => r.itemId === item.id && r.changeType === 'Created'
  );
  if (createdRevision?.authorId === user.id) return true;
  return !item.createdById && !createdRevision && item.updatedBy === user.name;
}

export function isCustomImbueItem(item: Pick<RulesetItem, 'code' | 'tags'>): boolean {
  return (
    item.code.toUpperCase().startsWith('VA-IMB-CUST-') ||
    item.tags.some(
      (t) =>
        t.toLowerCase() === 'custom imbue' ||
        t.toLowerCase() === 'custom imbue inscriptions'
    )
  );
}

export interface SubcategoryAccessRule {
  subcategoryKey: string;
  allowedRoles: Role[];
  updatedByName: string;
  updatedAt: string;
}

export interface SubcategoryAccessOption {
  key: string;
  group: string;
  label: string;
}

export const RULES_SUBCATEGORY_OPTIONS: SubcategoryAccessOption[] = [
  { key: 'general-definitions', group: 'General', label: 'Definitions' },
  { key: 'calls', group: 'Core Rules', label: 'Calls & Signals' },
  { key: 'skills-points', group: 'Skills', label: 'Skill Points' },
  { key: 'skills-definitions', group: 'Skills', label: 'Definitions' },
  { key: 'skills-basic', group: 'Skills', label: 'Basic Skills' },
  { key: 'skills-extra', group: 'Skills', label: 'Extra Skills' },
  { key: 'spells-types', group: 'Spells & Techniques', label: 'Spell Casting' },
  { key: 'spells-definitions', group: 'Spells & Techniques', label: 'Definitions' },
  { key: 'spells-basic', group: 'Spells & Techniques', label: 'Basic Spells' },
  { key: 'spells-extra', group: 'Spells & Techniques', label: 'Extra Spells' },
  { key: 'techniques-basic', group: 'Spells & Techniques', label: 'Basic Techniques' },
  { key: 'techniques-extra', group: 'Spells & Techniques', label: 'Extra Techniques' },
  { key: 'armour-calc', group: 'Tools', label: 'Armor Calculator' },
  { key: 'character-builder', group: 'Tools', label: 'Character Builder' },
  { key: 'alchemy', group: 'Loresheets', label: 'Alchemy & Herbs' },
  { key: 'crafting', group: 'Loresheets', label: 'Crafting' },
  { key: 'imbues-howto', group: 'Imbues', label: 'How to...' },
  { key: 'imbues-definitions', group: 'Imbues', label: 'Definitions' },
  { key: 'imbues-basic', group: 'Imbues', label: 'Basic Imbues' },
  { key: 'imbues-custom', group: 'Imbues', label: 'Custom Imbues' },
  { key: 'lands', group: 'World & Campaign', label: 'Lands & Armies' },
];

export function normalizeAllowedRoles(roles: readonly Role[]): Role[] {
  const unique = new Set<Role>(['Admin']);
  for (const raw of roles) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed) unique.add(trimmed);
    }
  }
  return Array.from(unique);
}

export const DEFAULT_SUBCATEGORY_ACCESS_RULES: SubcategoryAccessRule[] = [
  {
    subcategoryKey: 'imbues-custom',
    allowedRoles: ['Admin', 'Committee', 'Moderator'],
    updatedByName: 'Codex Canon',
    updatedAt: '',
  },
];

export function getAllowedRolesForSubcategory(
  subcategoryKey: string,
  accessRules?: SubcategoryAccessRule[]
): Role[] {
  if (!accessRules) return [];
  const match = accessRules.find((r) => r.subcategoryKey === subcategoryKey);
  return match ? normalizeAllowedRoles(match.allowedRoles) : [];
}

export function canAccessSubcategory(
  subcategoryKey: string,
  user: User | null | undefined,
  accessRules?: SubcategoryAccessRule[]
): boolean {
  const allowedRoles = getAllowedRolesForSubcategory(subcategoryKey, accessRules);
  if (allowedRoles.length === 0) return true;
  if (!user) return false;
  if (user.roles.includes('Admin')) return true;
  return allowedRoles.some((role) => user.roles.includes(role));
}

export function getRestrictedSubcategoriesForUser(
  user: User | null | undefined,
  accessRules?: SubcategoryAccessRule[]
): string[] {
  if (!accessRules || accessRules.length === 0) return [];
  if (user?.roles.includes('Admin')) return [];
  return accessRules
    .filter((rule) => !canAccessSubcategory(rule.subcategoryKey, user, accessRules))
    .map((rule) => rule.subcategoryKey);
}

export function canInspectCustomImbues(
  user: User | null | undefined,
  accessRules?: SubcategoryAccessRule[]
): boolean {
  if (accessRules) {
    return canAccessSubcategory('imbues-custom', user, accessRules);
  }
  if (!user) return false;
  return hasAnyRole(user, ['Admin', 'Committee', 'Moderator']);
}

export function getItemSubcategoryKey(
  item: Pick<RulesetItem, 'code' | 'category' | 'itemKind' | 'sourceBook' | 'tags'>
): string {
  if (isCustomImbueItem(item)) return 'imbues-custom';
  const upperCode = item.code.toUpperCase();
  const tagsLower = item.tags.map((t) => t.toLowerCase());
  const sourceLower = (item.sourceBook || '').toLowerCase();

  if (item.itemKind === 'imbue' || upperCode.startsWith('VA-IMB-')) {
    if (upperCode.startsWith('VA-IMB-DOC-')) return 'imbues-howto';
    if (upperCode.startsWith('VA-IMBDEF-')) return 'imbues-definitions';
    return 'imbues-basic';
  }
  if (
    item.itemKind === 'combat_call' ||
    item.itemKind === 'game_signal' ||
    upperCode.startsWith('VA-CALL-') ||
    upperCode.startsWith('VA-SIG-')
  ) {
    return 'calls';
  }
  if (
    item.itemKind === 'herb' ||
    item.itemKind === 'alchemy_recipe' ||
    upperCode.startsWith('VA-HERB-') ||
    upperCode.startsWith('VA-ALC-')
  ) {
    return 'alchemy';
  }
  if (
    item.itemKind === 'crafting_material' ||
    item.itemKind === 'crafting_recipe' ||
    upperCode.startsWith('VA-MAT-') ||
    upperCode.startsWith('VA-CRF-')
  ) {
    return 'crafting';
  }
  if (
    item.itemKind === 'land' ||
    item.itemKind === 'people' ||
    upperCode.startsWith('VA-LAND-') ||
    upperCode.startsWith('VA-PEO-')
  ) {
    return 'lands';
  }
  if (item.itemKind === 'skill' || upperCode.startsWith('VA-SKL-')) {
    return tagsLower.includes('extra skills') || sourceLower.includes('extra')
      ? 'skills-extra'
      : 'skills-basic';
  }
  if (item.itemKind === 'spell_definition') {
    if (upperCode.startsWith('VA-SPT-')) return 'spells-types';
    if (upperCode.startsWith('VA-GENDEF-')) return 'general-definitions';
    if (upperCode.startsWith('VA-SKDEF-')) return 'skills-definitions';
    if (upperCode.startsWith('VA-IMBDEF-')) return 'imbues-definitions';
    return 'spells-definitions';
  }
  if (
    item.itemKind === 'spell_technique' ||
    upperCode.startsWith('VA-SPL-') ||
    upperCode.startsWith('VA-TEC-')
  ) {
    const isTech =
      upperCode.startsWith('VA-TEC-') ||
      tagsLower.includes('technique') ||
      tagsLower.includes('techniques') ||
      sourceLower.includes('techniek');
    const isExtra = tagsLower.includes('extra') || sourceLower.includes('extra');
    if (isTech) return isExtra ? 'techniques-extra' : 'techniques-basic';
    return isExtra ? 'spells-extra' : 'spells-basic';
  }
  if (item.itemKind === 'content_block') {
    const pageTag = item.tags.find((t) => t.startsWith('page:'));
    if (pageTag) {
      const slug = pageTag.slice('page:'.length).trim().toLowerCase();
      if (slug) return slug;
    }
    if (upperCode.startsWith('VA-IMB-DOC-') || sourceLower.includes('imbue')) {
      return 'imbues-howto';
    }
    return 'skills-points';
  }

  switch (item.category) {
    case 'Armour':
      return 'armour-calc';
    case 'Alchemie':
      return 'alchemy';
    case 'Ambacht & Imbues':
      return tagsLower.includes('crafting') ? 'crafting' : 'imbues-basic';
    case 'Landerijen & Legers':
      return 'lands';
    case 'Vaardigheden':
      return 'skills-basic';
    case 'Spreuken & Technieken':
      return 'spells-basic';
    default:
      return 'general-definitions';
  }
}

export function canInspectItem(
  item: RulesetItem,
  user: User | null | undefined,
  roleDefinitions?: RoleDefinition[],
  revisions: ItemRevision[] = [],
  accessRules?: SubcategoryAccessRule[]
): boolean {
  if (isCustomImbueItem(item) && !canInspectCustomImbues(user, accessRules)) {
    return false;
  }
  if (accessRules && !canAccessSubcategory(getItemSubcategoryKey(item), user, accessRules)) {
    return false;
  }
  if (item.status !== 'Draft' && item.status !== 'Under Review') return true;
  if (!hasPermission(user, 'view_drafts', roleDefinitions)) return false;
  if (isRefereeOnlyDraftViewer(user, roleDefinitions)) {
    return isItemOwner(item, user, revisions);
  }
  return true;
}

export function canAccessCommitteePage(
  user: User | null | undefined,
  roleDefinitions?: RoleDefinition[]
): boolean {
  if (!user) return false;
  return (
    hasAnyRole(user, ['Admin', 'Committee', 'Referee', 'Moderator']) ||
    hasPermission(user, 'propose_rules', roleDefinitions) ||
    hasPermission(user, 'edit_rules', roleDefinitions) ||
    hasPermission(user, 'approve_rules', roleDefinitions) ||
    hasPermission(user, 'publish_ruleset', roleDefinitions) ||
    hasPermission(user, 'view_drafts', roleDefinitions) ||
    hasPermission(user, 'vote_review', roleDefinitions)
  );
}

export function canAccessHistoryPage(
  user: User | null | undefined,
  roleDefinitions?: RoleDefinition[]
): boolean {
  if (!user) return false;
  return (
    canAccessCommitteePage(user, roleDefinitions) ||
    hasPermission(user, 'undo_revisions', roleDefinitions) ||
    hasPermission(user, 'delete_items', roleDefinitions) ||
    hasPermission(user, 'manage_users', roleDefinitions)
  );
}

export function canRevertRevision(
  revision: ItemRevision,
  allRevisions: ItemRevision[],
  items: RulesetItem[],
  versions: RulesetVersion[] = []
): boolean {
  if (!revision.previousSnapshot || revision.reverted || revision.changeType === 'Reverted') {
    return false;
  }

  const linkedItem = items.find((i) => i.id === revision.itemId);
  if (!linkedItem) return false;
  if (linkedItem.status === 'Archived') return false;
  if (revision.rulesetVersion !== linkedItem.version) return false;

  const itemRevisions = allRevisions.filter((r) => r.itemId === revision.itemId);
  if (itemRevisions.length === 0) return false;
  const maxRevisionNumber = Math.max(...itemRevisions.map((r) => r.revisionNumber));
  if (revision.revisionNumber !== maxRevisionNumber) return false;

  if (versions.length > 0) {
    const versionEntry = versions.find((v) => v.version === revision.rulesetVersion);
    if (versionEntry?.status === 'Archived') return false;
    const currentWorkingVersion =
      versions.find((v) => v.status === 'Draft')?.version ??
      versions.find((v) => v.status === 'Active')?.version ??
      versions[0].version;
    if (versionEntry && revision.rulesetVersion !== currentWorkingVersion) {
      return false;
    }
  }

  return true;
}

export type UserStatus = 'Active' | 'Pending' | 'Denied' | 'Inactive';

export interface User {
  id: string;
  name: string;
  email: string;
  plin?: string;
  roles: Role[];
  status: UserStatus;
  createdAt: string;
  lastActive?: string;
}

export type AdminUserSortKey = 'name' | 'plin' | 'status' | 'roles' | 'perms';

export interface PaginatedAdminUsersResponse {
  users: User[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  pendingUsers: User[];
  roleCounts: Record<string, number>;
}

export interface AdminAuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action:
    | 'user_approved'
    | 'user_denied'
    | 'user_deactivated'
    | 'user_reactivated'
    | 'user_deleted'
    | 'user_plin_updated'
    | 'user_roles_changed'
    | 'role_created'
    | 'role_updated'
    | 'role_deleted'
    | 'subcategory_access_updated'
    | 'subcategory_access_removed';
  targetType: 'user' | 'role' | 'subcategory';
  targetId: string;
  targetLabel: string;
  details: string;
  createdAt: string;
}

export type RuleStatus = 'Draft' | 'Under Review' | 'Approved' | 'Published' | 'Archived';

export const ALL_RULE_STATUSES: RuleStatus[] = [
  'Draft',
  'Under Review',
  'Approved',
  'Published',
  'Archived',
];

export type RuleCategory =
  | 'Spelregels'
  | 'Armour'
  | 'Vaardigheden'
  | 'Spreuken & Technieken'
  | 'Alchemie'
  | 'Ambacht & Imbues'
  | 'Landerijen & Legers';

export const ALL_RULE_CATEGORIES: RuleCategory[] = [
  'Spelregels',
  'Armour',
  'Vaardigheden',
  'Spreuken & Technieken',
  'Alchemie',
  'Ambacht & Imbues',
  'Landerijen & Legers',
];

export type RuleItemKind =
  | 'rule'
  | 'skill'
  | 'combat_call'
  | 'game_signal'
  | 'spell_definition'
  | 'spell_technique'
  | 'content_block'
  | 'herb'
  | 'alchemy_recipe'
  | 'crafting_material'
  | 'crafting_recipe'
  | 'imbue'
  | 'land'
  | 'people';

export interface RulesetItem {
  id: string;
  code: string;
  titleNl: string;
  titleEn: string;
  category: RuleCategory;
  itemKind?: RuleItemKind;
  sourceBook: string;
  importBatchId?: string;
  version: string;
  status: RuleStatus;
  contentNl: string;
  contentEn: string;
  tags: string[];
  updatedAt: string;
  updatedBy: string;
  createdById?: string;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  votedBy?: Record<string, 'for' | 'against' | 'abstain'>;
  commentCount?: number;
}

export type WorkbenchSortKey =
  | 'code'
  | 'title'
  | 'status'
  | 'category'
  | 'votes'
  | 'version'
  | 'updatedAt';

export interface PaginatedItemsResponse {
  items: RulesetItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  editions: string[];
}

export interface ItemProposerInfo {
  name: string;
  roles: Role[];
  timestamp: string;
}

export interface ItemDetailResponse {
  item: RulesetItem;
  comments: CommitteeComment[];
  revisions: ItemRevision[];
  proposer: ItemProposerInfo;
  relatedItems: RulesetItem[];
}

export interface RulesetVersion {
  id: string;
  version: string;
  title: string;
  status: 'Active' | 'Draft' | 'Archived';
  releaseDate: string;
  summary: string;
  editorName: string;
}

export interface CommitteeComment {
  id: string;
  itemId: string;
  authorId: string;
  authorName: string;
  authorRoles: Role[];
  content: string;
  originalContent?: string;
  createdAt: string;
  moderated?: boolean;
  moderatedBy?: string;
  moderatedReason?: string;
  moderatedAt?: string;
}

export type RevisionChangeType =
  | 'Created'
  | 'Content Edit'
  | 'Status Change'
  | 'Approved'
  | 'Published'
  | 'Reverted'
  | 'Deleted';

export interface ItemRevision {
  id: string;
  itemId: string;
  itemCode: string;
  itemTitle: string;
  rulesetVersion: string;
  revisionNumber: number;
  changeType: RevisionChangeType;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  previousSnapshot?: Partial<RulesetItem>;
  authorId: string;
  authorName: string;
  authorRoles: Role[];
  createdAt: string;
  reverted?: boolean;
  revertedBy?: string;
  revertReason?: string;
}

export type RevisionSortKey =
  | 'itemCode'
  | 'itemTitle'
  | 'changeType'
  | 'rulesetVersion'
  | 'authorName'
  | 'createdAt';

export type ChangelogSortKey =
  | 'rulesetVersion'
  | 'title'
  | 'highlights'
  | 'authorName'
  | 'releaseDate';

export interface RulesetChangelog {
  id: string;
  rulesetVersion: string;
  releaseDate: string;
  title: string;
  authorName: string;
  summary: string;
  changedItemCodes: string[];
  highlights: {
    code: string;
    category: RuleCategory;
    note: string;
    type: 'Added' | 'Modified' | 'Deprecated' | 'Balanced';
  }[];
}

export interface PaginatedRevisionsResponse {
  revisions: ItemRevision[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  versions: string[];
  authors: string[];
}

export interface RevisionDetailResponse {
  revision: ItemRevision;
  isRevertible: boolean;
  linkedItem: RulesetItem | null;
  relatedItems: RulesetItem[];
}

export interface PaginatedChangelogsResponse {
  changelogs: RulesetChangelog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  versions: string[];
}

export interface LandInfo {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  id: string;
  name: string;
  realm: string;
  rulerTitle: string;
  ownerBenefit: string;
  repBenefit: string;
  produces: string[];
  armyStrength: string;
  specialNotes: string;
}

export interface PeopleInfo {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  id: string;
  name: string;
  homeland: string;
  primaryProduce: string;
  traits: string;
}

export interface CombatCall {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  name: string;
  damageOrDuration: string;
  damageOrDurationEn: string;
  type: 'Direct' | 'Enchantment' | 'Modifier' | 'Response';
  mindAffecting: boolean;
  descriptionNl: string;
  descriptionEn: string;
}

export interface GameSignal {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  name: string;
  whoCanCall: string;
  descriptionNl: string;
  descriptionEn: string;
}

export interface HerbInfo {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  name: string;
  rarity: 'Common' | 'Scarce' | 'Rare';
  primarySkill: string;
  replacesInspirationAt: number | null;
  loreNl: string;
  loreEn: string;
}

export interface AlchemyRecipe {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  id: string;
  skillId: string;
  skill: 'Genezende Dranken' | 'Kruiden Elixers' | 'Magische Elixers' | 'Hallucinerende Elixers' | 'Giffen';
  tier: 'A' | 'B' | 'C';
  name: string;
  inspiration: number;
  herbs: string[];
  effectNl: string;
  effectEn: string;
}

export interface CraftingMaterial {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  name: string;
  rarity?: 'Common' | 'Scarce' | 'Rare' | null;
  inspirationCost: number;
  imbueCap: number;
  requiredSkill: string;
  skillId?: string;
  notesNl?: string;
  notesEn?: string;
}

export interface MundaneCraftRecipe {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  id: string;
  name: string;
  requiredSkill: string;
  skillId: string;
  cost: string;
  effectNl: string;
  effectEn: string;
}

export type ImbueType = 'Rune' | 'Glyph' | 'Both';

export interface ImbueInscription {
  itemId?: string;
  code?: string;
  status?: RuleStatus;
  isCustom?: boolean;
  name: string;
  nameEn: string;
  type: ImbueType;
  costText: string;
  effectNl: string;
  effectEn: string;
  requirementsNl: string;
  requirementsEn: string;
  callId?: string | null;
  categoryGroupDefId?: string | null;
}

export type CanonImportMode = 'additive' | 'upsert';

export interface CombatCallSnapshot {
  id: string;
  code: string;
  name: string;
  callType: CombatCall['type'];
  damageOrDurationNl: string;
  damageOrDurationEn: string;
  mindAffecting: boolean;
  descriptionNl: string;
  descriptionEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface GameSignalSnapshot {
  id: string;
  code: string;
  name: string;
  whoCanCall: string;
  descriptionNl: string;
  descriptionEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface HerbSnapshot {
  id: string;
  code: string;
  name: string;
  rarity: HerbInfo['rarity'];
  primarySkill: string;
  replacesInspirationAt: number | null;
  loreNl: string;
  loreEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface AlchemyRecipeHerbSnapshot {
  herbName: string;
  quantity: number;
  herbId?: string | null;
}

export interface AlchemyRecipeSnapshot {
  id: string;
  code: string;
  name: string;
  skillId: string;
  skill: AlchemyRecipe['skill'];
  tier: AlchemyRecipe['tier'];
  inspiration: number;
  herbs: AlchemyRecipeHerbSnapshot[];
  effectNl: string;
  effectEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface CraftingMaterialSnapshot {
  id: string;
  code: string;
  name: string;
  rarity: CraftingMaterial['rarity'];
  inspirationCost: number;
  imbueCap: number;
  requiredSkill: string;
  skillId?: string | null;
  notesNl: string;
  notesEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface CraftingRecipeMaterialSnapshot {
  materialName: string;
  quantity: number;
  quantityExpr?: string | null;
  materialId?: string | null;
}

export interface CraftingRecipeSnapshot {
  id: string;
  code: string;
  name: string;
  requiredSkill: string;
  skillId: string;
  cost: string;
  materials: CraftingRecipeMaterialSnapshot[];
  effectNl: string;
  effectEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface SkillSnapshot {
  id: string;
  code: string;
  skillCategory: 'basic' | 'extra';
  skillCategoryNl: string;
  skillCategoryEn: string;
  baseNameNl: string;
  baseNameEn: string;
  skillLevel?: 'A' | 'B' | 'C' | 'D' | null;
  nameSuffixNl: string;
  nameSuffixEn: string;
  nameNl: string;
  nameEn: string;
  costPoints: number;
  prerequisiteSkillIds: string[];
  requirementsNl: string;
  requirementsEn: string;
  descriptionNl: string;
  descriptionEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface DefinitionPageSnapshot {
  slug: string;
  definitionGroup: string;
  category: RuleCategory;
  titleNl: string;
  titleEn: string;
  subtitleNl: string;
  subtitleEn: string;
  codePrefix: string;
  sortOrder: number;
}

export interface SpellDefinitionSnapshot {
  id: string;
  code: string;
  pageSlug?: string;
  definitionGroup: string;
  name: string;
  nameEn?: string;
  ruleCategory: string;
  summaryNl: string;
  summaryEn: string;
  descriptionNl: string;
  descriptionEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface SpellTechniqueSnapshot {
  id: string;
  code: string;
  kind: 'spells' | 'techniques';
  tier: 'basic' | 'extra';
  skillId?: string | null;
  nameNl: string;
  nameEn: string;
  level: 1 | 2 | 3 | 4;
  manaCost: number;
  incantationPart1: string;
  incantationPart2: string;
  descriptionNl: string;
  descriptionEn: string;
  spellTypes: string[];
  rangeDefId?: string | null;
  rangeNl: string;
  rangeEn: string;
  durationDefId?: string | null;
  durationNl: string;
  durationEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface ContentPageSnapshot {
  slug: string;
  category: RuleCategory;
  titleNl: string;
  titleEn: string;
  subtitleNl: string;
  subtitleEn: string;
  codePrefix: string;
  sortOrder: number;
}

export interface ContentBlockSnapshot {
  id: string;
  pageSlug: string;
  code: string;
  blockType: 'header' | 'paragraph' | 'callout' | 'note' | 'list';
  titleNl: string;
  titleEn: string;
  contentNl: string;
  contentEn: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  insertAfterCode?: string | null;
  tags: string[];
}

export interface ImbueSnapshot {
  id: string;
  code: string;
  isCustom: boolean;
  name: string;
  nameEn: string;
  imbueType: ImbueType;
  costText: string;
  effectNl: string;
  effectEn: string;
  requirementsNl: string;
  requirementsEn: string;
  callId?: string | null;
  categoryGroupDefId?: string | null;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface LandSnapshot {
  id: string;
  code: string;
  name: string;
  realm: string;
  rulerTitle: string;
  ownerBenefit: string;
  repBenefit: string;
  produces: string[];
  armyStrength: string;
  specialNotes: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface PeopleSnapshot {
  id: string;
  code: string;
  name: string;
  homeland: string;
  primaryProduce: string;
  traits: string;
  category: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  tags: string[];
}

export interface CodexCanonSnapshot {
  schemaVersion: 1;
  exportedAt: string;
  exportedBy: string;
  includeNonPublishedItems: boolean;
  data: {
    roleDefinitions: RoleDefinition[];
    versions: RulesetVersion[];
    changelogs: RulesetChangelog[];
    items: RulesetItem[];
    combatCalls?: CombatCallSnapshot[];
    gameSignals?: GameSignalSnapshot[];
    herbs?: HerbSnapshot[];
    alchemyRecipes?: AlchemyRecipeSnapshot[];
    craftingMaterials?: CraftingMaterialSnapshot[];
    craftingRecipes?: CraftingRecipeSnapshot[];
    skills?: SkillSnapshot[];
    definitionPages?: DefinitionPageSnapshot[];
    definitions?: SpellDefinitionSnapshot[];
    spellDefinitions?: SpellDefinitionSnapshot[];
    spellTechniques?: SpellTechniqueSnapshot[];
    contentPages?: ContentPageSnapshot[];
    contentBlocks?: ContentBlockSnapshot[];
    imbues?: ImbueSnapshot[];
    lands?: LandSnapshot[];
    peoples?: PeopleSnapshot[];
    subcategoryAccessRules?: SubcategoryAccessRule[];
  };
}

export interface CanonSyncResult {
  rolesAdded: number;
  versionsAdded: number;
  itemsAdded: number;
  changelogsAdded: number;
}

export interface CanonImportSummary {
  dryRun: boolean;
  mode: CanonImportMode;
  importBatchId?: string;
  rolesAdded: number;
  rolesUpdated: number;
  rolesSkipped: number;
  versionsAdded: number;
  versionsUpdated: number;
  versionsSkipped: number;
  changelogsAdded: number;
  changelogsUpdated: number;
  changelogsSkipped: number;
  itemsAdded: number;
  itemsUpdated: number;
  itemsSkipped: number;
  pageAccessAdded: number;
  pageAccessUpdated: number;
  pageAccessSkipped: number;
}

export interface DbColumnSchema {
  name: string;
  dataType: string;
  udtName: string;
  nullable: boolean;
  defaultValue: string | null;
}

export interface DbConstraintSchema {
  name: string;
  type: string;
  definition: string;
}

export interface DbIndexSchema {
  name: string;
  definition: string;
}

export interface DbTableSchema {
  name: string;
  rowCount: number;
  columns: DbColumnSchema[];
  constraints: DbConstraintSchema[];
  indexes: DbIndexSchema[];
}

export interface DbSchemaReport {
  inspectedAt: string;
  schema: string;
  environment: string;
  tableCount: number;
  totalRows: number;
  tables: DbTableSchema[];
}

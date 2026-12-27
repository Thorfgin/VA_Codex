import { boolean, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type {
  CombatCall,
  Permission,
  RevisionChangeType,
  Role,
  RuleCategory,
  RuleItemKind,
  RuleStatus,
  RulesetChangelog,
  RulesetItem,
  UserStatus,
} from '../types.js';

export const ruleCategoriesTable = pgTable('rule_categories', {
  slug: text('slug').primaryKey(),
  labelNl: text('label_nl').notNull(),
  labelEn: text('label_en').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isSystem: boolean('is_system').notNull().default(true),
});

export const importBatchesTable = pgTable('import_batches', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  mode: text('mode').notNull(),
  importedById: text('imported_by_id').notNull(),
  importedByName: text('imported_by_name').notNull(),
  itemsAdded: integer('items_added').notNull().default(0),
  itemsUpdated: integer('items_updated').notNull().default(0),
  itemsSkipped: integer('items_skipped').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const roleDefinitionsTable = pgTable('role_definitions', {
  name: text('name').primaryKey(),
  description: text('description').notNull(),
  permissions: jsonb('permissions').$type<Permission[]>().notNull(),
  isSystem: boolean('is_system').notNull().default(false),
});

export const usersTable = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  plin: text('plin'),
  authProvider: text('auth_provider').notNull().default('google'),
  authSubject: text('auth_subject'),
  roles: jsonb('roles').$type<Role[]>().notNull(),
  status: text('status').$type<UserStatus>().notNull().default('Pending'),
  createdAt: text('created_at').notNull(),
  lastActive: text('last_active'),
});

export const userSessionsTable = pgTable('user_sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => usersTable.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const rulesetVersionsTable = pgTable('ruleset_versions', {
  id: text('id').primaryKey(),
  version: text('version').notNull(),
  title: text('title').notNull(),
  status: text('status').$type<'Active' | 'Draft' | 'Archived'>().notNull(),
  releaseDate: text('release_date').notNull(),
  summary: text('summary').notNull(),
  editorName: text('editor_name').notNull(),
});

export const rulesetItemsTable = pgTable('ruleset_items', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  titleNl: text('title_nl').notNull(),
  titleEn: text('title_en').notNull(),
  category: text('category').$type<RuleCategory>().notNull(),
  itemKind: text('item_kind').$type<RuleItemKind>().notNull().default('rule'),
  sourceBook: text('source_book').notNull(),
  importBatchId: text('import_batch_id'),
  version: text('version').notNull(),
  status: text('status').$type<RuleStatus>().notNull(),
  contentNl: text('content_nl').notNull(),
  contentEn: text('content_en').notNull(),
  tags: jsonb('tags').$type<string[]>().notNull(),
  updatedAt: text('updated_at').notNull(),
  updatedBy: text('updated_by').notNull(),
  createdById: text('created_by_id'),
  votesFor: integer('votes_for').notNull().default(0),
  votesAgainst: integer('votes_against').notNull().default(0),
  votesAbstain: integer('votes_abstain').notNull().default(0),
  votedBy: jsonb('voted_by').$type<Record<string, 'for' | 'against' | 'abstain'>>().notNull(),
});

export const combatCallDetailsTable = pgTable('combat_call_details', {
  itemId: text('item_id')
    .primaryKey()
    .references(() => rulesetItemsTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  damageOrDuration: text('damage_or_duration').notNull(),
  damageOrDurationEn: text('damage_or_duration_en').notNull(),
  callType: text('call_type').$type<CombatCall['type']>().notNull(),
  mindAffecting: boolean('mind_affecting').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const gameSignalDetailsTable = pgTable('game_signal_details', {
  itemId: text('item_id')
    .primaryKey()
    .references(() => rulesetItemsTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  whoCanCall: text('who_can_call').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const itemRevisionsTable = pgTable('item_revisions', {
  id: text('id').primaryKey(),
  itemId: text('item_id').notNull(),
  itemCode: text('item_code').notNull(),
  itemTitle: text('item_title').notNull(),
  rulesetVersion: text('ruleset_version').notNull(),
  revisionNumber: integer('revision_number').notNull(),
  changeType: text('change_type').$type<RevisionChangeType>().notNull(),
  summary: text('summary').notNull(),
  beforeValue: text('before_value'),
  afterValue: text('after_value'),
  previousSnapshot: jsonb('previous_snapshot').$type<Partial<RulesetItem>>(),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  authorRoles: jsonb('author_roles').$type<Role[]>().notNull(),
  createdAt: text('created_at').notNull(),
  reverted: boolean('reverted'),
  revertedBy: text('reverted_by'),
  revertReason: text('revert_reason'),
});

export const committeeCommentsTable = pgTable('committee_comments', {
  id: text('id').primaryKey(),
  itemId: text('item_id').notNull(),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  authorRoles: jsonb('author_roles').$type<Role[]>().notNull(),
  content: text('content').notNull(),
  originalContent: text('original_content'),
  createdAt: text('created_at').notNull(),
  moderated: boolean('moderated'),
  moderatedBy: text('moderated_by'),
  moderatedReason: text('moderated_reason'),
  moderatedAt: text('moderated_at'),
});

export const rulesetChangelogsTable = pgTable('ruleset_changelogs', {
  id: text('id').primaryKey(),
  rulesetVersion: text('ruleset_version').notNull(),
  releaseDate: text('release_date').notNull(),
  title: text('title').notNull(),
  authorName: text('author_name').notNull(),
  summary: text('summary').notNull(),
  changedItemCodes: jsonb('changed_item_codes').$type<string[]>().notNull(),
  highlights: jsonb('highlights').$type<RulesetChangelog['highlights']>().notNull(),
});

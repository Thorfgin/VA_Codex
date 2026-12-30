import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type {
  AlchemyRecipe,
  CombatCall,
  CraftingMaterial,
  HerbInfo,
  ImbueInscription,
  Permission,
  RevisionChangeType,
  RuleStatus,
  RulesetChangelog,
  RulesetItem,
  UserStatus,
} from '../types.js';
import type { SkillCategoryType, SkillLevel } from '../data/skills.js';
import type { SpellDefinitionGroup } from '../data/spellTypes.js';
import type {
  AbilityKind,
  AbilityLevel,
  AbilityTier,
} from '../data/spellTechniquesSeed.js';
import type { ContentBlockType } from '../data/contentPagesSeed.js';

// ---------------------------------------------------------------------------
// 1. Reference & Edition Tables
// ---------------------------------------------------------------------------

export const ruleCategoriesTable = pgTable('rule_categories', {
  slug: text('slug').primaryKey(),
  labelNl: text('label_nl').notNull(),
  labelEn: text('label_en').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isSystem: boolean('is_system').notNull().default(true),
});

export const rulesetVersionsTable = pgTable('ruleset_versions', {
  id: text('id').primaryKey(),
  version: text('version').notNull().unique(),
  title: text('title').notNull(),
  status: text('status').$type<'Active' | 'Draft' | 'Archived'>().notNull(),
  releaseDate: date('release_date').notNull(),
  summary: text('summary').notNull().default(''),
  editorName: text('editor_name').notNull(),
});

export const rulesetChangelogsTable = pgTable('ruleset_changelogs', {
  id: text('id').primaryKey(),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  releaseDate: date('release_date').notNull(),
  title: text('title').notNull(),
  authorName: text('author_name').notNull(),
  summary: text('summary').notNull().default(''),
  changedItemCodes: jsonb('changed_item_codes').$type<string[]>().notNull(),
  highlights: jsonb('highlights').$type<RulesetChangelog['highlights']>().notNull(),
});

// ---------------------------------------------------------------------------
// 2. Authentication & Normalized RBAC Tables
// ---------------------------------------------------------------------------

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
  status: text('status').$type<UserStatus>().notNull().default('Pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastActive: timestamp('last_active', { withTimezone: true }),
});

export const userRolesTable = pgTable(
  'user_roles',
  {
    userId: text('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    roleName: text('role_name')
      .notNull()
      .references(() => roleDefinitionsTable.name, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleName] })]
);

export const userSessionsTable = pgTable('user_sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => usersTable.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const subcategoryAccessRulesTable = pgTable('subcategory_access_rules', {
  subcategoryKey: text('subcategory_key').primaryKey(),
  allowedRoles: jsonb('allowed_roles')
    .$type<import('../types.js').Role[]>()
    .notNull()
    .default([]),
  updatedByName: text('updated_by_name').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 3. Import Audit Log
// ---------------------------------------------------------------------------

export const importBatchesTable = pgTable('import_batches', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  mode: text('mode').$type<'additive' | 'upsert'>().notNull(),
  importedById: text('imported_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  importedByName: text('imported_by_name').notNull(),
  itemsAdded: integer('items_added').notNull().default(0),
  itemsUpdated: integer('items_updated').notNull().default(0),
  itemsSkipped: integer('items_skipped').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 4. Self-Contained Domain Tables (One table per game concept)
// ---------------------------------------------------------------------------

export const rulesTable = pgTable('rules', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  titleNl: text('title_nl').notNull(),
  titleEn: text('title_en').notNull(),
  bodyNl: text('body_nl').notNull().default(''),
  bodyEn: text('body_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const combatCallsTable = pgTable('combat_calls', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  callType: text('call_type').$type<CombatCall['type']>().notNull().default('Direct'),
  damageOrDurationNl: text('damage_or_duration_nl').notNull().default(''),
  damageOrDurationEn: text('damage_or_duration_en').notNull().default(''),
  mindAffecting: boolean('mind_affecting').notNull().default(false),
  descriptionNl: text('description_nl').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gameSignalsTable = pgTable('game_signals', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  whoCanCall: text('who_can_call').notNull().default(''),
  descriptionNl: text('description_nl').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const herbsTable = pgTable('herbs', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  rarity: text('rarity').$type<HerbInfo['rarity']>().notNull().default('Common'),
  primarySkill: text('primary_skill').notNull(),
  replacesInspirationAt: integer('replaces_inspiration_at'),
  loreNl: text('lore_nl').notNull().default(''),
  loreEn: text('lore_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const alchemyRecipesTable = pgTable('alchemy_recipes', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  skillId: text('skill_id').notNull(),
  skillName: text('skill_name').$type<AlchemyRecipe['skill']>().notNull(),
  tier: text('tier').$type<AlchemyRecipe['tier']>().notNull(),
  inspiration: integer('inspiration').notNull().default(1),
  effectNl: text('effect_nl').notNull().default(''),
  effectEn: text('effect_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const alchemyRecipeHerbsTable = pgTable(
  'alchemy_recipe_herbs',
  {
    recipeId: text('recipe_id')
      .notNull()
      .references(() => alchemyRecipesTable.id, { onDelete: 'cascade' }),
    herbId: text('herb_id').references(() => herbsTable.id, { onDelete: 'set null' }),
    herbName: text('herb_name').notNull(),
    quantity: integer('quantity').notNull().default(1),
  },
  (table) => [primaryKey({ columns: [table.recipeId, table.herbName] })]
);

export const craftingMaterialsTable = pgTable('crafting_materials', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  rarity: text('rarity').$type<NonNullable<CraftingMaterial['rarity']> | null>(),
  inspirationCost: doublePrecision('inspiration_cost').notNull().default(1),
  imbueCap: integer('imbue_cap').notNull().default(0),
  requiredSkill: text('required_skill').notNull(),
  skillId: text('skill_id'),
  notesNl: text('notes_nl').notNull().default(''),
  notesEn: text('notes_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const craftingRecipesTable = pgTable('crafting_recipes', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  requiredSkill: text('required_skill').notNull(),
  skillId: text('skill_id').notNull().default(''),
  cost: text('cost').notNull().default(''),
  effectNl: text('effect_nl').notNull().default(''),
  effectEn: text('effect_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const craftingRecipeMaterialsTable = pgTable(
  'crafting_recipe_materials',
  {
    recipeId: text('recipe_id')
      .notNull()
      .references(() => craftingRecipesTable.id, { onDelete: 'cascade' }),
    materialId: text('material_id').references(() => craftingMaterialsTable.id, {
      onDelete: 'set null',
    }),
    materialName: text('material_name').notNull(),
    quantity: integer('quantity').notNull().default(1),
    quantityExpr: text('quantity_expr'),
  },
  (table) => [primaryKey({ columns: [table.recipeId, table.materialName] })]
);

export const skillsTable = pgTable('skills', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  skillType: text('skill_type').$type<SkillCategoryType>().notNull().default('basic'),
  skillCategoryNl: text('skill_category_nl').notNull().default('Kennis & Algemeen'),
  skillCategoryEn: text('skill_category_en').notNull().default('Knowledge & General'),
  baseNameNl: text('base_name_nl').notNull().default(''),
  baseNameEn: text('base_name_en').notNull().default(''),
  skillLevel: text('skill_level').$type<SkillLevel | null>(),
  nameSuffixNl: text('name_suffix_nl').notNull().default(''),
  nameSuffixEn: text('name_suffix_en').notNull().default(''),
  nameNl: text('name_nl').notNull(),
  nameEn: text('name_en').notNull(),
  costPoints: integer('cost_points').notNull().default(1),
  requirementsNl: text('requirements_nl').notNull().default(''),
  requirementsEn: text('requirements_en').notNull().default(''),
  descriptionNl: text('description_nl').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const skillPrerequisitesTable = pgTable(
  'skill_prerequisites',
  {
    skillId: text('skill_id')
      .notNull()
      .references(() => skillsTable.id, { onDelete: 'cascade' }),
    prerequisiteSkillId: text('prerequisite_skill_id')
      .notNull()
      .references(() => skillsTable.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.skillId, table.prerequisiteSkillId] })]
);

export const definitionPagesTable = pgTable('definition_pages', {
  slug: text('slug').primaryKey(),
  definitionGroup: text('definition_group')
    .$type<SpellDefinitionGroup>()
    .notNull()
    .unique(),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  titleNl: text('title_nl').notNull(),
  titleEn: text('title_en').notNull().default(''),
  subtitleNl: text('subtitle_nl').notNull().default(''),
  subtitleEn: text('subtitle_en').notNull().default(''),
  codePrefix: text('code_prefix').notNull().default('VA-DEF'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const definitionsTable = pgTable('definitions', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  pageSlug: text('page_slug')
    .notNull()
    .references(() => definitionPagesTable.slug, { onDelete: 'cascade' }),
  definitionGroup: text('definition_group')
    .$type<SpellDefinitionGroup>()
    .notNull()
    .default('spell_definition'),
  name: text('name').notNull(),
  nameEn: text('name_en').notNull().default(''),
  ruleCategory: text('rule_category').notNull().default('General'),
  summaryNl: text('summary_nl').notNull().default(''),
  summaryEn: text('summary_en').notNull().default(''),
  descriptionNl: text('description_nl').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Alias kept for existing imports across backend modules
export const spellDefinitionsTable = definitionsTable;

export const spellTechniquesTable = pgTable('spell_techniques', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  kind: text('kind').$type<AbilityKind>().notNull().default('spells'),
  tier: text('tier').$type<AbilityTier>().notNull().default('basic'),
  skillId: text('skill_id').references(() => skillsTable.id, { onDelete: 'set null' }),
  nameNl: text('name_nl').notNull(),
  nameEn: text('name_en').notNull().default(''),
  level: integer('level').$type<AbilityLevel>().notNull().default(1),
  manaCost: integer('mana_cost').notNull().default(1),
  incantationPart1: text('incantation_part1').notNull().default(''),
  incantationPart2: text('incantation_part2').notNull().default(''),
  descriptionNl: text('description_nl').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  rangeDefId: text('range_def_id').references(() => spellDefinitionsTable.id, {
    onDelete: 'set null',
  }),
  rangeNl: text('range_nl').notNull().default(''),
  rangeEn: text('range_en').notNull().default(''),
  durationDefId: text('duration_def_id').references(() => spellDefinitionsTable.id, {
    onDelete: 'set null',
  }),
  durationNl: text('duration_nl').notNull().default(''),
  durationEn: text('duration_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const spellTechniqueTypesTable = pgTable(
  'spell_technique_types',
  {
    spellTechniqueId: text('spell_technique_id')
      .notNull()
      .references(() => spellTechniquesTable.id, { onDelete: 'cascade' }),
    typeName: text('type_name').notNull(),
    definitionId: text('definition_id').references(() => spellDefinitionsTable.id, {
      onDelete: 'set null',
    }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.spellTechniqueId, table.typeName] })]
);

export const imbuesTable = pgTable('imbues', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  nameEn: text('name_en').notNull().default(''),
  imbueType: text('imbue_type').$type<ImbueInscription['type']>().notNull().default('Both'),
  costText: text('cost_text').notNull().default(''),
  effectNl: text('effect_nl').notNull().default(''),
  effectEn: text('effect_en').notNull().default(''),
  requirementsNl: text('requirements_nl').notNull().default(''),
  requirementsEn: text('requirements_en').notNull().default(''),
  isCustom: boolean('is_custom').notNull().default(false),
  callId: text('call_id').references(() => combatCallsTable.id, {
    onDelete: 'set null',
  }),
  categoryGroupDefId: text('category_group_def_id').references(() => definitionsTable.id, {
    onDelete: 'set null',
  }),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const landsTable = pgTable('lands', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  realm: text('realm').notNull().default(''),
  rulerTitle: text('ruler_title').notNull().default(''),
  ownerBenefit: text('owner_benefit').notNull().default(''),
  repBenefit: text('rep_benefit').notNull().default(''),
  armyStrength: text('army_strength').notNull().default(''),
  specialNotes: text('special_notes').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const landProducesTable = pgTable(
  'land_produces',
  {
    landId: text('land_id')
      .notNull()
      .references(() => landsTable.id, { onDelete: 'cascade' }),
    resourceName: text('resource_name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.landId, table.resourceName] })]
);

export const peoplesTable = pgTable('peoples', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  homeland: text('homeland').notNull().default(''),
  primaryProduce: text('primary_produce').notNull().default(''),
  traits: text('traits').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const contentPagesTable = pgTable('content_pages', {
  slug: text('slug').primaryKey(),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  titleNl: text('title_nl').notNull(),
  titleEn: text('title_en').notNull().default(''),
  subtitleNl: text('subtitle_nl').notNull().default(''),
  subtitleEn: text('subtitle_en').notNull().default(''),
  codePrefix: text('code_prefix').notNull().default('VA-DOC'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const contentBlocksTable = pgTable('content_blocks', {
  id: text('id').primaryKey(),
  pageSlug: text('page_slug')
    .notNull()
    .references(() => contentPagesTable.slug, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  blockType: text('block_type').$type<ContentBlockType>().notNull().default('paragraph'),
  titleNl: text('title_nl').notNull(),
  titleEn: text('title_en').notNull().default(''),
  contentNl: text('content_nl').notNull().default(''),
  contentEn: text('content_en').notNull().default(''),
  categorySlug: text('category_slug')
    .notNull()
    .references(() => ruleCategoriesTable.slug, { onDelete: 'restrict' }),
  versionId: text('version_id')
    .notNull()
    .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
  sectionRef: text('section_ref'),
  status: text('status').$type<RuleStatus>().notNull().default('Draft'),
  sortOrder: integer('sort_order').notNull().default(0),
  insertAfterCode: text('insert_after_code'),
  importBatchId: text('import_batch_id').references(() => importBatchesTable.id, {
    onDelete: 'set null',
  }),
  createdById: text('created_by_id').references(() => usersTable.id, {
    onDelete: 'set null',
  }),
  updatedByName: text('updated_by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 5. Normalized Tagging
// ---------------------------------------------------------------------------

export type DomainEntityType =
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

export const tagsTable = pgTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
});

export const entityTagsTable = pgTable(
  'entity_tags',
  {
    entityType: text('entity_type').$type<DomainEntityType>().notNull(),
    entityId: text('entity_id').notNull(),
    tagId: text('tag_id')
      .notNull()
      .references(() => tagsTable.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.entityType, table.entityId, table.tagId] })]
);

// ---------------------------------------------------------------------------
// 6. Unified Governance & Audit Layer (Votes, Comments, Revisions)
// ---------------------------------------------------------------------------

export const reviewVotesTable = pgTable(
  'review_votes',
  {
    entityType: text('entity_type').$type<DomainEntityType>().notNull(),
    entityId: text('entity_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    vote: text('vote').$type<'for' | 'against' | 'abstain'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.entityType, table.entityId, table.userId] })]
);

export const committeeCommentsTable = pgTable('committee_comments', {
  id: text('id').primaryKey(),
  entityType: text('entity_type').$type<DomainEntityType>().notNull(),
  entityId: text('entity_id').notNull(),
  authorId: text('author_id').references(() => usersTable.id, { onDelete: 'set null' }),
  authorName: text('author_name').notNull(),
  authorRoles: jsonb('author_roles').$type<string[]>().notNull(),
  content: text('content').notNull(),
  originalContent: text('original_content'),
  moderated: boolean('moderated').notNull().default(false),
  moderatedBy: text('moderated_by'),
  moderatedReason: text('moderated_reason'),
  moderatedAt: timestamp('moderated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const itemRevisionsTable = pgTable('item_revisions', {
  id: text('id').primaryKey(),
  entityType: text('entity_type').$type<DomainEntityType>().notNull(),
  entityId: text('entity_id').notNull(),
  itemCode: text('item_code').notNull(),
  itemTitle: text('item_title').notNull(),
  versionId: text('version_id').references(() => rulesetVersionsTable.id, {
    onDelete: 'set null',
  }),
  rulesetVersion: text('ruleset_version').notNull(),
  revisionNumber: integer('revision_number').notNull(),
  changeType: text('change_type').$type<RevisionChangeType>().notNull(),
  summary: text('summary').notNull(),
  beforeValue: text('before_value'),
  afterValue: text('after_value'),
  previousSnapshot: jsonb('previous_snapshot').$type<Partial<RulesetItem>>(),
  authorId: text('author_id').references(() => usersTable.id, { onDelete: 'set null' }),
  authorName: text('author_name').notNull(),
  authorRoles: jsonb('author_roles').$type<string[]>().notNull(),
  reverted: boolean('reverted').notNull().default(false),
  revertedBy: text('reverted_by'),
  revertReason: text('revert_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const adminAuditLogsTable = pgTable('admin_audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').references(() => usersTable.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  targetLabel: text('target_label').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

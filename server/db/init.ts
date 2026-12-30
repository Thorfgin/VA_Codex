import { count, eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import {
  buildCombatCallSeeds,
  buildGameSignalSeeds,
  inferEntityType,
} from '../../src/data/callsSignalsSeed.js';
import { buildHerbSeeds } from '../../src/data/herbsSeed.js';
import { buildAlchemyRecipeSeeds } from '../../src/data/alchemyRecipesSeed.js';
import { buildCraftingMaterialSeeds } from '../../src/data/craftingMaterialsSeed.js';
import { buildCraftingRecipeSeeds } from '../../src/data/craftingRecipesSeed.js';
import { buildSkillSeeds } from '../../src/data/skillsSeed.js';
import {
  INITIAL_DEFINITION_PAGES,
  inferDefinitionPageSlug,
  resolveDefinitionCategorySlug,
} from '../../src/data/definitionPagesSeed.js';
import {
  buildSpellDefinitionSeeds,
  inferSpellDefinitionGroup,
} from '../../src/data/spellDefinitionsSeed.js';
import {
  buildSpellTechniqueSeeds,
  inferSpellTechniqueKind,
  inferSpellTechniqueTier,
} from '../../src/data/spellTechniquesSeed.js';
import {
  INITIAL_CONTENT_PAGES,
  buildContentBlockSeeds,
  inferContentBlockPageSlug,
  inferContentBlockType,
  isContentBlockCode,
} from '../../src/data/contentPagesSeed.js';
import { buildImbueSeeds } from '../../src/data/imbuesSeed.js';
import { buildLandSeeds, buildPeopleSeeds } from '../../src/data/landsPeoplesSeed.js';
import {
  INITIAL_COMMENTS,
  INITIAL_ITEM_REVISIONS,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_VERSIONS,
} from '../../src/data/larpData.js';
import { DEFAULT_ROLE_DEFINITIONS } from '../../src/types.js';
import {
  DomainEntityType,
  alchemyRecipesTable,
  combatCallsTable,
  committeeCommentsTable,
  contentBlocksTable,
  contentPagesTable,
  craftingMaterialsTable,
  craftingRecipesTable,
  gameSignalsTable,
  herbsTable,
  imbuesTable,
  itemRevisionsTable,
  landsTable,
  peoplesTable,
  reviewVotesTable,
  roleDefinitionsTable,
  ruleCategoriesTable,
  rulesTable,
  rulesetChangelogsTable,
  rulesetVersionsTable,
  skillsTable,
  definitionPagesTable,
  spellDefinitionsTable,
  spellTechniquesTable,
  userRolesTable,
  usersTable,
} from '../../src/db/schema.js';
import { CodexDatabase, getPool } from './client.js';
import {
  parseCallMetaFromText,
  parseCraftingRecipeMetaFromText,
  parseHerbMetaFromText,
  parseImbueMetaFromText,
  parseLandMetaFromText,
  parseMaterialMetaFromText,
  parsePeopleMetaFromText,
  parseRecipeMetaFromText,
  parseSignalMetaFromText,
  parseSkillMetaFromText,
  parseSpellDefinitionMetaFromText,
  parseSpellTechniqueMetaFromText,
  syncSpellTechniqueTypes,
  resolveVersionId,
  syncCraftingRecipeMaterials,
  syncEntityTags,
  syncLandProduces,
  syncRecipeHerbs,
  syncSkillPrerequisites,
} from './entities.js';

const CANONICAL_CATEGORIES = [
  { slug: 'Spelregels', labelNl: 'Spelregels', labelEn: 'General Rules', sortOrder: 1 },
  { slug: 'Armour', labelNl: 'Armour', labelEn: 'Armour', sortOrder: 2 },
  { slug: 'Vaardigheden', labelNl: 'Vaardigheden', labelEn: 'Skills', sortOrder: 3 },
  {
    slug: 'Spreuken & Technieken',
    labelNl: 'Spreuken & Technieken',
    labelEn: 'Spells & Techniques',
    sortOrder: 4,
  },
  { slug: 'Alchemie', labelNl: 'Alchemie', labelEn: 'Alchemy', sortOrder: 5 },
  {
    slug: 'Ambacht & Imbues',
    labelNl: 'Ambacht & Imbues',
    labelEn: 'Crafting & Imbues',
    sortOrder: 6,
  },
  {
    slug: 'Landerijen & Legers',
    labelNl: 'Landerijen & Legers',
    labelEn: 'Lands & Armies',
    sortOrder: 7,
  },
];

const SCHEMA_SEED_VERSION = '2026-12-30-herbs-swap-clean-v6';

interface MaintenanceState {
  activeCount: number;
  message: string | null;
  startedAt: string | null;
}

const globalInit = globalThis as typeof globalThis & {
  __codexSchemaInitPromise?: Promise<void>;
  __codexMaintenance?: MaintenanceState;
};

function getMaintenanceState(): MaintenanceState {
  if (!globalInit.__codexMaintenance) {
    globalInit.__codexMaintenance = {
      activeCount: 0,
      message: null,
      startedAt: null,
    };
  }
  return globalInit.__codexMaintenance;
}

export function getMaintenanceStatus(): {
  active: boolean;
  message: string | null;
  startedAt: string | null;
} {
  const state = getMaintenanceState();
  return {
    active: state.activeCount > 0,
    message: state.activeCount > 0 ? state.message : null,
    startedAt: state.activeCount > 0 ? state.startedAt : null,
  };
}

export async function withMaintenance<T>(
  message: string,
  fn: () => Promise<T>
): Promise<T> {
  const state = getMaintenanceState();
  state.activeCount += 1;
  if (!state.startedAt) {
    state.startedAt = new Date().toISOString();
  }
  state.message = message;
  try {
    return await fn();
  } finally {
    state.activeCount = Math.max(0, state.activeCount - 1);
    if (state.activeCount === 0) {
      state.message = null;
      state.startedAt = null;
    }
  }
}

export function getAdminBootstrapEmail(): string {
  return (process.env['ADMIN_BOOTSTRAP_EMAIL']?.trim() || 'j.vanrest@gmail.com').toLowerCase();
}

async function tableExists(pool: Pool, tableName: string): Promise<boolean> {
  const res = await pool.query<{ exists: boolean }>(
    `SELECT to_regclass($1) IS NOT NULL AS exists`,
    [`public.${tableName}`]
  );
  return Boolean(res.rows[0]?.exists);
}

async function columnInfo(
  pool: Pool,
  tableName: string,
  columnName: string
): Promise<{ dataType: string } | null> {
  const res = await pool.query<{ data_type: string }>(
    `SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [tableName, columnName]
  );
  return res.rows[0] ? { dataType: res.rows[0].data_type } : null;
}

async function convertTextColumnToTimestamptz(
  pool: Pool,
  tableName: string,
  columnName: string,
  nullable: boolean
): Promise<void> {
  const info = await columnInfo(pool, tableName, columnName);
  if (!info || info.dataType !== 'text') return;

  await pool.query(`ALTER TABLE ${tableName} ALTER COLUMN ${columnName} DROP DEFAULT`);
  if (nullable) {
    await pool.query(`
      ALTER TABLE ${tableName}
      ALTER COLUMN ${columnName} TYPE TIMESTAMPTZ
      USING CASE
        WHEN ${columnName} IS NULL OR trim(${columnName}) = '' THEN NULL
        WHEN ${columnName} ~ '^\\d{4}-\\d{2}-\\d{2}' THEN ${columnName}::timestamptz
        ELSE NULL
      END
    `);
  } else {
    await pool.query(`
      ALTER TABLE ${tableName}
      ALTER COLUMN ${columnName} TYPE TIMESTAMPTZ
      USING CASE
        WHEN ${columnName} IS NULL OR trim(${columnName}) = '' THEN NOW()
        WHEN ${columnName} ~ '^\\d{4}-\\d{2}-\\d{2}' THEN ${columnName}::timestamptz
        ELSE NOW()
      END
    `);
    await pool.query(`ALTER TABLE ${tableName} ALTER COLUMN ${columnName} SET DEFAULT NOW()`);
    await pool.query(`ALTER TABLE ${tableName} ALTER COLUMN ${columnName} SET NOT NULL`);
  }
}

async function convertTextColumnToDate(
  pool: Pool,
  tableName: string,
  columnName: string
): Promise<void> {
  const info = await columnInfo(pool, tableName, columnName);
  if (!info || info.dataType !== 'text') return;

  await pool.query(`ALTER TABLE ${tableName} ALTER COLUMN ${columnName} DROP DEFAULT`);
  await pool.query(`
    ALTER TABLE ${tableName}
    ALTER COLUMN ${columnName} TYPE DATE
    USING CASE
      WHEN ${columnName} IS NULL OR trim(${columnName}) = '' THEN CURRENT_DATE
      WHEN ${columnName} ~ '^\\d{4}-\\d{2}-\\d{2}' THEN substring(${columnName} from 1 for 10)::date
      ELSE CURRENT_DATE
    END
  `);
  await pool.query(`ALTER TABLE ${tableName} ALTER COLUMN ${columnName} SET NOT NULL`);
}

function parseTimestampOrNow(raw: string | null | undefined): Date {
  if (!raw) return new Date();
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

async function runSchemaAndSeed(db: CodexDatabase): Promise<void> {
  const pool = getPool();
  if (!pool) return;

  // 1. Create clean base reference, auth, and audit tables (fresh DB friendly)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rule_categories (
      slug TEXT PRIMARY KEY,
      label_nl TEXT NOT NULL,
      label_en TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_system BOOLEAN NOT NULL DEFAULT TRUE
    );

    CREATE TABLE IF NOT EXISTS role_definitions (
      name TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      permissions JSONB NOT NULL,
      is_system BOOLEAN NOT NULL DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      plin TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'google',
      auth_subject TEXT,
      status TEXT NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Active', 'Pending', 'Denied', 'Inactive')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_active TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_name TEXT NOT NULL REFERENCES role_definitions(name) ON DELETE CASCADE,
      PRIMARY KEY (user_id, role_name)
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS ruleset_versions (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Active', 'Draft', 'Archived')),
      release_date DATE NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      editor_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ruleset_changelogs (
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      release_date DATE NOT NULL,
      title TEXT NOT NULL,
      author_name TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      changed_item_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
      highlights JSONB NOT NULL DEFAULT '[]'::jsonb
    );

    CREATE TABLE IF NOT EXISTS import_batches (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('additive', 'upsert')),
      imported_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      imported_by_name TEXT NOT NULL,
      items_added INTEGER NOT NULL DEFAULT 0,
      items_updated INTEGER NOT NULL DEFAULT 0,
      items_skipped INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS subcategory_access_rules (
      subcategory_key TEXT PRIMARY KEY,
      allowed_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_by_name TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // 2. Upgrade pre-existing legacy tables (types, normalized user_roles, version FKs)
  await convertTextColumnToTimestamptz(pool, 'users', 'created_at', false);
  await convertTextColumnToTimestamptz(pool, 'users', 'last_active', true);
  await convertTextColumnToTimestamptz(pool, 'user_sessions', 'expires_at', false);
  await convertTextColumnToTimestamptz(pool, 'user_sessions', 'created_at', false);
  await convertTextColumnToDate(pool, 'ruleset_versions', 'release_date');
  await convertTextColumnToTimestamptz(pool, 'import_batches', 'created_at', false);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS ruleset_versions_version_uidx
    ON ruleset_versions (version)
  `);

  // Seed core reference rows first so FKs always resolve cleanly
  await db
    .insert(ruleCategoriesTable)
    .values(
      CANONICAL_CATEGORIES.map((c) => ({
        slug: c.slug,
        labelNl: c.labelNl,
        labelEn: c.labelEn,
        sortOrder: c.sortOrder,
        isSystem: true,
      }))
    )
    .onConflictDoNothing({ target: ruleCategoriesTable.slug });

  const [{ value: roleCount }] = await db
    .select({ value: count() })
    .from(roleDefinitionsTable);
  if (roleCount === 0) {
    await db
      .insert(roleDefinitionsTable)
      .values(
        DEFAULT_ROLE_DEFINITIONS.map((def) => ({
          name: def.name,
          description: def.description,
          permissions: def.permissions,
          isSystem: Boolean(def.isSystem),
        }))
      )
      .onConflictDoNothing();
  }

  // Migrate legacy users.roles JSONB -> user_roles join table
  if (await columnInfo(pool, 'users', 'roles')) {
    const legacyUsers = await pool.query<{ id: string; roles: string[] | null }>(
      `SELECT id, roles FROM users`
    );
    const validRoles = await db.select({ name: roleDefinitionsTable.name }).from(roleDefinitionsTable);
    const validSet = new Set(validRoles.map((r) => r.name));
    for (const u of legacyUsers.rows) {
      const roles = Array.isArray(u.roles) ? u.roles.filter((r) => validSet.has(r)) : [];
      const toInsert = roles.length > 0 ? roles : ['Player'];
      for (const roleName of toInsert) {
        if (validSet.has(roleName)) {
          await db
            .insert(userRolesTable)
            .values({ userId: u.id, roleName })
            .onConflictDoNothing();
        }
      }
    }
    await pool.query(`ALTER TABLE users DROP COLUMN IF EXISTS roles`);
  }

  // Ensure bootstrap Admin exists if users table is empty
  const [{ value: userCount }] = await db.select({ value: count() }).from(usersTable);
  if (userCount === 0) {
    const adminEmail = getAdminBootstrapEmail();
    await db.insert(usersTable).values({
      id: 'u-admin-bootstrap',
      name: 'Codex Admin',
      email: adminEmail,
      authProvider: 'google',
      status: 'Active',
    });
    await db
      .insert(userRolesTable)
      .values({ userId: 'u-admin-bootstrap', roleName: 'Admin' })
      .onConflictDoNothing();
  }

  // Seed ruleset_versions if empty
  const [{ value: versionCount }] = await db
    .select({ value: count() })
    .from(rulesetVersionsTable);
  if (versionCount === 0) {
    await db
      .insert(rulesetVersionsTable)
      .values(
        INITIAL_VERSIONS.map((v) => ({
          id: v.id,
          version: v.version,
          title: v.title,
          status: v.status,
          releaseDate: v.releaseDate,
          summary: v.summary,
          editorName: v.editorName,
        }))
      )
      .onConflictDoNothing();
  }

  // Upgrade legacy ruleset_changelogs (add version_id, convert release_date)
  if (await columnInfo(pool, 'ruleset_changelogs', 'ruleset_version')) {
    await pool.query(
      `ALTER TABLE ruleset_changelogs ADD COLUMN IF NOT EXISTS version_id TEXT`
    );
    await convertTextColumnToDate(pool, 'ruleset_changelogs', 'release_date');
    const logs = await pool.query<{ id: string; ruleset_version: string }>(
      `SELECT id, ruleset_version FROM ruleset_changelogs WHERE version_id IS NULL`
    );
    for (const log of logs.rows) {
      const vid = await resolveVersionId(db, log.ruleset_version);
      await pool.query(`UPDATE ruleset_changelogs SET version_id = $1 WHERE id = $2`, [
        vid,
        log.id,
      ]);
    }
    await pool.query(
      `ALTER TABLE ruleset_changelogs ALTER COLUMN version_id SET NOT NULL`
    );
    await pool.query(`ALTER TABLE ruleset_changelogs DROP COLUMN IF EXISTS ruleset_version`);
  }

  // 3. Create normalized, self-contained domain tables + tagging + governance layer
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      title_nl TEXT NOT NULL,
      title_en TEXT NOT NULL,
      body_nl TEXT NOT NULL DEFAULT '',
      body_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS rules_code_version_uidx
      ON rules (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS combat_calls (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      call_type TEXT NOT NULL DEFAULT 'Direct'
        CHECK (call_type IN ('Direct', 'Enchantment', 'Modifier', 'Response')),
      damage_or_duration_nl TEXT NOT NULL DEFAULT '',
      damage_or_duration_en TEXT NOT NULL DEFAULT '',
      mind_affecting BOOLEAN NOT NULL DEFAULT FALSE,
      description_nl TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS combat_calls_code_version_uidx
      ON combat_calls (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS game_signals (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      who_can_call TEXT NOT NULL DEFAULT '',
      description_nl TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS game_signals_code_version_uidx
      ON game_signals (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS herbs (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL DEFAULT 'Common'
        CHECK (rarity IN ('Common', 'Scarce', 'Rare')),
      primary_skill TEXT NOT NULL,
      replaces_inspiration_at INTEGER,
      lore_nl TEXT NOT NULL DEFAULT '',
      lore_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS herbs_code_version_uidx
      ON herbs (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS alchemy_recipes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      skill_id TEXT NOT NULL,
      skill_name TEXT NOT NULL
        CHECK (skill_name IN ('Genezende Dranken', 'Kruiden Elixers', 'Magische Elixers', 'Hallucinerende Elixers', 'Giffen')),
      tier TEXT NOT NULL
        CHECK (tier IN ('A', 'B', 'C')),
      inspiration INTEGER NOT NULL DEFAULT 1
        CHECK (inspiration >= 0),
      effect_nl TEXT NOT NULL DEFAULT '',
      effect_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS alchemy_recipes_code_version_uidx
      ON alchemy_recipes (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS alchemy_recipe_herbs (
      recipe_id TEXT NOT NULL REFERENCES alchemy_recipes(id) ON DELETE CASCADE,
      herb_id TEXT REFERENCES herbs(id) ON DELETE SET NULL,
      herb_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1
        CHECK (quantity >= 1),
      PRIMARY KEY (recipe_id, herb_name)
    );

    CREATE TABLE IF NOT EXISTS crafting_materials (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      rarity TEXT
        CHECK (rarity IS NULL OR rarity IN ('Common', 'Scarce', 'Rare')),
      inspiration_cost DOUBLE PRECISION NOT NULL DEFAULT 1
        CHECK (inspiration_cost >= 0),
      imbue_cap INTEGER NOT NULL DEFAULT 0
        CHECK (imbue_cap >= 0),
      required_skill TEXT NOT NULL,
      skill_id TEXT,
      notes_nl TEXT NOT NULL DEFAULT '',
      notes_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS crafting_materials_code_version_uidx
      ON crafting_materials (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS crafting_recipes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      required_skill TEXT NOT NULL,
      skill_id TEXT NOT NULL DEFAULT '',
      cost TEXT NOT NULL DEFAULT '',
      effect_nl TEXT NOT NULL DEFAULT '',
      effect_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS crafting_recipes_code_version_uidx
      ON crafting_recipes (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS crafting_recipe_materials (
      recipe_id TEXT NOT NULL REFERENCES crafting_recipes(id) ON DELETE CASCADE,
      material_id TEXT REFERENCES crafting_materials(id) ON DELETE SET NULL,
      material_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1
        CHECK (quantity >= 1),
      quantity_expr TEXT,
      PRIMARY KEY (recipe_id, material_name)
    );

    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      skill_type TEXT NOT NULL DEFAULT 'basic'
        CHECK (skill_type IN ('basic', 'extra')),
      skill_category_nl TEXT NOT NULL DEFAULT 'Kennis & Algemeen',
      skill_category_en TEXT NOT NULL DEFAULT 'Knowledge & General',
      base_name_nl TEXT NOT NULL DEFAULT '',
      base_name_en TEXT NOT NULL DEFAULT '',
      skill_level TEXT
        CHECK (skill_level IS NULL OR skill_level IN ('A', 'B', 'C', 'D')),
      name_suffix_nl TEXT NOT NULL DEFAULT '',
      name_suffix_en TEXT NOT NULL DEFAULT '',
      name_nl TEXT NOT NULL,
      name_en TEXT NOT NULL,
      cost_points INTEGER NOT NULL DEFAULT 1
        CHECK (cost_points >= 0),
      requirements_nl TEXT NOT NULL DEFAULT '',
      requirements_en TEXT NOT NULL DEFAULT '',
      description_nl TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS skills_code_version_uidx
      ON skills (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS skill_prerequisites (
      skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      prerequisite_skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      PRIMARY KEY (skill_id, prerequisite_skill_id)
    );
    CREATE INDEX IF NOT EXISTS skill_prerequisites_prereq_idx
      ON skill_prerequisites (prerequisite_skill_id);

    CREATE TABLE IF NOT EXISTS definition_pages (
      slug TEXT PRIMARY KEY,
      definition_group TEXT NOT NULL UNIQUE,
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      title_nl TEXT NOT NULL,
      title_en TEXT NOT NULL DEFAULT '',
      subtitle_nl TEXT NOT NULL DEFAULT '',
      subtitle_en TEXT NOT NULL DEFAULT '',
      code_prefix TEXT NOT NULL DEFAULT 'VA-DEF',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Safely rename legacy spell_definitions table to definitions (Postgres preserves FKs & indexes)
    DO $$
    BEGIN
      IF to_regclass('public.spell_definitions') IS NOT NULL
         AND to_regclass('public.definitions') IS NULL THEN
        ALTER TABLE spell_definitions RENAME TO definitions;
      END IF;
    END $$;

    CREATE TABLE IF NOT EXISTS definitions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      page_slug TEXT NOT NULL REFERENCES definition_pages(slug) ON DELETE CASCADE,
      definition_group TEXT NOT NULL DEFAULT 'spell_definition',
      name TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      rule_category TEXT NOT NULL DEFAULT 'General',
      summary_nl TEXT NOT NULL DEFAULT '',
      summary_en TEXT NOT NULL DEFAULT '',
      description_nl TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Ensure baseline definition_pages rows exist before attaching FK on migrated definitions
    INSERT INTO definition_pages (slug, definition_group, category_slug, title_nl, title_en, subtitle_nl, subtitle_en, code_prefix, sort_order)
    VALUES
      ('general-definitions', 'general_definition', 'Spelregels', 'Algemene Definities', 'General Definitions', 'Algemene kernbegrippen en definities die door het hele regelboek worden gebruikt.', 'Core general terms and definitions referenced throughout the ruleset.', 'VA-GENDEF', 1),
      ('skills-definitions', 'skill_definition', 'Vaardigheden', 'Vaardigheid Definities', 'Skill Definitions', 'Specifieke definities en toelichtingen voor vaardigheden en vereisten.', 'Definitions and shared terminology used across skills and prerequisites.', 'VA-SKDEF', 2),
      ('spells-definitions', 'spell_definition', 'Spreuken & Technieken', 'Spreuk & Techniek Definities', 'Spell & Technique Definitions', 'Definities van spreuktypes, bereiken en duren voor spreuken en technieken.', 'Definitions for spell types, ranges, and durations across spells and techniques.', 'VA-DEF', 3),
      ('spells-types', 'spell_casting', 'Spreuken & Technieken', 'Spreuken Casten', 'Spell Casting', 'Algemene regels voor het uitspreken, onderbreken en combineren van spreuken.', 'General rules for casting, interrupting, and combining spells.', 'VA-SPT', 4)
    ON CONFLICT (slug) DO NOTHING;

    -- Backfill page_slug and relax legacy definition_group CHECK constraint for future committee-created pages
    ALTER TABLE definitions ADD COLUMN IF NOT EXISTS page_slug TEXT;
    UPDATE definitions
    SET page_slug = CASE definition_group
      WHEN 'general_definition' THEN 'general-definitions'
      WHEN 'skill_definition' THEN 'skills-definitions'
      WHEN 'spell_casting' THEN 'spells-types'
      ELSE 'spells-definitions'
    END
    WHERE page_slug IS NULL OR page_slug = '';

    UPDATE definitions SET category_slug = 'Spelregels'
    WHERE definition_group = 'general_definition' AND category_slug <> 'Spelregels';
    UPDATE definitions SET category_slug = 'Vaardigheden'
    WHERE definition_group = 'skill_definition' AND category_slug <> 'Vaardigheden';

    DO $$
    DECLARE
      c RECORD;
    BEGIN
      FOR c IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'definitions'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%definition_group%'
      LOOP
        EXECUTE format('ALTER TABLE definitions DROP CONSTRAINT %I', c.conname);
      END LOOP;

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'definitions'::regclass
          AND contype = 'f'
          AND pg_get_constraintdef(oid) LIKE '%(page_slug)%'
      ) THEN
        ALTER TABLE definitions
          ADD CONSTRAINT definitions_page_slug_fkey
          FOREIGN KEY (page_slug) REFERENCES definition_pages(slug) ON DELETE CASCADE;
      END IF;
    END $$;

    ALTER TABLE definitions ALTER COLUMN page_slug SET NOT NULL;

    DO $$
    BEGIN
      IF to_regclass('public.spell_definitions_code_version_uidx') IS NOT NULL
         AND to_regclass('public.definitions_code_version_uidx') IS NULL THEN
        ALTER INDEX spell_definitions_code_version_uidx RENAME TO definitions_code_version_uidx;
      END IF;
    END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS definitions_code_version_uidx
      ON definitions (lower(code), version_id);
    CREATE INDEX IF NOT EXISTS definitions_page_sort_idx
      ON definitions (page_slug, sort_order);

    CREATE TABLE IF NOT EXISTS spell_techniques (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'spells'
        CHECK (kind IN ('spells', 'techniques')),
      tier TEXT NOT NULL DEFAULT 'basic'
        CHECK (tier IN ('basic', 'extra')),
      skill_id TEXT REFERENCES skills(id) ON DELETE SET NULL,
      name_nl TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      level INTEGER NOT NULL DEFAULT 1
        CHECK (level BETWEEN 1 AND 4),
      mana_cost INTEGER NOT NULL DEFAULT 1
        CHECK (mana_cost >= 0),
      incantation_part1 TEXT NOT NULL DEFAULT '',
      incantation_part2 TEXT NOT NULL DEFAULT '',
      description_nl TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      range_def_id TEXT REFERENCES definitions(id) ON DELETE SET NULL,
      range_nl TEXT NOT NULL DEFAULT '',
      range_en TEXT NOT NULL DEFAULT '',
      duration_def_id TEXT REFERENCES definitions(id) ON DELETE SET NULL,
      duration_nl TEXT NOT NULL DEFAULT '',
      duration_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS spell_techniques_code_version_uidx
      ON spell_techniques (lower(code), version_id);
    CREATE INDEX IF NOT EXISTS spell_techniques_kind_tier_idx
      ON spell_techniques (kind, tier);
    CREATE INDEX IF NOT EXISTS spell_techniques_skill_idx
      ON spell_techniques (skill_id);

    CREATE TABLE IF NOT EXISTS spell_technique_types (
      spell_technique_id TEXT NOT NULL REFERENCES spell_techniques(id) ON DELETE CASCADE,
      type_name TEXT NOT NULL,
      definition_id TEXT REFERENCES definitions(id) ON DELETE SET NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (spell_technique_id, type_name)
    );
    CREATE INDEX IF NOT EXISTS spell_technique_types_def_idx
      ON spell_technique_types (definition_id);

    CREATE TABLE IF NOT EXISTS content_pages (
      slug TEXT PRIMARY KEY,
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      title_nl TEXT NOT NULL,
      title_en TEXT NOT NULL DEFAULT '',
      subtitle_nl TEXT NOT NULL DEFAULT '',
      subtitle_en TEXT NOT NULL DEFAULT '',
      code_prefix TEXT NOT NULL DEFAULT 'VA-DOC',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS content_blocks (
      id TEXT PRIMARY KEY,
      page_slug TEXT NOT NULL REFERENCES content_pages(slug) ON DELETE CASCADE,
      code TEXT NOT NULL,
      block_type TEXT NOT NULL DEFAULT 'paragraph'
        CHECK (block_type IN ('header', 'paragraph', 'callout', 'note', 'list')),
      title_nl TEXT NOT NULL,
      title_en TEXT NOT NULL DEFAULT '',
      content_nl TEXT NOT NULL DEFAULT '',
      content_en TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      insert_after_code TEXT,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS content_blocks_code_version_uidx
      ON content_blocks (lower(code), version_id);
    CREATE INDEX IF NOT EXISTS content_blocks_page_sort_idx
      ON content_blocks (page_slug, sort_order);

    CREATE TABLE IF NOT EXISTS imbues (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      imbue_type TEXT NOT NULL DEFAULT 'Both'
        CHECK (imbue_type IN ('Rune', 'Glyph', 'Both')),
      cost_text TEXT NOT NULL DEFAULT '',
      effect_nl TEXT NOT NULL DEFAULT '',
      effect_en TEXT NOT NULL DEFAULT '',
      requirements_nl TEXT NOT NULL DEFAULT '',
      requirements_en TEXT NOT NULL DEFAULT '',
      is_custom BOOLEAN NOT NULL DEFAULT FALSE,
      call_id TEXT REFERENCES combat_calls(id) ON DELETE SET NULL,
      category_group_def_id TEXT REFERENCES definitions(id) ON DELETE SET NULL,
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE imbues
      ADD COLUMN IF NOT EXISTS call_id TEXT REFERENCES combat_calls(id) ON DELETE SET NULL;
    ALTER TABLE imbues
      ADD COLUMN IF NOT EXISTS category_group_def_id TEXT REFERENCES definitions(id) ON DELETE SET NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS imbues_code_version_uidx
      ON imbues (lower(code), version_id);
    CREATE INDEX IF NOT EXISTS imbues_custom_idx
      ON imbues (is_custom);
    CREATE INDEX IF NOT EXISTS imbues_call_id_idx
      ON imbues (call_id);
    CREATE INDEX IF NOT EXISTS imbues_category_group_def_id_idx
      ON imbues (category_group_def_id);

    CREATE TABLE IF NOT EXISTS lands (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      realm TEXT NOT NULL DEFAULT '',
      ruler_title TEXT NOT NULL DEFAULT '',
      owner_benefit TEXT NOT NULL DEFAULT '',
      rep_benefit TEXT NOT NULL DEFAULT '',
      army_strength TEXT NOT NULL DEFAULT '',
      special_notes TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS lands_code_version_uidx
      ON lands (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS land_produces (
      land_id TEXT NOT NULL REFERENCES lands(id) ON DELETE CASCADE,
      resource_name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (land_id, resource_name)
    );

    CREATE TABLE IF NOT EXISTS peoples (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      homeland TEXT NOT NULL DEFAULT '',
      primary_produce TEXT NOT NULL DEFAULT '',
      traits TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL REFERENCES rule_categories(slug) ON DELETE RESTRICT,
      version_id TEXT NOT NULL REFERENCES ruleset_versions(id) ON DELETE RESTRICT,
      section_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Under Review', 'Approved', 'Published', 'Archived')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE SET NULL,
      created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS peoples_code_version_uidx
      ON peoples (lower(code), version_id);

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS entity_tags (
      entity_type TEXT NOT NULL CHECK (entity_type IN ('rule', 'skill', 'combat_call', 'game_signal', 'spell_definition', 'spell_technique', 'content_block', 'herb', 'alchemy_recipe', 'crafting_material', 'crafting_recipe', 'imbue', 'land', 'people')),
      entity_id TEXT NOT NULL,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (entity_type, entity_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS review_votes (
      entity_type TEXT NOT NULL CHECK (entity_type IN ('rule', 'skill', 'combat_call', 'game_signal', 'spell_definition', 'spell_technique', 'content_block', 'herb', 'alchemy_recipe', 'crafting_material', 'crafting_recipe', 'imbue', 'land', 'people')),
      entity_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vote TEXT NOT NULL CHECK (vote IN ('for', 'against', 'abstain')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (entity_type, entity_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS committee_comments (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL CHECK (entity_type IN ('rule', 'skill', 'combat_call', 'game_signal', 'spell_definition', 'spell_technique', 'content_block', 'herb', 'alchemy_recipe', 'crafting_material', 'crafting_recipe', 'imbue', 'land', 'people')),
      entity_id TEXT NOT NULL,
      author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      author_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      content TEXT NOT NULL,
      original_content TEXT,
      moderated BOOLEAN NOT NULL DEFAULT FALSE,
      moderated_by TEXT,
      moderated_reason TEXT,
      moderated_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS item_revisions (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL CHECK (entity_type IN ('rule', 'skill', 'combat_call', 'game_signal', 'spell_definition', 'spell_technique', 'content_block', 'herb', 'alchemy_recipe', 'crafting_material', 'crafting_recipe', 'imbue', 'land', 'people')),
      entity_id TEXT NOT NULL,
      item_code TEXT NOT NULL,
      item_title TEXT NOT NULL,
      version_id TEXT REFERENCES ruleset_versions(id) ON DELETE SET NULL,
      ruleset_version TEXT NOT NULL,
      revision_number INTEGER NOT NULL,
      change_type TEXT NOT NULL CHECK (change_type IN ('Created', 'Content Edit', 'Status Change', 'Approved', 'Published', 'Reverted', 'Deleted')),
      summary TEXT NOT NULL,
      before_value TEXT,
      after_value TEXT,
      previous_snapshot JSONB,
      author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      author_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      reverted BOOLEAN NOT NULL DEFAULT FALSE,
      reverted_by TEXT,
      revert_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Widen entity_type CHECK constraints on pre-existing DBs only when needed
  await pool.query(`
    DO $$
    DECLARE
      tbl TEXT;
      con RECORD;
    BEGIN
      FOREACH tbl IN ARRAY ARRAY['entity_tags', 'review_votes', 'committee_comments', 'item_revisions'] LOOP
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = ('public.' || tbl)::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%entity_type%'
            AND pg_get_constraintdef(oid) LIKE '%content_block%'
        ) THEN
          FOR con IN
            SELECT conname FROM pg_constraint
            WHERE conrelid = ('public.' || tbl)::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%entity_type%'
          LOOP
            EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, con.conname);
          END LOOP;
          EXECUTE format(
            'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (entity_type IN (''rule'', ''skill'', ''combat_call'', ''game_signal'', ''spell_definition'', ''spell_technique'', ''content_block'', ''herb'', ''alchemy_recipe'', ''crafting_material'', ''crafting_recipe'', ''imbue'', ''land'', ''people''))',
            tbl, tbl || '_entity_type_check'
          );
        END IF;
      END LOOP;
    END $$;
  `);

  // 4. Non-destructively migrate legacy ruleset_items -> rules / combat_calls / game_signals
  const hasLegacyItems = await tableExists(pool, 'ruleset_items');
  const existingUserIds = new Set(
    (await db.select({ id: usersTable.id }).from(usersTable)).map((u) => u.id)
  );
  const existingCategorySlugs = new Set(
    (await db.select({ slug: ruleCategoriesTable.slug }).from(ruleCategoriesTable)).map(
      (c) => c.slug
    )
  );
  const validImportBatches = new Set(
    (await pool.query<{ id: string }>(`SELECT id FROM import_batches`)).rows.map((r) => r.id)
  );

  const migratedEntityTypeById = new Map<string, DomainEntityType>();

  if (hasLegacyItems) {
    const hasCallDetails = await tableExists(pool, 'combat_call_details');
    const hasSignalDetails = await tableExists(pool, 'game_signal_details');
    const hasItemKindCol = Boolean(await columnInfo(pool, 'ruleset_items', 'item_kind'));
    const hasBatchCol = Boolean(await columnInfo(pool, 'ruleset_items', 'import_batch_id'));

    const callDetailsMap = new Map<
      string,
      {
        name: string;
        damage_or_duration: string;
        damage_or_duration_en: string;
        call_type: 'Direct' | 'Enchantment' | 'Modifier' | 'Response';
        mind_affecting: boolean;
        sort_order: number;
      }
    >();
    if (hasCallDetails) {
      const res = await pool.query<{
        item_id: string;
        name: string;
        damage_or_duration: string;
        damage_or_duration_en: string;
        call_type: 'Direct' | 'Enchantment' | 'Modifier' | 'Response';
        mind_affecting: boolean;
        sort_order: number;
      }>(`SELECT * FROM combat_call_details`);
      for (const r of res.rows) callDetailsMap.set(r.item_id, r);
    }

    const signalDetailsMap = new Map<
      string,
      {
        name: string;
        who_can_call: string;
        sort_order: number;
      }
    >();
    if (hasSignalDetails) {
      const res = await pool.query<{
        item_id: string;
        name: string;
        who_can_call: string;
        sort_order: number;
      }>(`SELECT * FROM game_signal_details`);
      for (const r of res.rows) signalDetailsMap.set(r.item_id, r);
    }

    const legacyRows = await pool.query<{
      id: string;
      code: string;
      title_nl: string;
      title_en: string;
      category: string;
      item_kind?: string;
      source_book: string;
      import_batch_id?: string | null;
      version: string;
      status: 'Draft' | 'Under Review' | 'Approved' | 'Published' | 'Archived';
      content_nl: string;
      content_en: string;
      tags: string[] | null;
      updated_at: string;
      updated_by: string;
      created_by_id: string | null;
      voted_by: Record<string, 'for' | 'against' | 'abstain'> | null;
    }>(`
      SELECT
        id, code, title_nl, title_en, category,
        ${hasItemKindCol ? 'item_kind' : "'rule' AS item_kind"},
        source_book,
        ${hasBatchCol ? 'import_batch_id' : 'NULL AS import_batch_id'},
        version, status, content_nl, content_en, tags, updated_at, updated_by, created_by_id, voted_by
      FROM ruleset_items
    `);

    const callSeedByCode = new Map(
      buildCombatCallSeeds().map((s) => [s.code.toLowerCase(), s])
    );
    const signalSeedByCode = new Map(
      buildGameSignalSeeds().map((s) => [s.code.toLowerCase(), s])
    );

    let sortIdx = 0;
    for (const row of legacyRows.rows) {
      sortIdx += 1;
      const versionId = await resolveVersionId(db, row.version);
      const categorySlug = existingCategorySlugs.has(row.category) ? row.category : 'Spelregels';
      const createdById =
        row.created_by_id && existingUserIds.has(row.created_by_id) ? row.created_by_id : null;
      const importBatchId =
        row.import_batch_id && validImportBatches.has(row.import_batch_id)
          ? row.import_batch_id
          : null;
      const updatedAt = parseTimestampOrNow(row.updated_at);
      const tags = Array.isArray(row.tags) ? row.tags : [];

      const entityType: DomainEntityType = callDetailsMap.has(row.id)
        ? 'combat_call'
        : signalDetailsMap.has(row.id)
        ? 'game_signal'
        : inferEntityType(row.code, row.item_kind);

      migratedEntityTypeById.set(row.id, entityType);

      if (entityType === 'combat_call') {
        const det = callDetailsMap.get(row.id);
        const seedFallback = callSeedByCode.get(row.code.toLowerCase());
        const parsed = parseCallMetaFromText(row.content_nl, row.content_en, {
          callType: det?.call_type ?? seedFallback?.callType ?? 'Direct',
          damageOrDurationNl:
            det?.damage_or_duration ?? seedFallback?.damageOrDurationNl ?? '',
          damageOrDurationEn:
            det?.damage_or_duration_en ?? seedFallback?.damageOrDurationEn ?? '',
          mindAffecting: det?.mind_affecting ?? seedFallback?.mindAffecting ?? false,
        });

        await db
          .insert(combatCallsTable)
          .values({
            id: row.id,
            code: row.code,
            name: det?.name || row.title_nl,
            callType: parsed.callType,
            damageOrDurationNl: parsed.damageOrDurationNl,
            damageOrDurationEn: parsed.damageOrDurationEn,
            mindAffecting: parsed.mindAffecting,
            descriptionNl: parsed.descriptionNl,
            descriptionEn: parsed.descriptionEn,
            categorySlug,
            versionId,
            sectionRef: row.source_book || null,
            status: row.status,
            sortOrder: det?.sort_order ?? seedFallback?.sortOrder ?? sortIdx,
            importBatchId,
            createdById,
            updatedByName: row.updated_by || 'Codex Canon',
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoNothing();
      } else if (entityType === 'game_signal') {
        const det = signalDetailsMap.get(row.id);
        const seedFallback = signalSeedByCode.get(row.code.toLowerCase());
        const parsed = parseSignalMetaFromText(row.content_nl, row.content_en, {
          whoCanCall: det?.who_can_call ?? seedFallback?.whoCanCall ?? '',
        });

        await db
          .insert(gameSignalsTable)
          .values({
            id: row.id,
            code: row.code,
            name: det?.name || row.title_nl,
            whoCanCall: parsed.whoCanCall,
            descriptionNl: parsed.descriptionNl,
            descriptionEn: parsed.descriptionEn,
            categorySlug,
            versionId,
            sectionRef: row.source_book || null,
            status: row.status,
            sortOrder: det?.sort_order ?? seedFallback?.sortOrder ?? sortIdx,
            importBatchId,
            createdById,
            updatedByName: row.updated_by || 'Codex Canon',
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoNothing();
      } else {
        await db
          .insert(rulesTable)
          .values({
            id: row.id,
            code: row.code,
            titleNl: row.title_nl,
            titleEn: row.title_en,
            bodyNl: row.content_nl,
            bodyEn: row.content_en,
            categorySlug,
            versionId,
            sectionRef: row.source_book || null,
            status: row.status,
            sortOrder: sortIdx,
            importBatchId,
            createdById,
            updatedByName: row.updated_by || 'Codex Canon',
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoNothing();
      }

      if (tags.length > 0) {
        await syncEntityTags(db, entityType, row.id, tags);
      }

      // Preserve only valid user votes referencing real rows in `users`
      if (row.voted_by && typeof row.voted_by === 'object') {
        for (const [uid, vote] of Object.entries(row.voted_by)) {
          if (
            existingUserIds.has(uid) &&
            (vote === 'for' || vote === 'against' || vote === 'abstain')
          ) {
            await db
              .insert(reviewVotesTable)
              .values({ entityType, entityId: row.id, userId: uid, vote })
              .onConflictDoNothing();
          }
        }
      }
    }
  }

  // 5. Upgrade legacy committee_comments & item_revisions columns -> entity_type / entity_id
  if (await columnInfo(pool, 'committee_comments', 'item_id')) {
    await pool.query(
      `ALTER TABLE committee_comments ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'rule'`
    );
    await pool.query(`ALTER TABLE committee_comments ADD COLUMN IF NOT EXISTS entity_id TEXT`);
    await pool.query(
      `UPDATE committee_comments SET entity_id = item_id WHERE entity_id IS NULL`
    );
    for (const [eid, etype] of migratedEntityTypeById.entries()) {
      await pool.query(
        `UPDATE committee_comments SET entity_type = $1 WHERE entity_id = $2`,
        [etype, eid]
      );
    }
    await pool.query(
      `UPDATE committee_comments SET moderated = FALSE WHERE moderated IS NULL`
    );
    await pool.query(
      `ALTER TABLE committee_comments ALTER COLUMN moderated SET DEFAULT FALSE`
    );
    await pool.query(`ALTER TABLE committee_comments ALTER COLUMN moderated SET NOT NULL`);
    await pool.query(`ALTER TABLE committee_comments ALTER COLUMN entity_id SET NOT NULL`);
    await convertTextColumnToTimestamptz(pool, 'committee_comments', 'created_at', false);
    await convertTextColumnToTimestamptz(pool, 'committee_comments', 'moderated_at', true);
    await pool.query(`ALTER TABLE committee_comments DROP COLUMN IF EXISTS item_id`);
  }

  if (await columnInfo(pool, 'item_revisions', 'item_id')) {
    await pool.query(
      `ALTER TABLE item_revisions ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'rule'`
    );
    await pool.query(`ALTER TABLE item_revisions ADD COLUMN IF NOT EXISTS entity_id TEXT`);
    await pool.query(
      `ALTER TABLE item_revisions ADD COLUMN IF NOT EXISTS version_id TEXT`
    );
    await pool.query(`UPDATE item_revisions SET entity_id = item_id WHERE entity_id IS NULL`);
    for (const [eid, etype] of migratedEntityTypeById.entries()) {
      await pool.query(`UPDATE item_revisions SET entity_type = $1 WHERE entity_id = $2`, [
        etype,
        eid,
      ]);
    }
    const revsNeedingVid = await pool.query<{ id: string; ruleset_version: string }>(
      `SELECT id, ruleset_version FROM item_revisions WHERE version_id IS NULL`
    );
    for (const r of revsNeedingVid.rows) {
      const vid = await resolveVersionId(db, r.ruleset_version);
      await pool.query(`UPDATE item_revisions SET version_id = $1 WHERE id = $2`, [
        vid,
        r.id,
      ]);
    }
    await pool.query(`UPDATE item_revisions SET reverted = FALSE WHERE reverted IS NULL`);
    await pool.query(`ALTER TABLE item_revisions ALTER COLUMN reverted SET DEFAULT FALSE`);
    await pool.query(`ALTER TABLE item_revisions ALTER COLUMN reverted SET NOT NULL`);
    await pool.query(`ALTER TABLE item_revisions ALTER COLUMN entity_id SET NOT NULL`);
    await convertTextColumnToTimestamptz(pool, 'item_revisions', 'created_at', false);
    await pool.query(`ALTER TABLE item_revisions DROP COLUMN IF EXISTS item_id`);
  }

  // 5b. Idempotently align legacy table nullability, FKs, and CHECK constraints
  // so upgraded Preview/Production DBs match fresh installs from CREATE TABLE above.
  await pool.query(`
    ALTER TABLE public.import_batches ALTER COLUMN imported_by_id DROP NOT NULL;
    ALTER TABLE public.committee_comments ALTER COLUMN author_id DROP NOT NULL;
    ALTER TABLE public.item_revisions ALTER COLUMN author_id DROP NOT NULL;

    -- Null out orphaned nullable references before attaching ON DELETE SET NULL FKs
    -- (display names/roles remain preserved on each row).
    UPDATE public.import_batches
      SET imported_by_id = NULL
      WHERE imported_by_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = imported_by_id);

    UPDATE public.committee_comments
      SET author_id = NULL
      WHERE author_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = author_id);

    UPDATE public.item_revisions
      SET author_id = NULL
      WHERE author_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = author_id);

    UPDATE public.item_revisions
      SET version_id = NULL
      WHERE version_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.ruleset_versions v WHERE v.id = version_id);

    DO $$
    BEGIN
      -- CHECK constraints (guarded so unexpected existing rows never block startup)
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.users'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%status%'
      ) AND NOT EXISTS (
        SELECT 1 FROM public.users
        WHERE status NOT IN ('Active', 'Pending', 'Denied', 'Inactive')
      ) THEN
        ALTER TABLE public.users
          ADD CONSTRAINT users_status_check
          CHECK (status IN ('Active', 'Pending', 'Denied', 'Inactive'));
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.ruleset_versions'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%status%'
      ) AND NOT EXISTS (
        SELECT 1 FROM public.ruleset_versions
        WHERE status NOT IN ('Active', 'Draft', 'Archived')
      ) THEN
        ALTER TABLE public.ruleset_versions
          ADD CONSTRAINT ruleset_versions_status_check
          CHECK (status IN ('Active', 'Draft', 'Archived'));
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.import_batches'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%mode%'
      ) AND NOT EXISTS (
        SELECT 1 FROM public.import_batches
        WHERE mode NOT IN ('additive', 'upsert')
      ) THEN
        ALTER TABLE public.import_batches
          ADD CONSTRAINT import_batches_mode_check
          CHECK (mode IN ('additive', 'upsert'));
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.item_revisions'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%change_type%'
      ) AND NOT EXISTS (
        SELECT 1 FROM public.item_revisions
        WHERE change_type NOT IN ('Created', 'Content Edit', 'Status Change', 'Approved', 'Published', 'Reverted', 'Deleted')
      ) THEN
        ALTER TABLE public.item_revisions
          ADD CONSTRAINT item_revisions_change_type_check
          CHECK (change_type IN ('Created', 'Content Edit', 'Status Change', 'Approved', 'Published', 'Reverted', 'Deleted'));
      END IF;

      -- Foreign keys
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.ruleset_changelogs'::regclass
          AND c.contype = 'f'
          AND a.attname = 'version_id'
      ) AND NOT EXISTS (
        SELECT 1 FROM public.ruleset_changelogs cl
        WHERE NOT EXISTS (SELECT 1 FROM public.ruleset_versions v WHERE v.id = cl.version_id)
      ) THEN
        ALTER TABLE public.ruleset_changelogs
          ADD CONSTRAINT ruleset_changelogs_version_id_fkey
          FOREIGN KEY (version_id) REFERENCES public.ruleset_versions(id) ON DELETE RESTRICT;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.import_batches'::regclass
          AND c.contype = 'f'
          AND a.attname = 'imported_by_id'
      ) THEN
        ALTER TABLE public.import_batches
          ADD CONSTRAINT import_batches_imported_by_id_fkey
          FOREIGN KEY (imported_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.committee_comments'::regclass
          AND c.contype = 'f'
          AND a.attname = 'author_id'
      ) THEN
        ALTER TABLE public.committee_comments
          ADD CONSTRAINT committee_comments_author_id_fkey
          FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.item_revisions'::regclass
          AND c.contype = 'f'
          AND a.attname = 'author_id'
      ) THEN
        ALTER TABLE public.item_revisions
          ADD CONSTRAINT item_revisions_author_id_fkey
          FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.item_revisions'::regclass
          AND c.contype = 'f'
          AND a.attname = 'version_id'
      ) THEN
        ALTER TABLE public.item_revisions
          ADD CONSTRAINT item_revisions_version_id_fkey
          FOREIGN KEY (version_id) REFERENCES public.ruleset_versions(id) ON DELETE SET NULL;
      END IF;
    END $$;

    -- Secondary lookup indexes for cross-entity joins and governance feeds
    CREATE INDEX IF NOT EXISTS entity_tags_tag_id_idx
      ON public.entity_tags (tag_id);
    CREATE INDEX IF NOT EXISTS committee_comments_entity_idx
      ON public.committee_comments (entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS review_votes_entity_idx
      ON public.review_votes (entity_type, entity_id, vote);
    CREATE INDEX IF NOT EXISTS item_revisions_entity_idx
      ON public.item_revisions (entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS item_revisions_entity_change_idx
      ON public.item_revisions (entity_id, change_type);
    CREATE INDEX IF NOT EXISTS item_revisions_created_idx
      ON public.item_revisions (created_at DESC, revision_number DESC, id DESC);
    CREATE INDEX IF NOT EXISTS alchemy_recipe_herbs_herb_id_idx
      ON public.alchemy_recipe_herbs (herb_id);
    CREATE INDEX IF NOT EXISTS crafting_recipe_materials_material_id_idx
      ON public.crafting_recipe_materials (material_id);
    CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx
      ON public.admin_audit_logs (created_at DESC, id DESC);
  `);

  // 6. Seed missing base rules, Combat Calls, Game Signals, comments, revisions, changelogs
  await seedMissingDomainCanon(db);

  // 7. Remove obsolete/superseded tables so Neon Console stays spotless
  await pool.query(`DROP TABLE IF EXISTS combat_call_details`);
  await pool.query(`DROP TABLE IF EXISTS game_signal_details`);
  await pool.query(`DROP TABLE IF EXISTS source_documents`);

  if (hasLegacyItems) {
    // Only drop ruleset_items if every legacy row is accounted for across the 3 new tables
    const [{ rows: legacyCntRows }, { rows: migratedCntRows }] = await Promise.all([
      pool.query<{ cnt: string }>(`SELECT count(*)::text AS cnt FROM ruleset_items`),
      pool.query<{ cnt: string }>(
        `SELECT (
          (SELECT count(*) FROM rules) +
          (SELECT count(*) FROM combat_calls) +
          (SELECT count(*) FROM game_signals)
        )::text AS cnt`
      ),
    ]);
    const legacyCnt = Number(legacyCntRows[0]?.cnt ?? '0');
    const migratedCnt = Number(migratedCntRows[0]?.cnt ?? '0');
    if (migratedCnt >= legacyCnt) {
      await pool.query(`DROP TABLE IF EXISTS ruleset_items`);
    }
  }

  // Stamp schema & seed completion so cold serverless instances skip DDL/seed checks in 1 query
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.codex_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Upgrade subcategory_access_rules -> role-based allowed_roles JSONB array
  await pool.query(`
    ALTER TABLE subcategory_access_rules
    ADD COLUMN IF NOT EXISTS allowed_roles JSONB NOT NULL DEFAULT '[]'::jsonb;
  `);
  const legacyPermsCol = await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'subcategory_access_rules'
      AND column_name = 'required_permissions'
    LIMIT 1;
  `);
  if (legacyPermsCol.rows.length > 0) {
    await pool.query(`
      UPDATE subcategory_access_rules sar
      SET allowed_roles = CASE
        WHEN sar.subcategory_key = 'imbues-custom'
          THEN '["Admin", "Committee", "Moderator"]'::jsonb
        ELSE COALESCE(
          (
            SELECT jsonb_agg(r_name)
            FROM (
              SELECT 'Admin'::text AS r_name, 0 AS ord
              UNION ALL
              SELECT rd.name AS r_name, 1 AS ord
              FROM role_definitions rd
              WHERE rd.name <> 'Admin'
                AND rd.permissions ?| ARRAY(
                  SELECT jsonb_array_elements_text(sar.required_permissions)
                )
              ORDER BY ord, r_name
            ) matched
          ),
          '["Admin"]'::jsonb
        )
      END
      WHERE jsonb_array_length(sar.allowed_roles) = 0;
    `);
    await pool.query(`
      ALTER TABLE subcategory_access_rules
      DROP COLUMN IF EXISTS required_permissions;
    `);
  }
  await pool.query(`
    ALTER TABLE subcategory_access_rules
    DROP COLUMN IF EXISTS required_permission;
  `);
  await pool.query(`
    UPDATE subcategory_access_rules
    SET allowed_roles = jsonb_build_array('Admin') || allowed_roles
    WHERE NOT (allowed_roles ? 'Admin');
  `);

  // Strip deprecated view_custom_imbues permission if present in DB
  await pool.query(`
    UPDATE role_definitions
    SET permissions = permissions - 'view_custom_imbues'
    WHERE permissions ? 'view_custom_imbues';
  `);
  await pool.query(`
    DELETE FROM public.codex_meta WHERE key = 'perm_view_custom_imbues_seeded_v1';
  `);

  // One-time seed: default Custom Imbues role-based rule (deleting it later stays permanent)
  const subAccessSeeded = await pool.query(
    `SELECT value FROM public.codex_meta WHERE key = 'subcategory_access_seeded_v1' LIMIT 1;`
  );
  if (subAccessSeeded.rows.length === 0) {
    await pool.query(`
      INSERT INTO subcategory_access_rules (subcategory_key, allowed_roles, updated_by_name, updated_at)
      VALUES ('imbues-custom', '["Admin", "Committee", "Moderator"]'::jsonb, 'Codex Canon', NOW())
      ON CONFLICT (subcategory_key) DO NOTHING;
    `);
    await pool.query(`
      INSERT INTO public.codex_meta (key, value, updated_at)
      VALUES ('subcategory_access_seeded_v1', 'true', NOW())
      ON CONFLICT (key) DO NOTHING;
    `);
  }

  // Merge duplicate Graveer weerstand (Freedom*) row if present, keeping call_id & history
  await pool.query(`
    DO $$
    DECLARE
      keep_id TEXT := 'imb-graveer-weerstand-freedom';
      dup_id  TEXT := 'imb-0e58b0c9-63e';
    BEGIN
      IF EXISTS (SELECT 1 FROM imbues WHERE id = keep_id)
         AND EXISTS (SELECT 1 FROM imbues WHERE id = dup_id) THEN
        UPDATE imbues k
        SET call_id = COALESCE(k.call_id, d.call_id),
            category_group_def_id = COALESCE(k.category_group_def_id, d.category_group_def_id),
            updated_at = GREATEST(k.updated_at, d.updated_at)
        FROM imbues d
        WHERE k.id = keep_id AND d.id = dup_id;

        UPDATE item_revisions
        SET entity_id = keep_id
        WHERE entity_type = 'imbue' AND entity_id = dup_id;

        UPDATE committee_comments
        SET entity_id = keep_id
        WHERE entity_type = 'imbue' AND entity_id = dup_id;

        INSERT INTO entity_tags (entity_type, entity_id, tag_id)
        SELECT entity_type, keep_id, tag_id
        FROM entity_tags
        WHERE entity_type = 'imbue' AND entity_id = dup_id
        ON CONFLICT DO NOTHING;

        DELETE FROM entity_tags WHERE entity_type = 'imbue' AND entity_id = dup_id;
        DELETE FROM review_votes WHERE entity_type = 'imbue' AND entity_id = dup_id;
        DELETE FROM imbues WHERE id = dup_id;
      END IF;
    END $$;
  `);

  await pool.query(`
    ALTER TABLE herbs DROP COLUMN IF EXISTS is_core;
  `);
  await pool.query(`
    DELETE FROM public.codex_meta WHERE key = 'herbs_is_core_backfilled_v1';
  `);

  await pool.query(
    `
      INSERT INTO public.codex_meta (key, value, updated_at)
      VALUES ('schema_seed_version', $1, NOW())
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value,
          updated_at = NOW();
    `,
    [SCHEMA_SEED_VERSION]
  );
}

async function seedMissingDomainCanon(db: CodexDatabase): Promise<{
  itemsAdded: number;
  changelogsAdded: number;
}> {
  let itemsAdded = 0;

  const [
    [{ value: ruleCnt }],
    [{ value: callCnt }],
    [{ value: sigCnt }],
    allVersions,
    allRuleRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(rulesTable),
    db.select({ value: count() }).from(combatCallsTable),
    db.select({ value: count() }).from(gameSignalsTable),
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesTable),
  ]);

  const versionIdCache = new Map<string, string>();
  for (const v of allVersions) {
    versionIdCache.set(v.id.toLowerCase(), v.id);
    versionIdCache.set(v.version.toLowerCase(), v.id);
  }
  const getVersionId = async (label: string): Promise<string> => {
    const key = label.trim().toLowerCase();
    const cached = versionIdCache.get(key);
    if (cached) return cached;
    const resolved = await resolveVersionId(db, label);
    versionIdCache.set(key, resolved);
    return resolved;
  };

  const callSeeds = buildCombatCallSeeds();
  const signalSeeds = buildGameSignalSeeds();
  const callSeedByCode = new Map(callSeeds.map((s) => [s.code.toLowerCase(), s]));
  const signalSeedByCode = new Map(signalSeeds.map((s) => [s.code.toLowerCase(), s]));

  // Seed INITIAL_RULES_ITEMS only when catalog is empty (or via explicit sync)
  if (ruleCnt === 0 && callCnt === 0 && sigCnt === 0) {
    let idx = 0;
    for (const item of INITIAL_RULES_ITEMS) {
      idx += 1;
      const versionId = await getVersionId(item.version);
      const entityType = inferEntityType(item.code, item.itemKind);
      const updatedAt = parseTimestampOrNow(item.updatedAt);

      if (entityType === 'combat_call') {
        const seedFallback = callSeedByCode.get(item.code.toLowerCase());
        const parsed = parseCallMetaFromText(item.contentNl, item.contentEn, {
          callType: seedFallback?.callType ?? 'Direct',
          damageOrDurationNl: seedFallback?.damageOrDurationNl ?? '',
          damageOrDurationEn: seedFallback?.damageOrDurationEn ?? '',
          mindAffecting: seedFallback?.mindAffecting ?? false,
        });
        await db
          .insert(combatCallsTable)
          .values({
            id: item.id,
            code: item.code,
            name: seedFallback?.name ?? item.titleNl,
            callType: parsed.callType,
            damageOrDurationNl: parsed.damageOrDurationNl,
            damageOrDurationEn: parsed.damageOrDurationEn,
            mindAffecting: parsed.mindAffecting,
            descriptionNl: parsed.descriptionNl,
            descriptionEn: parsed.descriptionEn,
            categorySlug: item.category,
            versionId,
            sectionRef: item.sourceBook,
            status: item.status,
            sortOrder: seedFallback?.sortOrder ?? idx,
            updatedByName: item.updatedBy,
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoNothing();
      } else if (entityType === 'game_signal') {
        const seedFallback = signalSeedByCode.get(item.code.toLowerCase());
        const parsed = parseSignalMetaFromText(item.contentNl, item.contentEn, {
          whoCanCall: seedFallback?.whoCanCall ?? '',
        });
        await db
          .insert(gameSignalsTable)
          .values({
            id: item.id,
            code: item.code,
            name: seedFallback?.name ?? item.titleNl,
            whoCanCall: parsed.whoCanCall,
            descriptionNl: parsed.descriptionNl,
            descriptionEn: parsed.descriptionEn,
            categorySlug: item.category,
            versionId,
            sectionRef: item.sourceBook,
            status: item.status,
            sortOrder: seedFallback?.sortOrder ?? idx,
            updatedByName: item.updatedBy,
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoNothing();
      } else {
        await db
          .insert(rulesTable)
          .values({
            id: item.id,
            code: item.code,
            titleNl: item.titleNl,
            titleEn: item.titleEn,
            bodyNl: item.contentNl,
            bodyEn: item.contentEn,
            categorySlug: item.category,
            versionId,
            sectionRef: item.sourceBook,
            status: item.status,
            sortOrder: idx,
            updatedByName: item.updatedBy,
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoNothing();
      }
      await syncEntityTags(db, entityType, item.id, item.tags);
      itemsAdded += 1;
    }
  }

  // Always ensure all 24 Combat Calls exist in combat_calls (non-destructive)
  const existingCalls = await db
    .select({
      id: combatCallsTable.id,
      code: combatCallsTable.code,
      versionId: combatCallsTable.versionId,
    })
    .from(combatCallsTable);
  const existingCallIds = new Set(existingCalls.map((c) => c.id));
  const existingCallKeys = new Set(
    existingCalls.map((c) => `${c.code.trim().toLowerCase()}::${c.versionId}`)
  );

  for (const seed of callSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingCallIds.has(seed.id) || existingCallKeys.has(k)) continue;
    await db
      .insert(combatCallsTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        callType: seed.callType,
        damageOrDurationNl: seed.damageOrDurationNl,
        damageOrDurationEn: seed.damageOrDurationEn,
        mindAffecting: seed.mindAffecting,
        descriptionNl: seed.descriptionNl,
        descriptionEn: seed.descriptionEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'combat_call', seed.id, seed.tags);
    existingCallIds.add(seed.id);
    existingCallKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 5 Game Signals exist in game_signals (non-destructive)
  const existingSignals = await db
    .select({
      id: gameSignalsTable.id,
      code: gameSignalsTable.code,
      versionId: gameSignalsTable.versionId,
    })
    .from(gameSignalsTable);
  const existingSigIds = new Set(existingSignals.map((s) => s.id));
  const existingSigKeys = new Set(
    existingSignals.map((s) => `${s.code.trim().toLowerCase()}::${s.versionId}`)
  );

  for (const seed of signalSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingSigIds.has(seed.id) || existingSigKeys.has(k)) continue;
    await db
      .insert(gameSignalsTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        whoCanCall: seed.whoCanCall,
        descriptionNl: seed.descriptionNl,
        descriptionEn: seed.descriptionEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'game_signal', seed.id, seed.tags);
    existingSigIds.add(seed.id);
    existingSigKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 11 Herbs exist in herbs & promote any legacy VA-HERB-* rows out of rules
  const herbSeeds = buildHerbSeeds();
  const herbSeedByCode = new Map(herbSeeds.map((h) => [h.code.toLowerCase(), h]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isHerbRow =
      (upper.startsWith('VA-HERB-') || upper.startsWith('VA-HRB-')) && !upper.endsWith('-DEL');
    if (!isHerbRow) continue;

    const normalizedCode = upper.startsWith('VA-HRB-')
      ? `VA-HERB-${upper.slice('VA-HRB-'.length)}`
      : r.code;
    const seedFallback = herbSeedByCode.get(normalizedCode.toLowerCase());
    const parsed = parseHerbMetaFromText(r.bodyNl, r.bodyEn, {
      rarity: seedFallback?.rarity ?? 'Common',
      primarySkill: seedFallback?.primarySkill ?? 'Meerdere vaardigheden',
      replacesInspirationAt: seedFallback?.replacesInspirationAt ?? null,
    });

    await db
      .insert(herbsTable)
      .values({
        id: r.id,
        code: normalizedCode,
        name: seedFallback?.name ?? r.titleNl,
        rarity: parsed.rarity,
        primarySkill: parsed.primarySkill,
        replacesInspirationAt: parsed.replacesInspirationAt,
        loreNl: parsed.loreNl,
        loreEn: parsed.loreEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 99,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    const pool = getPool();
    if (pool) {
      await pool.query(`UPDATE entity_tags SET entity_type = 'herb' WHERE entity_id = $1 AND entity_type = 'rule'`, [r.id]);
      await pool.query(`UPDATE review_votes SET entity_type = 'herb' WHERE entity_id = $1 AND entity_type = 'rule'`, [r.id]);
      await pool.query(`UPDATE committee_comments SET entity_type = 'herb' WHERE entity_id = $1 AND entity_type = 'rule'`, [r.id]);
      await pool.query(`UPDATE item_revisions SET entity_type = 'herb' WHERE entity_id = $1 AND entity_type = 'rule'`, [r.id]);
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingHerbs = await db
    .select({
      id: herbsTable.id,
      code: herbsTable.code,
      versionId: herbsTable.versionId,
    })
    .from(herbsTable);
  const existingHerbIds = new Set(existingHerbs.map((h) => h.id));
  const existingHerbKeys = new Set(
    existingHerbs.map((h) => `${h.code.trim().toLowerCase()}::${h.versionId}`)
  );

  for (const seed of herbSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingHerbIds.has(seed.id) || existingHerbKeys.has(k)) continue;
    await db
      .insert(herbsTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        rarity: seed.rarity,
        primarySkill: seed.primarySkill,
        replacesInspirationAt: seed.replacesInspirationAt,
        loreNl: seed.loreNl,
        loreEn: seed.loreEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'herb', seed.id, seed.tags);
    existingHerbIds.add(seed.id);
    existingHerbKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 90 Alchemy Recipes exist in alchemy_recipes (+ normalized alchemy_recipe_herbs)
  // and promote any non-numeric legacy VA-ALC-* rows out of rules (keeping VA-ALC-01 / VA-ALC-02 as rules)
  const recipeSeeds = buildAlchemyRecipeSeeds();
  const recipeSeedByCode = new Map(recipeSeeds.map((r) => [r.code.toLowerCase(), r]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isRecipeRow =
      upper.startsWith('VA-ALC-') &&
      !upper.endsWith('-DEL') &&
      !/^VA-ALC-\d+$/.test(upper);
    if (!isRecipeRow) continue;

    const seedFallback = recipeSeedByCode.get(upper.toLowerCase());
    const parsed = parseRecipeMetaFromText(r.bodyNl, r.bodyEn, {
      skillName: seedFallback?.skillName ?? 'Genezende Dranken',
      tier: seedFallback?.tier ?? 'A',
      inspiration: seedFallback?.inspiration ?? 1,
      ingredients: seedFallback?.ingredients ?? [],
    });

    await db
      .insert(alchemyRecipesTable)
      .values({
        id: r.id,
        code: r.code,
        name:
          seedFallback?.name ??
          r.titleNl.replace(/^Nieuw (?:Recept|Alchemierecept):\s*/i, '').trim(),
        skillId: parsed.skillId,
        skillName: parsed.skillName,
        tier: parsed.tier,
        inspiration: parsed.inspiration,
        effectNl: parsed.effectNl,
        effectEn: parsed.effectEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();
    await syncRecipeHerbs(db, r.id, parsed.ingredients);

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'alchemy_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'alchemy_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'alchemy_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'alchemy_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingRecipes = await db
    .select({
      id: alchemyRecipesTable.id,
      code: alchemyRecipesTable.code,
      versionId: alchemyRecipesTable.versionId,
    })
    .from(alchemyRecipesTable);
  const existingRecipeIds = new Set(existingRecipes.map((r) => r.id));
  const existingRecipeKeys = new Set(
    existingRecipes.map((r) => `${r.code.trim().toLowerCase()}::${r.versionId}`)
  );

  for (const seed of recipeSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingRecipeIds.has(seed.id) || existingRecipeKeys.has(k)) continue;
    await db
      .insert(alchemyRecipesTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        skillId: seed.skillId,
        skillName: seed.skillName,
        tier: seed.tier,
        inspiration: seed.inspiration,
        effectNl: seed.effectNl,
        effectEn: seed.effectEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncRecipeHerbs(db, seed.id, seed.ingredients);
    await syncEntityTags(db, 'alchemy_recipe', seed.id, seed.tags);
    existingRecipeIds.add(seed.id);
    existingRecipeKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 23 Crafting Materials exist in crafting_materials
  // and promote any legacy non-DEL VA-MAT-* rows out of rules
  const materialSeeds = buildCraftingMaterialSeeds();
  const materialSeedByCode = new Map(materialSeeds.map((m) => [m.code.toLowerCase(), m]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isMaterialRow = upper.startsWith('VA-MAT-') && !upper.endsWith('-DEL');
    if (!isMaterialRow) continue;

    const seedFallback = materialSeedByCode.get(upper.toLowerCase());
    const parsed = parseMaterialMetaFromText(r.bodyNl, r.bodyEn, {
      rarity: seedFallback?.rarity,
      inspirationCost: seedFallback?.inspirationCost ?? 1,
      imbueCap: seedFallback?.imbueCap ?? 0,
      requiredSkill: seedFallback?.requiredSkill ?? 'Elke crafting vaardigheid',
      skillId: seedFallback?.skillId ?? null,
    });

    await db
      .insert(craftingMaterialsTable)
      .values({
        id: r.id,
        code: r.code,
        name:
          seedFallback?.name ??
          r.titleNl.replace(/^(?:Nieuw Materiaal|Materiaal):\s*/i, '').trim(),
        rarity: parsed.rarity,
        inspirationCost: parsed.inspirationCost,
        imbueCap: parsed.imbueCap,
        requiredSkill: parsed.requiredSkill,
        skillId: parsed.skillId,
        notesNl: parsed.notesNl,
        notesEn: parsed.notesEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'crafting_material' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'crafting_material' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'crafting_material' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'crafting_material' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingMaterials = await db
    .select({
      id: craftingMaterialsTable.id,
      code: craftingMaterialsTable.code,
      versionId: craftingMaterialsTable.versionId,
    })
    .from(craftingMaterialsTable);
  const existingMaterialIds = new Set(existingMaterials.map((m) => m.id));
  const existingMaterialKeys = new Set(
    existingMaterials.map((m) => `${m.code.trim().toLowerCase()}::${m.versionId}`)
  );

  for (const seed of materialSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingMaterialIds.has(seed.id) || existingMaterialKeys.has(k)) continue;
    await db
      .insert(craftingMaterialsTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        rarity: seed.rarity ?? null,
        inspirationCost: seed.inspirationCost,
        imbueCap: seed.imbueCap,
        requiredSkill: seed.requiredSkill,
        skillId: seed.skillId,
        notesNl: seed.notesNl,
        notesEn: seed.notesEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'crafting_material', seed.id, seed.tags);
    existingMaterialIds.add(seed.id);
    existingMaterialKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 39 Crafting Recipes exist in crafting_recipes (+ normalized crafting_recipe_materials)
  // and promote any legacy non-DEL VA-MCR-* rows out of rules
  const craftingRecipeSeeds = buildCraftingRecipeSeeds();
  const craftingRecipeSeedByCode = new Map(
    craftingRecipeSeeds.map((r) => [r.code.toLowerCase(), r])
  );

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isCraftingRecipeRow = upper.startsWith('VA-MCR-') && !upper.endsWith('-DEL');
    if (!isCraftingRecipeRow) continue;

    const seedFallback = craftingRecipeSeedByCode.get(upper.toLowerCase());
    const parsed = parseCraftingRecipeMetaFromText(r.bodyNl, r.bodyEn, {
      requiredSkill: seedFallback?.requiredSkill ?? 'Meestersmid A',
      skillId: seedFallback?.skillId ?? '',
      cost: seedFallback?.cost ?? '1 insp',
      materials: seedFallback?.materials ?? [],
    });

    await db
      .insert(craftingRecipesTable)
      .values({
        id: r.id,
        code: r.code,
        name:
          seedFallback?.name ??
          r.titleNl.replace(/^(?:Nieuw Voorwerp|Voorwerp|Recept):\s*/i, '').trim(),
        requiredSkill: parsed.requiredSkill,
        skillId: parsed.skillId,
        cost: parsed.cost,
        effectNl: parsed.effectNl,
        effectEn: parsed.effectEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();
    await syncCraftingRecipeMaterials(db, r.id, parsed.materials);

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'crafting_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'crafting_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'crafting_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'crafting_recipe' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingCraftingRecipes = await db
    .select({
      id: craftingRecipesTable.id,
      code: craftingRecipesTable.code,
      versionId: craftingRecipesTable.versionId,
    })
    .from(craftingRecipesTable);
  const existingCraftingRecipeIds = new Set(existingCraftingRecipes.map((r) => r.id));
  const existingCraftingRecipeKeys = new Set(
    existingCraftingRecipes.map((r) => `${r.code.trim().toLowerCase()}::${r.versionId}`)
  );

  for (const seed of craftingRecipeSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingCraftingRecipeIds.has(seed.id) || existingCraftingRecipeKeys.has(k)) continue;
    await db
      .insert(craftingRecipesTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        requiredSkill: seed.requiredSkill,
        skillId: seed.skillId,
        cost: seed.cost,
        effectNl: seed.effectNl,
        effectEn: seed.effectEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncCraftingRecipeMaterials(db, seed.id, seed.materials);
    await syncEntityTags(db, 'crafting_recipe', seed.id, seed.tags);
    existingCraftingRecipeIds.add(seed.id);
    existingCraftingRecipeKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 43 Skills exist in skills (+ normalized skill_prerequisites)
  // and promote any non-DEL VA-SKILL-* rows out of rules
  const skillSeeds = buildSkillSeeds();
  const skillSeedByCode = new Map(skillSeeds.map((s) => [s.code.toLowerCase(), s]));
  const deferredSkillPrereqs: { id: string; prereqIds: string[]; reqText?: string }[] = [];

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isSkillRow = upper.startsWith('VA-SKILL-') && !upper.endsWith('-DEL');
    if (!isSkillRow) continue;

    const seedFallback = skillSeedByCode.get(upper.toLowerCase());
    const parsed = parseSkillMetaFromText(
      r.titleNl,
      r.titleEn,
      r.bodyNl,
      r.bodyEn,
      [],
      seedFallback
        ? {
            skillType: seedFallback.skillType,
            skillCategoryNl: seedFallback.skillCategoryNl,
            skillCategoryEn: seedFallback.skillCategoryEn,
            skillLevel: seedFallback.skillLevel,
            costPoints: seedFallback.costPoints,
            requirementsNl: seedFallback.requirementsNl,
            requirementsEn: seedFallback.requirementsEn,
            prerequisiteSkillIds: seedFallback.prerequisiteSkillIds,
          }
        : undefined
    );

    await db
      .insert(skillsTable)
      .values({
        id: r.id,
        code: r.code,
        skillType: parsed.skillType,
        skillCategoryNl: parsed.skillCategoryNl,
        skillCategoryEn: parsed.skillCategoryEn,
        baseNameNl: seedFallback?.baseNameNl ?? parsed.baseNameNl,
        baseNameEn: seedFallback?.baseNameEn ?? parsed.baseNameEn,
        skillLevel: parsed.skillLevel,
        nameSuffixNl: seedFallback?.nameSuffixNl ?? parsed.nameSuffixNl,
        nameSuffixEn: seedFallback?.nameSuffixEn ?? parsed.nameSuffixEn,
        nameNl: seedFallback?.nameNl ?? parsed.nameNl,
        nameEn: seedFallback?.nameEn ?? parsed.nameEn,
        costPoints: parsed.costPoints,
        requirementsNl: parsed.requirementsNl,
        requirementsEn: parsed.requirementsEn,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    deferredSkillPrereqs.push({
      id: r.id,
      prereqIds: parsed.prerequisiteSkillIds,
      reqText: parsed.requirementsNl,
    });

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'skill' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'skill' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'skill' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'skill' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingSkills = await db
    .select({
      id: skillsTable.id,
      code: skillsTable.code,
      versionId: skillsTable.versionId,
    })
    .from(skillsTable);
  const existingSkillIds = new Set(existingSkills.map((s) => s.id));
  const existingSkillKeys = new Set(
    existingSkills.map((s) => `${s.code.trim().toLowerCase()}::${s.versionId}`)
  );

  for (const seed of skillSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingSkillIds.has(seed.id) || existingSkillKeys.has(k)) continue;
    await db
      .insert(skillsTable)
      .values({
        id: seed.id,
        code: seed.code,
        skillType: seed.skillType,
        skillCategoryNl: seed.skillCategoryNl,
        skillCategoryEn: seed.skillCategoryEn,
        baseNameNl: seed.baseNameNl,
        baseNameEn: seed.baseNameEn,
        skillLevel: seed.skillLevel,
        nameSuffixNl: seed.nameSuffixNl,
        nameSuffixEn: seed.nameSuffixEn,
        nameNl: seed.nameNl,
        nameEn: seed.nameEn,
        costPoints: seed.costPoints,
        requirementsNl: seed.requirementsNl,
        requirementsEn: seed.requirementsEn,
        descriptionNl: seed.descriptionNl,
        descriptionEn: seed.descriptionEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'skill', seed.id, seed.tags);
    deferredSkillPrereqs.push({
      id: seed.id,
      prereqIds: seed.prerequisiteSkillIds,
      reqText: seed.requirementsNl,
    });
    existingSkillIds.add(seed.id);
    existingSkillKeys.add(k);
    itemsAdded += 1;
  }

  for (const item of deferredSkillPrereqs) {
    await syncSkillPrerequisites(db, item.id, item.prereqIds, item.reqText);
  }

  // Always ensure all Definition Pages and Definitions exist in definition_pages / definitions
  // and promote any non-DEL VA-SPT-* / VA-DEF-* / VA-GENDEF-* / VA-SKDEF-* rows out of rules
  for (const page of INITIAL_DEFINITION_PAGES) {
    await db
      .insert(definitionPagesTable)
      .values({
        slug: page.slug,
        definitionGroup: page.definitionGroup,
        categorySlug: page.categorySlug,
        titleNl: page.titleNl,
        titleEn: page.titleEn,
        subtitleNl: page.subtitleNl,
        subtitleEn: page.subtitleEn,
        codePrefix: page.codePrefix,
        sortOrder: page.sortOrder,
      })
      .onConflictDoNothing();
  }

  const spellDefSeeds = buildSpellDefinitionSeeds();
  const spellDefSeedByCode = new Map(spellDefSeeds.map((d) => [d.code.toLowerCase(), d]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isSpellDefRow =
      (upper.startsWith('VA-SPT-') ||
        upper.startsWith('VA-DEF-') ||
        upper.startsWith('VA-GENDEF-') ||
        upper.startsWith('VA-SKDEF-') ||
        upper.startsWith('VA-IMBDEF-')) &&
      !upper.endsWith('-DEL');
    if (!isSpellDefRow) continue;

    const seedFallback = spellDefSeedByCode.get(upper.toLowerCase());
    const parsed = parseSpellDefinitionMetaFromText(
      r.code,
      r.sectionRef ?? undefined,
      [],
      seedFallback?.name ?? r.titleNl,
      seedFallback?.nameEn ?? r.titleEn,
      r.bodyNl,
      r.bodyEn,
      seedFallback
        ? {
            definitionGroup: seedFallback.definitionGroup,
            ruleCategory: seedFallback.ruleCategory,
            summaryNl: seedFallback.summaryNl,
            summaryEn: seedFallback.summaryEn,
          }
        : { definitionGroup: inferSpellDefinitionGroup(r.code, r.sectionRef ?? undefined) }
    );
    const resolvedPageSlug =
      seedFallback?.pageSlug ??
      inferDefinitionPageSlug(r.code, r.sectionRef ?? undefined, parsed.definitionGroup);
    const resolvedCategorySlug =
      r.categorySlug || resolveDefinitionCategorySlug(parsed.definitionGroup);

    await db
      .insert(spellDefinitionsTable)
      .values({
        id: r.id,
        code: r.code,
        pageSlug: resolvedPageSlug,
        definitionGroup: parsed.definitionGroup,
        name: parsed.name,
        nameEn: parsed.nameEn,
        ruleCategory: parsed.ruleCategory,
        summaryNl: parsed.summaryNl,
        summaryEn: parsed.summaryEn,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        categorySlug: resolvedCategorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'spell_definition' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'spell_definition' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'spell_definition' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'spell_definition' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingSpellDefs = await db
    .select({
      id: spellDefinitionsTable.id,
      code: spellDefinitionsTable.code,
      versionId: spellDefinitionsTable.versionId,
    })
    .from(spellDefinitionsTable);
  const existingSpellDefIds = new Set(existingSpellDefs.map((d) => d.id));
  const existingSpellDefKeys = new Set(
    existingSpellDefs.map((d) => `${d.code.trim().toLowerCase()}::${d.versionId}`)
  );

  for (const seed of spellDefSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingSpellDefIds.has(seed.id) || existingSpellDefKeys.has(k)) continue;
    await db
      .insert(spellDefinitionsTable)
      .values({
        id: seed.id,
        code: seed.code,
        pageSlug: seed.pageSlug,
        definitionGroup: seed.definitionGroup,
        name: seed.name,
        nameEn: seed.nameEn,
        ruleCategory: seed.ruleCategory,
        summaryNl: seed.summaryNl,
        summaryEn: seed.summaryEn,
        descriptionNl: seed.descriptionNl,
        descriptionEn: seed.descriptionEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'spell_definition', seed.id, seed.tags);
    existingSpellDefIds.add(seed.id);
    existingSpellDefKeys.add(k);
    itemsAdded += 1;
  }

  // Link the unambiguous 1-to-1 Freedom* resistance imbue to its seeded Imbue Category Group
  const freedomPool = getPool();
  if (freedomPool) {
    await freedomPool.query(`
      UPDATE imbues
      SET category_group_def_id = 'imbdef-freedom-of-movement'
      WHERE category_group_def_id IS NULL
        AND lower(name) = 'graveer weerstand (freedom*)'
        AND EXISTS (SELECT 1 FROM definitions WHERE id = 'imbdef-freedom-of-movement')
    `);
  }

  // Always ensure all Basic/Extra Spells & Techniques exist in spell_techniques
  // and promote any non-numeric, non-DEL VA-SPL-* / VA-TEC-* rows out of rules
  const spellTechSeeds = buildSpellTechniqueSeeds();
  const spellTechSeedByCode = new Map(spellTechSeeds.map((s) => [s.code.toLowerCase(), s]));
  const validSkillIds = new Set(
    (await db.select({ id: skillsTable.id }).from(skillsTable)).map((s) => s.id)
  );
  const allSpellDefRowsForFk = await db
    .select({
      id: spellDefinitionsTable.id,
      name: spellDefinitionsTable.name,
      nameEn: spellDefinitionsTable.nameEn,
    })
    .from(spellDefinitionsTable);
  const validSpellDefIds = new Set(allSpellDefRowsForFk.map((d) => d.id));
  const spellDefIdByName = new Map<string, string>();
  for (const d of allSpellDefRowsForFk) {
    spellDefIdByName.set(d.name.trim().toLowerCase(), d.id);
    if (d.nameEn) spellDefIdByName.set(d.nameEn.trim().toLowerCase(), d.id);
  }

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isSpellTechRow =
      ((upper.startsWith('VA-SPL-') && !/^VA-SPL-\d+$/.test(upper)) ||
        upper.startsWith('VA-TEC-')) &&
      !upper.endsWith('-DEL');
    if (!isSpellTechRow) continue;

    const seedFallback = spellTechSeedByCode.get(upper.toLowerCase());
    const parsed = parseSpellTechniqueMetaFromText(
      r.code,
      r.sectionRef ?? undefined,
      [],
      seedFallback?.nameNl ?? r.titleNl,
      seedFallback?.nameEn ?? r.titleEn,
      r.bodyNl,
      r.bodyEn,
      seedFallback
        ? {
            kind: seedFallback.kind,
            tier: seedFallback.tier,
            skillId: seedFallback.skillId,
            level: seedFallback.level,
            manaCost: seedFallback.manaCost,
            incantationPart1: seedFallback.incantationPart1,
            incantationPart2: seedFallback.incantationPart2,
            descriptionNl: seedFallback.descriptionNl,
            descriptionEn: seedFallback.descriptionEn,
            spellTypes: seedFallback.spellTypes,
            rangeDefId: seedFallback.rangeDefId,
            rangeNl: seedFallback.rangeNl,
            rangeEn: seedFallback.rangeEn,
            durationDefId: seedFallback.durationDefId,
            durationNl: seedFallback.durationNl,
            durationEn: seedFallback.durationEn,
          }
        : {
            kind: inferSpellTechniqueKind(r.code, r.sectionRef ?? undefined),
            tier: inferSpellTechniqueTier(r.sectionRef ?? undefined),
          }
    );

    const safeSkillId = parsed.skillId && validSkillIds.has(parsed.skillId) ? parsed.skillId : null;
    const safeRangeDefId =
      parsed.rangeDefId && validSpellDefIds.has(parsed.rangeDefId) ? parsed.rangeDefId : null;
    const safeDurationDefId =
      parsed.durationDefId && validSpellDefIds.has(parsed.durationDefId)
        ? parsed.durationDefId
        : null;

    await db
      .insert(spellTechniquesTable)
      .values({
        id: r.id,
        code: r.code,
        kind: parsed.kind,
        tier: parsed.tier,
        skillId: safeSkillId,
        nameNl: parsed.nameNl,
        nameEn: parsed.nameEn,
        level: parsed.level,
        manaCost: parsed.manaCost,
        incantationPart1: parsed.incantationPart1,
        incantationPart2: parsed.incantationPart2,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        rangeDefId: safeRangeDefId,
        rangeNl: parsed.rangeNl,
        rangeEn: parsed.rangeEn,
        durationDefId: safeDurationDefId,
        durationNl: parsed.durationNl,
        durationEn: parsed.durationEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();
    await syncSpellTechniqueTypes(db, r.id, parsed.spellTypes, spellDefIdByName);

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'spell_technique' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'spell_technique' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'spell_technique' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'spell_technique' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingSpellTechs = await db
    .select({
      id: spellTechniquesTable.id,
      code: spellTechniquesTable.code,
      versionId: spellTechniquesTable.versionId,
    })
    .from(spellTechniquesTable);
  const existingSpellTechIds = new Set(existingSpellTechs.map((s) => s.id));
  const existingSpellTechKeys = new Set(
    existingSpellTechs.map((s) => `${s.code.trim().toLowerCase()}::${s.versionId}`)
  );

  for (const seed of spellTechSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingSpellTechIds.has(seed.id) || existingSpellTechKeys.has(k)) continue;
    const safeSkillId = seed.skillId && validSkillIds.has(seed.skillId) ? seed.skillId : null;
    const safeRangeDefId =
      seed.rangeDefId && validSpellDefIds.has(seed.rangeDefId) ? seed.rangeDefId : null;
    const safeDurationDefId =
      seed.durationDefId && validSpellDefIds.has(seed.durationDefId)
        ? seed.durationDefId
        : null;
    await db
      .insert(spellTechniquesTable)
      .values({
        id: seed.id,
        code: seed.code,
        kind: seed.kind,
        tier: seed.tier,
        skillId: safeSkillId,
        nameNl: seed.nameNl,
        nameEn: seed.nameEn,
        level: seed.level,
        manaCost: seed.manaCost,
        incantationPart1: seed.incantationPart1,
        incantationPart2: seed.incantationPart2,
        descriptionNl: seed.descriptionNl,
        descriptionEn: seed.descriptionEn,
        rangeDefId: safeRangeDefId,
        rangeNl: seed.rangeNl,
        rangeEn: seed.rangeEn,
        durationDefId: safeDurationDefId,
        durationNl: seed.durationNl,
        durationEn: seed.durationEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncSpellTechniqueTypes(db, seed.id, seed.spellTypes, spellDefIdByName);
    await syncEntityTags(db, 'spell_technique', seed.id, seed.tags);
    existingSpellTechIds.add(seed.id);
    existingSpellTechKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure baseline Content Pages (e.g. skills-points) and ordered Content Blocks exist
  // and promote any existing content block rows (VA-SKPT-HDR/PAR, VA-BLK, VA-DOC) out of rules
  for (const page of INITIAL_CONTENT_PAGES) {
    await db
      .insert(contentPagesTable)
      .values({
        slug: page.slug,
        categorySlug: page.categorySlug,
        titleNl: page.titleNl,
        titleEn: page.titleEn,
        subtitleNl: page.subtitleNl,
        subtitleEn: page.subtitleEn,
        codePrefix: page.codePrefix,
        sortOrder: page.sortOrder,
      })
      .onConflictDoNothing();
  }

  const contentPageSlugs = new Set(
    (await db.select({ slug: contentPagesTable.slug }).from(contentPagesTable)).map(
      (p) => p.slug
    )
  );
  const contentBlockSeeds = buildContentBlockSeeds();
  const contentBlockSeedByCode = new Map(
    contentBlockSeeds.map((s) => [s.code.toLowerCase(), s])
  );

  for (const r of allRuleRows) {
    if (!isContentBlockCode(r.code)) continue;
    const upper = r.code.trim().toUpperCase();
    const seedFallback = contentBlockSeedByCode.get(upper.toLowerCase());
    const inferredPage =
      seedFallback?.pageSlug ?? inferContentBlockPageSlug(r.code, [], r.sectionRef ?? undefined);
    const pageSlug = contentPageSlugs.has(inferredPage) ? inferredPage : 'skills-points';
    const blockType = seedFallback?.blockType ?? inferContentBlockType(r.code, []);

    await db
      .insert(contentBlocksTable)
      .values({
        id: r.id,
        pageSlug,
        code: r.code,
        blockType,
        titleNl: r.titleNl,
        titleEn: r.titleEn || r.titleNl,
        contentNl: r.bodyNl,
        contentEn: r.bodyEn,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        insertAfterCode: null,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'content_block' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'content_block' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'content_block' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'content_block' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingContentBlocks = await db
    .select({
      id: contentBlocksTable.id,
      code: contentBlocksTable.code,
      versionId: contentBlocksTable.versionId,
    })
    .from(contentBlocksTable);
  const existingContentBlockIds = new Set(existingContentBlocks.map((b) => b.id));
  const existingContentBlockKeys = new Set(
    existingContentBlocks.map((b) => `${b.code.trim().toLowerCase()}::${b.versionId}`)
  );

  for (const seed of contentBlockSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingContentBlockIds.has(seed.id) || existingContentBlockKeys.has(k)) continue;
    if (!contentPageSlugs.has(seed.pageSlug)) continue;
    await db
      .insert(contentBlocksTable)
      .values({
        id: seed.id,
        pageSlug: seed.pageSlug,
        code: seed.code,
        blockType: seed.blockType,
        titleNl: seed.titleNl,
        titleEn: seed.titleEn,
        contentNl: seed.contentNl,
        contentEn: seed.contentEn,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        insertAfterCode: seed.insertAfterCode,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'content_block', seed.id, seed.tags);
    existingContentBlockIds.add(seed.id);
    existingContentBlockKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all Imbue Inscriptions (31 standard + 1 custom) exist in imbues
  // and promote any non-DEL VA-IMB-* rows out of rules
  const imbueSeeds = buildImbueSeeds();
  const imbueSeedByCode = new Map(imbueSeeds.map((i) => [i.code.toLowerCase(), i]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isImbueRow = upper.startsWith('VA-IMB-') && !upper.endsWith('-DEL');
    if (!isImbueRow) continue;

    const seedFallback = imbueSeedByCode.get(upper.toLowerCase());
    const parsed = parseImbueMetaFromText(
      r.code,
      [],
      seedFallback?.name ?? r.titleNl,
      seedFallback?.nameEn ?? r.titleEn,
      r.bodyNl,
      r.bodyEn,
      seedFallback
        ? {
            imbueType: seedFallback.imbueType,
            costText: seedFallback.costText,
            effectNl: seedFallback.effectNl,
            effectEn: seedFallback.effectEn,
            requirementsNl: seedFallback.requirementsNl,
            requirementsEn: seedFallback.requirementsEn,
            isCustom: seedFallback.isCustom,
          }
        : undefined
    );

    await db
      .insert(imbuesTable)
      .values({
        id: r.id,
        code: r.code,
        name: parsed.name,
        nameEn: parsed.nameEn,
        imbueType: parsed.imbueType,
        costText: parsed.costText,
        effectNl: parsed.effectNl,
        effectEn: parsed.effectEn,
        requirementsNl: parsed.requirementsNl,
        requirementsEn: parsed.requirementsEn,
        isCustom: parsed.isCustom,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'imbue' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'imbue' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'imbue' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'imbue' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingImbues = await db
    .select({
      id: imbuesTable.id,
      code: imbuesTable.code,
      versionId: imbuesTable.versionId,
    })
    .from(imbuesTable);
  const existingImbueIds = new Set(existingImbues.map((i) => i.id));
  const existingImbueKeys = new Set(
    existingImbues.map((i) => `${i.code.trim().toLowerCase()}::${i.versionId}`)
  );

  for (const seed of imbueSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingImbueIds.has(seed.id) || existingImbueKeys.has(k)) continue;
    await db
      .insert(imbuesTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        nameEn: seed.nameEn,
        imbueType: seed.imbueType,
        costText: seed.costText,
        effectNl: seed.effectNl,
        effectEn: seed.effectEn,
        requirementsNl: seed.requirementsNl,
        requirementsEn: seed.requirementsEn,
        isCustom: seed.isCustom,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'imbue', seed.id, seed.tags);
    existingImbueIds.add(seed.id);
    existingImbueKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 4 Lands exist in lands (+ normalized land_produces)
  // and promote any non-DEL, non-numeric VA-LND-* rows out of rules (keeping VA-LND-01 as rule)
  const landSeeds = buildLandSeeds();
  const landSeedByCode = new Map(landSeeds.map((l) => [l.code.toLowerCase(), l]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isLandRow =
      upper.startsWith('VA-LND-') && !upper.endsWith('-DEL') && !/^VA-LND-\d+$/.test(upper);
    if (!isLandRow) continue;

    const seedFallback = landSeedByCode.get(upper.toLowerCase());
    const parsed = parseLandMetaFromText(r.bodyNl, r.bodyEn, seedFallback);

    await db
      .insert(landsTable)
      .values({
        id: r.id,
        code: r.code,
        name: seedFallback?.name ?? r.titleNl,
        realm: parsed.realm,
        rulerTitle: parsed.rulerTitle,
        ownerBenefit: parsed.ownerBenefit,
        repBenefit: parsed.repBenefit,
        armyStrength: parsed.armyStrength,
        specialNotes: parsed.specialNotes,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();
    await syncLandProduces(db, r.id, parsed.produces);

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'land' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'land' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'land' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'land' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingLands = await db
    .select({
      id: landsTable.id,
      code: landsTable.code,
      versionId: landsTable.versionId,
    })
    .from(landsTable);
  const existingLandIds = new Set(existingLands.map((l) => l.id));
  const existingLandKeys = new Set(
    existingLands.map((l) => `${l.code.trim().toLowerCase()}::${l.versionId}`)
  );

  for (const seed of landSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingLandIds.has(seed.id) || existingLandKeys.has(k)) continue;
    await db
      .insert(landsTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        realm: seed.realm,
        rulerTitle: seed.rulerTitle,
        ownerBenefit: seed.ownerBenefit,
        repBenefit: seed.repBenefit,
        armyStrength: seed.armyStrength,
        specialNotes: seed.specialNotes,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncLandProduces(db, seed.id, seed.produces);
    await syncEntityTags(db, 'land', seed.id, seed.tags);
    existingLandIds.add(seed.id);
    existingLandKeys.add(k);
    itemsAdded += 1;
  }

  // Always ensure all 4 Peoples exist in peoples
  // and promote any non-DEL, non-numeric VA-PPL-* rows out of rules
  const peopleSeeds = buildPeopleSeeds();
  const peopleSeedByCode = new Map(peopleSeeds.map((p) => [p.code.toLowerCase(), p]));

  for (const r of allRuleRows) {
    const upper = r.code.trim().toUpperCase();
    const isPeopleRow =
      upper.startsWith('VA-PPL-') && !upper.endsWith('-DEL') && !/^VA-PPL-\d+$/.test(upper);
    if (!isPeopleRow) continue;

    const seedFallback = peopleSeedByCode.get(upper.toLowerCase());
    const parsed = parsePeopleMetaFromText(r.bodyNl, r.bodyEn, seedFallback);

    await db
      .insert(peoplesTable)
      .values({
        id: r.id,
        code: r.code,
        name: seedFallback?.name ?? r.titleNl,
        homeland: parsed.homeland,
        primaryProduce: parsed.primaryProduce,
        traits: parsed.traits,
        categorySlug: r.categorySlug,
        versionId: r.versionId,
        sectionRef: r.sectionRef,
        status: r.status,
        sortOrder: seedFallback?.sortOrder ?? 999,
        importBatchId: r.importBatchId,
        createdById: r.createdById,
        updatedByName: r.updatedByName,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })
      .onConflictDoNothing();

    const pool = getPool();
    if (pool) {
      await pool.query(
        `UPDATE entity_tags SET entity_type = 'people' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE review_votes SET entity_type = 'people' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE committee_comments SET entity_type = 'people' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
      await pool.query(
        `UPDATE item_revisions SET entity_type = 'people' WHERE entity_id = $1 AND entity_type = 'rule'`,
        [r.id]
      );
    }
    await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
  }

  const existingPeoples = await db
    .select({
      id: peoplesTable.id,
      code: peoplesTable.code,
      versionId: peoplesTable.versionId,
    })
    .from(peoplesTable);
  const existingPeopleIds = new Set(existingPeoples.map((p) => p.id));
  const existingPeopleKeys = new Set(
    existingPeoples.map((p) => `${p.code.trim().toLowerCase()}::${p.versionId}`)
  );

  for (const seed of peopleSeeds) {
    const versionId = await getVersionId(seed.version);
    const k = `${seed.code.trim().toLowerCase()}::${versionId}`;
    if (existingPeopleIds.has(seed.id) || existingPeopleKeys.has(k)) continue;
    await db
      .insert(peoplesTable)
      .values({
        id: seed.id,
        code: seed.code,
        name: seed.name,
        homeland: seed.homeland,
        primaryProduce: seed.primaryProduce,
        traits: seed.traits,
        categorySlug: seed.categorySlug,
        versionId,
        sectionRef: seed.sectionRef,
        status: seed.status,
        sortOrder: seed.sortOrder,
        updatedByName: 'Codex Canon',
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'people', seed.id, seed.tags);
    existingPeopleIds.add(seed.id);
    existingPeopleKeys.add(k);
    itemsAdded += 1;
  }

  // Seed initial revisions / comments / changelogs if empty
  const [{ value: revCount }] = await db
    .select({ value: count() })
    .from(itemRevisionsTable);
  if (revCount === 0 && INITIAL_ITEM_REVISIONS.length > 0) {
    const existingUsers = new Set(
      (await db.select({ id: usersTable.id }).from(usersTable)).map((u) => u.id)
    );
    for (const rev of INITIAL_ITEM_REVISIONS) {
      const versionId = await getVersionId(rev.rulesetVersion);
      await db
        .insert(itemRevisionsTable)
        .values({
          id: rev.id,
          entityType: inferEntityType(rev.itemCode),
          entityId: rev.itemId,
          itemCode: rev.itemCode,
          itemTitle: rev.itemTitle,
          versionId,
          rulesetVersion: rev.rulesetVersion,
          revisionNumber: rev.revisionNumber,
          changeType: rev.changeType,
          summary: rev.summary,
          beforeValue: rev.beforeValue ?? null,
          afterValue: rev.afterValue ?? null,
          previousSnapshot: rev.previousSnapshot ?? null,
          authorId: existingUsers.has(rev.authorId) ? rev.authorId : null,
          authorName: rev.authorName,
          authorRoles: rev.authorRoles,
          reverted: Boolean(rev.reverted),
          revertedBy: rev.revertedBy ?? null,
          revertReason: rev.revertReason ?? null,
          createdAt: parseTimestampOrNow(rev.createdAt),
        })
        .onConflictDoNothing();
    }
  }

  const [{ value: commentCount }] = await db
    .select({ value: count() })
    .from(committeeCommentsTable);
  if (commentCount === 0 && INITIAL_COMMENTS.length > 0) {
    const existingUsers = new Set(
      (await db.select({ id: usersTable.id }).from(usersTable)).map((u) => u.id)
    );
    const ruleMap = new Map(
      (await db.select({ id: rulesTable.id, code: rulesTable.code }).from(rulesTable)).map(
        (r) => [r.id, r.code]
      )
    );
    const callSet = new Set(
      (await db.select({ id: combatCallsTable.id }).from(combatCallsTable)).map((c) => c.id)
    );
    for (const c of INITIAL_COMMENTS) {
      const entityType: DomainEntityType = callSet.has(c.itemId)
        ? 'combat_call'
        : inferEntityType(ruleMap.get(c.itemId) ?? '');
      await db
        .insert(committeeCommentsTable)
        .values({
          id: c.id,
          entityType,
          entityId: c.itemId,
          authorId: existingUsers.has(c.authorId) ? c.authorId : null,
          authorName: c.authorName,
          authorRoles: c.authorRoles,
          content: c.content,
          originalContent: c.originalContent ?? null,
          moderated: Boolean(c.moderated),
          moderatedBy: c.moderatedBy ?? null,
          moderatedReason: c.moderatedReason ?? null,
          moderatedAt: c.moderatedAt ? parseTimestampOrNow(c.moderatedAt) : null,
          createdAt: parseTimestampOrNow(c.createdAt),
        })
        .onConflictDoNothing();
    }
  }

  let changelogsAdded = 0;
  const [{ value: changelogCount }] = await db
    .select({ value: count() })
    .from(rulesetChangelogsTable);
  if (changelogCount === 0 && INITIAL_RULESET_CHANGELOGS.length > 0) {
    for (const log of INITIAL_RULESET_CHANGELOGS) {
      const versionId = await getVersionId(log.rulesetVersion);
      const inserted = await db
        .insert(rulesetChangelogsTable)
        .values({
          id: log.id,
          versionId,
          releaseDate: log.releaseDate,
          title: log.title,
          authorName: log.authorName,
          summary: log.summary,
          changedItemCodes: log.changedItemCodes,
          highlights: log.highlights,
        })
        .onConflictDoNothing()
        .returning({ id: rulesetChangelogsTable.id });
      changelogsAdded += inserted.length;
    }
  }

  // Ensure any Combat Call in rules table gets its proper entity/tags (no duplicates)
  for (const r of allRuleRows) {
    if (r.code.toUpperCase() === 'VA-CALL-SHATTER') {
      // Keep clean if already migrated in legacy path
      const existing = await db
        .select({ id: combatCallsTable.id })
        .from(combatCallsTable)
        .where(eq(combatCallsTable.id, r.id));
      if (existing.length > 0) {
        await db.delete(rulesTable).where(eq(rulesTable.id, r.id));
      }
    }
  }

  return { itemsAdded, changelogsAdded };
}

export async function syncMissingBundledCanon(db: CodexDatabase): Promise<{
  rolesAdded: number;
  versionsAdded: number;
  itemsAdded: number;
  changelogsAdded: number;
}> {
  return withMaintenance(
    'Updating Codex ruleset records. This page will reload automatically when ready.',
    async () => {
  const rolesInserted = await db
    .insert(roleDefinitionsTable)
    .values(
      DEFAULT_ROLE_DEFINITIONS.map((def) => ({
        name: def.name,
        description: def.description,
        permissions: def.permissions,
        isSystem: Boolean(def.isSystem),
      }))
    )
    .onConflictDoNothing({ target: roleDefinitionsTable.name })
    .returning({ name: roleDefinitionsTable.name });

  const versionsInserted = await db
    .insert(rulesetVersionsTable)
    .values(
      INITIAL_VERSIONS.map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        status: v.status,
        releaseDate: v.releaseDate,
        summary: v.summary,
        editorName: v.editorName,
      }))
    )
    .onConflictDoNothing({ target: rulesetVersionsTable.id })
    .returning({ id: rulesetVersionsTable.id });

  // Also add any missing INITIAL_RULES_ITEMS non-destructively
  let itemsAdded = 0;
  const existingRuleIds = new Set(
    (await db.select({ id: rulesTable.id }).from(rulesTable)).map((r) => r.id)
  );
  const existingRuleKeys = new Set(
    (
      await db
        .select({ code: rulesTable.code, versionId: rulesTable.versionId })
        .from(rulesTable)
    ).map((r) => `${r.code.trim().toLowerCase()}::${r.versionId}`)
  );
  const callSeedByCode = new Map(
    buildCombatCallSeeds().map((s) => [s.code.toLowerCase(), s])
  );
  const signalSeedByCode = new Map(
    buildGameSignalSeeds().map((s) => [s.code.toLowerCase(), s])
  );

  for (const item of INITIAL_RULES_ITEMS) {
    const entityType = inferEntityType(item.code, item.itemKind);
    if (entityType !== 'rule') continue;
    const versionId = await resolveVersionId(db, item.version);
    const key = `${item.code.trim().toLowerCase()}::${versionId}`;
    if (existingRuleIds.has(item.id) || existingRuleKeys.has(key)) continue;
    const updatedAt = parseTimestampOrNow(item.updatedAt);
    await db
      .insert(rulesTable)
      .values({
        id: item.id,
        code: item.code,
        titleNl: item.titleNl,
        titleEn: item.titleEn,
        bodyNl: item.contentNl,
        bodyEn: item.contentEn,
        categorySlug: item.category,
        versionId,
        sectionRef: item.sourceBook,
        status: item.status,
        sortOrder: 0,
        updatedByName: item.updatedBy,
        createdAt: updatedAt,
        updatedAt,
      })
      .onConflictDoNothing();
    await syncEntityTags(db, 'rule', item.id, item.tags);
    existingRuleIds.add(item.id);
    existingRuleKeys.add(key);
    itemsAdded += 1;
  }

  // Ensure any call/signal in INITIAL_RULES_ITEMS (like rule-shatter) is present in combat_calls
  for (const item of INITIAL_RULES_ITEMS) {
    const entityType = inferEntityType(item.code, item.itemKind);
    if (entityType !== 'combat_call' && entityType !== 'game_signal') continue;
    const versionId = await resolveVersionId(db, item.version);
    if (entityType === 'combat_call') {
      const seedFallback = callSeedByCode.get(item.code.toLowerCase());
      const parsed = parseCallMetaFromText(item.contentNl, item.contentEn, {
        callType: seedFallback?.callType ?? 'Direct',
        damageOrDurationNl: seedFallback?.damageOrDurationNl ?? '',
        damageOrDurationEn: seedFallback?.damageOrDurationEn ?? '',
        mindAffecting: seedFallback?.mindAffecting ?? false,
      });
      const inserted = await db
        .insert(combatCallsTable)
        .values({
          id: item.id,
          code: item.code,
          name: seedFallback?.name ?? item.titleNl,
          callType: parsed.callType,
          damageOrDurationNl: parsed.damageOrDurationNl,
          damageOrDurationEn: parsed.damageOrDurationEn,
          mindAffecting: parsed.mindAffecting,
          descriptionNl: parsed.descriptionNl,
          descriptionEn: parsed.descriptionEn,
          categorySlug: item.category,
          versionId,
          sectionRef: item.sourceBook,
          status: item.status,
          sortOrder: seedFallback?.sortOrder ?? 99,
          updatedByName: item.updatedBy,
        })
        .onConflictDoNothing()
        .returning({ id: combatCallsTable.id });
      if (inserted.length > 0) {
        await syncEntityTags(db, 'combat_call', item.id, item.tags);
        itemsAdded += 1;
      }
    } else {
      const seedFallback = signalSeedByCode.get(item.code.toLowerCase());
      const parsed = parseSignalMetaFromText(item.contentNl, item.contentEn, {
        whoCanCall: seedFallback?.whoCanCall ?? '',
      });
      const inserted = await db
        .insert(gameSignalsTable)
        .values({
          id: item.id,
          code: item.code,
          name: seedFallback?.name ?? item.titleNl,
          whoCanCall: parsed.whoCanCall,
          descriptionNl: parsed.descriptionNl,
          descriptionEn: parsed.descriptionEn,
          categorySlug: item.category,
          versionId,
          sectionRef: item.sourceBook,
          status: item.status,
          sortOrder: seedFallback?.sortOrder ?? 99,
          updatedByName: item.updatedBy,
        })
        .onConflictDoNothing()
        .returning({ id: gameSignalsTable.id });
      if (inserted.length > 0) {
        await syncEntityTags(db, 'game_signal', item.id, item.tags);
        itemsAdded += 1;
      }
    }
  }

  const seeded = await seedMissingDomainCanon(db);
  itemsAdded += seeded.itemsAdded;

  return {
    rolesAdded: rolesInserted.length,
    versionsAdded: versionsInserted.length,
    itemsAdded,
    changelogsAdded: seeded.changelogsAdded,
  };
    }
  );
}

export async function ensureSchemaAndSeed(db: CodexDatabase): Promise<void> {
  if (!globalInit.__codexSchemaInitPromise) {
    globalInit.__codexSchemaInitPromise = (async () => {
      const pool = getPool();
      if (pool) {
        try {
          const stampRes = await pool.query<{ value: string }>(
            `SELECT value FROM public.codex_meta WHERE key = 'schema_seed_version'`
          );
          if (stampRes.rows[0]?.value === SCHEMA_SEED_VERSION) {
            return;
          }
        } catch {
          // Table doesn't exist yet or needs initialization — run full schema & seed check below
        }
      }

      await withMaintenance(
        'Database updates are currently running. This page will reload automatically when ready.',
        () => runSchemaAndSeed(db)
      );
    })().catch((err) => {
      globalInit.__codexSchemaInitPromise = undefined;
      throw err;
    });
  }
  await globalInit.__codexSchemaInitPromise;
}

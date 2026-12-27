import { count, eq } from 'drizzle-orm';
import {
  buildCombatCallSeedEntries,
  buildGameSignalSeedEntries,
} from '../../src/data/callsSignalsSeed.js';
import {
  INITIAL_COMMENTS,
  INITIAL_ITEM_REVISIONS,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_VERSIONS,
} from '../../src/data/larpData.js';
import { DEFAULT_ROLE_DEFINITIONS } from '../../src/types.js';
import {
  combatCallDetailsTable,
  committeeCommentsTable,
  gameSignalDetailsTable,
  itemRevisionsTable,
  roleDefinitionsTable,
  ruleCategoriesTable,
  rulesetChangelogsTable,
  rulesetItemsTable,
  rulesetVersionsTable,
  usersTable,
} from '../../src/db/schema.js';
import { CodexDatabase, getPool } from './client.js';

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
  { slug: 'Ambacht & Imbues', labelNl: 'Ambacht & Imbues', labelEn: 'Crafting & Imbues', sortOrder: 6 },
  {
    slug: 'Landerijen & Legers',
    labelNl: 'Landerijen & Legers',
    labelEn: 'Lands & Armies',
    sortOrder: 7,
  },
];

const globalInit = globalThis as typeof globalThis & {
  __codexSchemaInitPromise?: Promise<void>;
};

export function getAdminBootstrapEmail(): string {
  return (process.env['ADMIN_BOOTSTRAP_EMAIL']?.trim() || 'j.vanrest@gmail.com').toLowerCase();
}

async function runSchemaAndSeed(db: CodexDatabase): Promise<void> {
  const pool = getPool();
  if (!pool) return;

  await pool.query(`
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
      roles JSONB NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL,
      last_active TEXT
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ruleset_versions (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      release_date TEXT NOT NULL,
      summary TEXT NOT NULL,
      editor_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ruleset_items (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      title_nl TEXT NOT NULL,
      title_en TEXT NOT NULL,
      category TEXT NOT NULL,
      source_book TEXT NOT NULL,
      version TEXT NOT NULL,
      status TEXT NOT NULL,
      content_nl TEXT NOT NULL,
      content_en TEXT NOT NULL,
      tags JSONB NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      created_by_id TEXT,
      votes_for INTEGER NOT NULL DEFAULT 0,
      votes_against INTEGER NOT NULL DEFAULT 0,
      votes_abstain INTEGER NOT NULL DEFAULT 0,
      voted_by JSONB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS item_revisions (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      item_code TEXT NOT NULL,
      item_title TEXT NOT NULL,
      ruleset_version TEXT NOT NULL,
      revision_number INTEGER NOT NULL,
      change_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      before_value TEXT,
      after_value TEXT,
      previous_snapshot JSONB,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_roles JSONB NOT NULL,
      created_at TEXT NOT NULL,
      reverted BOOLEAN,
      reverted_by TEXT,
      revert_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS committee_comments (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_roles JSONB NOT NULL,
      content TEXT NOT NULL,
      original_content TEXT,
      created_at TEXT NOT NULL,
      moderated BOOLEAN,
      moderated_by TEXT,
      moderated_reason TEXT,
      moderated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS ruleset_changelogs (
      id TEXT PRIMARY KEY,
      ruleset_version TEXT NOT NULL,
      release_date TEXT NOT NULL,
      title TEXT NOT NULL,
      author_name TEXT NOT NULL,
      summary TEXT NOT NULL,
      changed_item_codes JSONB NOT NULL,
      highlights JSONB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rule_categories (
      slug TEXT PRIMARY KEY,
      label_nl TEXT NOT NULL,
      label_en TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_system BOOLEAN NOT NULL DEFAULT TRUE
    );

    CREATE TABLE IF NOT EXISTS import_batches (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      mode TEXT NOT NULL,
      imported_by_id TEXT NOT NULL,
      imported_by_name TEXT NOT NULL,
      items_added INTEGER NOT NULL DEFAULT 0,
      items_updated INTEGER NOT NULL DEFAULT 0,
      items_skipped INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS combat_call_details (
      item_id TEXT PRIMARY KEY REFERENCES ruleset_items(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      damage_or_duration TEXT NOT NULL,
      damage_or_duration_en TEXT NOT NULL,
      call_type TEXT NOT NULL,
      mind_affecting BOOLEAN NOT NULL DEFAULT FALSE,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS game_signal_details (
      item_id TEXT PRIMARY KEY REFERENCES ruleset_items(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      who_can_call TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    ALTER TABLE ruleset_items ADD COLUMN IF NOT EXISTS item_kind TEXT NOT NULL DEFAULT 'rule';
    ALTER TABLE ruleset_items ADD COLUMN IF NOT EXISTS import_batch_id TEXT;
  `);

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
    await db.insert(roleDefinitionsTable).values(
      DEFAULT_ROLE_DEFINITIONS.map((def) => ({
        name: def.name,
        description: def.description,
        permissions: def.permissions,
        isSystem: Boolean(def.isSystem),
      }))
    );
  }

  const [{ value: versionCount }] = await db
    .select({ value: count() })
    .from(rulesetVersionsTable);

  if (versionCount === 0) {
    await db.insert(rulesetVersionsTable).values(
      INITIAL_VERSIONS.map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        status: v.status,
        releaseDate: v.releaseDate,
        summary: v.summary,
        editorName: v.editorName,
      }))
    );
  }

  const [{ value: itemCount }] = await db
    .select({ value: count() })
    .from(rulesetItemsTable);

  if (itemCount === 0) {
    await db.insert(rulesetItemsTable).values(
      INITIAL_RULES_ITEMS.map((item) => ({
        id: item.id,
        code: item.code,
        titleNl: item.titleNl,
        titleEn: item.titleEn,
        category: item.category,
        sourceBook: item.sourceBook,
        version: item.version,
        status: item.status,
        contentNl: item.contentNl,
        contentEn: item.contentEn,
        tags: item.tags,
        updatedAt: item.updatedAt,
        updatedBy: item.updatedBy,
        createdById: item.createdById ?? null,
        votesFor: item.votesFor,
        votesAgainst: item.votesAgainst,
        votesAbstain: item.votesAbstain,
        votedBy: item.votedBy ?? {},
      }))
    );
  }

  const [{ value: revCount }] = await db
    .select({ value: count() })
    .from(itemRevisionsTable);

  if (revCount === 0 && INITIAL_ITEM_REVISIONS.length > 0) {
    await db.insert(itemRevisionsTable).values(
      INITIAL_ITEM_REVISIONS.map((rev) => ({
        id: rev.id,
        itemId: rev.itemId,
        itemCode: rev.itemCode,
        itemTitle: rev.itemTitle,
        rulesetVersion: rev.rulesetVersion,
        revisionNumber: rev.revisionNumber,
        changeType: rev.changeType,
        summary: rev.summary,
        beforeValue: rev.beforeValue ?? null,
        afterValue: rev.afterValue ?? null,
        previousSnapshot: rev.previousSnapshot ?? null,
        authorId: rev.authorId,
        authorName: rev.authorName,
        authorRoles: rev.authorRoles,
        createdAt: rev.createdAt,
        reverted: rev.reverted ?? null,
        revertedBy: rev.revertedBy ?? null,
        revertReason: rev.revertReason ?? null,
      }))
    );
  }

  const [{ value: commentCount }] = await db
    .select({ value: count() })
    .from(committeeCommentsTable);

  if (commentCount === 0 && INITIAL_COMMENTS.length > 0) {
    await db.insert(committeeCommentsTable).values(
      INITIAL_COMMENTS.map((c) => ({
        id: c.id,
        itemId: c.itemId,
        authorId: c.authorId,
        authorName: c.authorName,
        authorRoles: c.authorRoles,
        content: c.content,
        originalContent: c.originalContent ?? null,
        createdAt: c.createdAt,
        moderated: c.moderated ?? null,
        moderatedBy: c.moderatedBy ?? null,
        moderatedReason: c.moderatedReason ?? null,
        moderatedAt: c.moderatedAt ?? null,
      }))
    );
  }

  const [{ value: changelogCount }] = await db
    .select({ value: count() })
    .from(rulesetChangelogsTable);

  if (changelogCount === 0 && INITIAL_RULESET_CHANGELOGS.length > 0) {
    await db.insert(rulesetChangelogsTable).values(
      INITIAL_RULESET_CHANGELOGS.map((log) => ({
        id: log.id,
        rulesetVersion: log.rulesetVersion,
        releaseDate: log.releaseDate,
        title: log.title,
        authorName: log.authorName,
        summary: log.summary,
        changedItemCodes: log.changedItemCodes,
        highlights: log.highlights,
      }))
    );
  }

  const [{ value: userCount }] = await db
    .select({ value: count() })
    .from(usersTable);

  if (userCount === 0) {
    const adminEmail = getAdminBootstrapEmail();
    await db.insert(usersTable).values({
      id: 'u-admin-bootstrap',
      name: 'Codex Admin',
      email: adminEmail,
      authProvider: 'google',
      roles: ['Admin'],
      status: 'Active',
      createdAt: new Date().toISOString().slice(0, 10),
    });
  }

  // Add unique index on (lower(code), lower(version)) only if no legacy duplicates exist
  const dupCheck = await pool.query<{ cnt: string }>(`
    SELECT count(*)::text AS cnt FROM (
      SELECT lower(code), lower(version) FROM ruleset_items GROUP BY lower(code), lower(version) HAVING count(*) > 1
    ) d
  `);
  if (dupCheck.rows[0]?.cnt === '0') {
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS ruleset_items_code_version_uidx
      ON ruleset_items (lower(code), lower(version))
    `);
  }

  // Non-destructively seed Combat Calls & Game Signals into ruleset_items + detail tables
  await seedMissingCallsAndSignals(db);
}

async function seedMissingCallsAndSignals(db: CodexDatabase): Promise<number> {
  const callSeeds = buildCombatCallSeedEntries();
  const signalSeeds = buildGameSignalSeedEntries();

  const existingItems = await db
    .select({
      id: rulesetItemsTable.id,
      code: rulesetItemsTable.code,
      version: rulesetItemsTable.version,
      itemKind: rulesetItemsTable.itemKind,
    })
    .from(rulesetItemsTable);

  const byId = new Map(existingItems.map((i) => [i.id, i]));
  const byCodeVersion = new Map(
    existingItems.map((i) => [`${i.code.trim().toLowerCase()}::${i.version.trim().toLowerCase()}`, i])
  );

  let itemsAdded = 0;

  for (const entry of callSeeds) {
    const key = `${entry.item.code.trim().toLowerCase()}::${entry.item.version.trim().toLowerCase()}`;
    let existing = byId.get(entry.item.id) ?? byCodeVersion.get(key);

    if (!existing) {
      await db
        .insert(rulesetItemsTable)
        .values({
          ...entry.item,
          createdById: null,
          importBatchId: null,
        })
        .onConflictDoNothing();
      itemsAdded += 1;
      existing = {
        id: entry.item.id,
        code: entry.item.code,
        version: entry.item.version,
        itemKind: 'combat_call',
      };
      byId.set(existing.id, existing);
      byCodeVersion.set(key, existing);
    } else if (existing.itemKind === 'rule') {
      await db
        .update(rulesetItemsTable)
        .set({ itemKind: 'combat_call' })
        .where(eq(rulesetItemsTable.id, existing.id));
    }

    await db
      .insert(combatCallDetailsTable)
      .values({
        ...entry.detail,
        itemId: existing.id,
      })
      .onConflictDoNothing({ target: combatCallDetailsTable.itemId });
  }

  for (const entry of signalSeeds) {
    const key = `${entry.item.code.trim().toLowerCase()}::${entry.item.version.trim().toLowerCase()}`;
    let existing = byId.get(entry.item.id) ?? byCodeVersion.get(key);

    if (!existing) {
      await db
        .insert(rulesetItemsTable)
        .values({
          ...entry.item,
          createdById: null,
          importBatchId: null,
        })
        .onConflictDoNothing();
      itemsAdded += 1;
      existing = {
        id: entry.item.id,
        code: entry.item.code,
        version: entry.item.version,
        itemKind: 'game_signal',
      };
      byId.set(existing.id, existing);
      byCodeVersion.set(key, existing);
    } else if (existing.itemKind === 'rule') {
      await db
        .update(rulesetItemsTable)
        .set({ itemKind: 'game_signal' })
        .where(eq(rulesetItemsTable.id, existing.id));
    }

    await db
      .insert(gameSignalDetailsTable)
      .values({
        ...entry.detail,
        itemId: existing.id,
      })
      .onConflictDoNothing({ target: gameSignalDetailsTable.itemId });
  }

  return itemsAdded;
}

export async function syncMissingBundledCanon(db: CodexDatabase): Promise<{
  rolesAdded: number;
  versionsAdded: number;
  itemsAdded: number;
  changelogsAdded: number;
}> {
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

  const existingItems = await db
    .select({
      id: rulesetItemsTable.id,
      code: rulesetItemsTable.code,
      version: rulesetItemsTable.version,
    })
    .from(rulesetItemsTable);

  const existingIds = new Set(existingItems.map((i) => i.id));
  const existingCodeVersions = new Set(
    existingItems.map((i) => `${i.code.trim().toLowerCase()}::${i.version.trim().toLowerCase()}`)
  );

  const candidateItems = INITIAL_RULES_ITEMS.filter(
    (item) =>
      !existingIds.has(item.id) &&
      !existingCodeVersions.has(
        `${item.code.trim().toLowerCase()}::${item.version.trim().toLowerCase()}`
      )
  );

  let itemsAdded = 0;
  if (candidateItems.length > 0) {
    const itemsInserted = await db
      .insert(rulesetItemsTable)
      .values(
        candidateItems.map((item) => ({
          id: item.id,
          code: item.code,
          titleNl: item.titleNl,
          titleEn: item.titleEn,
          category: item.category,
          sourceBook: item.sourceBook,
          version: item.version,
          status: item.status,
          contentNl: item.contentNl,
          contentEn: item.contentEn,
          tags: item.tags,
          updatedAt: item.updatedAt,
          updatedBy: item.updatedBy,
          createdById: item.createdById ?? null,
          votesFor: item.votesFor,
          votesAgainst: item.votesAgainst,
          votesAbstain: item.votesAbstain,
          votedBy: item.votedBy ?? {},
        }))
      )
      .onConflictDoNothing({ target: rulesetItemsTable.id })
      .returning({ id: rulesetItemsTable.id });
    itemsAdded = itemsInserted.length;
  }

  let changelogsAdded = 0;
  if (INITIAL_RULESET_CHANGELOGS.length > 0) {
    const changelogsInserted = await db
      .insert(rulesetChangelogsTable)
      .values(
        INITIAL_RULESET_CHANGELOGS.map((log) => ({
          id: log.id,
          rulesetVersion: log.rulesetVersion,
          releaseDate: log.releaseDate,
          title: log.title,
          authorName: log.authorName,
          summary: log.summary,
          changedItemCodes: log.changedItemCodes,
          highlights: log.highlights,
        }))
      )
      .onConflictDoNothing({ target: rulesetChangelogsTable.id })
      .returning({ id: rulesetChangelogsTable.id });
    changelogsAdded = changelogsInserted.length;
  }

  itemsAdded += await seedMissingCallsAndSignals(db);

  return {
    rolesAdded: rolesInserted.length,
    versionsAdded: versionsInserted.length,
    itemsAdded,
    changelogsAdded,
  };
}

export async function ensureSchemaAndSeed(db: CodexDatabase): Promise<void> {
  if (!globalInit.__codexSchemaInitPromise) {
    globalInit.__codexSchemaInitPromise = runSchemaAndSeed(db).catch((err) => {
      globalInit.__codexSchemaInitPromise = undefined;
      throw err;
    });
  }
  await globalInit.__codexSchemaInitPromise;
}

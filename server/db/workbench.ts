import { asc, desc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import {
  ALL_RULE_CATEGORIES,
  ALL_RULE_STATUSES,
  CommitteeComment,
  ItemProposerInfo,
  ItemRevision,
  PaginatedItemsResponse,
  RoleDefinition,
  RuleCategory,
  RuleStatus,
  RulesetItem,
  User,
  WorkbenchSortKey,
  canInspectCustomImbues,
  canInspectItem,
  getRestrictedSubcategoriesForUser,
  hasPermission,
  isRefereeOnlyDraftViewer,
} from '../../src/types.js';
import {
  DomainEntityType,
  committeeCommentsTable,
  itemRevisionsTable,
  userRolesTable,
  usersTable,
} from '../../src/db/schema.js';
import type { CodexDatabase } from './client.js';
import {
  findDomainEntityById,
  formatDateOnly,
  formatDateTimeStamp,
  loadSubcategoryAccessRules,
  loadSubcategoryAccessRulesFromPool,
} from './entities.js';

const VALID_ENTITY_TYPES: readonly DomainEntityType[] = [
  'rule',
  'skill',
  'combat_call',
  'game_signal',
  'spell_definition',
  'spell_technique',
  'content_block',
  'herb',
  'alchemy_recipe',
  'crafting_material',
  'crafting_recipe',
  'imbue',
  'land',
  'people',
];

const VALID_SORT_KEYS: readonly WorkbenchSortKey[] = [
  'code',
  'title',
  'status',
  'category',
  'votes',
  'version',
  'updatedAt',
];

export const UNIFIED_ITEMS_CTE = `
  WITH unified AS (
    SELECT
      id,
      code,
      title_nl,
      title_en,
      body_nl AS content_nl,
      body_en AS content_en,
      category_slug,
      'rule'::text AS entity_type,
      1 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Core Rulebook') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      code AS default_tie,
      FALSE AS is_custom_imbue,
      CASE
        WHEN category_slug = 'Armour' THEN 'armour-calc'
        WHEN category_slug = 'Alchemie' THEN 'alchemy'
        WHEN category_slug = 'Ambacht & Imbues' THEN 'imbues-basic'
        WHEN category_slug = 'Landerijen & Legers' THEN 'lands'
        WHEN category_slug = 'Vaardigheden' THEN 'skills-basic'
        WHEN category_slug = 'Spreuken & Technieken' THEN 'spells-basic'
        ELSE 'general-definitions'
      END AS subcategory_key
    FROM rules
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      description_nl AS content_nl,
      description_en AS content_en,
      category_slug,
      'combat_call'::text AS entity_type,
      2 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Calls & Signals Reference V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'calls'::text AS subcategory_key
    FROM combat_calls
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      description_nl AS content_nl,
      description_en AS content_en,
      category_slug,
      'game_signal'::text AS entity_type,
      3 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Calls & Signals Reference V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'calls'::text AS subcategory_key
    FROM game_signals
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      lore_nl AS content_nl,
      lore_en AS content_en,
      category_slug,
      'herb'::text AS entity_type,
      4 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Alchemy Herbs Reference V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'alchemy'::text AS subcategory_key
    FROM herbs
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      effect_nl AS content_nl,
      effect_en AS content_en,
      category_slug,
      'alchemy_recipe'::text AS entity_type,
      5 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Alchemy Recipes Reference V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'alchemy'::text AS subcategory_key
    FROM alchemy_recipes
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      notes_nl AS content_nl,
      notes_en AS content_en,
      category_slug,
      'crafting_material'::text AS entity_type,
      6 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Crafting Materials Reference V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'crafting'::text AS subcategory_key
    FROM crafting_materials
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      effect_nl AS content_nl,
      effect_en AS content_en,
      category_slug,
      'crafting_recipe'::text AS entity_type,
      7 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Crafting Recipes Reference V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'crafting'::text AS subcategory_key
    FROM crafting_recipes
    UNION ALL
    SELECT
      id,
      code,
      name_nl AS title_nl,
      name_en AS title_en,
      description_nl AS content_nl,
      description_en AS content_en,
      category_slug,
      'skill'::text AS entity_type,
      8 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Vaardigheden Referentie V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name_nl AS default_tie,
      FALSE AS is_custom_imbue,
      CASE WHEN skill_type = 'extra' THEN 'skills-extra' ELSE 'skills-basic' END AS subcategory_key
    FROM skills
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      COALESCE(NULLIF(name_en, ''), name) AS title_en,
      description_nl AS content_nl,
      description_en AS content_en,
      category_slug,
      'spell_definition'::text AS entity_type,
      9 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Spreuken & Definities Referentie V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      page_slug AS subcategory_key
    FROM definitions
    UNION ALL
    SELECT
      id,
      code,
      name_nl AS title_nl,
      COALESCE(NULLIF(name_en, ''), name_nl) AS title_en,
      description_nl AS content_nl,
      description_en AS content_en,
      category_slug,
      'spell_technique'::text AS entity_type,
      13 AS kind_rank,
      COALESCE(
        NULLIF(section_ref, ''),
        CASE
          WHEN kind = 'techniques' AND tier = 'extra' THEN 'Extra Technieken V06'
          WHEN kind = 'techniques' THEN 'Basis Technieken V06'
          WHEN tier = 'extra' THEN 'Extra Spreuken V06'
          ELSE 'Basis Spreuken V06'
        END
      ) AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name_nl AS default_tie,
      FALSE AS is_custom_imbue,
      CASE
        WHEN kind = 'techniques' AND tier = 'extra' THEN 'techniques-extra'
        WHEN kind = 'techniques' THEN 'techniques-basic'
        WHEN tier = 'extra' THEN 'spells-extra'
        ELSE 'spells-basic'
      END AS subcategory_key
    FROM spell_techniques
    UNION ALL
    SELECT
      id,
      code,
      title_nl,
      COALESCE(NULLIF(title_en, ''), title_nl) AS title_en,
      content_nl,
      content_en,
      category_slug,
      'content_block'::text AS entity_type,
      14 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), page_slug) AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      title_nl AS default_tie,
      FALSE AS is_custom_imbue,
      page_slug AS subcategory_key
    FROM content_blocks
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      COALESCE(NULLIF(name_en, ''), name) AS title_en,
      effect_nl AS content_nl,
      effect_en AS content_en,
      category_slug,
      'imbue'::text AS entity_type,
      10 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), CASE WHEN is_custom THEN 'Custom Imbue Inscriptions' ELSE 'Imbues & Inscripties V06' END) AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      is_custom AS is_custom_imbue,
      CASE WHEN is_custom THEN 'imbues-custom' ELSE 'imbues-basic' END AS subcategory_key
    FROM imbues
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      special_notes AS content_nl,
      special_notes AS content_en,
      category_slug,
      'land'::text AS entity_type,
      11 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Landerijen Referentie V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'lands'::text AS subcategory_key
    FROM lands
    UNION ALL
    SELECT
      id,
      code,
      name AS title_nl,
      name AS title_en,
      traits AS content_nl,
      traits AS content_en,
      category_slug,
      'people'::text AS entity_type,
      12 AS kind_rank,
      COALESCE(NULLIF(section_ref, ''), 'Volkeren Referentie V06') AS source_book,
      import_batch_id,
      version_id,
      status,
      sort_order,
      created_by_id,
      updated_by_name,
      updated_at,
      name AS default_tie,
      FALSE AS is_custom_imbue,
      'lands'::text AS subcategory_key
    FROM peoples
  )
`;

export interface WorkbenchQueryOptions {
  currentUser: User;
  roleDefinitions: RoleDefinition[];
  page?: number;
  limit?: number;
  q?: string;
  category?: string;
  kind?: string;
  status?: string;
  edition?: string;
  sortKey?: string;
  sortDir?: string;
  includeFacets?: boolean;
}

interface SqlPageRow {
  id: string;
  code: string;
  title_nl: string;
  title_en: string;
  content_nl: string;
  content_en: string;
  category_slug: string;
  entity_type: DomainEntityType;
  source_book: string;
  import_batch_id: string | null;
  version_label: string;
  status: RuleStatus;
  created_by_id: string | null;
  updated_by_name: string;
  updated_at: Date | string;
  tags: string[] | null;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
  voted_by: Record<string, 'for' | 'against' | 'abstain'> | null;
  comment_count: number;
  total_count?: number;
}

function mapSqlRowToRulesetItem(row: SqlPageRow): RulesetItem {
  return {
    id: row.id,
    code: row.code,
    titleNl: row.title_nl,
    titleEn: row.title_en,
    category: row.category_slug as RuleCategory,
    itemKind: row.entity_type,
    sourceBook: row.source_book,
    importBatchId: row.import_batch_id ?? undefined,
    version: row.version_label,
    status: row.status,
    contentNl: row.content_nl,
    contentEn: row.content_en,
    tags: Array.isArray(row.tags) ? row.tags : [],
    updatedAt: formatDateOnly(row.updated_at),
    updatedBy: row.updated_by_name,
    createdById: row.created_by_id ?? undefined,
    votesFor: Number(row.votes_for ?? 0),
    votesAgainst: Number(row.votes_against ?? 0),
    votesAbstain: Number(row.votes_abstain ?? 0),
    votedBy: row.voted_by ?? {},
    commentCount: Number(row.comment_count ?? 0),
  };
}

function resolveOrderBySql(sortKey: WorkbenchSortKey | null, sortDir: 'asc' | 'desc'): string {
  const dirSql = sortDir === 'desc' ? 'DESC' : 'ASC';
  if (!sortKey) {
    return 'f.kind_rank ASC, f.sort_order ASC, LOWER(f.default_tie) ASC, f.id ASC';
  }
  switch (sortKey) {
    case 'code':
      return `LOWER(f.code) ${dirSql}, f.id ASC`;
    case 'title':
      return `LOWER(f.title_nl) ${dirSql}, LOWER(f.code) ASC`;
    case 'status':
      return `CASE f.status WHEN 'Draft' THEN 1 WHEN 'Under Review' THEN 2 WHEN 'Approved' THEN 3 WHEN 'Published' THEN 4 WHEN 'Archived' THEN 5 ELSE 99 END ${dirSql}, LOWER(f.code) ASC`;
    case 'category':
      return `LOWER(f.category_slug) ${dirSql}, LOWER(f.code) ASC`;
    case 'votes':
      return `(COALESCE(va.votes_for, 0) - COALESCE(va.votes_against, 0)) ${dirSql}, (COALESCE(va.votes_for, 0) + COALESCE(va.votes_against, 0) + COALESCE(ca.comment_count, 0)) ${dirSql}, LOWER(f.code) ASC`;
    case 'version':
      return `LOWER(f.version_label) ${dirSql}, LOWER(f.code) ASC`;
    case 'updatedAt':
      return `f.updated_at ${dirSql}, LOWER(f.code) ASC`;
  }
}

export async function queryPaginatedWorkbenchItems(
  pool: pg.Pool,
  opts: WorkbenchQueryOptions
): Promise<PaginatedItemsResponse> {
  const { currentUser, roleDefinitions } = opts;

  const requestedLimit = Number.isFinite(opts.limit) ? Math.trunc(opts.limit!) : 25;
  const limit = Math.min(Math.max(1, requestedLimit), 250);
  const requestedPage = Number.isFinite(opts.page) ? Math.trunc(opts.page!) : 1;

  const accessRules = await loadSubcategoryAccessRulesFromPool(pool);
  const canViewCustomImbues = canInspectCustomImbues(currentUser, accessRules);
  const restrictedSubcategories = getRestrictedSubcategoriesForUser(currentUser, accessRules);
  const canViewDrafts = hasPermission(currentUser, 'view_drafts', roleDefinitions);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);

  const params: unknown[] = [];
  const addParam = (val: unknown): string => {
    params.push(val);
    return `$${params.length}`;
  };

  const visibilityClauses: string[] = [];

  if (restrictedSubcategories.length > 0) {
    const pRest = addParam(restrictedSubcategories);
    visibilityClauses.push(`u.subcategory_key <> ALL(${pRest}::text[])`);
  }

  if (!canViewCustomImbues) {
    visibilityClauses.push(`
      NOT (
        COALESCE(u.is_custom_imbue, FALSE) = TRUE
        OR UPPER(u.code) LIKE 'VA-IMB-CUST-%'
        OR EXISTS (
          SELECT 1
          FROM entity_tags et
          JOIN tags t ON t.id = et.tag_id
          WHERE et.entity_type = u.entity_type
            AND et.entity_id = u.id
            AND LOWER(t.name) IN ('custom imbue', 'custom imbue inscriptions')
        )
      )
    `);
  }

  if (!canViewDrafts) {
    visibilityClauses.push(`u.status NOT IN ('Draft', 'Under Review')`);
  }

  if (isRefereeOnly) {
    const pUid = addParam(currentUser.id);
    const pUname = addParam(currentUser.name);
    visibilityClauses.push(`
      (
        u.created_by_id = ${pUid}
        OR EXISTS (
          SELECT 1
          FROM item_revisions ir
          WHERE ir.entity_id = u.id
            AND ir.change_type = 'Created'
            AND ir.author_id = ${pUid}
        )
        OR (
          u.created_by_id IS NULL
          AND NOT EXISTS (
            SELECT 1
            FROM item_revisions ir
            WHERE ir.entity_id = u.id
              AND ir.change_type = 'Created'
          )
          AND u.updated_by_name = ${pUname}
        )
      )
    `);
  }

  const visibilityWhere =
    visibilityClauses.length > 0 ? `WHERE ${visibilityClauses.join(' AND ')}` : '';

  // Capture base visibility params count so editions query reuses only visibility filters
  const baseVisibilityParams = [...params];

  const filterClauses: string[] = [];

  const category =
    opts.category && (ALL_RULE_CATEGORIES as readonly string[]).includes(opts.category)
      ? opts.category
      : null;
  if (category) {
    filterClauses.push(`v.category_slug = ${addParam(category)}`);
  }

  const kind =
    opts.kind && (VALID_ENTITY_TYPES as readonly string[]).includes(opts.kind)
      ? (opts.kind as DomainEntityType)
      : null;
  if (kind) {
    filterClauses.push(`v.entity_type = ${addParam(kind)}`);
  }

  const status =
    opts.status && (ALL_RULE_STATUSES as readonly string[]).includes(opts.status)
      ? (opts.status as RuleStatus)
      : null;
  if (status) {
    filterClauses.push(`v.status = ${addParam(status)}`);
  }

  const edition =
    typeof opts.edition === 'string' && opts.edition.trim() && opts.edition.trim() !== 'All'
      ? opts.edition.trim().slice(0, 64)
      : null;
  if (edition) {
    filterClauses.push(`v.version_label = ${addParam(edition)}`);
  }

  const qRaw = typeof opts.q === 'string' ? opts.q.trim().slice(0, 120) : '';
  if (qRaw) {
    const escaped = qRaw.replace(/[\\%_]/g, '\\$&');
    const pLike = addParam(`%${escaped}%`);
    filterClauses.push(`(
      v.code ILIKE ${pLike} ESCAPE '\\'
      OR v.title_nl ILIKE ${pLike} ESCAPE '\\'
      OR v.title_en ILIKE ${pLike} ESCAPE '\\'
      OR v.category_slug ILIKE ${pLike} ESCAPE '\\'
      OR v.updated_by_name ILIKE ${pLike} ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM users usr
        WHERE usr.id = v.created_by_id AND usr.name ILIKE ${pLike} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1 FROM item_revisions ir
        WHERE ir.entity_id = v.id
          AND ir.change_type = 'Created'
          AND (
            ir.author_name ILIKE ${pLike} ESCAPE '\\'
            OR EXISTS (
              SELECT 1 FROM users usr
              WHERE usr.id = ir.author_id AND usr.name ILIKE ${pLike} ESCAPE '\\'
            )
          )
      )
      OR EXISTS (
        SELECT 1
        FROM entity_tags et
        JOIN tags t ON t.id = et.tag_id
        WHERE et.entity_type = v.entity_type
          AND et.entity_id = v.id
          AND t.name ILIKE ${pLike} ESCAPE '\\'
      )
    )`);
  }

  const filterWhere =
    filterClauses.length > 0 ? `WHERE ${filterClauses.join(' AND ')}` : '';

  const sortKey =
    opts.sortKey && (VALID_SORT_KEYS as readonly string[]).includes(opts.sortKey)
      ? (opts.sortKey as WorkbenchSortKey)
      : null;
  const sortDir: 'asc' | 'desc' = opts.sortDir === 'desc' ? 'desc' : 'asc';
  const orderBySql = resolveOrderBySql(sortKey, sortDir);

  const visibleAndFilteredCtes = `
    WITH base_items AS (
      SELECT
        r.id,
        r.code,
        r.title_nl,
        r.title_en,
        r.body_nl AS content_nl,
        r.body_en AS content_en,
        r.category_slug,
        'rule'::text AS entity_type,
        1 AS kind_rank,
        COALESCE(NULLIF(r.section_ref, ''), 'Core Rulebook') AS source_book,
        r.import_batch_id,
        r.version_id,
        r.status,
        r.sort_order,
        r.created_by_id,
        r.updated_by_name,
        r.updated_at,
        r.code AS default_tie,
        FALSE AS is_custom_imbue
      FROM rules r
      UNION ALL
      SELECT
        c.id,
        c.code,
        c.name AS title_nl,
        c.name AS title_en,
        c.description_nl AS content_nl,
        c.description_en AS content_en,
        c.category_slug,
        'combat_call'::text AS entity_type,
        2 AS kind_rank,
        COALESCE(NULLIF(c.section_ref, ''), 'Calls & Signals Reference V06') AS source_book,
        c.import_batch_id,
        c.version_id,
        c.status,
        c.sort_order,
        c.created_by_id,
        c.updated_by_name,
        c.updated_at,
        c.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM combat_calls c
      UNION ALL
      SELECT
        g.id,
        g.code,
        g.name AS title_nl,
        g.name AS title_en,
        g.description_nl AS content_nl,
        g.description_en AS content_en,
        g.category_slug,
        'game_signal'::text AS entity_type,
        3 AS kind_rank,
        COALESCE(NULLIF(g.section_ref, ''), 'Calls & Signals Reference V06') AS source_book,
        g.import_batch_id,
        g.version_id,
        g.status,
        g.sort_order,
        g.created_by_id,
        g.updated_by_name,
        g.updated_at,
        g.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM game_signals g
      UNION ALL
      SELECT
        h.id,
        h.code,
        h.name AS title_nl,
        h.name AS title_en,
        h.lore_nl AS content_nl,
        h.lore_en AS content_en,
        h.category_slug,
        'herb'::text AS entity_type,
        4 AS kind_rank,
        COALESCE(NULLIF(h.section_ref, ''), 'Alchemy Herbs Reference V06') AS source_book,
        h.import_batch_id,
        h.version_id,
        h.status,
        h.sort_order,
        h.created_by_id,
        h.updated_by_name,
        h.updated_at,
        h.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM herbs h
      UNION ALL
      SELECT
        ar.id,
        ar.code,
        ar.name AS title_nl,
        ar.name AS title_en,
        ar.effect_nl AS content_nl,
        ar.effect_en AS content_en,
        ar.category_slug,
        'alchemy_recipe'::text AS entity_type,
        5 AS kind_rank,
        COALESCE(NULLIF(ar.section_ref, ''), 'Alchemy Recipes Reference V06') AS source_book,
        ar.import_batch_id,
        ar.version_id,
        ar.status,
        ar.sort_order,
        ar.created_by_id,
        ar.updated_by_name,
        ar.updated_at,
        ar.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM alchemy_recipes ar
      UNION ALL
      SELECT
        cm.id,
        cm.code,
        cm.name AS title_nl,
        cm.name AS title_en,
        cm.notes_nl AS content_nl,
        cm.notes_en AS content_en,
        cm.category_slug,
        'crafting_material'::text AS entity_type,
        6 AS kind_rank,
        COALESCE(NULLIF(cm.section_ref, ''), 'Crafting Materials Reference V06') AS source_book,
        cm.import_batch_id,
        cm.version_id,
        cm.status,
        cm.sort_order,
        cm.created_by_id,
        cm.updated_by_name,
        cm.updated_at,
        cm.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM crafting_materials cm
      UNION ALL
      SELECT
        cr.id,
        cr.code,
        cr.name AS title_nl,
        cr.name AS title_en,
        cr.effect_nl AS content_nl,
        cr.effect_en AS content_en,
        cr.category_slug,
        'crafting_recipe'::text AS entity_type,
        7 AS kind_rank,
        COALESCE(NULLIF(cr.section_ref, ''), 'Crafting Recipes Reference V06') AS source_book,
        cr.import_batch_id,
        cr.version_id,
        cr.status,
        cr.sort_order,
        cr.created_by_id,
        cr.updated_by_name,
        cr.updated_at,
        cr.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM crafting_recipes cr
      UNION ALL
      SELECT
        sk.id,
        sk.code,
        sk.name_nl AS title_nl,
        sk.name_en AS title_en,
        sk.description_nl AS content_nl,
        sk.description_en AS content_en,
        sk.category_slug,
        'skill'::text AS entity_type,
        8 AS kind_rank,
        COALESCE(NULLIF(sk.section_ref, ''), 'Vaardigheden Referentie V06') AS source_book,
        sk.import_batch_id,
        sk.version_id,
        sk.status,
        sk.sort_order,
        sk.created_by_id,
        sk.updated_by_name,
        sk.updated_at,
        sk.name_nl AS default_tie,
        FALSE AS is_custom_imbue
      FROM skills sk
      UNION ALL
      SELECT
        sd.id,
        sd.code,
        sd.name AS title_nl,
        COALESCE(NULLIF(sd.name_en, ''), sd.name) AS title_en,
        sd.description_nl AS content_nl,
        sd.description_en AS content_en,
        sd.category_slug,
        'spell_definition'::text AS entity_type,
        9 AS kind_rank,
        COALESCE(NULLIF(sd.section_ref, ''), 'Spreuken & Definities Referentie V06') AS source_book,
        sd.import_batch_id,
        sd.version_id,
        sd.status,
        sd.sort_order,
        sd.created_by_id,
        sd.updated_by_name,
        sd.updated_at,
        sd.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM definitions sd
      UNION ALL
      SELECT
        st.id,
        st.code,
        st.name_nl AS title_nl,
        COALESCE(NULLIF(st.name_en, ''), st.name_nl) AS title_en,
        st.description_nl AS content_nl,
        st.description_en AS content_en,
        st.category_slug,
        'spell_technique'::text AS entity_type,
        13 AS kind_rank,
        COALESCE(
          NULLIF(st.section_ref, ''),
          CASE
            WHEN st.kind = 'techniques' AND st.tier = 'extra' THEN 'Extra Technieken V06'
            WHEN st.kind = 'techniques' THEN 'Basis Technieken V06'
            WHEN st.tier = 'extra' THEN 'Extra Spreuken V06'
            ELSE 'Basis Spreuken V06'
          END
        ) AS source_book,
        st.import_batch_id,
        st.version_id,
        st.status,
        st.sort_order,
        st.created_by_id,
        st.updated_by_name,
        st.updated_at,
        st.name_nl AS default_tie,
        FALSE AS is_custom_imbue
      FROM spell_techniques st
      UNION ALL
      SELECT
        cb.id,
        cb.code,
        cb.title_nl,
        COALESCE(NULLIF(cb.title_en, ''), cb.title_nl) AS title_en,
        cb.content_nl,
        cb.content_en,
        cb.category_slug,
        'content_block'::text AS entity_type,
        14 AS kind_rank,
        COALESCE(NULLIF(cb.section_ref, ''), cb.page_slug) AS source_book,
        cb.import_batch_id,
        cb.version_id,
        cb.status,
        cb.sort_order,
        cb.created_by_id,
        cb.updated_by_name,
        cb.updated_at,
        cb.title_nl AS default_tie,
        FALSE AS is_custom_imbue
      FROM content_blocks cb
      UNION ALL
      SELECT
        im.id,
        im.code,
        im.name AS title_nl,
        COALESCE(NULLIF(im.name_en, ''), im.name) AS title_en,
        im.effect_nl AS content_nl,
        im.effect_en AS content_en,
        im.category_slug,
        'imbue'::text AS entity_type,
        10 AS kind_rank,
        COALESCE(NULLIF(im.section_ref, ''), CASE WHEN im.is_custom THEN 'Custom Imbue Inscriptions' ELSE 'Imbues & Inscripties V06' END) AS source_book,
        im.import_batch_id,
        im.version_id,
        im.status,
        im.sort_order,
        im.created_by_id,
        im.updated_by_name,
        im.updated_at,
        im.name AS default_tie,
        im.is_custom AS is_custom_imbue
      FROM imbues im
      UNION ALL
      SELECT
        ln.id,
        ln.code,
        ln.name AS title_nl,
        ln.name AS title_en,
        ln.special_notes AS content_nl,
        ln.special_notes AS content_en,
        ln.category_slug,
        'land'::text AS entity_type,
        11 AS kind_rank,
        COALESCE(NULLIF(ln.section_ref, ''), 'Landerijen Referentie V06') AS source_book,
        ln.import_batch_id,
        ln.version_id,
        ln.status,
        ln.sort_order,
        ln.created_by_id,
        ln.updated_by_name,
        ln.updated_at,
        ln.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM lands ln
      UNION ALL
      SELECT
        pp.id,
        pp.code,
        pp.name AS title_nl,
        pp.name AS title_en,
        pp.traits AS content_nl,
        pp.traits AS content_en,
        pp.category_slug,
        'people'::text AS entity_type,
        12 AS kind_rank,
        COALESCE(NULLIF(pp.section_ref, ''), 'Volkeren Referentie V06') AS source_book,
        pp.import_batch_id,
        pp.version_id,
        pp.status,
        pp.sort_order,
        pp.created_by_id,
        pp.updated_by_name,
        pp.updated_at,
        pp.name AS default_tie,
        FALSE AS is_custom_imbue
      FROM peoples pp
    ),
    visible AS (
      SELECT
        u.*,
        COALESCE(rv.version, u.version_id) AS version_label
      FROM base_items u
      LEFT JOIN ruleset_versions rv ON rv.id = u.version_id
      ${visibilityWhere}
    ),
    filtered AS (
      SELECT v.*
      FROM visible v
      ${filterWhere}
    )
  `;

  const includeFacets = opts.includeFacets !== false;

  const countSql = `
    ${visibleAndFilteredCtes}
    SELECT COUNT(*)::int AS total FROM filtered
  `;

  const editionsSql = `
    WITH base_items AS (
      SELECT id, code, 'rule'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM rules
      UNION ALL
      SELECT id, code, 'combat_call'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM combat_calls
      UNION ALL
      SELECT id, code, 'game_signal'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM game_signals
      UNION ALL
      SELECT id, code, 'herb'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM herbs
      UNION ALL
      SELECT id, code, 'alchemy_recipe'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM alchemy_recipes
      UNION ALL
      SELECT id, code, 'crafting_material'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM crafting_materials
      UNION ALL
      SELECT id, code, 'crafting_recipe'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM crafting_recipes
      UNION ALL
      SELECT id, code, 'skill'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM skills
      UNION ALL
      SELECT id, code, 'spell_definition'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM definitions
      UNION ALL
      SELECT id, code, 'spell_technique'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM spell_techniques
      UNION ALL
      SELECT id, code, 'content_block'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM content_blocks
      UNION ALL
      SELECT id, code, 'imbue'::text AS entity_type, version_id, status, created_by_id, updated_by_name, is_custom AS is_custom_imbue FROM imbues
      UNION ALL
      SELECT id, code, 'land'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM lands
      UNION ALL
      SELECT id, code, 'people'::text AS entity_type, version_id, status, created_by_id, updated_by_name, FALSE AS is_custom_imbue FROM peoples
    ),
    visible_versions AS (
      SELECT DISTINCT u.version_id
      FROM base_items u
      ${visibilityWhere}
    )
    SELECT DISTINCT COALESCE(rv.version, vv.version_id) AS version_label
    FROM visible_versions vv
    LEFT JOIN ruleset_versions rv ON rv.id = vv.version_id
    WHERE COALESCE(rv.version, vv.version_id) IS NOT NULL
      AND COALESCE(rv.version, vv.version_id) <> ''
    ORDER BY version_label ASC
  `;

  const needsVoteAggForSort = sortKey === 'votes';

  const buildPageSql = (pLimit: string, pOffset: string) =>
    needsVoteAggForSort
      ? `
      ${visibleAndFilteredCtes},
      vote_agg AS (
        SELECT
          entity_type,
          entity_id,
          COUNT(*) FILTER (WHERE vote = 'for')::int AS votes_for,
          COUNT(*) FILTER (WHERE vote = 'against')::int AS votes_against,
          COUNT(*) FILTER (WHERE vote = 'abstain')::int AS votes_abstain
        FROM review_votes
        GROUP BY entity_type, entity_id
      ),
      cmt_agg AS (
        SELECT
          entity_type,
          entity_id,
          COUNT(*)::int AS comment_count
        FROM committee_comments
        GROUP BY entity_type, entity_id
      ),
      paged AS (
        SELECT
          f.*,
          COALESCE(va.votes_for, 0) AS votes_for,
          COALESCE(va.votes_against, 0) AS votes_against,
          COALESCE(va.votes_abstain, 0) AS votes_abstain,
          COALESCE(ca.comment_count, 0) AS comment_count,
          COUNT(*) OVER()::int AS total_count,
          ROW_NUMBER() OVER (ORDER BY ${orderBySql}) AS row_idx
        FROM filtered f
        LEFT JOIN vote_agg va ON va.entity_type = f.entity_type AND va.entity_id = f.id
        LEFT JOIN cmt_agg ca ON ca.entity_type = f.entity_type AND ca.entity_id = f.id
        ORDER BY ${orderBySql}
        LIMIT ${pLimit} OFFSET ${pOffset}
      )
      SELECT
        p.id,
        p.code,
        p.title_nl,
        p.title_en,
        CASE WHEN p.title_en = '' THEN LEFT(p.content_nl, 180) ELSE '' END AS content_nl,
        ''::text AS content_en,
        p.category_slug,
        p.entity_type,
        p.source_book,
        p.import_batch_id,
        p.version_label,
        p.status,
        p.created_by_id,
        p.updated_by_name,
        p.updated_at,
        p.votes_for,
        p.votes_against,
        p.votes_abstain,
        '{}'::jsonb AS voted_by,
        p.comment_count,
        ARRAY[]::text[] AS tags,
        p.total_count
      FROM paged p
      ORDER BY p.row_idx ASC
    `
      : `
      ${visibleAndFilteredCtes},
      paged AS (
        SELECT
          f.*,
          COUNT(*) OVER()::int AS total_count,
          ROW_NUMBER() OVER (ORDER BY ${orderBySql}) AS row_idx
        FROM filtered f
        ORDER BY ${orderBySql}
        LIMIT ${pLimit} OFFSET ${pOffset}
      ),
      vote_page_agg AS (
        SELECT
          rv.entity_type,
          rv.entity_id,
          COUNT(*) FILTER (WHERE rv.vote = 'for')::int AS votes_for,
          COUNT(*) FILTER (WHERE rv.vote = 'against')::int AS votes_against,
          COUNT(*) FILTER (WHERE rv.vote = 'abstain')::int AS votes_abstain
        FROM review_votes rv
        WHERE EXISTS (
          SELECT 1 FROM paged p
          WHERE p.entity_type = rv.entity_type AND p.id = rv.entity_id
        )
        GROUP BY rv.entity_type, rv.entity_id
      ),
      cmt_page_agg AS (
        SELECT
          cc.entity_type,
          cc.entity_id,
          COUNT(*)::int AS comment_count
        FROM committee_comments cc
        WHERE EXISTS (
          SELECT 1 FROM paged p
          WHERE p.entity_type = cc.entity_type AND p.id = cc.entity_id
        )
        GROUP BY cc.entity_type, cc.entity_id
      )
      SELECT
        p.id,
        p.code,
        p.title_nl,
        p.title_en,
        CASE WHEN p.title_en = '' THEN LEFT(p.content_nl, 180) ELSE '' END AS content_nl,
        ''::text AS content_en,
        p.category_slug,
        p.entity_type,
        p.source_book,
        p.import_batch_id,
        p.version_label,
        p.status,
        p.created_by_id,
        p.updated_by_name,
        p.updated_at,
        COALESCE(va.votes_for, 0) AS votes_for,
        COALESCE(va.votes_against, 0) AS votes_against,
        COALESCE(va.votes_abstain, 0) AS votes_abstain,
        '{}'::jsonb AS voted_by,
        COALESCE(ca.comment_count, 0) AS comment_count,
        ARRAY[]::text[] AS tags,
        p.total_count
      FROM paged p
      LEFT JOIN vote_page_agg va ON va.entity_type = p.entity_type AND va.entity_id = p.id
      LEFT JOIN cmt_page_agg ca ON ca.entity_type = p.entity_type AND ca.entity_id = p.id
      ORDER BY p.row_idx ASC
    `;

  const initialPage = Math.max(1, requestedPage);
  const initialOffset = (initialPage - 1) * limit;
  const pageParams = [...params, limit, initialOffset];
  const pLimit = `$${pageParams.length - 1}`;
  const pOffset = `$${pageParams.length}`;
  const pageSql = buildPageSql(pLimit, pOffset);

  const [rowsResInitial, editionsRes] = await Promise.all([
    pool.query<SqlPageRow>(pageSql, pageParams),
    includeFacets
      ? pool.query<{ version_label: string }>(editionsSql, baseVisibilityParams)
      : Promise.resolve(null),
  ]);

  let rows = rowsResInitial.rows;
  let total = rows.length > 0 ? Number(rows[0].total_count ?? 0) : 0;
  let totalPages = Math.max(1, Math.ceil(total / limit));
  let safePage = Math.min(initialPage, totalPages);

  // Only perform an extra count + clamped fetch if the caller requested a page past the end
  if (rows.length === 0 && initialPage > 1) {
    const countRes = await pool.query<{ total: number }>(countSql, params);
    total = Number(countRes.rows[0]?.total ?? 0);
    totalPages = Math.max(1, Math.ceil(total / limit));
    safePage = Math.min(initialPage, totalPages);
    if (total > 0) {
      const clampedOffset = (safePage - 1) * limit;
      const clampedParams = [...params, limit, clampedOffset];
      const clampedRes = await pool.query<SqlPageRow>(pageSql, clampedParams);
      rows = clampedRes.rows;
    }
  }

  return {
    items: rows.map(mapSqlRowToRulesetItem),
    total,
    page: safePage,
    limit,
    totalPages,
    editions: editionsRes
      ? ['All', ...editionsRes.rows.map((r) => r.version_label).filter(Boolean)]
      : [],
  };
}

export function mapRevisionRow(row: typeof itemRevisionsTable.$inferSelect): ItemRevision {
  return {
    id: row.id,
    itemId: row.entityId,
    itemCode: row.itemCode,
    itemTitle: row.itemTitle,
    rulesetVersion: row.rulesetVersion,
    revisionNumber: row.revisionNumber,
    changeType: row.changeType,
    summary: row.summary,
    beforeValue: row.beforeValue ?? undefined,
    afterValue: row.afterValue ?? undefined,
    previousSnapshot: row.previousSnapshot ?? undefined,
    authorId: row.authorId ?? 'system',
    authorName: row.authorName,
    authorRoles: row.authorRoles,
    createdAt: formatDateTimeStamp(row.createdAt),
    reverted: row.reverted || undefined,
    revertedBy: row.revertedBy ?? undefined,
    revertReason: row.revertReason ?? undefined,
  };
}

function mapCommentRow(row: typeof committeeCommentsTable.$inferSelect): CommitteeComment {
  return {
    id: row.id,
    itemId: row.entityId,
    authorId: row.authorId ?? 'system',
    authorName: row.authorName,
    authorRoles: row.authorRoles,
    content: row.content,
    originalContent: row.originalContent ?? undefined,
    createdAt: formatDateTimeStamp(row.createdAt),
    moderated: row.moderated || undefined,
    moderatedBy: row.moderatedBy ?? undefined,
    moderatedReason: row.moderatedReason ?? undefined,
    moderatedAt: row.moderatedAt ? formatDateTimeStamp(row.moderatedAt) : undefined,
  };
}

export type LoadedWorkbenchItemDetailResult =
  | { status: 'not_found' }
  | { status: 'forbidden' }
  | {
      status: 'ok';
      item: RulesetItem;
      comments: CommitteeComment[];
      revisions: ItemRevision[];
      proposer: ItemProposerInfo;
      relatedItems: RulesetItem[];
    };

export async function loadWorkbenchItemDetail(
  db: CodexDatabase,
  pool: pg.Pool,
  itemId: string,
  currentUser: User,
  roleDefinitions: RoleDefinition[]
): Promise<LoadedWorkbenchItemDetailResult> {
  const located = await findDomainEntityById(db, itemId);
  if (!located) {
    return { status: 'not_found' };
  }

  const [revRows, commentRows] = await Promise.all([
    db
      .select()
      .from(itemRevisionsTable)
      .where(eq(itemRevisionsTable.entityId, located.id))
      .orderBy(desc(itemRevisionsTable.revisionNumber), desc(itemRevisionsTable.createdAt)),
    db
      .select()
      .from(committeeCommentsTable)
      .where(eq(committeeCommentsTable.entityId, located.id))
      .orderBy(asc(committeeCommentsTable.createdAt)),
  ]);

  const itemRevisions = revRows.map(mapRevisionRow);
  const itemComments = commentRows.map(mapCommentRow);

  const accessRules = await loadSubcategoryAccessRules(db);
  if (
    located.imbueRow?.isCustom &&
    !canInspectCustomImbues(currentUser, accessRules)
  ) {
    return { status: 'forbidden' };
  }

  if (!canInspectItem(located.item, currentUser, roleDefinitions, itemRevisions, accessRules)) {
    return { status: 'forbidden' };
  }

  const item: RulesetItem = {
    ...located.item,
    commentCount: itemComments.length,
  };

  // Resolve proposer using targeted user lookup (never loads all users)
  const createdRev = itemRevisions.find((r) => r.changeType === 'Created');
  const candidateUserIds = Array.from(
    new Set(
      [item.createdById, createdRev?.authorId].filter(
        (id): id is string => Boolean(id && id !== 'system')
      )
    )
  );

  let proposerUser: { name: string; roles: string[] } | null = null;
  if (candidateUserIds.length > 0) {
    const [matchedUsers, matchedRoles] = await Promise.all([
      db
        .select({ id: usersTable.id, name: usersTable.name })
        .from(usersTable)
        .where(inArray(usersTable.id, candidateUserIds)),
      db
        .select({ userId: userRolesTable.userId, roleName: userRolesTable.roleName })
        .from(userRolesTable)
        .where(inArray(userRolesTable.userId, candidateUserIds)),
    ]);
    const preferredUser =
      (item.createdById && matchedUsers.find((u) => u.id === item.createdById)) ||
      (createdRev?.authorId && matchedUsers.find((u) => u.id === createdRev.authorId)) ||
      matchedUsers[0];
    if (preferredUser) {
      proposerUser = {
        name: preferredUser.name,
        roles: matchedRoles
          .filter((r) => r.userId === preferredUser.id)
          .map((r) => r.roleName),
      };
    }
  } else {
    const [byName] = await db
      .select({ id: usersTable.id, name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.name, item.updatedBy));
    if (byName) {
      const roles = await db
        .select({ roleName: userRolesTable.roleName })
        .from(userRolesTable)
        .where(eq(userRolesTable.userId, byName.id));
      proposerUser = {
        name: byName.name,
        roles: roles.map((r) => r.roleName),
      };
    }
  }

  const proposer: ItemProposerInfo = {
    name: createdRev?.authorName ?? proposerUser?.name ?? item.updatedBy,
    roles:
      createdRev?.authorRoles && createdRev.authorRoles.length > 0
        ? createdRev.authorRoles
        : proposerUser?.roles ?? [],
    timestamp: createdRev?.createdAt ?? item.updatedAt,
  };

  // Load targeted related items needed by client diff/linked-recipe modals without loading full catalog
  const codeUpper = item.code.toUpperCase();
  const targetUpperCodes = new Set<string>();
  if (codeUpper.startsWith('VA-SKPT-EDIT-')) {
    const targetTag = item.tags.find((t) => t.startsWith('sp-target:'));
    if (targetTag) {
      const code = targetTag.slice('sp-target:'.length).trim().toUpperCase();
      if (code) targetUpperCodes.add(code);
    }
  } else if (codeUpper.startsWith('VA-SKPT-REORDER-')) {
    const beforeTag = item.tags.find((t) => t.startsWith('sp-before-order:'));
    if (beforeTag) {
      for (const c of beforeTag.slice('sp-before-order:'.length).split('|')) {
        const trimmed = c.trim().toUpperCase();
        if (trimmed) targetUpperCodes.add(trimmed);
      }
    }
  }
  if (codeUpper.endsWith('-DEL')) {
    const baseCode = codeUpper.slice(0, -4);
    if (baseCode) targetUpperCodes.add(baseCode);
  }

  const isMaterial =
    located.entityType === 'crafting_material' || codeUpper.startsWith('VA-MAT-');

  let relatedItems: RulesetItem[] = [];
  if (targetUpperCodes.size > 0 || isMaterial) {
    const relParams: unknown[] = [item.id];
    const conditions: string[] = [];

    if (targetUpperCodes.size > 0) {
      relParams.push(Array.from(targetUpperCodes));
      conditions.push(`UPPER(u.code) = ANY($${relParams.length}::text[])`);
    }
    if (isMaterial) {
      conditions.push(`u.entity_type = 'crafting_recipe'`);
      conditions.push(`UPPER(u.code) LIKE 'VA-MCR-%'`);
    }

    const relSql = `
      ${UNIFIED_ITEMS_CTE}
      SELECT
        u.id,
        u.code,
        u.title_nl,
        u.title_en,
        u.content_nl,
        u.content_en,
        u.category_slug,
        u.entity_type,
        u.source_book,
        u.import_batch_id,
        COALESCE(rv.version, u.version_id) AS version_label,
        u.status,
        u.created_by_id,
        u.updated_by_name,
        u.updated_at,
        0::int AS votes_for,
        0::int AS votes_against,
        0::int AS votes_abstain,
        '{}'::jsonb AS voted_by,
        0::int AS comment_count,
        COALESCE(
          (
            SELECT array_agg(t.name ORDER BY t.name)
            FROM entity_tags et
            JOIN tags t ON t.id = et.tag_id
            WHERE et.entity_type = u.entity_type AND et.entity_id = u.id
          ),
          ARRAY[]::text[]
        ) AS tags
      FROM unified u
      LEFT JOIN ruleset_versions rv ON rv.id = u.version_id
      WHERE u.id <> $1
        AND (${conditions.join(' OR ')})
    `;

    const relRes = await pool.query<SqlPageRow>(relSql, relParams);
    const candidates = relRes.rows.map(mapSqlRowToRulesetItem);
    // Filter related items with access control (non-owner drafts are excluded for Referee-only / players)
    relatedItems = candidates.filter((cand) =>
      canInspectItem(cand, currentUser, roleDefinitions, [], accessRules)
    );
  }

  return {
    status: 'ok',
    item,
    comments: itemComments,
    revisions: itemRevisions,
    proposer,
    relatedItems,
  };
}

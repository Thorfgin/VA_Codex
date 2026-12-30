import { desc, eq } from 'drizzle-orm';
import type pg from 'pg';
import {
  ItemRevision,
  PaginatedChangelogsResponse,
  PaginatedRevisionsResponse,
  RevisionChangeType,
  ChangelogSortKey,
  RevisionSortKey,
  Role,
  RoleDefinition,
  RulesetChangelog,
  RulesetItem,
  User,
  canInspectCustomImbues,
  canInspectItem,
  canRevertRevision,
  getRestrictedSubcategoriesForUser,
  hasPermission,
  isCustomImbueItem,
  isItemOwner,
  isRefereeOnlyDraftViewer,
} from '../../src/types.js';
import {
  itemRevisionsTable,
  rulesetVersionsTable,
} from '../../src/db/schema.js';
import type { CodexDatabase } from './client.js';
import {
  findDomainEntityById,
  formatDateOnly,
  formatDateTimeStamp,
  loadSubcategoryAccessRules,
  loadSubcategoryAccessRulesFromPool,
} from './entities.js';
import { UNIFIED_ITEMS_CTE, mapRevisionRow } from './workbench.js';

const VALID_CHANGE_TYPES: readonly RevisionChangeType[] = [
  'Created',
  'Content Edit',
  'Status Change',
  'Approved',
  'Published',
  'Reverted',
  'Deleted',
];

const VALID_REVISION_SORT_KEYS: readonly RevisionSortKey[] = [
  'itemCode',
  'itemTitle',
  'changeType',
  'rulesetVersion',
  'authorName',
  'createdAt',
];

const VALID_CHANGELOG_SORT_KEYS: readonly ChangelogSortKey[] = [
  'rulesetVersion',
  'title',
  'highlights',
  'authorName',
  'releaseDate',
];

export interface RevisionsQueryOptions {
  currentUser: User;
  roleDefinitions: RoleDefinition[];
  page?: number;
  limit?: number;
  q?: string;
  version?: string;
  changeType?: string;
  author?: string;
  sortKey?: string;
  sortDir?: string;
  includeFacets?: boolean;
}

interface SqlRevisionRow {
  id: string;
  entity_id: string;
  item_code: string;
  item_title: string;
  ruleset_version: string;
  revision_number: number;
  change_type: RevisionChangeType;
  summary: string;
  before_value: string | null;
  after_value: string | null;
  previous_snapshot: Partial<RulesetItem> | null;
  author_id: string | null;
  author_name: string;
  author_roles: Role[] | null;
  reverted: boolean;
  reverted_by: string | null;
  revert_reason: string | null;
  created_at: Date | string;
  total_count?: number;
}

function mapSqlRevisionRow(row: SqlRevisionRow): ItemRevision {
  return {
    id: row.id,
    itemId: row.entity_id,
    itemCode: row.item_code,
    itemTitle: row.item_title,
    rulesetVersion: row.ruleset_version,
    revisionNumber: Number(row.revision_number),
    changeType: row.change_type,
    summary: row.summary,
    beforeValue: row.before_value ?? undefined,
    afterValue: row.after_value ?? undefined,
    previousSnapshot: row.previous_snapshot ?? undefined,
    authorId: row.author_id ?? 'system',
    authorName: row.author_name,
    authorRoles: Array.isArray(row.author_roles) ? row.author_roles : [],
    createdAt: formatDateTimeStamp(row.created_at),
    reverted: row.reverted || undefined,
    revertedBy: row.reverted_by ?? undefined,
    revertReason: row.revert_reason ?? undefined,
  };
}

function resolveRevisionOrderBySql(
  sortKey: RevisionSortKey | null,
  sortDir: 'asc' | 'desc'
): string {
  const dirSql = sortDir === 'desc' ? 'DESC' : 'ASC';
  if (!sortKey) {
    return 'f.created_at DESC, f.revision_number DESC, f.id DESC';
  }
  switch (sortKey) {
    case 'itemCode':
      return `LOWER(f.item_code) ${dirSql}, f.revision_number ${dirSql}, f.created_at DESC`;
    case 'itemTitle':
      return `LOWER(f.item_title) ${dirSql}, LOWER(f.item_code) ASC, f.revision_number DESC`;
    case 'changeType':
      return `LOWER(f.change_type) ${dirSql}, f.created_at DESC`;
    case 'rulesetVersion':
      return `LOWER(f.ruleset_version) ${dirSql}, f.created_at DESC`;
    case 'authorName':
      return `LOWER(f.author_name) ${dirSql}, f.created_at DESC`;
    case 'createdAt':
      return `f.created_at ${dirSql}, f.revision_number ${dirSql}, f.id ASC`;
  }
}

export async function queryPaginatedRevisions(
  pool: pg.Pool,
  opts: RevisionsQueryOptions
): Promise<PaginatedRevisionsResponse> {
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
    visibilityClauses.push(`(ce.id IS NULL OR ce.subcategory_key <> ALL(${pRest}::text[]))`);
  }

  if (!canViewCustomImbues) {
    visibilityClauses.push(`
      NOT (
        UPPER(ir.item_code) LIKE 'VA-IMB-CUST-%'
        OR EXISTS (
          SELECT 1
          FROM imbues imb
          WHERE imb.id = ir.entity_id
            AND ir.entity_type = 'imbue'
            AND imb.is_custom = TRUE
        )
        OR EXISTS (
          SELECT 1
          FROM entity_tags et
          JOIN tags t ON t.id = et.tag_id
          WHERE et.entity_type = ir.entity_type
            AND et.entity_id = ir.entity_id
            AND LOWER(t.name) IN ('custom imbue', 'custom imbue inscriptions')
        )
      )
    `);
  }

  if (!canViewDrafts) {
    visibilityClauses.push(`(ce.id IS NULL OR ce.status NOT IN ('Draft', 'Under Review'))`);
  }

  if (isRefereeOnly) {
    const pUid = addParam(currentUser.id);
    const pUname = addParam(currentUser.name);
    visibilityClauses.push(`
      (
        (
          ce.id IS NOT NULL AND (
            ce.created_by_id = ${pUid}
            OR EXISTS (
              SELECT 1
              FROM item_revisions cr
              WHERE cr.entity_id = ir.entity_id
                AND cr.change_type = 'Created'
                AND cr.author_id = ${pUid}
            )
            OR (
              ce.created_by_id IS NULL
              AND NOT EXISTS (
                SELECT 1
                FROM item_revisions cr
                WHERE cr.entity_id = ir.entity_id
                  AND cr.change_type = 'Created'
              )
              AND ce.updated_by_name = ${pUname}
            )
          )
        )
        OR (
          ce.id IS NULL AND (
            EXISTS (
              SELECT 1
              FROM item_revisions cr
              WHERE cr.entity_id = ir.entity_id
                AND cr.change_type = 'Created'
                AND cr.author_id = ${pUid}
            )
            OR (
              NOT EXISTS (
                SELECT 1
                FROM item_revisions cr
                WHERE cr.entity_id = ir.entity_id
                  AND cr.change_type = 'Created'
              )
              AND ir.author_id = ${pUid}
            )
          )
        )
      )
    `);
  }

  const visibilityWhere =
    visibilityClauses.length > 0 ? `WHERE ${visibilityClauses.join(' AND ')}` : '';
  const baseVisibilityParams = [...params];

  const filterClauses: string[] = [];

  const version =
    typeof opts.version === 'string' && opts.version.trim() && opts.version.trim() !== 'All'
      ? opts.version.trim().slice(0, 64)
      : null;
  if (version) {
    filterClauses.push(`v.ruleset_version = ${addParam(version)}`);
  }

  const changeType =
    opts.changeType && (VALID_CHANGE_TYPES as readonly string[]).includes(opts.changeType)
      ? (opts.changeType as RevisionChangeType)
      : null;
  if (changeType) {
    filterClauses.push(`v.change_type = ${addParam(changeType)}`);
  }

  const author =
    typeof opts.author === 'string' && opts.author.trim() && opts.author.trim() !== 'All'
      ? opts.author.trim().slice(0, 120)
      : null;
  if (author) {
    filterClauses.push(`v.author_name = ${addParam(author)}`);
  }

  const qRaw = typeof opts.q === 'string' ? opts.q.trim().slice(0, 120) : '';
  if (qRaw) {
    const escaped = qRaw.replace(/[\\%_]/g, '\\$&');
    const pLike = addParam(`%${escaped}%`);
    filterClauses.push(`(
      v.item_code ILIKE ${pLike} ESCAPE '\\'
      OR v.item_title ILIKE ${pLike} ESCAPE '\\'
      OR v.summary ILIKE ${pLike} ESCAPE '\\'
      OR v.author_name ILIKE ${pLike} ESCAPE '\\'
    )`);
  }

  const filterWhere =
    filterClauses.length > 0 ? `WHERE ${filterClauses.join(' AND ')}` : '';

  const sortKey =
    opts.sortKey && (VALID_REVISION_SORT_KEYS as readonly string[]).includes(opts.sortKey)
      ? (opts.sortKey as RevisionSortKey)
      : null;
  const sortDir: 'asc' | 'desc' = opts.sortDir === 'desc' ? 'desc' : 'asc';
  const orderBySql = resolveRevisionOrderBySql(sortKey, sortDir);

  const includeFacets = opts.includeFacets !== false;
  const needsUnifiedJoin = !canViewDrafts || isRefereeOnly;

  const visibleCte = needsUnifiedJoin
    ? `
      ${UNIFIED_ITEMS_CTE},
      visible AS (
        SELECT ir.*
        FROM item_revisions ir
        LEFT JOIN unified ce
          ON ce.id = ir.entity_id
         AND ce.entity_type = ir.entity_type
        ${visibilityWhere}
      )
    `
    : `
      WITH visible AS (
        SELECT ir.*
        FROM item_revisions ir
        ${visibilityWhere}
      )
    `;

  const filteredCtes = `
    ${visibleCte},
    filtered AS (
      SELECT v.*
      FROM visible v
      ${filterWhere}
    )
  `;

  const countSql = `
    ${filteredCtes}
    SELECT COUNT(*)::int AS total FROM filtered
  `;

  const facetsSql = `
    ${visibleCte}
    SELECT
      COALESCE(ARRAY(SELECT DISTINCT ruleset_version FROM visible WHERE ruleset_version <> '' ORDER BY ruleset_version ASC), ARRAY[]::text[]) AS versions,
      COALESCE(ARRAY(SELECT DISTINCT author_name FROM visible WHERE author_name <> '' ORDER BY author_name ASC), ARRAY[]::text[]) AS authors
  `;

  const initialPage = Math.max(1, requestedPage);
  const initialOffset = (initialPage - 1) * limit;
  const pageParams = [...params, limit, initialOffset];
  const pLimit = `$${pageParams.length - 1}`;
  const pOffset = `$${pageParams.length}`;

  const pageSql = `
    ${filteredCtes}
    SELECT
      f.id,
      f.entity_id,
      f.item_code,
      f.item_title,
      f.ruleset_version,
      f.revision_number,
      f.change_type,
      f.summary,
      NULL::text AS before_value,
      NULL::text AS after_value,
      NULL::jsonb AS previous_snapshot,
      f.author_id,
      f.author_name,
      f.author_roles,
      f.reverted,
      f.reverted_by,
      f.revert_reason,
      f.created_at,
      COUNT(*) OVER()::int AS total_count
    FROM filtered f
    ORDER BY ${orderBySql}
    LIMIT ${pLimit} OFFSET ${pOffset}
  `;

  const [rowsResInitial, facetsRes] = await Promise.all([
    pool.query<SqlRevisionRow>(pageSql, pageParams),
    includeFacets
      ? pool.query<{ versions: string[]; authors: string[] }>(facetsSql, baseVisibilityParams)
      : Promise.resolve(null),
  ]);

  let rows = rowsResInitial.rows;
  let total = rows.length > 0 ? Number(rows[0].total_count ?? 0) : 0;
  let totalPages = Math.max(1, Math.ceil(total / limit));
  let safePage = Math.min(initialPage, totalPages);

  if (rows.length === 0 && initialPage > 1) {
    const countRes = await pool.query<{ total: number }>(countSql, params);
    total = Number(countRes.rows[0]?.total ?? 0);
    totalPages = Math.max(1, Math.ceil(total / limit));
    safePage = Math.min(initialPage, totalPages);
    if (total > 0) {
      const clampedOffset = (safePage - 1) * limit;
      const clampedParams = [...params, limit, clampedOffset];
      const clampedRes = await pool.query<SqlRevisionRow>(pageSql, clampedParams);
      rows = clampedRes.rows;
    }
  }

  const rawVersions = facetsRes?.rows[0]?.versions ?? [];
  const rawAuthors = facetsRes?.rows[0]?.authors ?? [];

  return {
    revisions: rows.map(mapSqlRevisionRow),
    total,
    page: safePage,
    limit,
    totalPages,
    versions: facetsRes ? ['All', ...rawVersions] : [],
    authors: facetsRes ? ['All', ...rawAuthors] : [],
  };
}

export type LoadedRevisionDetailResult =
  | { status: 'not_found' }
  | { status: 'forbidden' }
  | {
      status: 'ok';
      revision: ItemRevision;
      isRevertible: boolean;
      linkedItem: RulesetItem | null;
      relatedItems: RulesetItem[];
    };

export async function loadRevisionDetail(
  db: CodexDatabase,
  pool: pg.Pool,
  revisionId: string,
  currentUser: User,
  roleDefinitions: RoleDefinition[]
): Promise<LoadedRevisionDetailResult> {
  const [targetRow] = await db
    .select()
    .from(itemRevisionsTable)
    .where(eq(itemRevisionsTable.id, revisionId));

  if (!targetRow) {
    return { status: 'not_found' };
  }

  const revision = mapRevisionRow(targetRow);
  const [located, itemRevRows, versionRows] = await Promise.all([
    findDomainEntityById(db, targetRow.entityId),
    db
      .select()
      .from(itemRevisionsTable)
      .where(eq(itemRevisionsTable.entityId, targetRow.entityId))
      .orderBy(desc(itemRevisionsTable.revisionNumber), desc(itemRevisionsTable.createdAt)),
    db.select().from(rulesetVersionsTable),
  ]);

  const itemRevisions = itemRevRows.map(mapRevisionRow);
  const accessRules = await loadSubcategoryAccessRules(db);
  const canViewCustomImbues = canInspectCustomImbues(currentUser, accessRules);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);

  if (!canViewCustomImbues) {
    if (revision.itemCode.toUpperCase().startsWith('VA-IMB-CUST-')) {
      return { status: 'forbidden' };
    }
    if (located && (located.imbueRow?.isCustom || isCustomImbueItem(located.item))) {
      return { status: 'forbidden' };
    }
  }

  if (
    located &&
    !canInspectItem(located.item, currentUser, roleDefinitions, itemRevisions, accessRules)
  ) {
    return { status: 'forbidden' };
  }

  if (isRefereeOnly) {
    if (located) {
      if (!isItemOwner(located.item, currentUser, itemRevisions)) {
        return { status: 'forbidden' };
      }
    } else {
      const createdRev = itemRevisions.find((r) => r.changeType === 'Created');
      const ownsOrphan = createdRev
        ? createdRev.authorId === currentUser.id
        : revision.authorId === currentUser.id;
      if (!ownsOrphan) {
        return { status: 'forbidden' };
      }
    }
  }

  const formattedVersions = versionRows.map((v) => ({
    ...v,
    releaseDate: formatDateOnly(v.releaseDate),
  }));

  const isRevertible = located
    ? canRevertRevision(revision, itemRevisions, [located.item], formattedVersions)
    : false;

  // Load targeted related items when deletion/SP baseline resolution needs sibling items
  const linkedItem = located?.item ?? null;
  const targetUpperCodes = new Set<string>();
  const codeUpper = revision.itemCode.toUpperCase();
  if (codeUpper.endsWith('-DEL')) {
    const baseCode = codeUpper.slice(0, -4);
    if (baseCode) targetUpperCodes.add(baseCode);
  }
  if (linkedItem) {
    if (codeUpper.startsWith('VA-SKPT-EDIT-')) {
      const targetTag = linkedItem.tags.find((t) => t.startsWith('sp-target:'));
      if (targetTag) {
        const code = targetTag.slice('sp-target:'.length).trim().toUpperCase();
        if (code) targetUpperCodes.add(code);
      }
    } else if (codeUpper.startsWith('VA-SKPT-REORDER-')) {
      const beforeTag = linkedItem.tags.find((t) => t.startsWith('sp-before-order:'));
      if (beforeTag) {
        for (const c of beforeTag.slice('sp-before-order:'.length).split('|')) {
          const trimmed = c.trim().toUpperCase();
          if (trimmed) targetUpperCodes.add(trimmed);
        }
      }
    }
  }

  let relatedItems: RulesetItem[] = [];
  if (targetUpperCodes.size > 0) {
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
        AND UPPER(u.code) = ANY($2::text[])
    `;
    const relRes = await pool.query<{
      id: string;
      code: string;
      title_nl: string;
      title_en: string;
      content_nl: string;
      content_en: string;
      category_slug: string;
      entity_type: RulesetItem['itemKind'];
      source_book: string;
      import_batch_id: string | null;
      version_label: string;
      status: RulesetItem['status'];
      created_by_id: string | null;
      updated_by_name: string;
      updated_at: Date | string;
      tags: string[] | null;
    }>(relSql, [targetRow.entityId, Array.from(targetUpperCodes)]);

    relatedItems = relRes.rows
      .map(
        (r): RulesetItem => ({
          id: r.id,
          code: r.code,
          titleNl: r.title_nl,
          titleEn: r.title_en,
          category: r.category_slug as RulesetItem['category'],
          itemKind: r.entity_type,
          sourceBook: r.source_book,
          importBatchId: r.import_batch_id ?? undefined,
          version: r.version_label,
          status: r.status,
          contentNl: r.content_nl,
          contentEn: r.content_en,
          tags: Array.isArray(r.tags) ? r.tags : [],
          updatedAt: formatDateOnly(r.updated_at),
          updatedBy: r.updated_by_name,
          createdById: r.created_by_id ?? undefined,
          votesFor: 0,
          votesAgainst: 0,
          votesAbstain: 0,
        })
      )
      .filter((cand) => canInspectItem(cand, currentUser, roleDefinitions, [], accessRules));
  }

  return {
    status: 'ok',
    revision,
    isRevertible,
    linkedItem,
    relatedItems,
  };
}

export interface ChangelogsQueryOptions {
  currentUser: User;
  roleDefinitions: RoleDefinition[];
  page?: number;
  limit?: number;
  q?: string;
  version?: string;
  sortKey?: string;
  sortDir?: string;
  includeFacets?: boolean;
}

interface SqlChangelogRow {
  id: string;
  ruleset_version: string;
  release_date: Date | string;
  title: string;
  author_name: string;
  summary: string;
  changed_item_codes: string[] | null;
  highlights: RulesetChangelog['highlights'] | null;
  total_count?: number;
}

function mapSqlChangelogRow(row: SqlChangelogRow): RulesetChangelog {
  return {
    id: row.id,
    rulesetVersion: row.ruleset_version,
    releaseDate: formatDateOnly(row.release_date),
    title: row.title,
    authorName: row.author_name,
    summary: row.summary,
    changedItemCodes: Array.isArray(row.changed_item_codes) ? row.changed_item_codes : [],
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
  };
}

function resolveChangelogOrderBySql(
  sortKey: ChangelogSortKey | null,
  sortDir: 'asc' | 'desc'
): string {
  const dirSql = sortDir === 'desc' ? 'DESC' : 'ASC';
  if (!sortKey) {
    return 'f.release_date DESC, LOWER(f.ruleset_version) DESC, f.id DESC';
  }
  switch (sortKey) {
    case 'rulesetVersion':
      return `LOWER(f.ruleset_version) ${dirSql}, f.release_date DESC`;
    case 'title':
      return `LOWER(f.title) ${dirSql}, f.release_date DESC`;
    case 'highlights':
      return `jsonb_array_length(f.highlights) ${dirSql}, f.release_date DESC`;
    case 'authorName':
      return `LOWER(f.author_name) ${dirSql}, f.release_date DESC`;
    case 'releaseDate':
      return `f.release_date ${dirSql}, LOWER(f.ruleset_version) ${dirSql}, f.id ASC`;
  }
}

export async function queryPaginatedChangelogs(
  pool: pg.Pool,
  opts: ChangelogsQueryOptions
): Promise<PaginatedChangelogsResponse> {
  const { currentUser, roleDefinitions } = opts;

  const requestedLimit = Number.isFinite(opts.limit) ? Math.trunc(opts.limit!) : 25;
  const limit = Math.min(Math.max(1, requestedLimit), 250);
  const requestedPage = Number.isFinite(opts.page) ? Math.trunc(opts.page!) : 1;

  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);

  const params: unknown[] = [];
  const addParam = (val: unknown): string => {
    params.push(val);
    return `$${params.length}`;
  };

  let visibleCte = '';
  if (isRefereeOnly) {
    const pUid = addParam(currentUser.id);
    const pUname = addParam(currentUser.name);
    visibleCte = `
      ${UNIFIED_ITEMS_CTE},
      owned_codes AS (
        SELECT DISTINCT u.code
        FROM unified u
        WHERE u.created_by_id = ${pUid}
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
      ),
      scoped AS (
        SELECT
          c.id,
          COALESCE(rv.version, c.version_id) AS ruleset_version,
          c.release_date,
          c.title,
          c.author_name,
          c.summary,
          CASE
            WHEN LOWER(COALESCE(rv.version, c.version_id)) LIKE '%draft%' THEN COALESCE(
              (
                SELECT jsonb_agg(elem.val ORDER BY elem.ord)
                FROM jsonb_array_elements_text(c.changed_item_codes) WITH ORDINALITY AS elem(val, ord)
                WHERE elem.val IN (SELECT code FROM owned_codes)
              ),
              '[]'::jsonb
            )
            ELSE c.changed_item_codes
          END AS changed_item_codes,
          CASE
            WHEN LOWER(COALESCE(rv.version, c.version_id)) LIKE '%draft%' THEN COALESCE(
              (
                SELECT jsonb_agg(elem.val ORDER BY elem.ord)
                FROM jsonb_array_elements(c.highlights) WITH ORDINALITY AS elem(val, ord)
                WHERE (elem.val->>'code') IN (SELECT code FROM owned_codes)
              ),
              '[]'::jsonb
            )
            ELSE c.highlights
          END AS highlights
        FROM ruleset_changelogs c
        LEFT JOIN ruleset_versions rv ON rv.id = c.version_id
      ),
      visible AS (
        SELECT *
        FROM scoped s
        WHERE NOT (LOWER(s.ruleset_version) LIKE '%draft%')
           OR jsonb_array_length(s.changed_item_codes) > 0
           OR jsonb_array_length(s.highlights) > 0
      )
    `;
  } else {
    visibleCte = `
      WITH visible AS (
        SELECT
          c.id,
          COALESCE(rv.version, c.version_id) AS ruleset_version,
          c.release_date,
          c.title,
          c.author_name,
          c.summary,
          c.changed_item_codes,
          c.highlights
        FROM ruleset_changelogs c
        LEFT JOIN ruleset_versions rv ON rv.id = c.version_id
      )
    `;
  }

  const baseVisibilityParams = [...params];

  const filterClauses: string[] = [];
  const version =
    typeof opts.version === 'string' && opts.version.trim() && opts.version.trim() !== 'All'
      ? opts.version.trim().slice(0, 64)
      : null;
  if (version) {
    filterClauses.push(`v.ruleset_version = ${addParam(version)}`);
  }

  const qRaw = typeof opts.q === 'string' ? opts.q.trim().slice(0, 120) : '';
  if (qRaw) {
    const escaped = qRaw.replace(/[\\%_]/g, '\\$&');
    const pLike = addParam(`%${escaped}%`);
    filterClauses.push(`(
      v.ruleset_version ILIKE ${pLike} ESCAPE '\\'
      OR v.title ILIKE ${pLike} ESCAPE '\\'
      OR v.summary ILIKE ${pLike} ESCAPE '\\'
      OR v.author_name ILIKE ${pLike} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(v.changed_item_codes) AS code_elem
        WHERE code_elem ILIKE ${pLike} ESCAPE '\\'
      )
    )`);
  }

  const filterWhere =
    filterClauses.length > 0 ? `WHERE ${filterClauses.join(' AND ')}` : '';

  const sortKey =
    opts.sortKey && (VALID_CHANGELOG_SORT_KEYS as readonly string[]).includes(opts.sortKey)
      ? (opts.sortKey as ChangelogSortKey)
      : null;
  const sortDir: 'asc' | 'desc' = opts.sortDir === 'desc' ? 'desc' : 'asc';
  const orderBySql = resolveChangelogOrderBySql(sortKey, sortDir);

  const includeFacets = opts.includeFacets !== false;

  const filteredCtes = `
    ${visibleCte},
    filtered AS (
      SELECT v.*
      FROM visible v
      ${filterWhere}
    )
  `;

  const countSql = `
    ${filteredCtes}
    SELECT COUNT(*)::int AS total FROM filtered
  `;

  const versionsSql = `
    ${visibleCte}
    SELECT DISTINCT ruleset_version
    FROM visible
    WHERE ruleset_version <> ''
    ORDER BY ruleset_version ASC
  `;

  const initialPage = Math.max(1, requestedPage);
  const initialOffset = (initialPage - 1) * limit;
  const pageParams = [...params, limit, initialOffset];
  const pLimit = `$${pageParams.length - 1}`;
  const pOffset = `$${pageParams.length}`;

  const pageSql = `
    ${filteredCtes}
    SELECT
      f.id,
      f.ruleset_version,
      f.release_date,
      f.title,
      f.author_name,
      f.summary,
      f.changed_item_codes,
      f.highlights,
      COUNT(*) OVER()::int AS total_count
    FROM filtered f
    ORDER BY ${orderBySql}
    LIMIT ${pLimit} OFFSET ${pOffset}
  `;

  const [rowsResInitial, versionsRes] = await Promise.all([
    pool.query<SqlChangelogRow>(pageSql, pageParams),
    includeFacets
      ? pool.query<{ ruleset_version: string }>(versionsSql, baseVisibilityParams)
      : Promise.resolve(null),
  ]);

  let rows = rowsResInitial.rows;
  let total = rows.length > 0 ? Number(rows[0].total_count ?? 0) : 0;
  let totalPages = Math.max(1, Math.ceil(total / limit));
  let safePage = Math.min(initialPage, totalPages);

  if (rows.length === 0 && initialPage > 1) {
    const countRes = await pool.query<{ total: number }>(countSql, params);
    total = Number(countRes.rows[0]?.total ?? 0);
    totalPages = Math.max(1, Math.ceil(total / limit));
    safePage = Math.min(initialPage, totalPages);
    if (total > 0) {
      const clampedOffset = (safePage - 1) * limit;
      const clampedParams = [...params, limit, clampedOffset];
      const clampedRes = await pool.query<SqlChangelogRow>(pageSql, clampedParams);
      rows = clampedRes.rows;
    }
  }

  return {
    changelogs: rows.map(mapSqlChangelogRow),
    total,
    page: safePage,
    limit,
    totalPages,
    versions: versionsRes
      ? ['All', ...versionsRes.rows.map((r) => r.ruleset_version).filter(Boolean)]
      : [],
  };
}

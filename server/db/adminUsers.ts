import type pg from 'pg';
import {
  AdminUserSortKey,
  PaginatedAdminUsersResponse,
  Role,
  User,
  UserStatus,
} from '../../src/types.js';
import { formatDateOnly } from './entities.js';

const VALID_MEMBER_STATUSES: readonly UserStatus[] = [
  'Active',
  'Inactive',
  'Denied',
  'Pending',
];

const VALID_USER_SORT_KEYS: readonly AdminUserSortKey[] = [
  'name',
  'plin',
  'status',
  'roles',
  'perms',
];

export interface AdminUsersQueryOptions {
  page?: number;
  limit?: number;
  q?: string;
  role?: string;
  status?: string;
  sortKey?: string;
  sortDir?: string;
}

interface SqlAdminUserRow {
  id: string;
  name: string;
  email: string;
  plin: string | null;
  status: UserStatus;
  created_at: Date | string;
  last_active: Date | string | null;
  roles: Role[] | null;
}

function mapSqlUserRow(row: SqlAdminUserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    plin: row.plin ?? undefined,
    roles: Array.isArray(row.roles) && row.roles.length > 0 ? row.roles : ['Player'],
    status: row.status,
    createdAt: formatDateOnly(row.created_at),
    lastActive: row.last_active ? formatDateOnly(row.last_active) : undefined,
  };
}

function resolveUserOrderBySql(
  sortKey: AdminUserSortKey | null,
  sortDir: 'asc' | 'desc'
): string {
  const dirSql = sortDir === 'desc' ? 'DESC' : 'ASC';
  if (!sortKey) {
    return 'LOWER(f.name) ASC, f.created_at DESC, f.id ASC';
  }
  switch (sortKey) {
    case 'name':
      return `LOWER(f.name) ${dirSql}, LOWER(f.email) ${dirSql}, f.id ASC`;
    case 'plin':
      return `(f.plin IS NULL OR f.plin = '') ASC, CASE WHEN f.plin ~ '^[0-9]{1,15}$' THEN f.plin::bigint ELSE NULL END ${dirSql} NULLS LAST, LOWER(COALESCE(f.plin, '')) ${dirSql}, LOWER(f.name) ASC`;
    case 'status':
      return `CASE f.status WHEN 'Active' THEN 1 WHEN 'Inactive' THEN 2 WHEN 'Denied' THEN 3 ELSE 99 END ${dirSql}, LOWER(f.name) ASC`;
    case 'roles':
      return `LOWER(array_to_string(f.roles, ', ')) ${dirSql}, LOWER(f.name) ASC`;
    case 'perms':
      return `f.perm_count ${dirSql}, LOWER(f.name) ASC`;
  }
}

export async function queryPaginatedAdminUsers(
  pool: pg.Pool,
  opts: AdminUsersQueryOptions
): Promise<PaginatedAdminUsersResponse> {
  const requestedLimit = Number.isFinite(opts.limit) ? Math.trunc(opts.limit!) : 25;
  const limit = Math.min(Math.max(1, requestedLimit), 250);
  const requestedPage = Number.isFinite(opts.page) ? Math.trunc(opts.page!) : 1;

  const params: unknown[] = [];
  const addParam = (val: unknown): string => {
    params.push(val);
    return `$${params.length}`;
  };

  const filterClauses: string[] = [];

  const role =
    typeof opts.role === 'string' && opts.role.trim() && opts.role.trim() !== 'All'
      ? opts.role.trim().slice(0, 80)
      : null;
  if (role) {
    filterClauses.push(`${addParam(role)} = ANY(m.roles)`);
  }

  const status =
    opts.status && (VALID_MEMBER_STATUSES as readonly string[]).includes(opts.status)
      ? (opts.status as UserStatus)
      : null;
  if (status) {
    filterClauses.push(`m.status = ${addParam(status)}`);
  }

  const qRaw = typeof opts.q === 'string' ? opts.q.trim().slice(0, 120) : '';
  if (qRaw) {
    const escaped = qRaw.replace(/[\\%_]/g, '\\$&');
    const pLike = addParam(`%${escaped}%`);
    filterClauses.push(`(
      m.name ILIKE ${pLike} ESCAPE '\\'
      OR m.email ILIKE ${pLike} ESCAPE '\\'
      OR COALESCE(m.plin, '') ILIKE ${pLike} ESCAPE '\\'
    )`);
  }

  const filterWhere =
    filterClauses.length > 0 ? `WHERE ${filterClauses.join(' AND ')}` : '';

  const sortKey =
    opts.sortKey && (VALID_USER_SORT_KEYS as readonly string[]).includes(opts.sortKey)
      ? (opts.sortKey as AdminUserSortKey)
      : null;
  const sortDir: 'asc' | 'desc' = opts.sortDir === 'desc' ? 'desc' : 'asc';
  const orderBySql = resolveUserOrderBySql(sortKey, sortDir);

  const memberBaseWhere = status === 'Pending' ? '' : `WHERE u.status <> 'Pending'`;

  const membersBaseCte = `
    WITH member_users AS (
      SELECT
        u.id,
        u.name,
        u.email,
        u.plin,
        u.status,
        u.created_at,
        u.last_active,
        COALESCE(
          NULLIF(
            ARRAY(
              SELECT ur.role_name
              FROM user_roles ur
              WHERE ur.user_id = u.id
              ORDER BY ur.role_name ASC
            ),
            ARRAY[]::text[]
          ),
          ARRAY['Player']::text[]
        ) AS roles
      FROM users u
      ${memberBaseWhere}
    ),
    filtered AS (
      SELECT
        m.*,
        (
          SELECT COUNT(DISTINCT perm.val)::int
          FROM role_definitions rd
          CROSS JOIN LATERAL jsonb_array_elements_text(rd.permissions) AS perm(val)
          WHERE rd.name = ANY(m.roles)
        ) AS perm_count
      FROM member_users m
      ${filterWhere}
    )
  `;

  const countSql = `
    ${membersBaseCte}
    SELECT COUNT(*)::int AS total FROM filtered
  `;

  const pendingSql = `
    SELECT
      u.id,
      u.name,
      u.email,
      u.plin,
      u.status,
      u.created_at,
      u.last_active,
      COALESCE(
        NULLIF(
          ARRAY(
            SELECT ur.role_name
            FROM user_roles ur
            WHERE ur.user_id = u.id
            ORDER BY ur.role_name ASC
          ),
          ARRAY[]::text[]
        ),
        ARRAY['Player']::text[]
      ) AS roles
    FROM users u
    WHERE u.status = 'Pending'
    ORDER BY u.created_at DESC, LOWER(u.name) ASC
  `;

  const roleCountsSql = `
    WITH member_roles AS (
      SELECT
        u.id,
        COALESCE(
          NULLIF(
            ARRAY(
              SELECT ur.role_name
              FROM user_roles ur
              WHERE ur.user_id = u.id
            ),
            ARRAY[]::text[]
          ),
          ARRAY['Player']::text[]
        ) AS roles
      FROM users u
      WHERE u.status <> 'Pending'
    )
    SELECT role_name, COUNT(*)::int AS cnt
    FROM member_roles m
    CROSS JOIN LATERAL unnest(m.roles) AS role_name
    GROUP BY role_name
  `;

  const [countRes, pendingRes, roleCountsRes] = await Promise.all([
    pool.query<{ total: number }>(countSql, params),
    pool.query<SqlAdminUserRow>(pendingSql),
    pool.query<{ role_name: string; cnt: number }>(roleCountsSql),
  ]);

  const total = Number(countRes.rows[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, requestedPage), totalPages);
  const offset = (safePage - 1) * limit;

  const pageParams = [...params, limit, offset];
  const pLimit = `$${pageParams.length - 1}`;
  const pOffset = `$${pageParams.length}`;

  const pageSql = `
    ${membersBaseCte}
    SELECT
      f.id,
      f.name,
      f.email,
      f.plin,
      f.status,
      f.created_at,
      f.last_active,
      f.roles
    FROM filtered f
    ORDER BY ${orderBySql}
    LIMIT ${pLimit} OFFSET ${pOffset}
  `;

  const rowsRes = await pool.query<SqlAdminUserRow>(pageSql, pageParams);

  const roleCounts: Record<string, number> = {};
  for (const r of roleCountsRes.rows) {
    roleCounts[r.role_name] = Number(r.cnt ?? 0);
  }

  return {
    users: rowsRes.rows.map(mapSqlUserRow),
    total,
    page: safePage,
    limit,
    totalPages,
    pendingUsers: pendingRes.rows.map(mapSqlUserRow),
    roleCounts,
  };
}

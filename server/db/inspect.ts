import crypto from 'node:crypto';
import type { Pool } from 'pg';
import type {
  DbColumnSchema,
  DbConstraintSchema,
  DbIndexSchema,
  DbSchemaReport,
  DbTableSchema,
} from '../../src/types.js';

const MIN_SCHEMA_TOKEN_LENGTH = 24;

/**
 * Validates an `Authorization: Bearer <token>` header against the optional
 * `SCHEMA_INSPECTOR_TOKEN` env var using SHA-256 + `crypto.timingSafeEqual`.
 * Fails closed when unset or shorter than 24 characters.
 */
export function hasValidSchemaInspectorToken(
  authorizationHeader: string | undefined
): boolean {
  const configured = process.env['SCHEMA_INSPECTOR_TOKEN']?.trim();
  if (!configured || configured.length < MIN_SCHEMA_TOKEN_LENGTH) return false;
  if (!authorizationHeader) return false;

  const match = authorizationHeader.trim().match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = match[1].trim();
  if (!provided) return false;

  const expectedHash = crypto.createHash('sha256').update(configured, 'utf8').digest();
  const providedHash = crypto.createHash('sha256').update(provided, 'utf8').digest();
  return crypto.timingSafeEqual(expectedHash, providedHash);
}

interface RawSchemaRow {
  table_name: string;
  row_count: number | string | null;
  columns: DbColumnSchema[] | null;
  constraints: DbConstraintSchema[] | null;
  indexes: DbIndexSchema[] | null;
}

/**
 * Inspects the live PostgreSQL `public` schema strictly read-only.
 * Never returns row data, user records, secrets, or connection metadata.
 */
export async function inspectPublicSchema(pool: Pool): Promise<DbSchemaReport> {
  const result = await pool.query<RawSchemaRow>(`
    SELECT
      t.table_name,
      (
        xpath(
          '/row/cnt/text()',
          query_to_xml(
            format('SELECT count(*) AS cnt FROM public.%I', t.table_name),
            false,
            true,
            ''
          )
        )
      )[1]::text::int AS row_count,
      (
        SELECT json_agg(
          json_build_object(
            'name', c.column_name,
            'dataType', c.data_type,
            'udtName', c.udt_name,
            'nullable', (c.is_nullable = 'YES'),
            'defaultValue', c.column_default
          )
          ORDER BY c.ordinal_position
        )
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = t.table_name
      ) AS columns,
      (
        SELECT json_agg(
          json_build_object(
            'name', con.conname,
            'type', CASE con.contype
              WHEN 'p' THEN 'PRIMARY KEY'
              WHEN 'f' THEN 'FOREIGN KEY'
              WHEN 'u' THEN 'UNIQUE'
              WHEN 'c' THEN 'CHECK'
              WHEN 'x' THEN 'EXCLUSION'
              WHEN 'n' THEN 'NOT NULL'
              ELSE con.contype::text
            END,
            'definition', pg_get_constraintdef(con.oid)
          )
          ORDER BY con.contype, con.conname
        )
        FROM pg_constraint con
        WHERE con.conrelid = ('public.' || quote_ident(t.table_name))::regclass
      ) AS constraints,
      (
        SELECT json_agg(
          json_build_object(
            'name', i.indexname,
            'definition', i.indexdef
          )
          ORDER BY i.indexname
        )
        FROM pg_indexes i
        WHERE i.schemaname = 'public'
          AND i.tablename = t.table_name
      ) AS indexes
    FROM information_schema.tables t
    WHERE t.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
    ORDER BY t.table_name;
  `);

  const tables: DbTableSchema[] = result.rows.map((row) => ({
    name: row.table_name,
    rowCount: Number(row.row_count ?? 0),
    columns: Array.isArray(row.columns) ? row.columns : [],
    constraints: Array.isArray(row.constraints) ? row.constraints : [],
    indexes: Array.isArray(row.indexes) ? row.indexes : [],
  }));

  const totalRows = tables.reduce((sum, table) => sum + table.rowCount, 0);
  const environment =
    process.env['VERCEL_ENV']?.trim() ||
    process.env['NODE_ENV']?.trim() ||
    'local';

  return {
    inspectedAt: new Date().toISOString(),
    schema: 'public',
    environment,
    tableCount: tables.length,
    totalRows,
    tables,
  };
}

import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../../src/db/schema.js';

export type CodexDatabase = NodePgDatabase<typeof schema>;

const globalDb = globalThis as typeof globalThis & {
  __codexPgPool?: pg.Pool;
  __codexDrizzleDb?: CodexDatabase;
};

export function getDatabaseConnectionString(): string | undefined {
  const direct =
    process.env['DATABASE_URL']?.trim() ||
    process.env['VA_CODEX_DATABASE_URL']?.trim() ||
    process.env['POSTGRES_URL']?.trim() ||
    process.env['VA_CODEX_POSTGRES_URL']?.trim() ||
    process.env['DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['VA_CODEX_DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['POSTGRES_URL_NON_POOLING']?.trim();
  if (direct) return direct;

  for (const [key, value] of Object.entries(process.env)) {
    const trimmed = value?.trim();
    if (!trimmed) continue;
    if (
      (key.endsWith('_DATABASE_URL') || key.endsWith('_POSTGRES_URL')) &&
      (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://'))
    ) {
      return trimmed;
    }
  }

  return undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getDatabaseConnectionString());
}

export function getPool(): pg.Pool | null {
  const connectionString = getDatabaseConnectionString();
  if (!connectionString) return null;

  if (!globalDb.__codexPgPool) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    globalDb.__codexPgPool = new pg.Pool({
      connectionString,
      max: 5,
      ssl: isLocal ? false : true,
    });
  }
  return globalDb.__codexPgPool;
}

export function getDb(): CodexDatabase | null {
  const pool = getPool();
  if (!pool) return null;
  if (!globalDb.__codexDrizzleDb) {
    globalDb.__codexDrizzleDb = drizzle(pool, { schema });
  }
  return globalDb.__codexDrizzleDb;
}

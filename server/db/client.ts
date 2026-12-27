import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../../src/db/schema';

export type CodexDatabase = NodePgDatabase<typeof schema>;

const globalDb = globalThis as typeof globalThis & {
  __codexPgPool?: pg.Pool;
  __codexDrizzleDb?: CodexDatabase;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env['DATABASE_URL']?.trim());
}

export function getPool(): pg.Pool | null {
  const connectionString = process.env['DATABASE_URL']?.trim();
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

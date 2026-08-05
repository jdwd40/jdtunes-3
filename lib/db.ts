import { Pool, PoolClient } from 'pg';
import type { QueryResult, QueryResultRow } from 'pg';
import dotenv from 'dotenv';

// Next.js loads .env.local itself; scripts (tsx) need this. First-set wins, so .env.local takes priority here.
dotenv.config({ path: ['.env.local', '.env'], quiet: true });

// DATABASE_URL is required in .env.local / production env; dev default is local socket-less pg.
const connectionString = process.env.DATABASE_URL || 'postgres://localhost:5432/jdtunes_test';

export const pool = new Pool({
  connectionString,
  max: 10,
  idleTimeoutMillis: 30000,
});

export async function query<T extends QueryResultRow = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>> {
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  if (process.env.NODE_ENV === 'development') {
    console.log('executed query', { text: text.slice(0, 80), duration, rows: res.rowCount });
  }
  return res;
}

export async function getClient(): Promise<PoolClient> {
  const client = await pool.connect();
  return client;
}

// Helper for transaction
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// For RLS simulation in tests (set auth context)
export async function setAuthContext(client: PoolClient, userId: string | null) {
  if (userId) {
    await client.query(`SET LOCAL request.jwt.claims = '{\"sub\": \"${userId}\"}';`);
    await client.query(`SET LOCAL request.jwt.claim.sub = '${userId}';`);
  } else {
    await client.query(`RESET request.jwt.claims;`);
    await client.query(`RESET request.jwt.claim.sub;`);
  }
}

export async function closePool() {
  await pool.end();
}

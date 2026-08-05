#!/usr/bin/env node
// Idempotent migration runner for JDTunes 3 (local Postgres or Supabase Postgres).
// Usage: DATABASE_URL=... node scripts/db-setup.mjs   (or via `npm run db:setup`, .env.local auto-loaded)
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Load env: .env.local first, then .env (no dependency on dotenv config order)
for (const name of ['.env', '.env.local']) {
  const p = path.join(root, name);
  if (existsSync(p)) {
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set (checked env, .env, .env.local)');
  process.exit(1);
}

const client = new pg.Client({ connectionString });
await client.connect();

// Local shim so Supabase-style policies referencing auth.uid() also run on plain Postgres.
// On real Supabase the auth schema already exists and this is skipped.
const { rows } = await client.query("SELECT 1 FROM information_schema.schemata WHERE schema_name = 'auth'");
if (rows.length === 0) {
  console.log('Creating local auth.uid() shim (plain Postgres detected)');
  await client.query(`
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$ LANGUAGE sql STABLE;
  `);
}

const dir = path.join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
for (const file of files) {
  const sql = readFileSync(path.join(dir, file), 'utf8');
  console.log(`Applying ${file} ...`);
  await client.query(sql);
}
console.log(`Done. ${files.length} migration(s) applied.`);
await client.end();

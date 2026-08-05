// Run with: npm run seed:admin
// Creates (or promotes) the admin profile from ADMIN_EMAIL + ADMIN_PASSWORD env vars.
// No passwords are hardcoded; if ADMIN_PASSWORD is unset a random one is generated and printed once.
import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'], quiet: true });
import crypto from 'crypto';
import { createProfile, setPassword, ensurePasswordTable } from '../lib/auth';
import { query, closePool } from '../lib/db';

async function main() {
  await ensurePasswordTable();
  const adminEmail = (process.env.ADMIN_EMAIL || '').toLowerCase();
  if (!adminEmail) {
    throw new Error('ADMIN_EMAIL env var is required');
  }
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
  const generated = !process.env.ADMIN_PASSWORD;

  const exists = await query<{ id: string; role: string }>('SELECT id, role FROM profiles WHERE email=$1', [adminEmail]);
  let id: string;
  if (exists.rows.length > 0) {
    id = exists.rows[0].id;
    if (exists.rows[0].role !== 'admin') {
      await query("UPDATE profiles SET role='admin' WHERE id=$1", [id]);
      console.log('Promoted existing profile to admin:', adminEmail);
    } else {
      console.log('Admin already exists:', adminEmail);
    }
  } else {
    const profile = await createProfile(adminEmail, 'admin');
    id = profile.id;
    console.log('Created admin profile:', adminEmail);
  }
  await setPassword(id, password);
  if (generated) {
    console.log('Generated admin password (store it now, it will not be shown again):', password);
  } else {
    console.log('Admin password set from ADMIN_PASSWORD env var.');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });

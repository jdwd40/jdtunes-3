// Provision API tokens for the content management API (issue #5).
// Usage:
//   npx tsx scripts/api-token.ts create <admin-email> [label]   — prints the raw token ONCE
//   npx tsx scripts/api-token.ts list [email]
//   npx tsx scripts/api-token.ts revoke <token-id|label>
//
// Only the SHA-256 digest of a token is stored (api_tokens table). The raw token is an
// API secret: it is shown exactly once here and cannot be recovered — revoke and re-create
// if lost. Tokens act with the owning admin's permissions; revoking a token or disabling
// the profile cuts access immediately.
import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'], quiet: true });
import { createApiToken, listApiTokens, revokeApiToken } from '../lib/api-auth';
import { query, closePool } from '../lib/db';

async function main() {
  const [command, ...args] = process.argv.slice(2);

  if (command === 'create') {
    const email = (args[0] || '').toLowerCase();
    const label = args[1] || '';
    if (!email) throw new Error('Usage: create <admin-email> [label]');
    const res = await query<{ id: string; role: string }>('SELECT id, role FROM profiles WHERE email=$1', [email]);
    const profile = res.rows[0];
    if (!profile) throw new Error(`No profile found for ${email}`);
    if (profile.role !== 'admin') throw new Error(`${email} is not an admin — content API tokens require an admin profile.`);
    const { id, token } = await createApiToken(profile.id, label);
    console.log(`Created API token ${id} for ${email}${label ? ` (label: ${label})` : ''}.`);
    console.log('Store this token now — it will not be shown again and cannot be recovered:');
    console.log(token);
    return;
  }

  if (command === 'list') {
    const email = (args[0] || '').toLowerCase();
    let userId: string | undefined;
    if (email) {
      const res = await query<{ id: string }>('SELECT id FROM profiles WHERE email=$1', [email]);
      if (!res.rows[0]) throw new Error(`No profile found for ${email}`);
      userId = res.rows[0].id;
    }
    const tokens = await listApiTokens(userId);
    if (tokens.length === 0) {
      console.log('No API tokens found.');
      return;
    }
    for (const t of tokens) {
      console.log(
        `${t.id}  user=${t.user_id}  label=${JSON.stringify(t.label)}  created=${t.created_at}  last_used=${t.last_used_at ?? 'never'}  ${t.revoked_at ? `REVOKED=${t.revoked_at}` : 'active'}`,
      );
    }
    return;
  }

  if (command === 'revoke') {
    const idOrLabel = args[0];
    if (!idOrLabel) throw new Error('Usage: revoke <token-id|label>');
    const n = await revokeApiToken(idOrLabel);
    console.log(n > 0 ? `Revoked ${n} token(s).` : 'No active token matched.');
    return;
  }

  throw new Error('Usage: api-token.ts <create|list|revoke> ...');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closePool());

import { query } from '@/lib/db';
import { UsersManager, type AdminUserRow, type AdminInviteRow } from '@/components/admin/UsersManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Users & Invites' };

export default async function AdminUsersPage() {
  const [users, invites] = await Promise.all([
    query<AdminUserRow>('SELECT id, email, role, disabled_at::text, created_at::text FROM profiles ORDER BY created_at'),
    query<AdminInviteRow>('SELECT id, email, expires_at::text, used_at::text, created_at::text FROM invitations ORDER BY created_at DESC LIMIT 50'),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Users & invitations</h1>
      <UsersManager users={users.rows} invites={invites.rows} />
    </div>
  );
}

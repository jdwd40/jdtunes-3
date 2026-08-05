import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { AccountClient } from './AccountClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Account' };

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Your account</h1>
      <AccountClient email={user.email} role={user.role} />
    </div>
  );
}

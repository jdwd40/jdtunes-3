'use server';

import { headers } from 'next/headers';
import { login, logout, acceptInvitation } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';

export type AuthResult = { ok: true } | { ok: false; error: string };

export async function loginAction(email: string, password: string): Promise<AuthResult> {
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!rateLimit(`login:${ip}`, 10, 60_000)) {
    return { ok: false, error: 'Too many attempts. Wait a minute and try again.' };
  }
  if (!email || !password) return { ok: false, error: 'Email and password are required.' };
  const user = await login(email, password);
  if (!user) return { ok: false, error: 'Invalid credentials or account disabled.' };
  return { ok: true };
}

export async function logoutAction(): Promise<void> {
  await logout();
}

export async function acceptInviteAction(email: string, token: string, password: string): Promise<AuthResult> {
  if (!email || !token || !password) return { ok: false, error: 'All fields are required.' };
  if (password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  const profile = await acceptInvitation(email, token, password);
  if (!profile) return { ok: false, error: 'Invitation is invalid, expired, or already used.' };
  return { ok: true };
}

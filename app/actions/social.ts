'use server';

import { revalidatePath } from 'next/cache';
import { requireUser, deleteOwnAccount, logout } from '@/lib/auth';
import { query } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function toggleFavouriteAction(trackId: string): Promise<{ ok: boolean; favourited?: boolean; error?: string }> {
  try {
    const user = await requireUser();
    const existing = await query('SELECT 1 FROM favourites WHERE user_id=$1 AND track_id=$2', [user.id, trackId]);
    if (existing.rows.length > 0) {
      await query('DELETE FROM favourites WHERE user_id=$1 AND track_id=$2', [user.id, trackId]);
      await query('UPDATE tracks SET favourite_count = GREATEST(favourite_count - 1, 0) WHERE id=$1', [trackId]);
      revalidatePath(`/track/${trackId}`);
      return { ok: true, favourited: false };
    }
    await query('INSERT INTO favourites (user_id, track_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, trackId]);
    await query('UPDATE tracks SET favourite_count = favourite_count + 1 WHERE id=$1', [trackId]);
    await query("INSERT INTO engagement_events (event_type, track_id) VALUES ('favourite', $1)", [trackId]);
    revalidatePath(`/track/${trackId}`);
    return { ok: true, favourited: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.message === 'UNAUTHORIZED' ? 'Sign in to favourite tracks.' : 'Failed.' };
  }
}

export async function addCommentAction(trackId: string, body: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const limit = parseInt(process.env.COMMENT_RATE_LIMIT_PER_MIN || '3', 10);
    if (!rateLimit(`comment:${user.id}`, limit, 60_000)) {
      return { ok: false, error: 'You are commenting too fast. Wait a moment.' };
    }
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) return { ok: false, error: 'Comment must be 1–2000 characters.' };
    await query('INSERT INTO comments (track_id, user_id, body) VALUES ($1, $2, $3)', [trackId, user.id, trimmed]);
    revalidatePath(`/track/${trackId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Sign in to comment.' };
  }
}

export async function editCommentAction(commentId: string, body: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) return { ok: false, error: 'Comment must be 1–2000 characters.' };
    const res = await query<{ track_id: string }>(
      'UPDATE comments SET body=$1 WHERE id=$2 AND user_id=$3 RETURNING track_id',
      [trimmed, commentId, user.id],
    );
    if (!res.rows[0]) return { ok: false, error: 'Not your comment.' };
    revalidatePath(`/track/${res.rows[0].track_id}`);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Sign in required.' };
  }
}

export async function deleteCommentAction(commentId: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const res = await query<{ track_id: string }>(
      'UPDATE comments SET is_deleted=true WHERE id=$1 AND (user_id=$2 OR $3::boolean) RETURNING track_id',
      [commentId, user.id, user.role === 'admin'],
    );
    if (!res.rows[0]) return { ok: false, error: 'Not allowed.' };
    revalidatePath(`/track/${res.rows[0].track_id}`);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Sign in required.' };
  }
}

export async function reportCommentAction(commentId: string, reason: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (!rateLimit(`report:${user.id}`, 5, 60_000)) return { ok: false, error: 'Too many reports.' };
    const open = await query(
      'SELECT 1 FROM comment_reports WHERE comment_id=$1 AND resolved_at IS NULL',
      [commentId],
    );
    if (open.rows.length > 0) return { ok: true }; // already reported, treat as success
    await query('INSERT INTO comment_reports (comment_id, reporter_id, reason) VALUES ($1, $2, $3)', [
      commentId,
      user.id,
      reason?.slice(0, 500) || null,
    ]);
    const track = await query<{ track_id: string }>('SELECT track_id FROM comments WHERE id=$1', [commentId]);
    if (track.rows[0]) revalidatePath(`/track/${track.rows[0].track_id}`);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Sign in required.' };
  }
}

export async function deleteAccountAction(): Promise<ActionResult> {
  try {
    const user = await requireUser(['listener']); // the sole admin cannot self-delete
    await deleteOwnAccount(user.id);
    await logout();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.message === 'FORBIDDEN' ? 'Admin accounts cannot be deleted here.' : 'Sign in required.' };
  }
}

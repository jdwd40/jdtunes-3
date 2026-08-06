'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { addCommentAction, editCommentAction, deleteCommentAction, reportCommentAction } from '@/app/actions/social';

export interface CommentView {
  id: string;
  body: string;
  created_at: string;
  updated_at: string;
  user_id: string | null;
  user_email: string | null;
  has_open_report: boolean;
}

export function CommentsSection({
  trackId,
  comments,
  currentUserId,
  isAdmin,
  signedIn,
}: {
  trackId: string;
  comments: CommentView[];
  currentUserId: string | null;
  isAdmin: boolean;
  signedIn: boolean;
}) {
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, successMsg?: string) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error || 'Failed');
      else if (successMsg) toast.success(successMsg);
      router.refresh();
    });

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Comments ({comments.length})</h2>

      {signedIn ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!body.trim()) return;
            run(() => addCommentAction(trackId, body));
            setBody('');
          }}
        >
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Write a comment…"
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={pending || !body.trim()}
            className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            Post comment
          </button>
        </form>
      ) : (
        <p className="text-sm text-[var(--text-muted)]">
          <a href="/login" className="text-[var(--accent-light)] hover:underline">
            Sign in
          </a>{' '}
          to comment.
        </p>
      )}

      {comments.length === 0 ? (
        <p className="text-sm text-[var(--text-dim)]">No comments yet.</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((c) => {
            const own = currentUserId && c.user_id === currentUserId;
            return (
              <li key={c.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3">
                <div className="mb-1 flex items-center justify-between text-xs text-[var(--text-dim)]">
                  <span>
                    {c.user_email || 'deleted user'} · {new Date(c.created_at).toLocaleString()}
                    {c.updated_at !== c.created_at && ' (edited)'}
                    {c.has_open_report && isAdmin && <span className="ml-2 text-[var(--warning)]">reported</span>}
                  </span>
                  <span className="flex gap-2">
                    {(own || isAdmin) && (
                      <>
                        {own && (
                          <button
                            className="hover:text-[var(--accent-light)]"
                            onClick={() => {
                              setEditingId(c.id);
                              setEditBody(c.body);
                            }}
                          >
                            Edit
                          </button>
                        )}
                        <button
                          className="hover:text-[var(--danger)]"
                          onClick={() => {
                            if (confirm('Delete this comment?')) run(() => deleteCommentAction(c.id));
                          }}
                        >
                          Delete
                        </button>
                      </>
                    )}
                    {signedIn && !own && (
                      <button
                        className="hover:text-[var(--warning)]"
                        onClick={() => {
                          const reason = prompt('Reason for report (optional):');
                          if (reason !== null) run(() => reportCommentAction(c.id, reason), 'Comment reported.');
                        }}
                      >
                        Report
                      </button>
                    )}
                  </span>
                </div>
                {editingId === c.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      maxLength={2000}
                      rows={3}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                    />
                    <div className="flex gap-2">
                      <button
                        className="rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-contrast)]"
                        disabled={pending}
                        onClick={() => {
                          run(() => editCommentAction(c.id, editBody));
                          setEditingId(null);
                        }}
                      >
                        Save
                      </button>
                      <button className="rounded-md border border-[var(--border-light)] px-3 py-1 text-xs" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-sm">{c.body}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

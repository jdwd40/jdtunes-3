import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { ReportsManager, type AdminReportRow } from '@/components/admin/ReportsManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Comment reports' };

export default async function AdminCommentsPage() {
  const site = await getAdminSite();
  const res = await query<AdminReportRow>(
    `SELECT r.id, r.comment_id, r.reason, r.created_at::text,
       rp.email AS reporter_email,
       c.body AS comment_body,
       cp.email AS comment_author,
       c.track_id, t.title AS track_title
     FROM comment_reports r
     JOIN comments c ON c.id = r.comment_id
     JOIN tracks t ON t.id = c.track_id
     LEFT JOIN profiles rp ON rp.id = r.reporter_id
     LEFT JOIN profiles cp ON cp.id = c.user_id
     WHERE r.resolved_at IS NULL AND t.site_id = $1
     ORDER BY r.created_at DESC`,
    [site.id],
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Comment reports</h1>
      <ReportsManager reports={res.rows} />
    </div>
  );
}

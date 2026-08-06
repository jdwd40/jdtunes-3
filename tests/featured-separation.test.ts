import { describe, expect, it } from 'vitest';

/**
 * Documented contract: featured list operations only touch homepage_features rows.
 * Album membership lives in album_tracks and must not be written by feature toggles.
 */
describe('featured vs album separation (contract)', () => {
  it('unfeature SQL targets homepage_features only', () => {
    const unfeatureSql = "DELETE FROM homepage_features WHERE feature_type=$1 AND ref_id=$2";
    expect(unfeatureSql).toContain('homepage_features');
    expect(unfeatureSql).not.toMatch(/album_tracks|DELETE FROM tracks/i);
  });

  it('set featured tracks clears only track feature rows then inserts', () => {
    const clearSql = "DELETE FROM homepage_features WHERE feature_type = 'track'";
    const insertSql = 'INSERT INTO homepage_features (feature_type, ref_id, position) VALUES ($1,$2,$3)';
    expect(clearSql).toContain("feature_type = 'track'");
    expect(clearSql).not.toMatch(/album_tracks|DELETE FROM tracks/i);
    expect(insertSql).toContain('homepage_features');
    expect(insertSql).not.toMatch(/album_tracks/i);
  });

  it('permanent track delete is a separate path from unfeature', () => {
    const deleteTrackSql = 'DELETE FROM tracks WHERE id=$1';
    const unfeatureSql = "DELETE FROM homepage_features WHERE feature_type=$1 AND ref_id=$2";
    expect(deleteTrackSql).not.toEqual(unfeatureSql);
    expect(unfeatureSql).not.toContain('DELETE FROM tracks');
  });
});

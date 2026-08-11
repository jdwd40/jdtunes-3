import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

export const STORAGE_ROOT = process.env.STORAGE_ROOT || './data/storage';
const SIGN_SECRET =
  process.env.AUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'local-sign-secret';

export type Bucket = 'jdtunes-audio' | 'jdtunes-images';

/** Guard against path traversal: only allow a single bucket-prefixed relative path. */
export function safeObjectPath(objectPath: string): string | null {
  if (!objectPath || objectPath.includes('..') || path.isAbsolute(objectPath) || objectPath.includes('\0')) {
    return null;
  }
  const normalised = path.normalize(objectPath).replace(/\\/g, '/');
  if (normalised.startsWith('..') || normalised.includes('/../')) return null;
  if (!/^(jdtunes-audio|jdtunes-images)\/[A-Za-z0-9._/-]+$/.test(normalised)) return null;
  return normalised;
}

export function absolutePath(objectPath: string): string | null {
  const safe = safeObjectPath(objectPath);
  if (!safe) return null;
  return path.join(STORAGE_ROOT, safe);
}

export async function ensureStorageDirs() {
  await fs.mkdir(path.join(STORAGE_ROOT, 'jdtunes-audio'), { recursive: true });
  await fs.mkdir(path.join(STORAGE_ROOT, 'jdtunes-images'), { recursive: true });
}

/**
 * Save a buffer under `<bucket>/<siteSlug>/<filename>`; returns the object path to store in DB.
 * Existing top-level objects (`<bucket>/<filename>`, pre-multisite) are never touched — new
 * uploads are simply nested one level deeper per site.
 */
export async function saveFile(bucket: Bucket, siteSlug: string, filename: string, buffer: Buffer): Promise<string> {
  const cleanSite = siteSlug.replace(/[^A-Za-z0-9-]/g, '_');
  const cleanName = path.basename(filename).replace(/[^A-Za-z0-9._-]/g, '_');
  const objectPath = `${bucket}/${cleanSite}/${cleanName}`;
  await ensureStorageDirs();
  const fullPath = path.join(STORAGE_ROOT, objectPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return objectPath;
}

export async function deleteObject(objectPath: string) {
  const full = absolutePath(objectPath);
  if (!full) return;
  try {
    await fs.unlink(full);
  } catch {
    // idempotent delete
  }
}

export function getPublicImageUrl(objectPath: string | null): string | null {
  if (!objectPath) return null;
  return `/api/images?path=${encodeURIComponent(objectPath)}`;
}

export function getSignedAudioUrl(objectPath: string, expiresInSeconds = 3600): string {
  const expires = Date.now() + expiresInSeconds * 1000;
  const payload = `${objectPath}:${expires}`;
  const sig = crypto.createHmac('sha256', SIGN_SECRET).update(payload).digest('hex');
  const token = Buffer.from(`${payload}:${sig}`).toString('base64url');
  return `/api/storage/audio?token=${token}`;
}

export function validateAudioToken(token: string): { path: string } | null {
  try {
    const raw = Buffer.from(token, 'base64url').toString();
    const [p, expStr, sig] = raw.split(':');
    const expires = parseInt(expStr, 10);
    if (Number.isNaN(expires) || Date.now() > expires) return null;
    const payload = `${p}:${expStr}`;
    const expected = crypto.createHmac('sha256', SIGN_SECRET).update(payload).digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(sig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const safe = safeObjectPath(p);
    if (!safe) return null;
    return { path: safe };
  } catch {
    return null;
  }
}

export async function objectExists(objectPath: string): Promise<boolean> {
  const full = absolutePath(objectPath);
  if (!full) return false;
  try {
    await fs.access(full);
    return true;
  } catch {
    return false;
  }
}

export async function getObjectBuffer(objectPath: string): Promise<Buffer | null> {
  const full = absolutePath(objectPath);
  if (!full) return null;
  try {
    return await fs.readFile(full);
  } catch {
    return null;
  }
}

export async function getStorageUsageBytes(): Promise<number> {
  async function walk(dir: string): Promise<number> {
    let total = 0;
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) total += await walk(p);
        else {
          const stat = await fs.stat(p);
          total += stat.size;
        }
      }
    } catch {
      // missing dir counts as 0
    }
    return total;
  }
  return (await walk(STORAGE_ROOT)) || 0;
}

export const STORAGE_BUDGET_BYTES = 50 * 1024 ** 3; // 50GB self-host budget
export const STORAGE_WARN_BYTES = 40 * 1024 ** 3;
export const STORAGE_CRIT_BYTES = 47 * 1024 ** 3;

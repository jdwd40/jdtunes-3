import { cookies, headers } from 'next/headers';
import { query } from './db';
import { resolveSiteSlugFromHost } from './site-host';
import type { Site } from './types';

export { resolveSiteSlugFromHost } from './site-host';
export type { SiteDomainEntry } from './site-host';

export const ADMIN_SITE_COOKIE = 'freqdom_admin_site';
const ADMIN_DEFAULT_SLUG = 'freqdom';
const CACHE_TTL_MS = 60_000;

let sitesCache: { sites: Site[]; fetchedAt: number } | null = null;

async function loadAllSites(): Promise<Site[]> {
  if (sitesCache && Date.now() - sitesCache.fetchedAt < CACHE_TTL_MS) {
    return sitesCache.sites;
  }
  const res = await query<Site>('SELECT * FROM sites WHERE is_active ORDER BY name');
  sitesCache = { sites: res.rows, fetchedAt: Date.now() };
  return res.rows;
}

export async function getAllSites(): Promise<Site[]> {
  return loadAllSites();
}

export async function getSiteBySlug(slug: string): Promise<Site | null> {
  const sites = await loadAllSites();
  return sites.find((s) => s.slug === slug) || null;
}

/**
 * Resolve the site for the current request from the Host header. Unknown hosts fall back to
 * DEFAULT_SITE; if that site is also missing this throws rather than silently serving another
 * site's data.
 */
export async function getActiveSite(): Promise<Site> {
  const hdrs = await headers();
  const host = hdrs.get('host');
  const sites = await loadAllSites();
  const defaultSlug = process.env.DEFAULT_SITE || 'freqdom';
  const slug = resolveSiteSlugFromHost(
    host,
    sites.map((s) => ({ domain: s.domain, slug: s.slug })),
    defaultSlug,
  );
  const site = sites.find((s) => s.slug === slug) || sites.find((s) => s.slug === defaultSlug);
  if (!site) {
    throw new Error(`No active site configured for host "${host}" (default site "${defaultSlug}" not found).`);
  }
  return site;
}

/** Admin-selected site (server actions / admin pages), backed by an httpOnly cookie. */
export async function getAdminSite(): Promise<Site> {
  const cookieStore = await cookies();
  const slug = cookieStore.get(ADMIN_SITE_COOKIE)?.value;
  const sites = await loadAllSites();
  const fallback = sites.find((s) => s.slug === ADMIN_DEFAULT_SLUG) ?? sites[0];
  if (!fallback) {
    throw new Error('No active sites configured.');
  }
  if (!slug) return fallback;
  return sites.find((s) => s.slug === slug) ?? fallback;
}

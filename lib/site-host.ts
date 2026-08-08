// Pure host -> site-slug resolution — no next/headers, safe for vitest.

export interface SiteDomainEntry {
  domain: string;
  slug: string;
}

/** Lowercase, strip port and a leading "www.", then match against known site domains. */
export function resolveSiteSlugFromHost(
  host: string | null | undefined,
  sites: SiteDomainEntry[],
  defaultSlug: string,
): string {
  if (!host) return defaultSlug;
  const hostname = host.split(':')[0].trim().toLowerCase().replace(/^www\./, '');
  if (!hostname) return defaultSlug;
  const match = sites.find((s) => s.domain.toLowerCase() === hostname);
  return match ? match.slug : defaultSlug;
}

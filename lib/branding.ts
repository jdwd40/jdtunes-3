/**
 * Bundled local brand marks per site slug. Used when a site has no uploaded
 * logo (theme_config.logo_path); sites without a bundled mark keep the shared
 * fallback (`/brand/logo-32.png`). Assets are original hand-authored SVGs
 * served from `public/brand/<slug>/`.
 */
const LOCAL_BRAND_LOGOS: Record<string, string> = {
  delayvector: '/brand/delayvector/logo.svg',
};

export function localBrandLogo(siteSlug: string): string | null {
  return LOCAL_BRAND_LOGOS[siteSlug] ?? null;
}

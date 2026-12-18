/** The host of a url, or nothing when it does not parse. */
function hostOf(url?: string) {
  if (!url) return undefined;
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

/**
 * The site's name, shown on top of the panel's sidebar and of rime's mails: `siteName`, else the
 * host of `siteUrl`, else "rime".
 *
 * ```ts
 * siteNameOf({ siteUrl: 'https://example.com/fr' }) // 'example.com'
 * ```
 */
export const siteNameOf = (config: { siteName?: string; siteUrl?: string }) =>
  config.siteName || hostOf(config.siteUrl) || 'rime';

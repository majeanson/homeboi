/**
 * A path the SPA can never route, so its SPA fallback must 404. Bots probe the live site
 * for /phpinfo.php~, /config.env, /.git/config, /_environment…, and the fallback answered
 * them 200 + the shell. No client route in src/router.tsx has a dot or a leading `_` in a
 * static segment, and the params it takes (newId's alphanumerics, UUIDs, YYYY-MM-DD) never
 * carry one. A real file that matched (a .webmanifest, /.well-known/…) is not the html
 * fallback, so the caller leaves it be. `.html` is exempt so a real /index.html stays safe.
 * A bare word (/phpinfo, /wp-admin) is NOT caught: it looks like any unknown client route,
 * and the SPA's own not-found view answers it.
 */
export function isNeverARoute(path: string): boolean {
  const segments = path.split('/').filter(Boolean)
  const last = segments.at(-1) ?? ''
  const ext = /\.([^.]+)$/.exec(last)?.[1]?.toLowerCase()
  if (ext && ext !== 'html' && ext !== 'htm') return true
  return segments.some((s) => s.startsWith('.') || s.startsWith('_') || s.endsWith('~'))
}

/**
 * A path the SPA can never route, so its SPA fallback must 404. Bots probe the live site
 * for /phpinfo.php~, /config.env, /.git/config, /_environment…, and the fallback answered
 * them 200 + the shell. No client route in src/router.tsx has a dot or a leading `_` in a
 * static segment, and the params it takes (newId's alphanumerics, UUIDs, YYYY-MM-DD) never
 * carry one. A real file that matched (a .webmanifest, /.well-known/…) is not the html
 * fallback, so the caller leaves it be. `.html` is exempt so a real /index.html stays safe.
 * Lockfiles (/composer.lock, /Pipfile.lock, /package-lock.json) fall under the same rule.
 * A bare word in general is NOT caught: it looks like any unknown client route, and the
 * SPA's own not-found view answers it, unless it is on the denylist below.
 */
export function isNeverARoute(path: string): boolean {
  const segments = path.split('/').filter(Boolean)
  if (PROBE_FIRST_SEGMENTS.has(segments[0]?.toLowerCase() ?? '')) return true
  const last = segments.at(-1) ?? ''
  const ext = /\.([^.]+)$/.exec(last)?.[1]?.toLowerCase()
  if (ext && ext !== 'html' && ext !== 'htm') return true
  return segments.some((s) => s.startsWith('.') || s.startsWith('_') || s.endsWith('~'))
}

/**
 * 2026-12-08: bare-word probes still got the shell. Cloudflare's real-visitor page views
 * showed /sidekiq, /id_rsa, /server-status, /actuator, /actuator/heapdump, /actuator/mappings.
 * A DENYLIST of first segments, never an allowlist of routes: a route missed there would 404
 * real people. Each word was checked against src/router.tsx, /tv/ and /partage/; none is a
 * Babillard path. A new route must not start with one of these.
 *
 * 2026-12-09: still in the page views: /phpinfo, /console/, /debug/default/view,
 * /node_modules/, /lib/ (and /Pipfile.lock, /composer.lock, already 404 by extension).
 * The five words were checked against every first segment in src/router.tsx, public/
 * (icons, showcase, files) and the Worker's tv/, partage/, assets/ and api/: none matches.
 *
 * 2026-12-10: /info (4 views), /env and /config.yaml. /config.yaml (and .yml, .ini,
 * /.env.production) were already 404 by the extension and dot-segment rules; only the bare
 * /env and /info needed words. Checked: no route, guide anchor, share link or public/ file
 * starts with either, and no .yaml/.yml/.ini file ships in public/ or dist/.
 *
 * 2026-12-12: WordPress, Drupal and OpenCart scanners: /files/, /uploads/, /images/,
 * /sites/default/files/, /admin/controller/extension/extension/. Checked: no route in
 * src/router.tsx, no public/ or dist/ entry (icons, showcase, assets…), and no URL the app
 * builds starts with one; R2 media is /api/img/<key>.
 *
 * 2026-12-18: /dev.db, /site.db, /production.db, /backup.dmp, /data.dmp, /backup.tar.bz2 in the
 * page views. No word or extension was missing: the extension rule above already 404s them all
 * (assets.test.ts). They get the shell because this code never runs: at our compatibility_date
 * Cloudflare answers a request with `Sec-Fetch-Mode: navigate` from the assets' SPA fallback,
 * ahead of the Worker. Adding words here cannot fix that; wrangler.toml can, with the
 * compatibility flag `assets_navigation_has_no_effect`.
 */
const PROBE_FIRST_SEGMENTS = new Set([
  'actuator',
  'sidekiq',
  'server-status',
  'server-info',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'jolokia',
  'telescope',
  'horizon',
  'solr',
  'cgi-bin',
  'wp-admin',
  'wp-login',
  'wp-content',
  'wp-includes',
  'phpmyadmin',
  'pma',
  'adminer',
  'owa',
  'ecp',
  'autodiscover',
  'boaform',
  'hudson',
  'jenkins',
  'manager',
  'phpinfo',
  'console',
  'debug',
  'node_modules',
  'lib',
  'env',
  'info',
  'files',
  'uploads',
  'images',
  'sites',
  'admin',
])

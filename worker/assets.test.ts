import { describe, it, expect } from 'vitest'
import worker from './index'
import { isNeverARoute } from './neverARoute'

// A hashed chunk under /assets/ must never answer with the SPA shell.
//
// wrangler.toml sets not_found_handling = "single-page-application", so the ASSETS
// binding answers a MISSING file with index.html + 200. That is right for a client
// route (/board, /kitchen…) and catastrophic for /assets/index-<hash>.js: a stale
// shell (an old build's HTML, or a kiosk that skipped a deploy) asks for a chunk
// that no longer exists, gets 200 text/html, and both the browser and our
// cache-first service-worker asset handler store HTML under a .js URL. The entry
// module then parses as HTML, React never mounts, and the PWA boots to a blank grey
// page on every reload — permanently, because the SW serves that cache entry first.
//
// A missing chunk must fail as a missing chunk. Keep this green.

/** The ASSETS binding as Cloudflare implements it with SPA fallback. */
function assetsStub(files: Record<string, { body: string; type: string }>) {
  return {
    fetch: async (request: Request) => {
      const path = new URL(request.url).pathname
      const hit = files[path]
      if (hit) return new Response(hit.body, { status: 200, headers: { 'content-type': hit.type } })
      // not_found_handling = "single-page-application"
      return new Response(files['/index.html']!.body, {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })
    },
  }
}

const SHELL = '<!doctype html><html lang="fr"><head></head><body><div id="root"></div></body></html>'

const env = {
  ENVIRONMENT: 'development', // skip the https bounce
  ASSETS: assetsStub({
    '/index.html': { body: SHELL, type: 'text/html' },
    '/assets/index-LIVE.js': { body: 'export const live = 1', type: 'text/javascript' },
    '/manifest.webmanifest': { body: '{"name":"Babillard"}', type: 'application/manifest+json' },
    '/robots.txt': { body: 'User-agent: *', type: 'text/plain' },
    '/sitemap.xml': { body: '<urlset/>', type: 'application/xml' },
  }),
} as never

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as never

const get = (path: string) => worker.fetch(new Request(`http://localhost${path}`) as never, env, ctx)

describe('static asset serving', () => {
  it('serves a hashed chunk that exists', async () => {
    const res = await get('/assets/index-LIVE.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('javascript')
    expect(await res.text()).toContain('export const live')
  })

  it('404s a hashed chunk from a previous build instead of serving the SPA shell', async () => {
    const res = await get('/assets/index-STALEHASH.js')
    expect(res.status, 'a deleted chunk must 404, not fall back to index.html').toBe(404)
    expect(res.headers.get('content-type') ?? '').not.toContain('text/html')
    expect(await res.text()).not.toContain('<!doctype html')
  })

  it('404s a stale hashed stylesheet too', async () => {
    const res = await get('/assets/index-STALEHASH.css')
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('<!doctype html')
  })

  it('still falls back to the SPA shell for a client route', async () => {
    const res = await get('/board')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('id="root"')
  })
})

// Scanner probes (Cloudflare analytics showed them on the live site) must not get the shell.
describe('scanner probes', () => {
  const probes = [
    '/phpinfo.php~',
    '/phpinfo.php.old',
    '/config.env',
    '/README.md',
    '/.git/config',
    '/_environment',
    '/_profiler/phpinfo',
    '/webroot/index.php/_environment',
    // Lockfiles seen 2026-12-09 (/Pipfile.lock, /composer.lock) and their npm cousins: the extension rule.
    '/Pipfile.lock',
    '/composer.lock',
    '/package-lock.json',
    '/yarn.lock',
    '/pnpm-lock.yaml',
  ]
  for (const p of probes) {
    it(`404s ${p} instead of serving the SPA shell`, async () => {
      const res = await get(p)
      expect(res.status).toBe(404)
      expect(res.headers.get('content-type')).toContain('text/plain')
      expect(await res.text()).not.toContain('<!doctype html')
    })
  }

  // Seen 2026-12-12: /info (4 views), /env, /config.yaml. The config-file names are the
  // extension rule's; /env and /info are bare words on the denylist.
  for (const p of [
    '/env',
    '/env/',
    '/ENV',
    '/info',
    '/info/',
    '/config.yaml',
    '/config.yml',
    '/app/config.yaml',
    '/.env.production',
    '/settings.ini',
  ]) {
    it(`404s ${p} (GET and HEAD)`, async () => {
      const res = await get(p)
      expect(res.status).toBe(404)
      expect(res.headers.get('content-type')).toContain('text/plain')
      expect(await res.text()).not.toContain('<!doctype html')
      const head = await worker.fetch(new Request(`http://localhost${p}`, { method: 'HEAD' }) as never, env, ctx)
      expect(head.status).toBe(404)
    })
  }

  // Seen 2026-12-18: database dumps and backup archives (/dev.db, /data.dmp, /backup.tar.bz2…).
  // The extension rule already covered every one: these are here so it never stops.
  for (const p of [
    '/dev.db',
    '/site.db',
    '/production.db',
    '/database.sqlite',
    '/db.sqlite3',
    '/backup.sql',
    '/dump.sql',
    '/backup.dmp',
    '/data.dmp',
    '/backup.tar.bz2',
    '/backup.tar.gz',
    '/backup.tgz',
    '/site.zip',
    '/backup.rar',
    '/backup.7z',
    '/www.bak',
    '/BACKUP.SQL',
    '/old/backup.sql',
  ]) {
    it(`404s ${p} (GET and HEAD)`, async () => {
      const res = await get(p)
      expect(res.status).toBe(404)
      expect(res.headers.get('content-type')).toContain('text/plain')
      expect(await res.text()).not.toContain('<!doctype html')
      const head = await worker.fetch(new Request(`http://localhost${p}`, { method: 'HEAD' }) as never, env, ctx)
      expect(head.status).toBe(404)
    })
  }

  it('404s a HEAD probe too', async () => {
    const res = await worker.fetch(new Request('http://localhost/.env', { method: 'HEAD' }) as never, env, ctx)
    expect(res.status).toBe(404)
  })

  // Bare-word probes seen 2026-12-08 (/sidekiq, /id_rsa, /actuator/heapdump…): the first
  // segment is on the denylist in neverARoute.ts.
  const words = [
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
    // Seen 2026-12-09: /phpinfo, /console/, /debug/default/view, /node_modules/, /lib/.
    'phpinfo',
    'console',
    'debug',
    'node_modules',
    'lib',
    // Seen 2026-12-12: /files/, /uploads/, /images/, /sites/default/files/,
    // /admin/controller/extension/extension/ (WordPress, Drupal, OpenCart scanners).
    'files',
    'uploads',
    'images',
    'sites',
    'admin',
  ]
  for (const w of words) {
    for (const p of [`/${w}`, `/${w}/`, `/${w.toUpperCase()}`, `/${w}/heapdump`]) {
      it(`404s the bare-word probe ${p}`, async () => {
        const res = await get(p)
        expect(res.status).toBe(404)
        expect(res.headers.get('content-type')).toContain('text/plain')
        expect(await res.text()).not.toContain('<!doctype html')
      })
    }
    it(`404s a HEAD /${w}`, async () => {
      const res = await worker.fetch(new Request(`http://localhost/${w}`, { method: 'HEAD' }) as never, env, ctx)
      expect(res.status).toBe(404)
    })
  }
  for (const p of ['/actuator/mappings', '/Actuator/HeapDump', '/SIDEKIQ', '/cgi-bin/luci', '/console/', '/debug/default/view', '/node_modules/', '/lib/', '/files/', '/uploads/', '/images/', '/sites/default/files/', '/admin/controller/extension/extension/']) {
    it(`404s ${p}`, async () => {
      expect((await get(p)).status).toBe(404)
    })
  }

  for (const p of [
    '/',
    '/board',
    '/kitchen',
    '/liste',
    '/notes',
    '/maison',
    '/settings',
    '/cercle/x',
    '/routine/x',
    '/login',
    '/index.html',
    // A denylisted word deeper in the path is not a probe on its own.
    '/kitchen/recipe/manager',
    '/board/lib',
    '/notes/images',
  ]) {
    it(`still serves the shell for ${p}`, async () => {
      const res = await get(p)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain('text/html')
      expect(await res.text()).toContain('id="root"')
    })
  }

  it('serves a real non-html file that matched', async () => {
    const res = await get('/manifest.webmanifest')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('manifest')
  })
})

// Share links show a household's own data to whoever holds the link: search engines must
// skip them. The OG-injected page is pinned in shareOg.d1.test.ts (it needs D1 and
// HTMLRewriter); here, the fallthrough for an unknown or dead share.
describe('search engines', () => {
  it('a /partage/<id> the worker cannot resolve still carries noindex', async () => {
    const res = await get('/partage/gone123')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('id="root"')
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
  })

  it('the door stays indexable', async () => {
    const res = await get('/')
    expect(res.headers.get('X-Robots-Tag')).toBeNull()
  })

  it('an /api/* answer is noindex', async () => {
    const res = await get('/api/no-such-route')
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
  })

  // The probe branch only replaces the html FALLBACK, so a real file wins.
  for (const [p, type] of [
    ['/robots.txt', 'text/plain'],
    ['/sitemap.xml', 'application/xml'],
  ] as const) {
    it(`serves ${p} as the real file, not a probe 404`, async () => {
      const res = await get(p)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain(type)
    })
  }
})

describe('isNeverARoute', () => {
  it('flags paths no client route can have', () => {
    for (const p of [
      'phpinfo.php~',
      'phpinfo.php.old',
      'config.env',
      'README.md',
      'backup.sql',
      'docker-compose.yml',
      '.env',
      '.git/config',
      '_environment',
      '_profiler/phpinfo',
      'webroot/index.php/_environment',
      'foo~/bar',
      'actuator',
      'actuator/heapdump',
      'Server-Status',
      'id_rsa',
      'Pipfile.lock',
      'pnpm-lock.yaml',
      'phpinfo',
      'debug/default/view',
      'lib/',
    ]) {
      expect(isNeverARoute(p), p).toBe(true)
    }
  })

  it('leaves client routes and unknown bare words alone', () => {
    for (const p of [
      '',
      'board',
      'board/',
      'kitchen/day/2026-12-05',
      'kitchen/recipe/AbCd23xyZq9k/edit',
      'liste/item/0f8c2b1e-4a5d-4c3b-9e2f-1a2b3c4d5e6f',
      'cercle/x',
      'dev/kit',
      'library',
      'board/sidekiq',
      'board/console',
      'index.html',
      'page.htm',
    ]) {
      expect(isNeverARoute(p), p).toBe(false)
    }
  })
})

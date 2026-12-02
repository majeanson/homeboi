import type { Env } from '../_lib/env'
import { badRequest, notFound, serviceUnavailable } from '../_lib/json'
import { mediaHeaders, safeMediaType } from '../_lib/r2'

// Same-origin proxy for Flipp flyer clipping images. The clippings live on
// f.wishabi.net (cross-origin), which the service worker never caches — so a flyer
// reopened on poor signal (or after a manual "download for offline") would lose
// half its pictures. Routing them through /api/flyer-img makes them same-origin,
// so the SW caches them cache-first (vite.config sw) and they survive offline.
//
// Unauthenticated BY DESIGN, like img/[key]: a plain <img> (incl. on a token-only
// kiosk, which can't send the device-token header) must load it. It is NOT an open
// proxy — the only thing it can reach is an allowlisted public Flipp image host,
// and it only returns image content. Bytes are immutable, so we cache hard at the
// edge (caches.default) + browser, sparing repeat fetches.
const ALLOW = new Set(['f.wishabi.net', 'images.wishabi.net'])
// A 404/410 from Flipp is cached too (edge 24 h, browser 1 h); 5xx / network errors never.
const GONE_EDGE_TTL = 86400
const GONE_BROWSER_TTL = 3600

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const url = new URL(ctx.request.url)
  const src = url.searchParams.get('u')
  if (!src) return badRequest('Image requise.')

  let target: URL
  try {
    target = new URL(src)
  } catch {
    return badRequest('URL invalide.')
  }
  // Flipp serves clippings over http://; upgrade so an https app keeps them.
  if (target.protocol === 'http:') target.protocol = 'https:'
  if (target.protocol !== 'https:' || !ALLOW.has(target.hostname)) return notFound()

  // Edge cache keyed by the normalized target, so a second household device (or a
  // re-download) skips the upstream fetch entirely.
  const cache = (caches as unknown as { default: Cache }).default
  const cacheKey = new Request(target.toString())
  const hit = await cache.match(cacheKey)
  if (hit) return hit

  // Flipp's CDN hiccups intermittently under the burst of a whole flyer opening at
  // once (dozens of clippings fetched together) — a transient throw or 5xx leaves
  // that clipping blank. Retry ONCE so the proxy self-heals; a success gets edge-
  // cached above, fixing it for every household device. Only a network throw or a 5xx
  // is retried — any 4xx (404 gone, 429 rate-limited) is terminal, so we don't hammer
  // the upstream under load and make things worse.
  let res: Response | undefined
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(target.toString(), { headers: { accept: 'image/*' } })
    } catch {
      res = undefined
    }
    if (res && res.status < 500) break
  }
  if (!res) return serviceUnavailable('Image indisponible.')
  if (res.status === 404 || res.status === 410) {
    // The image is gone at Flipp: remember that at the edge for a day (browser: an
    // hour), so a repeat download stops here instead of asking Flipp again.
    const gone = notFound()
    gone.headers.set('cache-control', `public, max-age=${GONE_BROWSER_TTL}`)
    const stored = gone.clone()
    stored.headers.set('cache-control', `public, max-age=${GONE_EDGE_TTL}`)
    ctx.waitUntil(cache.put(cacheKey, stored))
    return gone
  }
  if (!res.ok) return notFound()
  // Same origin as the app, so the same allowlist + headers as /api/img: a clipping
  // that arrives as SVG is not an image we will vouch for (review 2026-11-17, P0 #1).
  const ct = safeMediaType(res.headers.get('content-type') ?? 'image/jpeg')
  if (!ct?.startsWith('image/')) return notFound()

  const headers = mediaHeaders(ct)
  headers.set('cache-control', 'public, max-age=31536000, immutable')
  const out = new Response(res.body, { headers })
  ctx.waitUntil(cache.put(cacheKey, out.clone()))
  return out
}

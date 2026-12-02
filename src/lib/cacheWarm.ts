// Warm a set of same-origin URLs into the service worker's cache-first store by simply
// fetch()-ing each one. On iOS/iPadOS PWA (WebKit) there is NO Background Fetch API —
// so a plain in-session fetch() is how we populate the cache. The SW's cache-first rule
// for /api/flyer-img + /api/img/* puts every successful response in the cache (see
// vite.config.ts), so a later re-open or an offline visit reads from disk instantly.
//
// Best-effort by design: every failure is swallowed (a warm-up is never load-bearing).
// A small concurrency pool keeps it off the critical path without flooding the proxy —
// the browser already caps itself at ~6 connections per origin. `onTick` reports
// progress (count done) for callers that show a download bar; silent callers omit it.
// URLs that answered 404/410 this session (an image gone at its source). Remembered in
// memory so the next warm skips them instead of asking again; they still tick the bar
// as done, since a dead image is not a failed download.
const gone = new Set<string>()

/** Test seam: forget the session's not-found memory. */
export function resetGoneImages(): void {
  gone.clear()
}

export async function warmImageCache(
  urls: string[],
  concurrency = 6,
  onTick?: (done: number) => void,
): Promise<void> {
  const queue = urls.filter(Boolean)
  if (!queue.length) return
  let next = 0
  let done = 0
  const pull = async () => {
    while (next < queue.length) {
      const u = queue[next++]
      if (u === undefined) break
      if (!gone.has(u)) {
        // oxlint-disable-next-line babillard/no-bare-fetch, babillard/no-anonymous-catch -- warms the service worker cache with image URLs (api() would parse the bytes as JSON), best-effort
        const res = await fetch(u).catch(() => undefined)
        if (res && (res.status === 404 || res.status === 410)) gone.add(u)
      }
      done++
      onTick?.(done)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, pull))
}

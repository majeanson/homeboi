import { useCallback, useEffect, useState } from 'react'
import type { Deal } from './deals'

// URLs that died on this page, so the next mount (the till opening again, the Liste
// coming back) skips them. Before 2026-12-22 each mount re-asked every dead URL and held a
// blank space for Img's ~9 s of retries before falling back. Memory only, for the page's
// life: a link that died stays dead, and a reload re-asks anyway. 200 is far more photos
// than one list holds; past it the oldest is let go (a Set iterates in insertion order).
const DEAD_CAP = 200
const DEAD_URLS = new Set<string>()

function markDead(url: string) {
  // A failure without a signal says nothing about the link.
  if (!navigator.onLine) return
  DEAD_URLS.delete(url)
  DEAD_URLS.add(url)
  const oldest = DEAD_URLS.values().next().value
  if (DEAD_URLS.size > DEAD_CAP && oldest !== undefined) DEAD_URLS.delete(oldest)
}

// A URL that "died" behind a flaky signal may be fine: forget them all once back online.
// Registered at import, so it runs before any hook's own `online` listener re-renders.
if (typeof window !== 'undefined') window.addEventListener('online', () => DEAD_URLS.clear())

// Which picture a flyer deal shows: its photo, else the flyer cutout, else none.
//
// WHY (2026-12-15): Flipp's search began returning some photos as signed links that die
// after about 8 days, while a staged deal keeps its URLs in `deal_json` for as long as its
// line lives. Img retries, then reports the URL dead; before this nobody listened, and the
// till held up a broken picture.
//
// Spread the result's `src` + `onError` on an Img or a ZoomableImg, and render no photo at
// all (wrapper included) when `src` is null. The class goes in the « not loaded yet » rule
// of styles/sheets/cashier.css, so the browser's broken-image icon never shows.
export function useDealPhoto(deal: { image: Deal['image']; cutout?: Deal['cutout'] } | null | undefined): {
  src: string | null
  onError: () => void
} {
  const image = deal?.image || null
  const cutout = deal?.cutout || null
  const urls = [image, cutout === image ? null : cutout].filter((u) => u != null)
  // Keyed by the URLs, not the deal object: every board poll re-parses `deal_json`, and a
  // fresh object for the same deal must not bring its dead photo back.
  const key = urls.join('\n')
  const [dead, setDead] = useState({ key, count: 0 })
  const count = dead.key === key ? dead.count : 0
  // The first URL not yet tried here and not already known dead on this page.
  const at = urls.findIndex((u, i) => i >= count && !DEAD_URLS.has(u))
  const src = urls[at] ?? null
  const onError = useCallback(() => {
    if (src) markDead(src)
    setDead({ key, count: at + 1 })
  }, [key, at, src])

  // No photo left means no Img left to re-ask when the signal returns, and the till is
  // where the signal drops: start over once the device is back online.
  // (Spent also when every URL was known dead before this mount.)
  const spent = urls.length > 0 && src == null
  useEffect(() => {
    if (!spent) return
    const again = () => setDead({ key, count: 0 })
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [spent, key])

  return { src, onError }
}

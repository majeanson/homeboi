import { useCallback, useEffect, useState } from 'react'
import type { Deal } from './deals'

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
  const src = urls[count] ?? null
  const onError = useCallback(() => setDead({ key, count: count + 1 }), [key, count])

  // No photo left means no Img left to re-ask when the signal returns, and the till is
  // where the signal drops: start over once the device is back online.
  const spent = count > 0 && src == null
  useEffect(() => {
    if (!spent) return
    const again = () => setDead({ key, count: 0 })
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [spent, key])

  return { src, onError }
}

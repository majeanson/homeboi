// Cold-reboot offline (NFR-OFFLINE-1): persist the TanStack Query cache to
// IndexedDB so a kiosk that reboots with NO network still shows the last-known
// board, agenda, lists and recipes — not just the empty shell. The service worker
// caches the app shell + images; this caches the DATA behind them.
//
// Dependency-free on purpose: TanStack ships dehydrate/hydrate, and a one-key IDB
// store is a few lines. We snapshot on cache changes (debounced) and restore once
// at boot, before first paint. Cleared on auth-loss so a revoked device keeps no
// household snapshot on disk.
import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query'
import { HEALTH_KEY } from './queryKeys'

const DB = 'babillard'
const STORE = 'cache'
const KEY = 'rq'
const MAX_AGE = 24 * 60 * 60 * 1000 // don't restore data older than a day

interface Snapshot {
  at: number
  state: unknown
}

function idb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    // Settle exactly once. On iOS/WebKit a fresh-launch open can hang with NO
    // callback ever firing, or fire `onblocked` and stall — either way we must
    // resolve so a caller (and, before paint, the whole app) is never wedged.
    let settled = false
    const done = (db: IDBDatabase | null) => {
      if (settled) return
      settled = true
      resolve(db)
    }
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => done(req.result)
      req.onerror = () => done(null)
      req.onblocked = () => done(null)
      setTimeout(() => done(null), 3000)
    } catch {
      done(null)
    }
  })
}

function idbGet(): Promise<Snapshot | null> {
  return idb().then(
    (db) =>
      new Promise<Snapshot | null>((resolve) => {
        if (!db) return resolve(null)
        try {
          const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
          req.onsuccess = () => resolve((req.result as Snapshot) ?? null)
          req.onerror = () => resolve(null)
        } catch {
          resolve(null)
        }
      }),
  )
}

function idbSet(value: Snapshot): Promise<void> {
  return idb().then(
    (db) =>
      new Promise<void>((resolve) => {
        if (!db) return resolve()
        try {
          const tx = db.transaction(STORE, 'readwrite')
          tx.objectStore(STORE).put(value, KEY)
          tx.oncomplete = () => resolve()
          tx.onerror = () => resolve()
        } catch {
          resolve()
        }
      }),
  )
}

function idbDel(): Promise<void> {
  return idb().then(
    (db) =>
      new Promise<void>((resolve) => {
        if (!db) return resolve()
        try {
          const tx = db.transaction(STORE, 'readwrite')
          tx.objectStore(STORE).delete(KEY)
          tx.oncomplete = () => resolve()
          tx.onerror = () => resolve()
        } catch {
          resolve()
        }
      }),
  )
}

// Restore a previous snapshot into the client. Call BEFORE first render so cached
// data paints immediately on a cold offline boot. No-op if absent / too old /
// shape-drifted across a deploy (the live queries refill once back online).
export async function restorePersistedCache(qc: QueryClient): Promise<void> {
  const snap = await idbGet()
  if (!snap || typeof snap.at !== 'number' || Date.now() - snap.at > MAX_AGE) return
  try {
    hydrate(qc, snap.state as never)
    // The snapshot runs up to 1.5 s behind the cache, so a reload right after turning AI
    // off restores « AI on ». useAi calls that fresh for five minutes: nothing asked the
    // server and the AI buttons came back (2026-12-27). So health, alone, is restored as
    // stale: its first reader asks once per boot while the restored value paints, and
    // offline it stays. Not every query: that would add reads to each kiosk boot.
    // « none » starts no request here, so this never holds up the first paint.
    await qc.invalidateQueries({ queryKey: HEALTH_KEY, refetchType: 'none' })
  } catch {
    /* ignore — stale shape, queries will refill */
  }
}

// Set by the wipe, lifted by the next answer from a live (household) query. The wipe
// empties IndexedDB, not the query cache, so without this the save already pending, or
// the next cache event (the 401 polls themselves fire one), wrote the whole household
// straight back onto a revoked device. A public feed answering, or an optimistic write,
// proves no session, so neither lifts it.
let wiped = false

// Snapshot the cache on changes, debounced. Dehydrates every query that HOLDS
// DATA — not `status === 'success'`: when the network drops while the app is
// open, the active tab's next poll fails and flips its status to 'error' even
// though the last good data is still right there in the cache. The old predicate
// then saved a snapshot WITHOUT that tab, so going offline actively erased the
// one thing offline needed (Marc, 2026-09-03, airplane-mode test). dehydrate
// only ever serializes the data frame (never the error), so a query that has
// data is safe to keep regardless of how its last fetch ended.
export function startPersistingCache(qc: QueryClient): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const save = () => {
    timer = null
    try {
      const state = dehydrate(qc, { shouldDehydrateQuery: (q) => q.state.data !== undefined })
      // An optimistic row is saved like any other (review #39): it carries its real id
      // (lib/rowId), so a create that never landed is a line the next fetch drops, and a
      // swipe on it meanwhile is a 404 the deferred removal reads as « already gone ».
      void (async () => {
        if (wiped) return
        await idbSet({ at: Date.now(), state })
      })()
    } catch {
      /* noop */
    }
  }
  qc.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'success' && !event.action.manual && event.query.meta?.live) {
      wiped = false
    }
    if (timer) return
    timer = setTimeout(save, 1500)
  })
}

// Wipe persisted data — call when this device loses auth, so a revoked kiosk or a
// logged-out phone keeps no household snapshot on disk.
export function clearPersistedCache(): void {
  wiped = true
  void idbDel()
}

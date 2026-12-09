import { StrictMode, useEffect, useRef, useState } from 'react'
// createRoot, not hydrateRoot — there's no prerender to match in the prototype,
// and even with one we'd render fresh over it (portal convention).
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { AppRoutes } from './router'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installErrorTrail } from './lib/errorTrail'
import { AuthProvider, useAuth } from './lib/auth'
import { queryClient } from './lib/query'
import { LangContext, type Lang } from './i18n'
import { AudienceContext, type Audience } from './lib/audience'
import { SurfaceContext, type Surface } from './lib/surface'
import { ProfileContext, useProfile } from './lib/profile'
import { CalmContext } from './lib/calm'
import { HelpContext } from './lib/help'
import { ToastProvider } from './lib/toast'
import { ConfirmProvider } from './lib/confirm'
import { AiErrorProvider } from './lib/aiErrorToast'
import { TourProvider } from './lib/tour'
import { TourOverlay } from './components/tour/TourOverlay'
import { registerSw } from './lib/registerSw'
import { trackVisualViewport } from './lib/viewportVars'
import { startDaypartDrift } from './lib/daypartDrift'
import { restorePersistedCache, startPersistingCache, clearPersistedCache } from './lib/persist'
import { startOutbox, clearOutbox } from './lib/outbox'
import { onAuthLost } from './lib/authEvents'
import { useHouseholdTzSync } from './lib/householdTz'
import { setGuestToken, clearGuestToken, clearGuestKind, isGuestPreview, setGuestPreview as persistGuestPreview, setDeviceToken, setDisplay, isPaired, syncMediaCookie } from './lib/device'
import { connectRealtime, REALTIME_ENABLED } from './lib/realtime'
import './styles.css'

/* oxlint-disable babillard/lens-flag -- boot stamps data-lens on <html> before React renders, from the raw value */

// Realtime push (#20): the switch is `REALTIME_ENABLED` in lib/realtime. Who opens the
// socket depends on which credential exists — a PAIRED tablet carries a device token
// from boot, so it connects here; an OPERATOR session is only known once /auth/me
// answers, so AuthProvider connects then. Before this split the boot connected
// unconditionally, and a stranger reading the marketing page got a 401 handshake every
// 2→30 s forever, with the error in their console (the demo walk, 2026-09-16).

// `?guest=<token>` boots a babysitter / guest session: stash the read-only token
// in localStorage so lib/api sends it (on the X-Device-Token header) from the very
// first call, then strip it from the URL so it isn't shared/bookmarked verbatim.
// Mirrors the `?kid=1` latch — a deliberate link the operator hands out. Runs at
// module load, before first paint and before any api() call.
try {
  const q = new URLSearchParams(window.location.search)
  const guest = q.get('guest')
  if (guest) {
    setGuestToken(guest)
    // A new link may be a different share-mode than the last one cached — drop the
    // stale kind so useGuestKind re-asks whoami for THIS token.
    clearGuestKind()
    // E-38 (bmad/10, rides D-18) — a guest link may carry its own locale (`&lang=`,
    // minted by operator/guest.tsx). Read it straight into the SAME key Root() reads
    // below, synchronously, before first paint — no flash, no server round-trip.
    const guestLang = q.get('lang')
    if (guestLang === 'fr' || guestLang === 'en') {
      try {
        localStorage.setItem('babillard-lang', guestLang)
      } catch {
        /* noop */
      }
    }
    q.delete('guest')
    q.delete('lang')
    const rest = q.toString()
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash)
  }
} catch {
  /* noop — guest boot is best-effort */
}

// `?display=<token>&hh=<householdId>` boots a PERMANENT read-only TV display (minted by
// the operator from Réglages ▸ Partage ▸ « Au salon » — see pair/devices mintDisplay).
// Unlike a guest link, this is a revocable DEVICE token: stash it on the DEVICE path so
// lib/api sends it as X-Device-Token (it resolves to a read-only 'display' device, never
// expiring, killable from the paired-devices list), flag the session as a display so
// /cast shows the shared Maisonnée view (never a picked face), then strip it from the URL.
try {
  const q = new URLSearchParams(window.location.search)
  const display = q.get('display')
  if (display) {
    setDeviceToken(display, q.get('hh') ?? '')
    setDisplay(true)
    q.delete('display')
    q.delete('hh')
    const rest = q.toString()
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash)
  }
} catch {
  /* noop — display boot is best-effort */
}
// Every boot: a tablet paired before the pictures needed a cookie (/api/img, 0158) starts
// sending one now. Cheap and idempotent.
syncMediaCookie()


// Seeds the device FACE from the signed-in account, once (migration 0130).
//
// The device pick stays the source of truth — that is what makes a shared wall tablet
// work, and nothing here overrides a choice. What it fixes is the personal phone: with
// two adults each signed in as themselves (0128), "who added the milk" has an answer
// the app already knows, and it was still asking on every new device, every cleared
// browser, every reinstall.
//
// It reads localStorage rather than `memberId == null`, because « Maisonnée » is a
// DELIBERATE pick that reads as null — re-seeding over it on every auth refresh would
// make it impossible to be nobody on your own phone.
//
// Renders nothing. It lives inside AuthProvider because the profile STATE is declared
// ABOVE it in Root, so only a descendant can see who is signed in; ProfileContext is
// an ancestor, so this one component sees both.
function ProfileSeed() {
  const auth = useAuth()
  // Point the day helpers at the HOUSEHOLD's zone (migration 0135). Here because this
  // component already renders nothing and already sits inside AuthProvider — the query
  // it shares needs a session, and a signed-out visitor must not be asked.
  useHouseholdTzSync()
  const { memberId, setMemberId } = useProfile()
  const seeded = useRef(false)
  useEffect(() => {
    if (seeded.current || !auth.memberId) return
    let stored: string | null = null
    try {
      stored = localStorage.getItem('babillard-profile')
    } catch {
      // Storage blocked (private window): treat as "never chosen" and seed. The pick
      // will not persist, but the session at least starts as the right person.
    }
    if (stored !== null) {
      seeded.current = true
      return
    }
    seeded.current = true
    if (memberId === null) setMemberId(auth.memberId)
  }, [auth.memberId, memberId, setMemberId])
  return null
}

function Root() {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('babillard-lang')
      if (saved === 'fr' || saved === 'en') return saved
    } catch {
      /* noop */
    }
    return 'fr'
  })
  // The page's language, a REGION and not just a language (review #35): « fr » let a
  // screen reader pick a France voice. Applied on boot too — it was only set on a CHANGE,
  // so a household that had picked English loaded every page marked French.
  useEffect(() => {
    document.documentElement.lang = lang === 'fr' ? 'fr-CA' : 'en-CA'
  }, [lang])
  function setLang(l: Lang) {
    setLangState(l)
    try {
      localStorage.setItem('babillard-lang', l)
    } catch {
      /* noop */
    }
  }

  // `?kid=1` is the kiosk boot lock: it forces the toddler view AND latches
  // `locked` so a toddler can't flip back or reach Réglages. PERSISTED to
  // localStorage so it survives navigation (which drops the query param) AND a
  // reload/kiosk reboot. Unlock is a deliberate adult action: load `?kid=0`.
  const [kidLocked, setKidLocked] = useState<boolean>(() => {
    try {
      const kid = new URLSearchParams(window.location.search).get('kid')
      if (kid === '1') {
        localStorage.setItem('babillard-kid-lock', '1')
        return true
      }
      if (kid === '0') {
        localStorage.removeItem('babillard-kid-lock')
        return false
      }
      return localStorage.getItem('babillard-kid-lock') === '1'
    } catch {
      return false
    }
  })
  // `?simple=1` is the SIMPLE-lens kiosk boot lock (bmad/08 A-1) — the post-reader
  // "grandma" counterpart of ?kid=1: forces the simple view, latches `locked`, and
  // pins the kiosk surface. Same persist/exit contract; kid wins if both are set.
  const [simpleLocked, setSimpleLocked] = useState<boolean>(() => {
    try {
      const simple = new URLSearchParams(window.location.search).get('simple')
      if (simple === '1') {
        localStorage.setItem('babillard-simple-lock', '1')
        return true
      }
      if (simple === '0') {
        localStorage.removeItem('babillard-simple-lock')
        return false
      }
      return localStorage.getItem('babillard-simple-lock') === '1'
    } catch {
      return false
    }
  })
  // EITHER lock pins the audience + hides Réglages + forces the kiosk surface.
  const locked = kidLocked || simpleLocked

  // Lock wins (kid → toddler, simple → simple); else the last manual choice; else parent.
  const [audience, setAudienceState] = useState<Audience>(() => {
    if (kidLocked) return 'toddler'
    if (simpleLocked) return 'simple'
    try {
      const saved = localStorage.getItem('babillard-audience')
      if (saved === 'parent' || saved === 'toddler' || saved === 'simple') return saved
    } catch {
      /* noop */
    }
    return 'parent'
  })
  function setAudience(a: Audience) {
    // A locked kiosk (?kid=1 / ?simple=1) is pinned — refuse ANY audience change
    // at the source, so the lock holds even if a stray code path (or a future
    // caller) tries to flip it. The only way out stays the deliberate adult act of
    // relaunching with ?kid=0 / ?simple=0 (handled at init above). PRD C5.
    if (locked) return
    setAudienceState(a)
    try {
      localStorage.setItem('babillard-audience', a)
    } catch {
      /* noop */
    }
  }

  // The adult escape hatch, used by the exit gate in HubLayout. Clears BOTH latches
  // and drops back to the parent lens — the in-app equivalent of relaunching with
  // ?kid=0 / ?simple=0, for an installed PWA that has no address bar. setAudience()
  // refuses while locked, so we clear the locks first then set through the raw setter.
  function unlock() {
    try {
      localStorage.removeItem('babillard-kid-lock')
      localStorage.removeItem('babillard-simple-lock')
      localStorage.setItem('babillard-audience', 'parent')
    } catch {
      /* noop */
    }
    setKidLocked(false)
    setSimpleLocked(false)
    setAudienceState('parent')
  }

  // Operator's read-only "act as a guest" preview (the third Réglages mode). State
  // is mirrored to localStorage (so the non-React `isGuest()` chokepoint in
  // writeWith sees it) AND held here so toggling re-renders the read-only guards.
  // Turning it ON drops to the parent lens (a guest sees the parent board).
  const [guestPreview, setGuestPreviewState] = useState<boolean>(() => isGuestPreview())
  function setGuestPreview(on: boolean) {
    persistGuestPreview(on)
    setGuestPreviewState(on)
    if (on && !locked) {
      setAudienceState('parent')
      try {
        localStorage.setItem('babillard-audience', 'parent')
      } catch {
        /* noop */
      }
    }
  }

  // The device ROLE: kiosk (wall display) or mobile (phone). Chosen at /setup and
  // remembered. `?surface=kiosk|mobile` overrides (provisioning + e2e); `?kid=1`
  // implies kiosk. `chosen` records whether the role was set deliberately — the
  // `/` smart entry uses it to keep the marketing page for first-timers only.
  const [{ surface, surfaceChosen }, setSurfacePair] = useState<{ surface: Surface; surfaceChosen: boolean }>(() => {
    try {
      const q = new URLSearchParams(window.location.search)
      const qs = q.get('surface')
      if (qs === 'kiosk' || qs === 'mobile') {
        localStorage.setItem('babillard-surface', qs)
        return { surface: qs, surfaceChosen: true }
      }
      if (locked) {
        localStorage.setItem('babillard-surface', 'kiosk')
        return { surface: 'kiosk', surfaceChosen: true }
      }
      const saved = localStorage.getItem('babillard-surface')
      if (saved === 'kiosk' || saved === 'mobile') return { surface: saved, surfaceChosen: true }
    } catch {
      /* noop */
    }
    return { surface: 'mobile', surfaceChosen: false }
  })
  function setSurface(s: Surface) {
    setSurfacePair({ surface: s, surfaceChosen: true })
    try {
      localStorage.setItem('babillard-surface', s)
    } catch {
      /* noop */
    }
  }

  // Which household member is using THIS device (pick-your-face). Null = no one
  // picked / "tout le monde". Persisted per device; drives the greeting, the
  // personal board emphasis, and write attribution (X-Profile header in lib/api).
  const [profile, setProfileState] = useState<string | null>(() => {
    try {
      return localStorage.getItem('babillard-profile')
    } catch {
      return null
    }
  })
  function setProfile(id: string | null) {
    setProfileState(id)
    try {
      if (id) localStorage.setItem('babillard-profile', id)
      else localStorage.removeItem('babillard-profile')
    } catch {
      /* noop */
    }
  }

  // Calm mode defaults ON (the tenet); only an explicit opt-out persists.
  const [calm, setCalmState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('babillard-calm') !== 'off'
    } catch {
      return true
    }
  })
  function setCalm(c: boolean) {
    setCalmState(c)
    try {
      localStorage.setItem('babillard-calm', c ? 'on' : 'off')
    } catch {
      /* noop */
    }
  }

  // Tutorial mode defaults ON so a new household discovers the contextual "?"
  // help; only an explicit switch to expert persists.
  const [tutorial, setTutorialState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('babillard-tutorial') !== 'off'
    } catch {
      return true
    }
  })
  function setTutorial(v: boolean) {
    setTutorialState(v)
    try {
      localStorage.setItem('babillard-tutorial', v ? 'on' : 'off')
    } catch {
      /* noop */
    }
  }

  // The « Simple » lens scales the whole rem-based type tree ~1.4× (bmad/08 A-1).
  // Mirror the data-text-scale / data-theme trick: one attribute on <html> that a
  // single core.css rule keys off, so the bump reaches every surface (including
  // the parent views simple inherits on the sub-tabs) without per-component work.
  // theme-bootstrap.js sets it pre-paint for a ?simple=1 reboot; this keeps it in
  // sync as the lens flips at runtime.
  useEffect(() => {
    const root = document.documentElement
    if (audience === 'simple') root.setAttribute('data-lens', 'simple')
    else root.removeAttribute('data-lens')
  }, [audience])

  return (
    <QueryClientProvider client={queryClient}>
      <LangContext.Provider value={{ lang, setLang }}>
        <AudienceContext.Provider value={{ audience, setAudience, locked, unlock, guestPreview, setGuestPreview }}>
          <SurfaceContext.Provider value={{ surface, setSurface, chosen: surfaceChosen }}>
          <ProfileContext.Provider value={{ memberId: profile, setMemberId: setProfile }}>
          <CalmContext.Provider value={{ calm, setCalm }}>
          <HelpContext.Provider value={{ tutorial, setTutorial }}>
            <ToastProvider>
              <ConfirmProvider>
              <AiErrorProvider>
                <AuthProvider>
                  {/* Seeds the device face from the signed-in account (migration 0130).
                      Here rather than in Root: the profile STATE lives above
                      AuthProvider, so only a child of it can read who is signed in —
                      and ProfileContext is an ancestor, so this sees both. */}
                  <ProfileSeed />
                  <BrowserRouter>
                    {/* TourProvider needs the router (it navigates) + auth/audience
                        contexts; TourOverlay is rendered once here so a tour can
                        overlay ANY route, not just the hub. */}
                    <TourProvider>
                      {/* A render throw anywhere in the routes degrades to a calm,
                          recoverable card instead of unmounting the whole app to a
                          blank cream page (React's default with no boundary). */}
                      <ErrorBoundary>
                        <AppRoutes />
                      </ErrorBoundary>
                      <TourOverlay />
                    </TourProvider>
                  </BrowserRouter>
                </AuthProvider>
              </AiErrorProvider>
              </ConfirmProvider>
            </ToastProvider>
          </HelpContext.Provider>
          </CalmContext.Provider>
          </ProfileContext.Provider>
          </SurfaceContext.Provider>
        </AudienceContext.Provider>
      </LangContext.Provider>
    </QueryClientProvider>
  )
}

// A little fridge-magnet note for anyone who opens the console. Calm by default —
// nothing to optimize, just a hello. 🧲
console.log(
  '%c🧲 Babillard %c— la maisonnée, en un coup d’œil · the household, at a glance',
  'font-weight:bold',
  'color:#9aa',
)

// Offline app shell for the installed PWA (wall tablet / iPad). No-op in dev.
registerSw()

// A deploy deletes the previous build's hashed chunks; a page loaded BEFORE it
// that then lazy-imports a route gets a 404/504 (worker/index.ts + the SW both
// refuse the SPA-fallback-HTML-as-JS poison), the import() rejects — and
// React.lazy memoises the REJECTION, so that route stays dead for the life of
// the document. Nothing recovered it short of a hand-made hard refresh. Vite
// surfaces exactly this as `vite:preloadError`: reload once to pick up the new
// build (whose chunks exist). The sessionStorage stamp keeps a genuinely broken
// asset (rare: SW poison, proxy) from looping the reload — after one attempt
// per minute we let the app-level ErrorBoundary say « Recharger » instead.
window.addEventListener('vite:preloadError', (e) => {
  let last = 0
  try {
    last = Number(sessionStorage.getItem('bb-preload-reload') || 0)
  } catch {
    /* storage broken → still reload; the loop guard just degrades */
  }
  if (Date.now() - last < 60_000) return
  try {
    sessionStorage.setItem('bb-preload-reload', String(Date.now()))
  } catch {
    /* ignore */
  }
  e.preventDefault() // we own the recovery — don't also throw into the boundary
  window.location.reload()
})

// Keep --vvh/--vvt/--kb in sync with the visual viewport so modal and sheet
// action buttons stay visible above the on-screen keyboard (iOS overlays it).
trackVisualViewport()

// Ask the browser to make our storage PERSISTENT so the OS won't evict the offline
// query-cache + write outbox (IndexedDB) under storage pressure — a kiosk can sit
// installed for weeks between visits. Best-effort: unsupported/denied just means
// eviction stays possible (Query + the outbox still work). Silent for an installed
// PWA; iOS Safari and Chromium both support it.
// oxlint-disable-next-line babillard/no-anonymous-catch -- storage.persist() and the first-paint snapshot restore are both best-effort
void navigator.storage?.persist?.().catch(() => {})

// Ambient day-part drift (feature #1): theme-bootstrap.js set the first tint
// before paint; this keeps it current for an always-on kiosk by recomputing
// every ~10 min. No-op (and a no-op cleanup) when the operator opted out. Started
// once for the app's lifetime, so the cleanup is intentionally unused.
startDaypartDrift()

// Cold-reboot offline (NFR-OFFLINE-1): restore the last query-cache snapshot
// BEFORE first paint so a kiosk rebooted without network shows the last-known
// board/lists/recipes, then keep snapshotting. A 401 anywhere wipes it, so a
// revoked device leaves no household data behind.
// A 401 also drops any queued offline writes — a revoked device's writes would
// never land. startOutbox replays anything left from a previous session.
onAuthLost(() => {
  clearPersistedCache()
  void clearOutbox()
  // A guest (babysitter) token that 401s is expired or revoked-by-secret-rotation
  // — drop it so the device falls back to the normal not-paired flow instead of
  // re-sending a dead token forever.
  clearGuestToken()
})

function mount() {
  // Start remembering what goes wrong BEFORE the first render, so a crash during boot
  // is still in the trail when someone files a remark about it. Two listeners and a
  // six-slot ring; it sends nothing anywhere (src/lib/errorTrail.ts).
  installErrorTrail()
  const root = document.getElementById('root')
  if (!root) throw new Error('index.html has no #root to mount into')
  createRoot(root).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  )
}

void (async () => {
  // Restore the snapshot before paint WHEN WE CAN — but never let it keep the app
  // off the screen. On iOS a fresh-launch IndexedDB open can hang indefinitely
  // (a WebKit bug, worse offline where nothing nudges it), and awaiting it here
  // unconditionally left the installed PWA on a black screen with no network
  // (NFR-OFFLINE-1). So cap the wait and mount no matter what: a healthy device
  // restores in ~a frame and paints with data; a stuck one paints the shell after
  // the cap and the snapshot hydrates late into the already-mounted queries (they
  // re-render when it lands). restorePersistedCache never rejects (it swallows its
  // own errors), but the `.catch` keeps a stray rejection from ever escaping and,
  // with the try/catch, guarantees we fall through to mount().
  try {
    await Promise.race([
      // oxlint-disable-next-line babillard/no-anonymous-catch -- storage.persist() and the first-paint snapshot restore are both best-effort
      restorePersistedCache(queryClient).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ])
  } catch {
    /* a broken/blocked IndexedDB must never gate first paint */
  }
  // Mount FIRST — nothing below can now prevent the app from appearing.
  mount()
  // Post-mount wiring: each is fire-and-forget and independently guarded so one
  // throwing can't unwind a boot that has already put the app on screen.
  try {
    startPersistingCache(queryClient)
    startOutbox(queryClient)
    // Realtime at boot: only a paired tablet, whose device token is already on disk.
    // An operator session connects from AuthProvider once /auth/me confirms it; a
    // visitor with no credential never opens a socket the server would only 401.
    if (REALTIME_ENABLED && isPaired()) connectRealtime(queryClient)
  } catch {
    /* the app is already mounted; background wiring is best-effort */
  }
})()

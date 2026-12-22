import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TopBar } from '../components/TopBar'
import { Icon, type IconName } from '../components/Icon'
import { useLang, useT } from '../i18n'
import { api, isStatus } from '../lib/api'
import { Img } from '../components/Img'
import { StatusMessage } from '../components/StatusMessage'

// The marketing front door — shown to first-time visitors only (the `/` smart
// entry in router.tsx redirects a returning kiosk/phone straight to its home).
// Deliberately a simple, calm SKELETON: a plain-language hero anyone (a grandpa
// handed the link) can read, a small "what it's for" icon strip, and a short
// honest promise. Pip design throughout (Phosphor icons, paper tones). No
// floating CTA, no shadow lifts, no hype — the app's calm tenet starts here.

// The marketing front door: five evocative cards, one per hub SECTION (souper,
// agenda, routines, cercle, tablette) — deliberately a curated subset, NOT the
// full cross-cutting taxonomy (CONCEPT_THEMES/FEATURE_MAP_TILES in lib/guideContent,
// which the in-app Guide + FeatureMap use). A logged-out visitor needs concrete,
// evocative hooks ("le souper de ce soir"), not the app's internal theme buckets;
// and these tiles can't deep-link into a live feature (the visitor isn't signed
// in). The shared taxonomy remains the single source for in-app discovery; this
// landing intentionally speaks a warmer, section-shaped dialect of the same story.
// Each card: a pip glyph + accent, a title, a concrete line.
const FEATURES: {
  icon: IconName
  title: 'featSupper' | 'featAgenda' | 'featRoutines' | 'featCercle' | 'featTablet'
  body: 'featSupperBody' | 'featAgendaBody' | 'featRoutinesBody' | 'featCercleBody' | 'featTabletBody'
  tint: string
  wash: string
}[] = [
  { icon: 'fork-knife-bold', title: 'featSupper', body: 'featSupperBody', tint: 'var(--terracotta-deep)', wash: 'var(--terracotta-wash)' },
  { icon: 'calendar-dots-bold', title: 'featAgenda', body: 'featAgendaBody', tint: 'var(--marigold-deep)', wash: 'var(--marigold-wash)' },
  { icon: 'smiley-bold', title: 'featRoutines', body: 'featRoutinesBody', tint: 'var(--berry-deep)', wash: 'var(--berry-wash)' },
  { icon: 'users-three-bold', title: 'featCercle', body: 'featCercleBody', tint: 'var(--sky-deep)', wash: 'var(--sky-wash)' },
  { icon: 'device-tablet-bold', title: 'featTablet', body: 'featTabletBody', tint: 'var(--sage-deep)', wash: 'var(--sage-wash)' },
]

// The calm promise, in four short lines — the honest "what it won't do".
const PROMISES = ['promise1', 'promise2', 'promise3', 'promise4'] as const

// What the privacy page promises, said on the door (review #30, 2026-11-17: « that is a
// real selling point buried in the footer »). Kept HERE, not in i18n.ts: the eager FR
// dictionary sits at its cap, and this page is the only reader (the LegalPage precedent).
// Each line is checkable against /confidentialite; change them together.
const PRIVACY_POINTS = {
  fr: [
    'Aucun traceur, aucune analyse de ce que tu fais.',
    'Une copie de sauvegarde chaque nuit, gardée 14 jours.',
    'Tout exporter en un fichier, ou tout effacer d’un geste.',
    'Rien qui sonne dans ta poche : le babillard attend qu’on le regarde.',
  ],
  en: [
    'No trackers, no analytics on what you do.',
    'A backup copy every night, kept 14 days.',
    'Export everything in one file, or erase it all in one gesture.',
    'Nothing buzzing in your pocket: the board waits to be looked at.',
  ],
} as const

export function Home() {
  const t = useT()
  const { lang } = useLang()
  // « Essaie pour vrai » (bmad/08 A-8, interactive stage): POST /api/demo now
  // mints a per-visitor throwaway SANDBOX household with a real operator session
  // (cookies set by the response) — the visitor lands on /board able to actually
  // USE the app; the sandbox is swept away within a day (functions/api/demo.ts).
  // Past the sandbox cap the endpoint falls back to the legacy READ-ONLY
  // showcase token into the shared demo household, booted through the normal
  // `?guest=` door. Both paths full-reload so the boot latches (guest latch in
  // main.tsx / the fresh session cookie) run before the first api() call.
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoErr, setDemoErr] = useState<'error' | 'tooMany' | null>(null)
  const tryDemo = async () => {
    if (demoBusy) return
    setDemoBusy(true)
    setDemoErr(null)
    try {
      const r = await api<{ sandbox?: boolean; guestToken?: string }>('demo', { method: 'POST' })
      if (r.sandbox) window.location.assign('/board')
      else window.location.assign(`/board?guest=${encodeURIComponent(r.guestToken ?? '')}`)
    } catch (err) {
      // 429 (overAuthLimit) is not « the demo is down »: waiting a minute fixes it.
      setDemoErr(isStatus(err, 429) ? 'tooMany' : 'error')
      setDemoBusy(false)
    }
  }
  return (
    <div className="page">
      {/* Explicit top-right "Log in" (the conventional spot) for a returning
          operator — direct to /login, distinct from the hero's device-setup path. */}
      <TopBar>
        <Link to="/login" className="btn btn--ghost">
          {t.home.login}
        </Link>
      </TopBar>
      <main className="home">
        <section className="home__hero">
          <div className="home__hero-text">
          <p className="home__wordmark">
            <Icon name="sun-bold" size={24} color="var(--marigold-deep)" />
            {t.appName}
          </p>
          <h1 className="home__title">{t.home.title}</h1>
          <p className="home__lead">{t.home.lead}</p>
          <div className="home__cta">
            {/* A first-time family has NO account yet, so the PRIMARY path creates
                the household (→ /signup). Routing them to /setup → /login first was
                a dead-end (nothing to log into). The role gets set on signup. */}
            <Link to="/signup" className="btn btn--primary">
              {t.home.ctaSignup}
            </Link>
            {/* Try before signing up — a real household the visitor can actually USE
                (the sandbox). It sat LAST and as a ghost, tied with "I already have an
                account", which made the strongest thing we can offer a stranger — proof
                — the quietest button on the page (first-run pass, 2026-07-14). It's now
                the second path, and a real button: the visitor who isn't ready to sign
                up should land in the app, not at a login. */}
            <button type="button" className="btn home__cta-demo" onClick={tryDemo} disabled={demoBusy} aria-busy={demoBusy}>
              {demoBusy ? t.home.demoOpening : t.home.ctaDemo}
            </button>
            {/* Returning user: straight to the login (review #30 — it went to /setup, a device-role
                fork that reads « create your household », the opposite of what it says). Labelled
                "J'ai déjà un compte" and drawn as a plain text link, not a third button: two
                buttons are the choice a stranger makes, this is for someone who is NOT new. */}
            <Link to="/login" className="home__cta-link">
              {t.home.ctaReturning}
            </Link>
          </div>
          {demoErr && <StatusMessage tone="error">{demoErr === 'tooMany' ? t.common.tooMany : t.home.demoError}</StatusMessage>}
          {/* Says the two things that stop a stranger from pressing it: nothing to fill
              in, and nothing to regret (the same 24-hour truth the sandbox board tells). */}
          <p className="home__demo-hint">{t.home.demoHint}</p>
          </div>
          {/* The product itself — a real frame of the demo board (public/showcase, made by
              scripts/capture-showcase.mjs), because a landing that only DESCRIBES a wall
              tablet asks a stranger to imagine it. Phone-shaped under 700px, tablet-shaped
              above; both size-reserved (width/height) so nothing jumps, and low fetch
              priority so the words and buttons paint first. The words in the picture follow
              the language the door is read in. */}
          <figure className="home__shot">
            <picture>
              <source media="(max-width: 699px)" srcSet={`/showcase/board-phone-${lang}.webp`} width="780" height="1688" />
              <Img
                src={`/showcase/board-wide-${lang}.webp`}
                width="1280"
                height="800"
                alt={t.home.shotAlt}
                decoding="async"
                fetchPriority="low"
              />
            </picture>
          </figure>
        </section>

        {/* Everything it does — themed feature cards (same taxonomy as the Guide),
            so a first visitor sees the app's real range, not six bare labels. */}
        <section className="home__block">
          <h2 className="home__h mono">{t.home.featHeading}</h2>
          <ul className="home__features">
            {FEATURES.map((f) => (
              <li key={f.title} className="home__feature">
                <span className="home__feature-ic" style={{ background: f.wash, color: f.tint }}>
                  <Icon name={f.icon} size={24} />
                </span>
                <span className="home__feature-text">
                  <span className="home__feature-title">{t.home[f.title]}</span>
                  <span className="home__feature-body">{t.home[f.body]}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* The calm promise — the honest "what it won't do", then privacy. */}
        <section className="home__block">
          <h2 className="home__h mono">{t.home.promiseHeading}</h2>
          <ul className="home__promises">
            {PROMISES.map((p) => (
              <li key={p} className="home__promise-row">
                <Icon name="check-bold" size={18} color="var(--sage-deep)" />
                <span>{t.home[p]}</span>
              </li>
            ))}
            {PRIVACY_POINTS[lang].map((p) => (
              <li key={p} className="home__promise-row">
                <Icon name="check-bold" size={18} color="var(--sage-deep)" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
          <p className="home__privacy">{t.home.privacyLine}</p>
          {/* …and the two documents that make that line checkable (Wave 4). A promise
              about privacy with nothing behind it is marketing; the link is what turns
              it into a claim someone can hold us to. Plain links, at the foot of the
              block that makes the promise — not a new section. */}
          <p className="home__privacy mono">
            <Link to="/confidentialite">{t.home.privacyDoc}</Link> · <Link to="/conditions">{t.home.termsDoc}</Link>
          </p>
        </section>
      </main>
    </div>
  )
}

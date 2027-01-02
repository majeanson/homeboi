import { useTabParam } from '../../lib/tabParam'
import { SettingsRow } from './SettingsRow'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useT, useLang } from '../../i18n'
import { useOperatorT } from '../../i18n.operator'
import { type HelpMode } from '../../lib/helpMode'
import { settingsHref } from '../../lib/settingsNav'
import { OperatorSection } from './OperatorSection'
import { IntakeReview } from './IntakeReview'
import { PostboxReview } from './PostboxReview'
import { api, isStatus, isUnauthorized } from '../../lib/api'
import { isGuest, type GuestKind } from '../../lib/device'
import { useWrite } from '../../lib/write'
import { CERCLE_KEY, SHARES_KEY, HOUSEHOLD_KEY } from '../../lib/queryKeys'
import { useConfirm } from '../../lib/confirm'
import { useShares, revokeShare, type ShareKind, type ShareLedgerEntry } from '../../lib/share'
import type { IconName } from '../Icon'
import {
  unifyCircle,
  type Contact,
  type ContactLink,
  type ContactGroupRaw,
  type Member,
  type Person,
} from '../../lib/cercle'
import { encodeIntakeScope, type IntakeScope } from '../../lib/intake'
import { InlineIcon } from '../Icon'
import { loadStateOf } from '../Fallback'
import { LoadError } from '../LoadError'
import { StatusMessage } from '../StatusMessage'
import { QrCode } from '../QrCode'
import { Chip } from '../Chip'
import { SubTabs } from '../SubTabs'
import { Cluster } from '../Layout'
import { castSenderPossible, castToSalon } from '../../lib/cast'
import { EntityCombobox, type ComboOption } from '../EntityCombobox'
import { handoffGaps, type HandoffGap, type SitterWindowLike } from '../../lib/handoffGaps'
import { guestWindowKey } from '../../lib/queryKeys'

// Typed read-only share links. The operator picks a KIND (what the link can see)
// and a duration, and gets a time-boxed token (?guest=<token>). The link lands on
// the right surface per kind — main.tsx stashes the token and strips it from the
// URL. The token is stateless: it just stops working at its TTL, no revoke-before
// (keep durations short) — see functions/_lib/auth.ts GuestKind + guest/start.ts.
//
//   showcase → the full read-only hub (a "Démo" link of your real data)
//   sitter   → /handoff, the babysitter card (today + routines + à-savoir + wifi)
//   welcome  → /welcome, the visitor card (wifi + bin day + house rules)
//   family   → /family, the grandparents' window (kids' dates + birthdays + photos)
//   intake   → /intake, the family-info FORM a relative fills + sends back (a writable
//              kind; the submission is quarantined for the operator to merge)
//   postbox  → /courrier, « La boîte aux lettres » — a relative leaves a MESSAGE
//              (word / voice / drawing / photo) that, once accepted, lands as a board
//              fridge note (the second writable kind; quarantined for the operator)
type KindLabelKey = 'kindShowcase' | 'kindSitter' | 'kindWelcome' | 'kindFamily' | 'kindPostbox'
type KindHintKey =
  | 'kindShowcaseHint'
  | 'kindSitterHint'
  | 'kindWelcomeHint'
  | 'kindFamilyHint'
  | 'kindPostboxHint'
// Curated, least-privilege kinds lead; `showcase` (the read-EVERYTHING Démo link) sits
// LAST and is no longer the default — an operator must consciously pick it (and see its
// warning) rather than accidentally mint a full-household public link (REVIEW-PASS §518).
const KINDS: { kind: GuestKind; path: string; labelKey: KindLabelKey; hintKey: KindHintKey }[] = [
  { kind: 'sitter', path: '/handoff', labelKey: 'kindSitter', hintKey: 'kindSitterHint' },
  { kind: 'welcome', path: '/welcome', labelKey: 'kindWelcome', hintKey: 'kindWelcomeHint' },
  { kind: 'family', path: '/family', labelKey: 'kindFamily', hintKey: 'kindFamilyHint' },
  { kind: 'postbox', path: '/courrier', labelKey: 'kindPostbox', hintKey: 'kindPostboxHint' },
  { kind: 'showcase', path: '/board', labelKey: 'kindShowcase', hintKey: 'kindShowcaseHint' },
]

// Per-kind duration menu (mirrors the server clamp in _lib/shareModes). showcase can
// run up to a week (a Démo link to paste somewhere); the curated kinds stay short.
type TtlKey = 'ttl30m' | 'ttl1h' | 'ttl4h' | 'ttl12h' | 'ttl24h' | 'ttl2d' | 'ttl7d'
const H = 3600
const TTL_BY_KIND: Record<GuestKind, { seconds: number; key: TtlKey }[]> = {
  showcase: [
    { seconds: H, key: 'ttl1h' },
    { seconds: 4 * H, key: 'ttl4h' },
    { seconds: 24 * H, key: 'ttl24h' },
    { seconds: 48 * H, key: 'ttl2d' },
    { seconds: 7 * 24 * H, key: 'ttl7d' },
  ],
  sitter: [
    { seconds: 1800, key: 'ttl30m' },
    { seconds: 4 * H, key: 'ttl4h' },
    { seconds: 12 * H, key: 'ttl12h' },
    { seconds: 24 * H, key: 'ttl24h' },
  ],
  welcome: [
    { seconds: H, key: 'ttl1h' },
    { seconds: 4 * H, key: 'ttl4h' },
    { seconds: 12 * H, key: 'ttl12h' },
    { seconds: 24 * H, key: 'ttl24h' },
  ],
  family: [
    { seconds: 24 * H, key: 'ttl24h' },
    { seconds: 48 * H, key: 'ttl2d' },
    { seconds: 7 * 24 * H, key: 'ttl7d' },
  ],
  // « La boîte aux lettres » — a link relatives keep around to drop a word, or get to
  // their details form over a few days (its own kind with this window until 2026-09-29).
  postbox: [
    { seconds: 24 * H, key: 'ttl24h' },
    { seconds: 48 * H, key: 'ttl2d' },
    { seconds: 7 * 24 * H, key: 'ttl7d' },
  ],
}
const DEFAULT_TTL: Record<GuestKind, number> = {
  showcase: 24 * H,
  sitter: 12 * H,
  welcome: 4 * H,
  family: 7 * 24 * H,
  postbox: 7 * 24 * H,
}

// D-18 (bmad/10) — « Le pont »: a durable, named, revocable guest. Any kind may be
// standing (decided) — modelled as one more option in the SAME duration <select> (a
// sentinel value no real TTL takes; every real TTL is ≥30 min) rather than a second
// control, so picking it is a one-tap "instead of a duration, pick never". Choosing
// it reveals the required "Pour qui ?" name + the how-to-revoke hint below.
const STANDING_SENTINEL = -1
// E-38 per-guest locale, rides along: 'household' = no override (the default UI
// language wins for that visitor); 'fr' | 'en' pins the link's own language.
type GuestLangChoice = 'household' | 'fr' | 'en'

// The operator's still-live share-links, so a leaked/over-shared one can be REVOKED
// before its TTL (§509). Shared key so minting a fresh link (generate) refreshes it.
const GUEST_LINKS_KEY = ['guest-links']

// D-19 (bmad/10) « La carte de la gardienne se complète » — the sitter card's own
// gap-detector (src/lib/handoffGaps.ts) drives a quiet, per-gap deep link so the
// operator can complete the missing section BEFORE the link goes out. It never
// blocks minting — a link with gaps is still perfectly mintable, just emptier.
// `null` means "scroll to the in-page ShareInfoEditor below" rather than navigate.
const GAP_ROUTE: Record<HandoffGap, string | null> = {
  emergency: '/maison?section=family',
  toKnow: settingsHref({ tab: 'maison', focus: 'members' }),
  bedtimeRoutines: '/maison',
  wifiSsid: null,
  pins: '/maison?section=carnets',
}
const GAP_LABEL_KEY: Record<HandoffGap, 'missingEmergency' | 'missingToKnow' | 'missingBedtimeRoutines' | 'missingWifi' | 'missingPins'> = {
  emergency: 'missingEmergency',
  toKnow: 'missingToKnow',
  bedtimeRoutines: 'missingBedtimeRoutines',
  wifiSsid: 'missingWifi',
  pins: 'missingPins',
}
// The « Infos à partager » editor lives further down this same section — the wifi
// gap link scrolls to it instead of navigating (it's already on this page).
const SHARE_INFO_EDITOR_ID = 'guest-share-info-editor'

const SHARE_TABS = ['phone', 'salon'] as const

export function GuestSection({ help }: { help?: HelpMode }) {
  const t = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  // Issuing a share link is operator-only — a read-only guest can't mint more, so
  // the whole section is hidden for them.
  const ro = isGuest()
  // The two ways to share, as sub-tabs ("one job at a time"): a link for someone's
  // PHONE (the typed read-only kinds), or a face cast to the living-room TV.
  const [subTab, setSubTab] = useTabParam<'phone' | 'salon'>('partage', 'phone', SHARE_TABS)
  // Default to the safe curated « babysitter » link, NOT the read-everything Démo —
  // so the pre-selected option can't leak the whole household (REVIEW-PASS §518).
  //
  // …unless a DOOR sent us here with the kind already chosen (C, 2026-09-29): the board
  // ＋ « Lien pour la gardienne », the Mots card's « Boîte aux lettres », a contact's
  // « Lui demander de compléter » (which also names the person). ONE form, several doors —
  // and only a kind this form offers is honoured, so a crafted URL can't pre-pick nothing.
  const [params] = useSearchParams()
  const presetKind: GuestKind = KINDS.find((k) => k.kind === params.get('kind'))?.kind ?? 'sitter'
  const [kind, setKind] = useState<GuestKind>(presetKind)
  const [ttl, setTtl] = useState(DEFAULT_TTL[presetKind])
  // D-18 — set when `ttl === STANDING_SENTINEL`; the required "Pour qui ?" name for
  // a standing link (guests.label). E-38 — the per-link locale override.
  const [standingLabel, setStandingLabel] = useState('')
  const [guestLang, setGuestLang] = useState<GuestLangChoice>('household')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [linkStanding, setLinkStanding] = useState(false)
  const [copied, setCopied] = useState(false)
  // For a 'postbox' link: the person it's pre-addressed to — the box then opens
  // straight on THEIR details form (null = an open box anyone can use). Bound into
  // the signed token by the server.
  const [targetKey, setTargetKey] = useState<string | null>(presetKind === 'postbox' ? params.get('target') : null)
  const [targetText, setTargetText] = useState('')
  // For a 'postbox' link: which optional sections its details form asks for (name is
  // always required). All on by default — the operator unchecks what they don't want.
  const [scope, setScope] = useState<IntakeScope>({
    bday: true,
    contact: true,
    addr: true,
    household: true,
    pets: true,
    photo: true,
  })
  // D-19 — for a 'sitter' link: opt-in « Joindre un parent ». Off by default; when
  // on, `reachParentKey` (a member's Person.key, `member:<id>`) rides into the same
  // signed `targetKey` slot the postbox uses.
  const [reachParent, setReachParent] = useState(false)
  const [reachParentKey, setReachParentKey] = useState<string | null>(null)

  // People to choose a per-person link's recipient from — loaded for 'postbox' (any
  // person) and 'sitter' (D-19's reach-parent picker, members only, below). unifyCircle
  // gives one node per person (member + hard-linked contact merged), and its .key is
  // exactly the token's targetKey.
  const { data: cercleData } = useQuery({
    queryKey: CERCLE_KEY,
    queryFn: () =>
      api<{ contacts: Contact[]; members: Member[]; links: ContactLink[]; groups?: ContactGroupRaw[] }>('cercle'),
    enabled: kind === 'postbox' || kind === 'sitter',
  })
  const people = useMemo<Person[]>(
    () =>
      cercleData
        ? unifyCircle(cercleData.contacts, cercleData.members, cercleData.links, cercleData.groups ?? []).people
        : [],
    [cercleData],
  )
  // A door that named the person: show their name once the circle has loaded.
  useEffect(() => {
    if (!targetKey || targetText) return
    const p = people.find((x) => x.key === targetKey)
    if (p) setTargetText(p.name)
  }, [people, targetKey, targetText])
  // D-19 — only household MEMBERS with a phone on file can be reached; a contact
  // isn't "a parent" in the app's model.
  const reachableParents = useMemo(() => people.filter((p) => p.kind === 'member' && p.phone), [people])

  // D-19 — the sitter card's own preview payload (the operator-preview branch of the
  // exact endpoint HandoffPage reads), so the gap notice reflects reality. Shares its
  // cache with an actual « Aperçu » open of the same kind.
  const { data: sitterPreview } = useQuery({
    queryKey: guestWindowKey('sitter'),
    queryFn: () => api<SitterWindowLike>('guest/window?kind=sitter'),
    enabled: kind === 'sitter',
  })
  const sitterGaps = useMemo(() => (kind === 'sitter' ? handoffGaps(sitterPreview) : []), [kind, sitterPreview])

  function chooseKind(k: GuestKind) {
    setKind(k)
    setTtl(DEFAULT_TTL[k]) // reset the duration to the kind's sensible default (never standing)
    setLink(null) // a link minted for the old kind no longer matches the picker
    setTargetKey(null) // the recipient picker only applies to intake
    setTargetText('')
    setStandingLabel('')
    setReachParent(false) // the reach-parent opt-in only applies to sitter
    setReachParentKey(null)
  }

  function goToGap(g: HandoffGap) {
    const route = GAP_ROUTE[g]
    if (route) {
      navigate(route)
      return
    }
    document.getElementById(SHARE_INFO_EDITOR_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const standing = ttl === STANDING_SENTINEL

  async function generate() {
    if (busy) return
    if (standing && !standingLabel.trim()) {
      setErr(t.guest.standingNameRequired)
      return
    }
    // D-19 — the checkbox is a no-op without a picked target; require one rather than
    // silently minting a plain sitter link the operator thought carried a number.
    if (kind === 'sitter' && reachParent && !reachParentKey) {
      setErr(t.guest.reachParentRequired)
      return
    }
    setBusy(true)
    setErr(null)
    setCopied(false)
    try {
      const res = await api<{ guestToken: string }>('guest/start', {
        method: 'POST',
        body: {
          ...(standing ? { standing: true, label: standingLabel.trim() } : { ttlSeconds: ttl }),
          kind,
          ...(guestLang !== 'household' ? { lang: guestLang } : {}),
          ...(kind === 'postbox'
            ? { ...(targetKey ? { targetKey } : {}), fields: encodeIntakeScope(scope) }
            : {}),
          ...(kind === 'sitter' && reachParent && reachParentKey ? { targetKey: reachParentKey } : {}),
        },
      })
      const path = KINDS.find((k) => k.kind === kind)?.path ?? '/board'
      const langParam = guestLang !== 'household' ? `&lang=${guestLang}` : ''
      setLink(`${window.location.origin}${path}?guest=${encodeURIComponent(res.guestToken)}${langParam}`)
      setLinkStanding(standing)
      // The freshly-minted link now has a guests row — refresh the active-links list.
      void qc.invalidateQueries({ queryKey: GUEST_LINKS_KEY })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      /* clipboard blocked — the link is shown for manual copy */
    }
  }

  async function share() {
    if (!link || !navigator.share) return
    try {
      await navigator.share({ title: t.guest.title, url: link })
    } catch {
      /* user dismissed the share sheet — nothing to do */
    }
  }

  if (ro) return null

  const ttlOptions = TTL_BY_KIND[kind]

  return (
    <>
      <SubTabs
        options={[
          { key: 'phone', label: t.guest.onPhone },
          { key: 'salon', label: t.guest.toTv },
        ]}
        value={subTab}
        onSelect={setSubTab}
        ariaLabel={t.guest.title}
      />

      {subTab === 'salon' && <CastTvSection help={help} />}

      {subTab === 'phone' && (
        <>
      <OperatorSection title={t.guest.title} help={help} helpKey="guest" anchor="guestLinks">
        <SettingsRow as="label" label={t.guest.kindLabel}>
          <select className="input" value={kind} onChange={(e) => chooseKind(e.target.value as GuestKind)} disabled={busy}>
            {KINDS.map((k) => (
              <option key={k.kind} value={k.kind}>
                {t.guest[k.labelKey]}
              </option>
            ))}
          </select>
        </SettingsRow>
        <p className="operator__hint mono">{t.guest[KINDS.find((k) => k.kind === kind)?.hintKey ?? 'kindShowcaseHint']}</p>
        {/* showcase is the read-EVERYTHING Démo link — warn before it's shared publicly.
            A caution glyph (not the neutral info clock) so it reads as "careful". */}
        {kind === 'showcase' && (
          <StatusMessage tone="info" icon="warning-bold">
            {t.guest.kindShowcaseWarn}
          </StatusMessage>
        )}

        {/* D-19 — the sitter card is the strongest guest surface in the app, and it
            fails exactly once: minted over missing data. Show what the card will
            actually contain, with a per-gap deep link to go fill it — never blocking
            the mint below. */}
        {kind === 'sitter' && sitterGaps.length > 0 && (
          <SettingsRow>
            <StatusMessage tone="info" icon="warning-bold">
              {t.guest.sitterMissingLabel} {sitterGaps.map((g) => t.guest[GAP_LABEL_KEY[g]]).join(', ')}
            </StatusMessage>
            <Cluster>
              {sitterGaps.map((g) => (
                <button key={g} type="button" className="btn btn--sm" onClick={() => goToGap(g)}>
                  {t.guest[GAP_LABEL_KEY[g]]} — {t.guest.sitterMissingComplete}
                </button>
              ))}
            </Cluster>
            <p className="operator__hint mono">{t.guest.sitterMissingHint}</p>
          </SettingsRow>
        )}

        {/* D-19 — opt-in « Joindre un parent »: mid-evening plan changes get a
            channel. Off by default; the picker only offers MEMBERS with a phone
            on file (a contact isn't "a parent" in the app's model). */}
        {kind === 'sitter' && (
          <SettingsRow>
            <label className="operator__check mono">
              <input
                type="checkbox"
                checked={reachParent}
                onChange={(e) => {
                  setReachParent(e.target.checked)
                  if (!e.target.checked) setReachParentKey(null)
                  setLink(null)
                }}
                disabled={busy}
              />
              {t.guest.reachParentLabel}
            </label>
            {reachParent && (
              <select
                className="input"
                value={reachParentKey ?? ''}
                onChange={(e) => {
                  setReachParentKey(e.target.value || null)
                  setLink(null)
                }}
                disabled={busy}
                aria-label={t.guest.reachParentLabel}
              >
                <option value="">{t.guest.reachParentPick}</option>
                {reachableParents.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <p className="operator__hint mono">{t.guest.reachParentHint}</p>
          </SettingsRow>
        )}

        {/* Per-person box: pick WHO it is for — it then opens on their details form —
            or leave blank for an open box the whole family can use. */}
        {kind === 'postbox' && (
          <SettingsRow label={t.guest.intakeForLabel}>
            <EntityCombobox<Person>
              value={targetText}
              onChange={(v) => {
                setTargetText(v)
                if (!v.trim()) setTargetKey(null)
                setLink(null)
              }}
              options={people.map((p): ComboOption<Person> => ({ id: p.key, label: p.name, data: p, icon: 'user-bold' }))}
              onSelect={(opt) => {
                setTargetKey(opt.id)
                setTargetText(opt.label)
                setLink(null)
              }}
              placeholder={t.guest.intakeOpenPlaceholder}
              submitIcon={null}
              typeaheadOnly
            />
            <p className="operator__hint mono">
              {targetKey ? t.guest.intakeForPerson(targetText) : t.guest.intakeOpenHint}
            </p>
          </SettingsRow>
        )}

        {/* Which optional sections the details form asks for. Name is always
            required; the operator unchecks anything they'd rather not request. */}
        {kind === 'postbox' && (
          <SettingsRow label={t.guest.intakeAsk}>
            <div className="cf__gender-chips">
              <Chip selected={scope.bday} onClick={() => setScope((s) => ({ ...s, bday: !s.bday }))}>
                {t.guest.intakeFieldBday}
              </Chip>
              <Chip selected={scope.contact} onClick={() => setScope((s) => ({ ...s, contact: !s.contact }))}>
                {t.guest.intakeFieldContact}
              </Chip>
              <Chip selected={scope.addr} onClick={() => setScope((s) => ({ ...s, addr: !s.addr }))}>
                {t.guest.intakeFieldAddr}
              </Chip>
              <Chip selected={scope.household} onClick={() => setScope((s) => ({ ...s, household: !s.household }))}>
                {t.guest.intakeFieldHousehold}
              </Chip>
              <Chip selected={scope.pets} onClick={() => setScope((s) => ({ ...s, pets: !s.pets }))}>
                {t.guest.intakeFieldPets}
              </Chip>
              <Chip selected={scope.photo} onClick={() => setScope((s) => ({ ...s, photo: !s.photo }))}>
                {t.guest.intakeFieldPhoto}
              </Chip>
            </div>
          </SettingsRow>
        )}

        <SettingsRow as="label" label={t.guest.ttlLabel}>
          <select className="input" value={ttl} onChange={(e) => setTtl(Number(e.target.value))} disabled={busy}>
            {ttlOptions.map((o) => (
              <option key={o.seconds} value={o.seconds}>
                {t.guest[o.key]}
              </option>
            ))}
            {/* D-18 — a durable link, for any kind: doesn't expire, only revoke closes it. */}
            <option value={STANDING_SENTINEL}>{t.guest.ttlStanding}</option>
          </select>
        </SettingsRow>
        <p className="operator__hint mono">{t.guest.limitation}</p>

        {/* Standing: a required name identifies this link in « Liens actifs » — and
            a prominent reminder of the ONE way to close it (since time no longer will). */}
        {standing && (
          <>
            <SettingsRow as="label" label={t.guest.standingNameLabel}>
              <input
                className="input"
                value={standingLabel}
                onChange={(e) => setStandingLabel(e.target.value)}
                placeholder={t.guest.standingNamePlaceholder}
                disabled={busy}
                maxLength={60}
              />
            </SettingsRow>
            <StatusMessage tone="info" icon="warning-bold">
              {t.guest.standingHint}
            </StatusMessage>
          </>
        )}

        {/* E-38 — per-guest locale: rides every kind, not just standing. */}
        <SettingsRow as="label" label={t.guest.guestLangLabel}>
          <select className="input" value={guestLang} onChange={(e) => setGuestLang(e.target.value as GuestLangChoice)} disabled={busy}>
            <option value="household">{t.guest.guestLangDefault}</option>
            <option value="fr">FR</option>
            <option value="en">EN</option>
          </select>
        </SettingsRow>

        <div className="operator__inline-form">
          <button type="button" className="btn btn--primary" onClick={generate} disabled={busy}>
            <InlineIcon name="key-bold" /> {busy ? t.guest.generating : t.guest.generate}
          </button>
          {/* Aperçu: see exactly what this kind shows before sharing. Curated kinds
              open their scene with ?preview=<kind> (the server returns the curated
              payload for an operator); showcase IS the real hub, so open /board. */}
          <button
            type="button"
            className="btn"
            onClick={() => {
              const path = KINDS.find((x) => x.kind === kind)?.path ?? '/board'
              navigate(kind === 'showcase' ? '/board' : `${path}?preview=${kind}`)
            }}
            disabled={busy}
          >
            <InlineIcon name="magnifying-glass-bold" /> {t.shareMode.preview}
          </button>
        </div>

        {err && <StatusMessage tone="error">{err}</StatusMessage>}

        {link && (
          <div className="operator__guest-link">
            <p className="operator__hint mono">
              {t.guest.linkReady} {linkStanding && <Chip selected>{t.guest.noExpiry}</Chip>}
            </p>
            <input className="input mono" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={t.guest.title} />
            <div className="operator__inline-form">
              <button type="button" className="btn" onClick={copy}>
                <InlineIcon name="link-bold" /> {copied ? t.guest.copied : t.guest.copy}
              </button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button type="button" className="btn" onClick={share}>
                  <InlineIcon name="arrow-right-bold" /> {t.guest.share}
                </button>
              )}
            </div>
            {/* A QR by the door (#35): scan the link off the wall tablet, or print
                it to tape on the fridge. White tile so it scans on any theme. */}
            <QrCode value={link} />
          </div>
        )}

        {/* « Ce que j'ai partagé » — ONE list of everything handed out (C, 2026-09-29):
            the still-live links (each « Révoquer », §509) and the /partage copies sent
            out (each « Retirer »). It was two lists stacked one under the other, and
            « what have I given away? » is one question. Hidden when empty (calm). */}
        {subTab === 'phone' && <SharedOutList />}
      </OperatorSection>

      {/* The two "things people sent us" buckets — both hidden until one arrives, so
          they never add noise. Infos (intake forms) and Messages (boîte aux lettres). */}
      <IntakeReview help={help} />
      <PostboxReview help={help} />

      {/* D-19 — the wifi gap link (goToGap) scrolls here instead of navigating. */}
      <div id={SHARE_INFO_EDITOR_ID}>
        <ShareInfoEditor help={help} />
      </div>
        </>
      )}
    </>
  )
}

// « Mes partages » — the snapshot shares this household handed out via a /partage link
// (recipe/event/routine/family, migration 0102). One row each with « Retirer » (DELETE
// /api/share → the link dies + its media copies are freed). Hidden when empty (calm),
// mirroring ActiveLinksList. Distinct from the guest-link ledger above: those are typed
// read-only sessions into THIS household; these are one-time COPIES sent OUT.
const SHARE_KIND_ICON: Record<ShareKind, IconName> = {
  recipe: 'book-open-bold',
  event: 'calendar-blank-bold',
  routine: 'baby-bold',
  family: 'user-bold',
}

// What SharedOutList hands its rows: one withdrawal at a time, and one line for how it ended.
interface RowsWithdraw {
  busy: boolean
  withdraw: (send: () => Promise<unknown>, key: readonly string[], done: 'revoked' | null) => Promise<void>
}

function ShareRows({ shares, busy, withdraw }: { shares: ShareLedgerEntry[] } & RowsWithdraw) {
  const t = useT()
  const { lang } = useLang()
  const confirm = useConfirm()
  if (shares.length === 0) return null
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'

  async function revoke(id: string) {
    if (!(await confirm({ message: t.shareLink.revokeConfirm, confirmLabel: t.shareLink.revoke, tone: 'danger' }))) return
    // A 404 = the copy is already gone, which is what was asked: the refetch drops the row.
    const send = () =>
      revokeShare(id).catch((err: unknown) => {
        if (!isStatus(err, 404)) throw err
      })
    await withdraw(send, SHARES_KEY, null)
  }

  return (
    <>
        {shares.map((s) => (
          <li key={s.id} className="meal-slots__row">
            <span className="meal-slots__name">
              <InlineIcon name={SHARE_KIND_ICON[s.kind]} />{' '}
              <strong>{s.label || t.shareLink.kinds[s.kind]}</strong>
              {s.expiresAt != null && (
                <span className="mono meal-slots__label">
                  {' · '}
                  {t.shareLink.expiresOn(
                    new Date(s.expiresAt * 1000).toLocaleDateString(loc, { day: 'numeric', month: 'short' }),
                  )}
                </span>
              )}
            </span>
            <button type="button" className="btn btn--ghost mono" disabled={busy} onClick={() => void revoke(s.id)}>
              <InlineIcon name="x-bold" /> {t.shareLink.revoke}
            </button>
          </li>
        ))}
    </>
  )
}

// One row per still-live minted link (guests table, §509) with « Révoquer ». A revoke
// POSTs guest-links → resolveActor rejects the token at once (reads AND writes die),
// then the list refetches. Hidden entirely when there are no live links (calm).
interface GuestLinkRow {
  id: string
  kind: GuestKind
  target_key: string | null
  standing: number
  label: string | null
  created_at: number
  expires_at: number
}

function LinkRows({ links, busy, withdraw }: { links: GuestLinkRow[] } & RowsWithdraw) {
  const t = useT()
  const { lang } = useLang()
  const confirm = useConfirm()
  if (links.length === 0) return null
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const kindLabel = (k: GuestKind) => t.guest[KINDS.find((x) => x.kind === k)?.labelKey ?? 'kindShowcase']
  async function revoke(id: string, standing: boolean) {
    // D-18 — a standing link is the only kind whose SOLE stop is this button (no TTL
    // is coming to close it), so a confirm gate matches every other danger-tone delete
    // in this codebase; an ordinary time-boxed link keeps the old one-tap revoke.
    if (standing && !(await confirm({ message: t.guest.revokeStandingConfirm, confirmLabel: t.guest.revoke, tone: 'danger' })))
      return
    await withdraw(() => api('guest-links', { method: 'POST', body: { revokeId: id } }), GUEST_LINKS_KEY, 'revoked')
  }
  return (
    <>
        {links.map((l) => (
          <li key={l.id} className="meal-slots__row">
            <span className="meal-slots__name">
              <strong>
                {kindLabel(l.kind)}
                {l.label ? ` — ${l.label}` : ''}
              </strong>
              <span className="mono meal-slots__label">
                {' · '}
                {l.standing ? (
                  <Chip selected>{t.guest.noExpiry}</Chip>
                ) : (
                  <>
                    {t.guest.linkExpiresPrefix}{' '}
                    {new Date(l.expires_at * 1000).toLocaleString(loc, {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </>
                )}
              </span>
            </span>
            <button
              type="button"
              className="btn btn--ghost mono"
              disabled={busy}
              onClick={() => void revoke(l.id, !!l.standing)}
            >
              <InlineIcon name="x-bold" /> {t.guest.revoke}
            </button>
          </li>
        ))}
    </>
  )
}

// « Ce que j'ai partagé » — the ONE list (C, 2026-09-29): the live links first (a live
// session into this household is the thing most worth withdrawing), then the copies
// sent out. Each row keeps its own withdrawal — a link is REVOKED (the token dies at
// once), a copy is RETIRED (the /partage page dies, its media copies are freed).
//
// Nothing shared renders nothing, but only once BOTH reads have said so: a failed one used
// to look the same, and hid a live link together with its « Révoquer » (2026-12-26). The two
// reads share one wait and one retry, which asks again only for what failed.
//
// A withdrawal that failed says so, network down included: both catches were empty, and the
// button simply came back while the link still opened (2027-01-01). Online-only on purpose:
// a revoke queued in the outbox would look done while the link is still alive.
function SharedOutList() {
  const t = useT()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<'revoked' | 'failed' | null>(null)
  const linksQ = useQuery({ queryKey: GUEST_LINKS_KEY, queryFn: () => api<{ links: GuestLinkRow[] }>('guest-links') })
  const sharesQ = useShares()
  const links = linksQ.data?.links ?? []
  const shares = sharesQ.data?.shares ?? []
  const missing = [linksQ, sharesQ].filter((q) => q.data === undefined)
  const failed = missing.filter((q) => q.isError)
  const retry = () => failed.forEach((q) => void q.refetch())
  const wait = missing.length > 0 ? loadStateOf({ data: undefined, isError: failed.length > 0, refetch: retry }, { shape: 'row', count: 1 }) : null
  const hasRows = links.length > 0 || shares.length > 0
  // The last row takes its line with it: a link minted later must not open on « Lien révoqué ».
  useEffect(() => {
    if (!hasRows) setOutcome(null)
  }, [hasRows])
  const withdraw: RowsWithdraw['withdraw'] = async (send, key, done) => {
    setBusy(true)
    setOutcome(null)
    try {
      await send()
      setOutcome(done)
      await qc.invalidateQueries({ queryKey: key })
    } catch (err) {
      // A 401 stays quiet: the auth-lost path owns that screen (lib/writeFailed).
      if (!isUnauthorized(err)) setOutcome('failed')
    } finally {
      setBusy(false)
    }
  }
  if (!wait && !hasRows) return null
  return (
    <div className="operator__guest-links">
      <h4 className="mono">{t.guest.sharedOut}</h4>
      <p className="operator__hint mono">{t.guest.sharedOutHint}</p>
      {hasRows && (
        <ul className="operator__list meal-slots">
          <LinkRows links={links} busy={busy} withdraw={withdraw} />
          <ShareRows shares={shares} busy={busy} withdraw={withdraw} />
        </ul>
      )}
      {outcome === 'revoked' && <StatusMessage tone="success">{t.guest.revoked}</StatusMessage>}
      {outcome === 'failed' && <StatusMessage tone="error">{t.common.saveFailed}</StatusMessage>}
      {wait}
    </div>
  )
}

// The few free-text facts a "Babysitter" / "Welcome" link surfaces (migration 0072):
// wifi, house rules, bin day. Stored on the household; read by /api/guest/window.
interface ShareFields {
  wifiSsid: string
  wifiPassword: string
  houseRules: string
  binDay: string
}
type ShareKey = keyof ShareFields

function ShareInfoEditor({ help }: { help?: HelpMode | undefined }) {
  const t = useT()
  const write = useWrite()
  const household = useQuery({
    queryKey: HOUSEHOLD_KEY,
    queryFn: () => api<Partial<Record<ShareKey, string | null>>>('household'),
  })
  // Only what was TYPED lives here; every other field reads the household. So a late
  // seed or a background refetch fills the untouched fields and can never overwrite a
  // keystroke (lost on a slow phone, 2026-09-08), and a save sends the touched keys
  // alone: it used to send all four, and one edit after a failed read wiped the other
  // three on the server (2026-12-26).
  const [edits, setEdits] = useState<Partial<ShareFields>>({})
  // What the last saves sent: an edit equal to it has nothing left to send.
  const [landed, setLanded] = useState<Partial<ShareFields>>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const touched = Object.keys(edits) as ShareKey[]
  const unsent = touched.filter((k) => edits[k] !== landed[k])
  const saved = touched.length > 0 && unsent.length === 0
  const value = (k: ShareKey) => edits[k] ?? household.data?.[k] ?? ''
  const readFailed = household.data === undefined && household.isError

  const set = (k: ShareKey) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const next = e.target.value
    setEdits((f) => ({ ...f, [k]: next }))
    setFailed(false)
  }

  async function save() {
    if (saving || unsent.length === 0) return
    const body: Partial<ShareFields> = Object.fromEntries(unsent.map((k) => [k, edits[k]]))
    setSaving(true)
    setFailed(false)
    try {
      // Through useWrite: the Wi-Fi / house-rules block a sitter reads is ordinary
      // household content, so an edit saved offline queues instead of being dropped.
      await write('household', { method: 'PATCH', body, affectedKeys: [HOUSEHOLD_KEY] })
      setLanded((l) => ({ ...l, ...body }))
    } catch (err) {
      // A 401 stays quiet: the auth-lost path owns that screen (lib/writeFailed).
      if (!isUnauthorized(err)) setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <OperatorSection title={t.shareMode.editorTitle} help={help} helpKey="guest">
      <p className="operator__hint mono">{t.shareMode.editorHint}</p>
      {readFailed && <LoadError onRetry={() => void household.refetch()} />}
      {/* Four blanks after a failed read would say « nothing saved ». Text already typed
          stays on screen, though: the read failing is no reason to take it away. */}
      {(!readFailed || touched.length > 0) && (
        <>
          <SettingsRow as="label" label={t.shareMode.wifiNetwork}>
            <input className="input" value={value('wifiSsid')} onChange={set('wifiSsid')} autoComplete="off" />
          </SettingsRow>
          <SettingsRow as="label" label={t.shareMode.wifiPassword}>
            <input className="input mono" value={value('wifiPassword')} onChange={set('wifiPassword')} autoComplete="off" />
          </SettingsRow>
          <SettingsRow as="label" label={t.shareMode.binDay}>
            <input className="input" value={value('binDay')} onChange={set('binDay')} autoComplete="off" />
          </SettingsRow>
          <SettingsRow as="label" label={t.shareMode.houseRules}>
            <textarea className="input" value={value('houseRules')} onChange={set('houseRules')} rows={3} />
          </SettingsRow>
          <Cluster>
            <button type="button" className="btn" onClick={save} disabled={saving || unsent.length === 0}>
              <InlineIcon name="check-bold" /> {saved ? t.shareMode.saved : t.common.save}
            </button>
            {failed && <StatusMessage tone="error">{t.common.saveFailed}</StatusMessage>}
          </Cluster>
        </>
      )}
    </OperatorSection>
  )
}

// « Diffuser au salon » — set up a TV face for the living room. Pick the face, mint the
// right credential, then either cast from Chrome (the bonus one-tap, only on a Chromium
// device) or — the path that works for EVERYONE since iOS can't START a cast — open the
// link/QR once in any TV browser so it holds the screen:
//   board   → the full board     — a PERMANENT, revocable read-only DISPLAY device
//   ambient → the screensaver    — the same permanent display device (/cast?scene=ambient)
//   welcome → the visitor window — a time-boxed WELCOME guest link (24 h), /welcome
// board/ambient ride a display DEVICE token (never expires; killed from the paired-
// devices list, Réglages ▸ Système ▸ Appareils & accès); they read board+meals+recipes+household, which a
// kiosk-scope device can. welcome needs the guest-curated /welcome window → guest token.
type CastScene = 'board' | 'ambient' | 'welcome'
const CAST_SCENES: Record<
  CastScene,
  { cred: 'display' | 'guest'; kind?: GuestKind; link: (origin: string, token: string, hh: string) => string }
> = {
  board: {
    cred: 'display',
    link: (o, tk, hh) => `${o}/cast?display=${encodeURIComponent(tk)}&hh=${encodeURIComponent(hh)}`,
  },
  ambient: {
    cred: 'display',
    link: (o, tk, hh) => `${o}/cast?scene=ambient&display=${encodeURIComponent(tk)}&hh=${encodeURIComponent(hh)}`,
  },
  welcome: { cred: 'guest', kind: 'welcome', link: (o, tk) => `${o}/welcome?guest=${encodeURIComponent(tk)}` },
}

function CastTvSection({ help }: { help?: HelpMode | undefined }) {
  const o18n = useOperatorT()
  const t = useT()
  // Minting a link is operator-only — a read-only guest can't hand out access.
  const ro = isGuest()
  const [scene, setScene] = useState<CastScene>('board')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // The raw token (the sender needs it) + householdId (a display link carries it so the
  // TV can stash the device token); the shareable link is derived from both.
  const [token, setToken] = useState<string | null>(null)
  const [hh, setHh] = useState('')
  // A display scene also gets a short, hand-typeable /tv/<code> link (the easy TV path).
  const [shortCode, setShortCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [casting, setCasting] = useState(false)
  // Show the one-tap cast button only where the Web Sender can actually run (Chrome
  // desktop/Android, with an App ID configured) — never on iOS.
  const canCast = castSenderPossible()
  if (ro) return null
  const cfg = CAST_SCENES[scene]
  const link = token ? cfg.link(window.location.origin, token, hh) : null
  // The short TV link — the path we lead with, since a TV remote can't type the long one.
  const shortLink = shortCode ? `${window.location.origin}/tv/${shortCode}` : null

  // Mint the scene's credential. A display scene creates a PERMANENT revocable device
  // (pair/devices mintDisplay) and returns its token + householdId; welcome mints a 24 h
  // guest token. NOTE: this runs in the OPERATOR's browser — we never call setDeviceToken
  // here (that would turn THIS device into the display); we only hand the token to the
  // link/QR for the TV to stash.
  async function mint(): Promise<{ token: string; hh: string }> {
    if (cfg.cred === 'display') {
      const label = `${o18n.castDisplayLabel} — ${scene === 'ambient' ? o18n.castSceneAmbient : o18n.castSceneBoard}`
      const res = await api<{ token: string; householdId: string; shortCode?: string }>('pair/devices', {
        method: 'POST',
        body: { mintDisplay: true, label, scene },
      })
      setToken(res.token)
      setHh(res.householdId)
      setShortCode(res.shortCode ?? null)
      return { token: res.token, hh: res.householdId }
    }
    const res = await api<{ guestToken: string }>('guest/start', {
      method: 'POST',
      body: { kind: cfg.kind, ttlSeconds: 24 * 3600 },
    })
    setToken(res.guestToken)
    setHh('')
    setShortCode(null)
    return { token: res.guestToken, hh: '' }
  }

  function chooseScene(s: CastScene) {
    setScene(s)
    setToken(null) // a token minted for the old scene's link no longer matches it
    setHh('')
    setShortCode(null)
    setCopied(false)
    setErr(null)
  }

  async function generate() {
    if (busy) return
    setBusy(true)
    setErr(null)
    setCopied(false)
    try {
      await mint()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // One-tap cast (Chrome only): ensure a token, then open the device picker + launch the
  // receiver, handing it the token, scene, and (for a display) the device flag + hh. Any
  // failure (cancelled picker, non-Chrome) falls back to the link/QR below.
  async function castNow() {
    if (casting) return
    setCasting(true)
    setErr(null)
    try {
      const minted = token ? { token, hh } : await mint()
      await castToSalon(minted.token, scene, cfg.cred === 'display', minted.hh)
    } catch {
      setErr(o18n.castFailed)
    } finally {
      setCasting(false)
    }
  }

  async function copy(value: string | null) {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      /* clipboard blocked — the link is shown for manual copy */
    }
  }

  return (
    <OperatorSection title={o18n.castTitle} help={help} helpKey="guest">
      <p className="operator__hint mono">{o18n.castIntro}</p>
      <SettingsRow as="label" label={o18n.castSceneLabel}>
        <select className="input" value={scene} onChange={(e) => chooseScene(e.target.value as CastScene)} disabled={busy}>
          <option value="board">{o18n.castSceneBoard}</option>
          <option value="ambient">{o18n.castSceneAmbient}</option>
          <option value="welcome">{o18n.castSceneWelcome}</option>
        </select>
      </SettingsRow>
      <p className="operator__hint mono">{o18n.castSceneHint[scene]}</p>
      <div className="operator__inline-form">
        {canCast && (
          <button type="button" className="btn btn--primary" onClick={castNow} disabled={casting}>
            <InlineIcon name="key-bold" /> {casting ? o18n.castNowBusy : o18n.castNow}
          </button>
        )}
        <button type="button" className={`btn${canCast ? '' : ' btn--primary'}`} onClick={generate} disabled={busy}>
          <InlineIcon name="link-bold" /> {busy ? t.guest.generating : o18n.castGenerate}
        </button>
      </div>
      {canCast && <p className="operator__seg-hint mono">{o18n.castNowHint}</p>}
      {err && <StatusMessage tone="error">{err}</StatusMessage>}
      {link && (
        <div className="operator__guest-link">
          {/* Lead with the short /tv/<code> link — the only one typeable on a TV remote. */}
          {shortLink && (
            <>
              <p className="operator__hint mono">{o18n.castShortReady}</p>
              <input
                className="input mono"
                readOnly
                value={shortLink}
                onFocus={(e) => e.target.select()}
                aria-label={o18n.castShortLink}
              />
              <div className="operator__inline-form">
                <button type="button" className="btn btn--primary" onClick={() => void copy(shortLink)}>
                  <InlineIcon name="link-bold" /> {copied ? t.guest.copied : t.guest.copy}
                </button>
              </div>
              {/* Scan off the wall tablet, or just type the short link on the TV. */}
              <QrCode value={shortLink} />
              <p className="operator__seg-hint mono">{o18n.castShortHint}</p>
            </>
          )}
          <p className="operator__hint mono">{shortLink ? o18n.castFullLink : o18n.castReady}</p>
          <input
            className="input mono"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
            aria-label={o18n.castTitle}
          />
          <div className="operator__inline-form">
            <button type="button" className="btn" onClick={() => void copy(link)}>
              <InlineIcon name="link-bold" /> {copied ? t.guest.copied : t.guest.copy}
            </button>
          </div>
          {/* No short link (welcome scene): the long link is the one to scan/copy. */}
          {!shortLink && <QrCode value={link} />}
          <ol className="operator__hint mono">
            <li>{o18n.castStep1}</li>
            <li>{o18n.castStep2}</li>
            <li>{o18n.castStep3}</li>
          </ol>
          <p className="operator__seg-hint mono">{o18n.castCaveat}</p>
        </div>
      )}
    </OperatorSection>
  )
}

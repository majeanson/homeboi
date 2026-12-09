import { dealsKey, FLYERS_KEY } from '../lib/queryKeys'
import { IconButton } from './IconButton'
import { SearchField } from './SearchField'
import { Loading } from './Fallback'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from './EmptyState'
import { StatusMessage } from './StatusMessage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, isStatus } from '../lib/api'
import { useLang, useT } from '../i18n'
import { FlyerViewer } from './FlyerViewer'
import { DealCard } from './DealCard'
import { Chip } from './Chip'
import { Icon, InlineIcon } from './Icon'
import { SceneHead } from './SceneHead'
import { SubTabs } from './SubTabs'
import { type Deal, type FlyerSummary } from '../lib/deals'
import { ensureListLine, stageDeal, type AddedTo } from '../lib/picks'
import { useBoardData } from '../lib/queryHooks'
import { useEscapeKey } from '../lib/sceneNav'
import { useTabParam } from '../lib/tabParam'
import { useOnline } from '../lib/online'
import { Img } from './Img'

// Standalone flyer/deals browser: search what's on sale near the household this
// week and add items straight to the shared list (or open the full flyer and add
// from there). Same /api/deals lookup as the price-match proof sheet, but query-
// driven instead of pinned to one list item — its own route (/liste/circulaires)
// reached from the Liste page, so it's a full-screen scene with native back, not
// a sheet stacked over the list. Read-only; degrades to a clear message on
// nothing / no postal.

// A few common Québec grocery staples to seed browsing with no typing. Flipp
// search is bilingual-tolerant, but show the suggestions in the UI language.
const STAPLES: Record<'fr' | 'en', string[]> = {
  fr: ['lait', 'pain', 'œufs', 'poulet', 'bœuf haché', 'fromage', 'pommes', 'bananes', 'café', 'yogourt'],
  en: ['milk', 'bread', 'eggs', 'chicken', 'ground beef', 'cheese', 'apples', 'bananas', 'coffee', 'yogurt'],
}

// A store flyer is either in effect now or published for a future week (Flipp puts
// next week's out ~1-2 days early). The split lets you open the upcoming one to
// prepare next week's list before it's even live.
function flyerWhen(f: FlyerSummary, now: number): 'current' | 'upcoming' {
  const vf = f.validFrom ? Date.parse(f.validFrom) : NaN
  return !Number.isNaN(vf) && vf > now ? 'upcoming' : 'current'
}

// "11 juin – 17 juin" — the run dates the cashier checks, in the UI language.
function fmtRange(f: FlyerSummary, lang: 'fr' | 'en'): string {
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const opt = { month: 'short', day: 'numeric' } as const
  const from = f.validFrom ? new Date(f.validFrom).toLocaleDateString(loc, opt) : ''
  const to = f.validTo ? new Date(f.validTo).toLocaleDateString(loc, opt) : ''
  if (from && to) return `${from} – ${to}`
  return to || from || ''
}

export function DealsBrowser({ onClose }: { onClose: () => void }) {
  const t = useT()
  const { lang } = useLang()
  const qc = useQueryClient()
  // This scene lives OUTSIDE HubLayout, so nothing else fills the ['board'] cache
  // here. The add/stage paths dedupe against that cache (matchListItem) — on a
  // cold start (opening /liste/circulaires directly) it would read an empty list
  // and duplicate every add. Subscribing loads it before the first tap.
  useBoardData()
  // Two ways to browse: by article (search) or by magasin (open a store's flyer).
  // Held in the URL (?view=) so the chosen tab survives a remount and is shareable.
  const [mode, setMode] = useTabParam('view', 'item', ['item', 'store'] as const)
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [flyer, setFlyer] = useState<{ id: number; itemId: number | null; merchant: string; logo?: string | null; premium?: boolean | undefined } | null>(null)
  const [store, setStore] = useState<string | null>(null)
  // Product name → what the add did: the EXISTING line it rode on, or null when
  // it made a new one (or the add is still in flight). Keyed by the flyer's
  // product name (what the card shows); the value is the list line, which is
  // usually a DIFFERENT, generic word.
  const [added, setAdded] = useState<Map<string, AddedTo>>(new Map())
  const [staged, setStaged] = useState<Map<string, AddedTo>>(new Map())
  // SYNCHRONOUS mirrors of the two maps, and the re-entry guard. setState is
  // async: two taps in the same frame both read the pre-update map, so guarding
  // on state alone still fires two writes. The refs are the source of truth; the
  // state copies exist only to re-render. One add per product name per session —
  // a re-tap answers from memory instead of re-running the match, which is what
  // used to flip « Ajouté à la liste » into « Sur « pommes » » (and could even
  // re-CREATE a line the household had just deleted).
  const addedRef = useRef(new Map<string, AddedTo>())
  const stagedRef = useRef(new Map<string, AddedTo>())
  // The deal lookup is online-only (a live Flipp query, retry: false, nothing
  // cached for an unseen term) — firing it offline is a doomed request that lands
  // as a fake "no deals". Disable the submit + staple chips and say why instead
  // (the same useOnline pattern the other online-only controls follow).
  const online = useOnline()
  // Esc leaves the scene — but not while the full flyer is open over it (that
  // overlay owns Esc), so one keypress doesn't pop both layers.
  useEscapeKey(onClose, !flyer)

  // Day-scoped cache, shared with the price-match sheet's ['deals', q, day] key —
  // so a term browsed here is instant if matched there (and vice-versa).
  const dayKey = new Date().toISOString().slice(0, 10)
  const now = Date.now()
  const dealsQ = useQuery({
    queryKey: dealsKey(query, dayKey),
    // Longer than api()'s 20s default: the server walks up to several Flipp
    // searches (one per term) sequentially, which can outrun that on its own.
    queryFn: () => api<{ deals: Deal[] }>(`deals?q=${encodeURIComponent(query)}`, { timeoutMs: 45_000 }),
    staleTime: 60 * 60 * 1000,
    retry: false,
    enabled: query.length > 0,
  })
  const deals = dealsQ.data?.deals ?? null
  // Store flyers near the household — only fetched when the "Par magasin" tab is on.
  const flyersQ = useQuery({
    queryKey: [...FLYERS_KEY, dayKey],
    queryFn: () => api<{ flyers: FlyerSummary[] }>('flyers'),
    staleTime: 60 * 60 * 1000,
    retry: false,
    enabled: mode === 'store',
  })
  const storeFlyers = flyersQ.data?.flyers ?? null
  const state: 'start' | 'loading' | 'ok' | 'empty' | 'noPostal' | 'error' = !query
    ? 'start'
    : dealsQ.isLoading
      ? 'loading'
      : dealsQ.error
        ? isStatus(dealsQ.error, 400)
          ? 'noPostal'
          : 'error'
        : deals && deals.length
          ? 'ok'
          : 'empty'

  function search(q: string) {
    const v = q.trim()
    setInput(v)
    setStore(null)
    setQuery(v)
  }

  // The grocery line a browsed deal belongs to. Searching BY ITEM, that's the
  // generic thing the user looked up ("oeufs") — never the flyer's specific product
  // ("Oeuf blanc sélection") — so the deal rides on the recurring item and the
  // quick-add suggestions stay generic. Browsing a whole store flyer has no such
  // search concept, so there the product name is the best we have.
  const lineName = (productName: string) => (mode === 'item' && query.trim() ? query.trim() : productName)

  async function addToList(name: string): Promise<AddedTo> {
    // Re-tap (the button is inert once done, but a second tap can land before the
    // re-render): the answer it already has, never a second write.
    if (addedRef.current.has(name)) return addedRef.current.get(name) ?? null
    addedRef.current.set(name, null)
    setAdded(new Map(addedRef.current))
    // Reuse-not-duplicate: an existing line (by name, synonym, or the generic line
    // contained in the flyer product name) is kept — a checked one comes back to
    // buy — and only a true miss inserts. writeWith inside, so an offline add
    // queues + replays; it lives under BOARD_KEY. The server runs the same match
    // before inserting, so a cold cache can't duplicate either.
    // A store-flyer product name (not a searched word) lands as its calm generic name.
    const on = await ensureListLine(qc, lineName(name), { fromFlyer: lineName(name) === name })
    addedRef.current.set(name, on)
    setAdded(new Map(addedRef.current))
    return on
  }

  // Add a deal to the list in one tap — it attaches the deal to its grocery line
  // (the recurring item, reusing an existing line or adding one), which both shows
  // it on the list row and flows it to the cashier. Persisted server-side, so it's
  // there on any device.
  async function stage(deal: Deal): Promise<AddedTo> {
    if (stagedRef.current.has(deal.name)) return stagedRef.current.get(deal.name) ?? null
    stagedRef.current.set(deal.name, null)
    setStaged(new Map(stagedRef.current))
    const on = await stageDeal(qc, lineName(deal.name), deal)
    stagedRef.current.set(deal.name, on)
    setStaged(new Map(stagedRef.current))
    return on
  }

  const stores = deals ? [...new Set(deals.map((d) => d.merchant).filter(Boolean))].sort() : []
  const shown = (deals ?? []).filter((d) => !store || d.merchant === store)
  const bestKey = shown.find((d) => d.unitPrice != null)

  return (
    <div className="scene" aria-label={t.shop.browseTitle}>
      {/* In-store scene, outside HubLayout: opt into the shared offline/stale bar
          (shop seam #2) so a dead in-store signal reads as "not live". */}
      {/* No subtitle: « Cherche un article en aubaine cette semaine » said exactly what
          the field's own placeholder and the empty state right below it (« Cherche un
          article, ou touche une suggestion » — which ALSO explains the chips) already
          say, and it said it in the header on every visit, results included. LEAN #8. */}
      <SceneHead
        title={t.shop.browseTitle}
        card="deals"
        onClose={onClose}
        closeLabel={t.shop.close}
        offline
      />

      <div className="scene__body">

        {/* Mode switch (search vs browse-a-store) — a segmented control, not chips,
            so it doesn't read as another filter row above the actual filters. */}
        <SubTabs
          className="deal-tabs"
          ariaLabel={t.shop.browseTitle}
          value={mode}
          onSelect={setMode}
          options={[
            { key: 'item', label: t.shop.byItem, icon: 'magnifying-glass-bold' },
            { key: 'store', label: t.shop.byStore, icon: 'storefront-bold' },
          ]}
        />

        {mode === 'item' && (
          <>
        <form
          className="deals-search"
          onSubmit={(e) => {
            e.preventDefault()
            search(input)
          }}
        >
          {/* Inside the <form>, Enter is the form's submit — no onSubmit here. */}
          <SearchField value={input} onChange={setInput} placeholder={t.shop.search} ariaLabel={t.shop.search} />
          <IconButton icon="magnifying-glass-bold" label={t.shop.search} type="submit" variant="solid" disabled={!input.trim() || !online} />
        </form>
        {/* The quiet why, right where the disabled controls sit. */}
        {!online && <StatusMessage>{t.shop.searchOffline}</StatusMessage>}

        <div className="deal-stores mono">
          {STAPLES[lang].map((s) => (
            <Chip key={s} selected={query === s} onClick={() => search(s)} disabled={!online}>
              {s}
            </Chip>
          ))}
        </div>

        {state === 'start' && <EmptyState>{t.shop.browseStart}</EmptyState>}
        {state === 'loading' && <Loading>{t.shop.searching}</Loading>}
        {state === 'empty' && <EmptyState>{t.shop.none}</EmptyState>}
        {state === 'noPostal' && (
          // Not a dead-end: jump straight to Réglages ▸ Magasinage to fix it.
          <EmptyState>
            {t.shop.noPostal}{' '}
            <Link to="/settings?tab=liste" className="btn btn--ghost mono">
              {t.shop.setPostal}
            </Link>
          </EmptyState>
        )}
        {/* A FAILED lookup is not "no deals" (shop seam #3): its own message + a
            retry, so a store-aisle timeout never masquerades as an empty flyer week. */}
        {state === 'error' && (
          <div className="deal-error">
            <StatusMessage tone="error">{t.shop.error}</StatusMessage>
            <button type="button" className="btn btn--ghost mono" onClick={() => void dealsQ.refetch()}>
              <InlineIcon name="arrow-clockwise-bold" /> {t.shop.retry}
            </button>
          </div>
        )}

        {state === 'ok' && stores.length > 1 && (
          <div className="deal-stores mono">
            <Chip selected={store === null} onClick={() => setStore(null)}>
              {t.shop.allStores}
            </Chip>
            {stores.map((s) => (
              <Chip key={s} selected={store === s} onClick={() => setStore(s)}>
                {s}
              </Chip>
            ))}
          </div>
        )}

        {state === 'ok' && (
          <ul className="deal-list">
            {shown.map((d, i) => (
              <DealCard
                key={d.id ?? i}
                deal={d}
                isBest={d === bestKey}
                added={added.has(d.name)}
                staged={staged.has(d.name)}
                addedTo={staged.get(d.name) ?? added.get(d.name) ?? null}
                onViewFlyer={(deal) => deal.flyerId != null && setFlyer({ id: deal.flyerId, itemId: deal.id, merchant: deal.merchant, logo: deal.logo, premium: deal.premium })}
                onAddToList={addToList}
                onStage={stage}
              />
            ))}
          </ul>
        )}
          </>
        )}

        {mode === 'store' && (
          <>
            {flyersQ.isLoading && <Loading>{t.shop.searching}</Loading>}
            {flyersQ.error &&
              (isStatus(flyersQ.error, 400) ? (
                <EmptyState>
                  {t.shop.noPostal}{' '}
                  <Link to="/settings?tab=liste" className="btn btn--ghost mono">
                    {t.shop.setPostal}
                  </Link>
                </EmptyState>
              ) : (
                // Same honesty as the by-item tab: a broken lookup says so + retries.
                <div className="deal-error">
                  <StatusMessage tone="error">{t.shop.error}</StatusMessage>
                  <button type="button" className="btn btn--ghost mono" onClick={() => void flyersQ.refetch()}>
                    <InlineIcon name="arrow-clockwise-bold" /> {t.shop.retry}
                  </button>
                </div>
              ))}
            {storeFlyers && storeFlyers.length === 0 && <EmptyState>{t.shop.none}</EmptyState>}
            {storeFlyers && storeFlyers.length > 0 && (
              <div className="flyer-stores">
                {storeFlyers.map((f) => {
                  const when = flyerWhen(f, now)
                  const range = fmtRange(f, lang)
                  return (
                    <button
                      key={f.flyerId}
                      type="button"
                      className="flyer-store"
                      onClick={() => setFlyer({ id: f.flyerId, itemId: null, merchant: f.merchant, logo: f.logo, premium: f.premium })}
                    >
                      {f.logo ? (
                        <Img className="flyer-store__logo" src={f.logo} alt="" loading="lazy" />
                      ) : (
                        <span className="flyer-store__logo flyer-store__logo--none" aria-hidden="true">
                          <Icon name="storefront-bold" size={20} />
                        </span>
                      )}
                      <span className="flyer-store__text">
                        <span className="flyer-store__name">{f.merchant}</span>
                        {range && <span className="flyer-store__dates mono">{range}</span>}
                      </span>
                      <span className={`flyer-store__when flyer-store__when--${when}`}>
                        {when === 'upcoming' ? t.shop.flyerUpcoming : t.shop.flyerThisWeek}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      {flyer && (
        <FlyerViewer
          flyerId={flyer.id}
          highlightId={flyer.itemId}
          title={flyer.merchant}
          logo={flyer.logo}
          premium={flyer.premium}
          onAddToList={addToList}
          onStage={stage}
          onClose={() => setFlyer(null)}
        />
      )}
    </div>
  )
}

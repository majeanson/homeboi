import { type ReactNode, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useLang, useT } from '../../i18n'
import { api } from '../../lib/api'
import { HeartButton } from '../HeartButton'
import { useLoves } from '../../lib/loves'
import { useKept } from '../../lib/useKept'
import { useHScroll } from '../../lib/hscroll'
import { type Recipe, type RecipeTagsData, RECIPE_TAGS_KEY, recipeImg, allTags, orderTags, tagOptions, recipeTotalMin, recipeLangAttr, tagColor } from '../../lib/recipes'
import { type Pill, type BuiltinKey, DEFAULT_PILLS, isBuiltinPill, isSortKey, pillKey, matchesCustom } from '../../lib/recipePills'
import { wash, tintInk, edge } from '../../lib/colors'
import { rankCookable, rankUseSoon, rankNeglected } from '../../lib/cookable'
import { withoutHeadings } from '../../lib/recipeSections'
import { formatDuration } from '../../lib/duration'
import { pictoFor } from '../../lib/picto'
import { todayLocalDay } from '../../lib/localDay'
import { InlineIcon } from '../Icon'
import { SearchField } from '../SearchField'
import { SubTabs, useTabPanel } from '../SubTabs'
import { Chip } from '../Chip'
import { EmptyState } from '../EmptyState'
import { type HelpMode } from '../../lib/helpMode'
import { Img } from '../Img'
import { MEAL_LAST_SERVED_KEY, type MealLastServed } from './types'

// The recipe book: search, tag chips, the configurable filter/sort PILLS, and the
// #11 collections browse layer — all flat in one view (no second-level sub-tabs).
// Owns all its filter state; the page hands in the data and the open callback.
//
// Pills are CONFIG-DRIVEN (Réglages ▸ Recettes → households.recipe_pills_json, read
// with the recipe-tags query). Built-ins: the stock-aware sorts ("Quoi cuisiner?",
// "À utiliser", "Oubliées"), the ≤30-min filter, "Favoris", "Récemment ajoutées";
// each can be hidden + reordered. Custom pills are operator-defined attribute
// filters (lib/recipePills.ts). SORTS are mutually exclusive (one orders the grid);
// FILTERS stack (AND). A pill whose data is absent (no low items, no favourites)
// simply doesn't show — config never forces a no-op chip.
//
// Collections (#11): an "Aa vs Collections" view toggle (`groupView`). "Aa" is a
// flat alphabetical list; "Collections" clusters the SAME filtered list into
// per-tag sections (untagged recipes fall under "Autres"), in the household's
// curated tag order. The toggle only re-arranges, never filters.
// `lastServed` (#12): recipe id → local-midnight day-seconds it was last cooked.
// The filter panel's id — one constant, so the button's aria-controls and the panel
// can't drift apart. Only ever ONE recipe book on screen, so a literal is honest.
const FILTERS_ID = 'recipe-filters'

export function RecipesTab({
  recipes,
  wait,
  lowItems,
  soonItems,
  listItems,
  onView,
  help,
}: {
  recipes: Recipe[]
  // What `loadStateOf` says while the book's read holds no data: « pas encore de recettes »
  // is only said once the server did.
  wait: ReactNode
  lowItems: string[]
  soonItems: string[]
  listItems: string[]
  onView: (r: Recipe) => void
  // Kitchen's page-level help mode — makes the "Recettes" heading and the
  // "Aa / Collections" toggle explainable in place while armed (lib/helpMode).
  help?: HelpMode
}) {
  const t = useT()
  const { lang } = useLang()
  const nav = useNavigate()
  const [recipeQuery, setRecipeQuery] = useKept('recipes.query', '')
  // #11 "Collections": flat alphabetical list ("Aa") vs grouped-by-collection.
  // A presentation toggle only — it never filters the set.
  const [groupView, setGroupView] = useKept('recipes.group', false)
  // Active tag filters, as lowercase keys. Empty = "Toutes" (no constraint).
  // Multi-select with AND semantics: a recipe must carry EVERY selected tag.
  const [tagFilter, setTagFilter] = useKept<string[]>('recipes.tags', [])
  const toggleTag = (tg: string) => {
    const key = tg.toLowerCase()
    setTagFilter((f) => (f.includes(key) ? f.filter((k) => k !== key) : [...f, key]))
  }
  // The active SORT pill (mutually exclusive — one orders the grid) and the set of
  // active FILTER pills (≤30 min / Favoris / custom — they stack, AND).
  const [sort, setSort] = useKept<string | null>('recipes.sort', null)
  // The two side-scrolling filter rows map the mouse wheel (lib/hscroll) — a desktop
  // otherwise cannot reach the pills past the edge (hscroll-rule.test.ts).
  const toolsScroll = useHScroll<HTMLDivElement>()
  const tagsScroll = useHScroll<HTMLDivElement>()
  const [filters, setFilters] = useKept<Set<string>>('recipes.filters', () => new Set())
  // The pills + tag chips used to sit permanently under the search, two wrapping
  // rows of chrome above the very recipes you came to look at. They're behind a
  // « Filtrer » button now: closed by default (NFR-CALM-1 — nothing populates the
  // page until you ask), and the button carries the count of what's active so a
  // narrowed list never looks unexplained while the panel is shut.
  const [filtersOpen, setFiltersOpen] = useKept('recipes.filtersOpen', false)
  const { lovedSet: loved, read: lovesRead } = useLoves()

  const canFastFilter = useMemo(() => recipes.some((r) => recipeTotalMin(r) != null), [recipes])
  // Per-tag household colours + the curated pill ORDER + the recipe-tab pill config
  // (migrations 0037 / 0045). Optional binding: undefined until the read lands.
  const tagsData = useQuery({ queryKey: RECIPE_TAGS_KEY, queryFn: () => api<RecipeTagsData>('recipe-tags') }).data
  const tagColors = tagsData?.colors
  const pills = useMemo<Pill[]>(() => tagsData?.pills ?? DEFAULT_PILLS, [tagsData?.pills])
  // The household's curated tag order (presets, or the built-in starters until
  // customized). Reordering these pills in Réglages reorders the chips + the #11
  // collection sections, since both iterate `tags`.
  const tagOrder = useMemo(() => tagOptions(tagsData?.presets ?? [], [], t.recipes.tagPresets), [tagsData?.presets, t.recipes.tagPresets])
  const tags = useMemo(() => orderTags(allTags(recipes), tagOrder), [recipes, tagOrder])

  // #12 « Oubliées »: recipe id → the local-midnight day it was last served, over the
  // WHOLE history (/api/meal-history?lastServed=1). Read here, not on the Kitchen
  // page: only this tab needs it. It was derived from /api/meals' 3-day `recent`
  // until 2026-11-14, so anything older read « jamais encore ».
  const servedQ = useQuery({
    queryKey: MEAL_LAST_SERVED_KEY,
    queryFn: () => api<MealLastServed>('meal-history?lastServed=1'),
  })
  const lastServed = useMemo(
    () => new Map((servedQ.data?.served ?? []).map((s) => [s.recipe_id, s.last_at] as const)),
    [servedQ.data],
  )
  const canNeglectFilter = lastServed.size > 0 && recipes.length > 1
  const canCookFilter = lowItems.length > 0 && recipes.length > 0
  const canUseSoonFilter = soonItems.length > 0 && recipes.length > 0

  // A pill shows when enabled AND its data makes it meaningful (no low items → no
  // "Quoi cuisiner?", no favourites → no "Favoris", etc.). Customs show with rules.
  const pillShown = (p: Pill): boolean => {
    if (p.off) return false
    if (isBuiltinPill(p)) {
      switch (p.k) {
        case 'cookable':
          return canCookFilter
        case 'useSoon':
          return canUseSoonFilter
        case 'fast':
          return canFastFilter
        case 'neglected':
          return canNeglectFilter
        case 'favorites':
          return loved.size > 0
        case 'recent':
          return recipes.length > 1
      }
    }
    // Before the hearts are read a « favori » rule matches nothing, and would empty the book.
    if (lovesRead.data === undefined && p.rules.some((c) => c.field === 'favorite')) return false
    return recipes.length > 0 && p.rules.length > 0
  }
  const shownPills = pills.filter(pillShown)

  // What is ACTUALLY on: a kept filter only counts while its pill is on screen, a kept
  // tag only while some recipe still carries it. The raw kept state outlives both —
  // un-heart the last favourite with « Favoris » on, rename a tag in Réglages, turn a
  // pill off — and it used to keep FILTERING (an empty book whose cause had no chip
  // left to untap) and kept COUNTING in the « Filtrer » badge. The kept values stay
  // as they are, so the filter comes back with its chip (a ❤ re-added).
  // Keyed on a string, so this memo (and shownRecipes after it) only re-runs when the
  // ACTIVE set changes, not on every render's fresh `shownPills` array.
  const activeKeyStr = shownPills
    .map(pillKey)
    .filter((k) => filters.has(k))
    .join('\n')
  const activePillKeys = useMemo(() => new Set(activeKeyStr ? activeKeyStr.split('\n') : []), [activeKeyStr])
  const activeTags = useMemo(() => {
    const have = new Set(tags.map((tg) => tg.toLowerCase()))
    return tagFilter.filter((k) => have.has(k))
  }, [tagFilter, tags])

  const shownRecipes = useMemo(() => {
    const q = recipeQuery.trim().toLowerCase()
    return recipes.filter((r) => {
      if (q && !(r.title.toLowerCase().includes(q) || r.ingredients.some((i) => i.toLowerCase().includes(q)))) return false
      // Tag chips mean different things per view: in the flat "Aa" list they
      // AND-FILTER (a recipe must carry every selected tag); in "Collections" they
      // instead pick WHICH collection sections to show (handled in `groups`), so
      // here we don't narrow the set — every section shows its full membership.
      if (!groupView && activeTags.length) {
        const rt = new Set((r.tags ?? []).map((tg) => tg.toLowerCase()))
        if (!activeTags.every((k) => rt.has(k))) return false
      }
      // Every active FILTER pill is an AND. Sorts (cookable/useSoon/neglected/
      // recent) order the grid elsewhere and never filter here.
      for (const p of pills) {
        if (!activePillKeys.has(pillKey(p))) continue
        if (isBuiltinPill(p)) {
          if (p.k === 'fast') {
            const tm = recipeTotalMin(r)
            if (!tm || tm > 30) return false
          } else if (p.k === 'favorites') {
            if (!loved.has(r.id)) return false
          }
        } else if (!matchesCustom(r, p, loved)) {
          return false
        }
      }
      return true
    })
  }, [recipes, recipeQuery, activeTags, groupView, pills, activePillKeys, loved])
  // Cookability: which staple each recipe is missing (out of stock + not on the
  // list), fewest first. The pill only surfaces when there's a low item to rank
  // against, so it never appears as a no-op.
  const ranked = useMemo(() => rankCookable(shownRecipes, lowItems, listItems), [shownRecipes, lowItems, listItems])
  const missingById = useMemo(() => new Map(ranked.map((r) => [r.recipe.id, r.missing])), [ranked])
  // "Use it up" ranking: which use-soon items each recipe would finish, most first.
  const rankedSoon = useMemo(() => rankUseSoon(shownRecipes, soonItems), [shownRecipes, soonItems])
  const usesById = useMemo(() => new Map(rankedSoon.map((r) => [r.recipe.id, r.uses])), [rankedSoon])
  // #12 "Oubliées": longest-since-served first. Offered only once we have ANY
  // serving history to order by AND more than one recipe. daysSince null = never.
  const today = todayLocalDay()
  const rankedNeglect = useMemo(
    () => rankNeglected(shownRecipes, lastServed, today),
    [shownRecipes, lastServed, today],
  )
  const daysSinceById = useMemo(
    () => new Map(rankedNeglect.map((r) => [r.recipe.id, r.daysSince])),
    [rankedNeglect],
  )
  // Default order is alphabetical ("Aa"); an active sort pill overrides it.
  const alphaOrder = useMemo(
    () => [...shownRecipes].sort((a, b) => a.title.localeCompare(b.title)),
    [shownRecipes],
  )
  // "Récemment ajoutées": newest first (by updatedAt — an import/edit bumps it).
  const recentOrder = useMemo(() => [...shownRecipes].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)), [shownRecipes])
  // Resolve the chosen sort to one whose pill is shown + enabled; else no sort.
  const activeSort = useMemo(() => {
    if (!sort) return null
    const p = pills.find((x) => isBuiltinPill(x) && x.k === sort)
    if (!p || p.off) return null
    const ok =
      sort === 'cookable'
        ? canCookFilter
        : sort === 'useSoon'
          ? canUseSoonFilter
          : sort === 'neglected'
            ? canNeglectFilter
            : sort === 'recent'
              ? recipes.length > 1
              : false
    return ok ? sort : null
  }, [sort, pills, canCookFilter, canUseSoonFilter, canNeglectFilter, recipes.length])
  const recipeOrder =
    activeSort === 'useSoon'
      ? rankedSoon.map((r) => r.recipe)
      : activeSort === 'cookable'
        ? ranked.map((r) => r.recipe)
        : activeSort === 'neglected'
          ? rankedNeglect.map((r) => r.recipe)
          : activeSort === 'recent'
            ? recentOrder
            : alphaOrder
  // "Collections" view: cluster the SAME ordered/filtered list into per-tag
  // sections (a recipe with several tags appears in each), untagged ones under
  // "Autres". Null unless grouping is on AND there are tags to group by.
  // The Aa · Collections tabs show only when there is something to group by (review #33).
  const arrangeTabs = recipes.length > 0 && tags.length > 0
  const recPanel = useTabPanel(groupView ? 'collections' : 'aa')
  const groups = useMemo(() => {
    if (!groupView || tags.length === 0) return null
    // Selected tag chips pick which collection sections to show (a UNION of those
    // collections). No selection = every collection, in curated order. Untagged
    // "Autres" only joins when nothing's selected (it isn't a collection you'd pick).
    const visibleTags = activeTags.length ? tags.filter((tag) => activeTags.includes(tag.toLowerCase())) : tags
    const byTag = visibleTags
      .map((tag) => {
        const key = tag.toLowerCase()
        return { tag, items: recipeOrder.filter((r) => (r.tags ?? []).some((tg) => tg.toLowerCase() === key)) }
      })
      .filter((g) => g.items.length > 0)
    const untagged = activeTags.length ? [] : recipeOrder.filter((r) => !(r.tags ?? []).length)
    return { byTag, untagged }
  }, [groupView, tags, recipeOrder, activeTags])

  // One recipe card — shared by the flat grid and the grouped sections. The ❤
  // favorite (#21) is a sibling overlay of the card button, never nested in it.
  // The subtitle reflects the active SORT (ready/missing, uses, last-seen).
  const renderCard = (r: Recipe) => {
    const img = recipeImg(r.image)
    const missing = missingById.get(r.id) ?? []
    const uses = usesById.get(r.id) ?? []
    const nIngs = withoutHeadings(r.ingredients).length
    const totalMin = recipeTotalMin(r)
    return (
      <div key={r.id} className="recipe-card-wrap" lang={recipeLangAttr(r.lang, lang)}>
        <button type="button" className="recipe-card surface" onClick={() => onView(r)}>
          <span className="recipe-card__thumb" aria-hidden="true">
            {img ? <Img src={img} alt="" loading="lazy" /> : <span className="recipe-card__noimg">{pictoFor(r.title, '🍳')}</span>}
          </span>
          <span className="recipe-card__title">{r.title}</span>
          {activeSort === 'useSoon' ? (
            uses.length > 0 ? (
              <span className="recipe-card__sub recipe-card__uses mono">
                <InlineIcon name="recycle-bold" size={12} /> {t.recipes.usesN(uses.length)}
              </span>
            ) : (
              nIngs > 0 && <span className="recipe-card__sub mono">{t.recipes.count(nIngs)}</span>
            )
          ) : activeSort === 'cookable' ? (
            missing.length === 0 ? (
              <span className="recipe-card__sub recipe-card__ready mono">
                <InlineIcon name="check-bold" color="var(--sage-deep)" /> {t.recipes.ready}
              </span>
            ) : (
              <span className="recipe-card__sub recipe-card__missing mono">{t.recipes.missingN(missing.length)}</span>
            )
          ) : activeSort === 'neglected' ? (
            // #12 subtle, no-shame subtitle: when last it was served, or a calm
            // "jamais encore" for one that's never been cooked.
            <span className="recipe-card__sub recipe-card__seen mono">
              <InlineIcon name="clock-bold" size={12} />{' '}
              {(() => {
                const d = daysSinceById.get(r.id)
                return d == null ? t.recipes.neverSeen : t.recipes.seenAgo(d)
              })()}
            </span>
          ) : (
            nIngs > 0 && <span className="recipe-card__sub mono">{t.recipes.count(nIngs)}</span>
          )}
          {totalMin != null && (
            <span className="recipe-card__time mono">
              <InlineIcon name="timer-bold" size={12} /> {formatDuration(totalMin * 60)}
            </span>
          )}
        </button>
        <HeartButton recipeId={r.id} name={r.title} />
      </div>
    )
  }

  // Built-in pill label + icon — all from the shared Phosphor set (no emoji).
  const BUILTIN_UI: Record<BuiltinKey, { label: string; icon: ReactNode }> = {
    cookable: { label: t.recipes.cookable, icon: <InlineIcon name="cooking-pot-bold" /> },
    useSoon: { label: t.recipes.useItUp, icon: <InlineIcon name="recycle-bold" /> },
    fast: { label: t.recipes.fast30, icon: <InlineIcon name="timer-bold" /> },
    neglected: { label: t.recipes.neglected, icon: <InlineIcon name="clock-bold" /> },
    favorites: { label: t.recipes.favorites, icon: <InlineIcon name="heart-bold" /> },
    recent: { label: t.recipes.recentlyAdded, icon: <InlineIcon name="sparkle-bold" /> },
  }
  const pillOn = (p: Pill): boolean => (isBuiltinPill(p) && isSortKey(p.k) ? activeSort === p.k : activePillKeys.has(pillKey(p)))
  const togglePill = (p: Pill) => {
    if (isBuiltinPill(p) && isSortKey(p.k)) {
      setSort((s) => (s === p.k ? null : p.k))
    } else {
      const k = pillKey(p)
      setFilters((f) => {
        const n = new Set(f)
        if (n.has(k)) n.delete(k)
        else n.add(k)
        return n
      })
    }
  }
  const clearAll = () => {
    setRecipeQuery('')
    setTagFilter([])
    setSort(null)
    setFilters(new Set())
  }
  // Anything to filter WITH? (No pills configured and no tags → no button.)
  const hasFilterUi = shownPills.length > 0 || (recipes.length > 0 && tags.length > 0)
  // …and how much is currently ON — the badge, so a shut panel still says WHY the
  // grid below is short. The search query is deliberately not counted: it has its
  // own visible field.
  const activeFilters = activePillKeys.size + activeTags.length + (activeSort ? 1 : 0)

  return (
    <section>
      {/* No « Recettes » heading: the kitchen sub-tab above already says Recettes,
          in the same word — a second one cost a whole line to repeat it. ("Faire un
          livre" isn't an on-page button either — it's a ＋ quick-add action, kitchen
          section → book, navigate-only to /kitchen/book.) */}
      {/* One lean line: a magnifier that expands into the search field on tap, the
          « Filtrer » button that pops the pills + tag chips open below, and the #11
          view toggle (Aa = flat list · ▤ = grouped by collection). */}
      {(recipes.length > 3 || hasFilterUi) && (
        <div className="kitchen__recipe-searchbar">
          {recipes.length > 3 && (
            <SearchField
              collapsible
              value={recipeQuery}
              onChange={setRecipeQuery}
              placeholder={t.recipes.search}
              ariaLabel={t.recipes.search}
            />
          )}
          {hasFilterUi && (
            <button
              type="button"
              className={'recipe-filter' + (filtersOpen ? ' is-open' : '') + (activeFilters > 0 ? ' is-on' : '')}
              onClick={
                help
                  ? help.pick('recipesBook', () => setFiltersOpen((v) => !v))
                  : () => setFiltersOpen((v) => !v)
              }
              aria-expanded={filtersOpen}
              aria-controls={FILTERS_ID}
            >
              <InlineIcon name="funnel-bold" size={15} />
              <span>{t.recipes.filter}</span>
              {/* The count is the honest half: with the panel shut it's the only
                  thing saying the grid below is narrowed, and by how much. */}
              {activeFilters > 0 && <span className="recipe-filter__n mono">{activeFilters}</span>}
            </button>
          )}
          {arrangeTabs && (
            <div className="recipe-view-toggle">
              <SubTabs
                size="mini"
                ariaLabel={t.recipes.arrange}
                {...recPanel.tabs}
                value={groupView ? 'collections' : 'aa'}
                onSelect={(k) => setGroupView(k === 'collections')}
                options={[
                  { key: 'aa', label: 'Aa' },
                  // Icon-only: "Collections" spelled out cost a third of the row on
                  // a phone. The glyph (stacked layers) + its aria-label/tooltip
                  // carry the meaning, and the guide card still explains it.
                  { key: 'collections', label: '', icon: 'stack-bold', ariaLabel: t.recipes.collectionsTitle },
                ]}
                // Both tabs share the single 'collections' help entry, so pin it
                // (ignore the per-tab key) — otherwise the 'aa' tab would request a
                // non-existent help entry (a P2-9 orphan).
                {...(help && { pick: (_k: string, run: () => void) => help.pick('collections', run) })}
              />
            </div>
          )}
        </div>
      )}
      {help?.bubbleFor('recipesBook')}
      {help?.bubbleFor('collections')}
      {/* The panel « Filtrer » pops: the sort/filter pills, then the tag chips, then
          the one-tap way out of both. Closed by default — a book you just opened
          shows recipes, not the machinery for narrowing them. */}
      {hasFilterUi && filtersOpen && (
      <div className="recipe-filters" id={FILTERS_ID}>
      {shownPills.length > 0 && (
        <div ref={toolsScroll.ref} className="kitchen__recipe-tools">
          {shownPills.map((p) => {
            const on = pillOn(p)
            if (isBuiltinPill(p)) {
              const ui = BUILTIN_UI[p.k]
              return (
                <Chip key={pillKey(p)} selected={on} onClick={() => togglePill(p)} className="kitchen__pill">
                  {ui.icon} {ui.label}
                </Chip>
              )
            }
            // Custom pill — tinted by its colour (wash when off, solid when on),
            // matching how the tag chips read.
            const hex = p.color
            const style = hex
              ? on
                ? { background: tintInk(hex), color: '#fffcf5', borderColor: tintInk(hex) }
                : { background: wash(hex), color: tintInk(hex), borderColor: edge(hex) }
              : undefined
            return (
              <Chip key={pillKey(p)} selected={on} onClick={() => togglePill(p)} className="kitchen__pill" style={style}>
                {p.label}
              </Chip>
            )
          })}
        </div>
      )}
      {tags.length > 0 && (
        <div ref={tagsScroll.ref} className="kitchen__tag-filter">
          <Chip selected={activeTags.length === 0} onClick={() => setTagFilter([])}>
            {t.recipes.allTag}
          </Chip>
          {tags.map((tg) => {
            const on = tagFilter.includes(tg.toLowerCase())
            const hex = tagColor(tagColors, tg)
            // Tint by the tag colour: a solid-ish fill when selected, a faint wash
            // when not, so the colour reads either way without losing the on/off cue.
            const style = hex
              ? on
                ? { background: tintInk(hex), color: '#fffcf5', borderColor: tintInk(hex) }
                : { background: wash(hex), color: tintInk(hex), borderColor: edge(hex) }
              : undefined
            return (
              <Chip key={tg} selected={on} onClick={() => toggleTag(tg)} style={style}>
                {tg}
              </Chip>
            )
          })}
        </div>
      )}
      {/* Same exit the "the filters hid everything" empty state offers, available
          before you hit that wall. */}
      {activeFilters > 0 && (
        <button type="button" className="btn btn--ghost mono recipe-filters__clear" onClick={clearAll}>
          {t.recipes.clearFilters}
        </button>
      )}
      </div>
      )}
      {wait ?? (recipes.length === 0 ? (
        <>
          <EmptyState
            guide={{ card: 'recipes' }}
            action={{ to: '/kitchen?plus=recipe', label: t.recipes.addFirst, icon: 'plus-bold' }}
          >
            {t.recipes.empty}
          </EmptyState>
          {/* A first-time book has no recipes and (before) no visible way to add one —
              create is otherwise ＋-FAB-only. Offer a direct CTA into the recipe editor. */}
          <button type="button" className="btn btn--primary recipes__add-first" onClick={() => nav('/kitchen/recipe/new')}>
            <InlineIcon name="plus-bold" size={16} /> {t.recipes.addFirst}
          </button>
        </>
      ) : (
        <>
          {/* The #11 "Aa vs Collections" view toggle lives up beside the search;
              re-arranges only — pills/tags still filter. In Collections the tag
              chips pick WHICH sections show (a union) rather than narrowing the
              recipes; the section headings make that legible without a hint line. */}
          {/* The panel the Aa · Collections tabs switch (review #33) — only while they show. */}
          <div {...(arrangeTabs ? recPanel.panel : {})}>
          {recipeOrder.length === 0 ? (
            // The book has recipes — the FILTERS hid them all. Say so (instead of
            // the misleading "no recipes yet") and offer the one-tap way back.
            <EmptyState size="cell">
              {t.recipes.noMatch}{' '}
              <button type="button" className="btn btn--ghost btn--sm mono" onClick={clearAll}>
                {t.recipes.clearFilters}
              </button>
            </EmptyState>
          ) : groups && groups.byTag.length === 0 && groups.untagged.length === 0 ? (
            // Collections view with a selection that no recipe matches (e.g. a sort
            // pill filtered them out) — same calm "nothing here, clear it" exit.
            <EmptyState size="cell">
              {t.recipes.noMatch}{' '}
              <button type="button" className="btn btn--ghost btn--sm mono" onClick={clearAll}>
                {t.recipes.clearFilters}
              </button>
            </EmptyState>
          ) : groups ? (
            // "Collections" view — one section per tag, untagged under "Autres".
            <>
              {groups.byTag.map((g) => (
                <div key={g.tag} className="recipe-group">
                  <h3 className="recipe-group__head mono">
                    {g.tag} <span className="recipe-group__count">{t.recipes.collectionCount(g.items.length)}</span>
                  </h3>
                  <div className="recipe-grid">{g.items.map(renderCard)}</div>
                </div>
              ))}
              {groups.untagged.length > 0 && (
                <div className="recipe-group">
                  <h3 className="recipe-group__head mono">
                    {t.recipes.ungrouped} <span className="recipe-group__count">{t.recipes.collectionCount(groups.untagged.length)}</span>
                  </h3>
                  <div className="recipe-grid">{groups.untagged.map(renderCard)}</div>
                </div>
              )}
            </>
          ) : (
            <div className="recipe-grid">{recipeOrder.map(renderCard)}</div>
          )}
          </div>
        </>
      ))}
    </section>
  )
}

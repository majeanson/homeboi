import { landingFor } from '../lib/searchLanding'
import { SearchField } from '../components/SearchField'
import { StatusMessage } from '../components/StatusMessage'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useT, useLang } from '../i18n'
import { api, isStatus, isUnauthorized } from '../lib/api'
import { needsOperator } from '../lib/device'
import { allReads } from '../lib/reads'
import { guideHref } from '../lib/settingsNav'
import { useAi } from '../lib/ai'
import { fold } from '../lib/normalize'
import { SEARCH_INDEX, drawingFields, type SearchFields, type PantryRow } from '../lib/searchIndex'
import { CATS } from '../lib/cats'
import { colourFor } from '../lib/things'
import { CERCLE_KEY, TASKS_KEY, FAMILY_NOTES_KEY, BUSINESSES_KEY, ROUTINES_KEY, CARNETS_KEY, HOME_PROJECTS_KEY, CARE_LOG_KEY, HOME_PINS_KEY, DRAWINGS_KEY, MEMBERS_KEY } from '../lib/queryKeys'
import { type Carnet, type CareLog, type HomePin, PIN_EMOJI } from '../lib/carnets'
import { type GalleryDrawing } from '../lib/drawingGallery'
import { type Member } from '../lib/members'
import { imgUrl } from '../lib/image'
import { type Contact, type Pet, type ContactGroupRaw } from '../lib/cercle'
import { type FamilyNote } from '../lib/familyNotes'
import { firstLine } from '../lib/noteMarkdown'
import { type Business, BUSINESS_COLOUR } from '../lib/businesses'
import { type Routine, type HomeProject } from '../components/operator/types'
import type { TaskItem } from '../lib/tasks'
import { type ReserveData, RESERVE_KEY, type MealRow, type MealIdea, type MealIdeasData, MEAL_IDEAS_KEY } from '../components/kitchen/types'
import { useCars } from '../lib/carPrefs'
import { useHabits } from '../lib/habits'
import { useAllMotsQuery } from '../lib/mots'
import { useTrips, tripDateLabel, VOYAGE_ICON } from '../components/voyage/voyage'
import { NO_ROWS, useRecipes, useBoardData, usePantry, useMeals } from '../lib/queryHooks'
// A stable empty list (NO_ROWS is typed `never[]`, which a memo dependency must not churn).
const NO_TASKS: TaskItem[] = []
import { recipeImg } from '../lib/recipes'
import { GUIDE } from '../lib/guideContent'
import { stripTokens, highlight } from '../lib/richText'
import { pictoFor } from '../lib/picto'
import { type EventRow } from '../components/board/types'
import { SceneHead } from '../components/SceneHead'
import { EmptyState } from '../components/EmptyState'
import { PairPrompt } from '../components/Fallback'
import { LoadError } from '../components/LoadError'
import { Avatar } from '../components/Avatar'
import { Cluster } from '../components/Layout'
import { Icon, InlineIcon, type IconName } from '../components/Icon'
import { useSceneClose, useEscapeKey } from '../lib/sceneNav'
import { AskAnswerCard, type AnswerKind } from '../lib/askAnswer'
import { Img } from '../components/Img'

// #30 — global search: ONE box across recipes, Le cercle people, events, and the
// shared list. A full-screen scene (deep-linkable: /search?q=…) that reads the
// SAME warm caches the pages already poll (no extra fetch) and matches with the
// shared accent-insensitive `fold`. Each hit is a direct link to where it lives —
// the recipe, the person, the day, the list. Capped per section so a broad term
// stays glanceable.
//
// …and the Guide: the same box also searches the in-app help (lib/guideContent —
// the ONE documentation taxonomy). A help hit deep-links into Réglages ▸ Guide,
// to the exact card (?card=id) — or, when only a sub-point matched, straight to
// that point (?card=id&point=i). So "where do I set X?" surfaces the doc, not
// just the data. Card prose carries [[card:…]]/[[icon:…]] tokens; we strip them
// to their visible words (richText.stripTokens) before matching.
//
// #12 — the same box also ASKS the AI (POST /api/ask): a calm answer over your own
// data, tagged with the domain it reasoned over so the card shows the matching
// category look (reusing lib/cats), plus "not what you wanted?" links into the
// relevant sections + the Guide.
const CAP = 8

// A Guide / help hit: the card's own icon + title, a subtitle (the card's
// one-liner, or the matched sub-point's label), and a deep-link into the Guide.
type GuideHit = { id: string; icon: IconName; title: string; sub: string; to: string }

export function SearchPage() {
  const t = useT()
  const { lang } = useLang()
  // #12 — the "Ask the AI" affordance only shows when AI is on (binding present AND
  // the household hasn't switched it off). The local fuzzy search below stays — it's
  // not AI. `aiOff` is the reactive fallback if a call still comes back degraded.
  const { enabled: aiEnabled } = useAi()
  const close = useSceneClose('/board')
  useEscapeKey(close)
  // The documented /search?q=… deep-link (D-33): seed the box from the URL and
  // mirror typing back (replace, so Back still leaves the scene in one step).
  // A bookmark / help-card link lands pre-filled; a refresh keeps the query.
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(() => params.get('q') ?? '')
  const setQuery = (v: string) => {
    setQ(v)
    const next = new URLSearchParams(params)
    if (v) next.set('q', v)
    else next.delete('q')
    setParams(next, { replace: true })
  }
  // #12 — AI ask state. `answer` holds the prose + its domain (drives the card
  // look); `aiOff` latches the degraded path so the button hides once we know the
  // assistant is unbound; `askErr` is a soft "couldn't answer" with section links.
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<{ text: string; kind: AnswerKind } | null>(null)
  const [askErr, setAskErr] = useState(false)
  const [aiOff, setAiOff] = useState(false)

  async function ask() {
    const question = q.trim()
    if (!question || asking) return
    setAsking(true)
    setAskErr(false)
    setAnswer(null)
    try {
      // Longer than api()'s 20s default: /api/ask runs several DB queries plus an
      // AI answer call, which routinely runs past that on a slow connection.
      const r = await api<{ answer: string | null; kind: AnswerKind; degraded: boolean }>('ask', {
        method: 'POST',
        body: { question },
        timeoutMs: 30_000,
      })
      if (r.degraded) setAiOff(true)
      else if (r.answer) setAnswer({ text: r.answer, kind: r.kind })
      else setAskErr(true)
    } catch {
      setAskErr(true)
    } finally {
      setAsking(false)
    }
  }

  const recipesQ = useRecipes()
  const recipesData = recipesQ.data?.recipes ?? NO_ROWS
  const boardQ = useBoardData()
  const board = boardQ.data
  // /api/cercle carries BOTH the people directory and the household animals (#pets):
  // read both off the one shared cache — no extra fetch — and search each as its own
  // section (a pet has its own /cercle/pet/:id card).
  // /api/cercle carries the people, the pets AND the named groups (#groups) — read
  // all three off the one shared cache, no extra fetch. Groups had no SEARCH_INDEX
  // entry, so a named « Les cousins » returned nothing (Wave S).
  const cercleQ = useQuery({ queryKey: CERCLE_KEY, queryFn: () => api<{ contacts: Contact[]; pets: Pet[]; groups?: ContactGroupRaw[] }>('cercle') })
  const cercleData = cercleQ.data
  const contacts = cercleData?.contacts ?? NO_ROWS
  const pets = cercleData?.pets ?? NO_ROWS
  const groups = cercleData?.groups ?? NO_ROWS
  // Le cercle → Famille → "Notes & recommandations" — searchable too (text only;
  // media-only notes carry no text so they don't surface here).
  const familyNotesQ = useQuery({ queryKey: FAMILY_NOTES_KEY, queryFn: () => api<{ notes: FamilyNote[] }>('family-notes') })
  const familyNotes = familyNotesQ.data?.notes ?? NO_ROWS
  // Le cercle → Business: the services / vendors directory (vet, plumber…).
  const businessesQ = useQuery({ queryKey: BUSINESSES_KEY, queryFn: () => api<{ businesses: Business[] }>('businesses') })
  const businesses = businessesQ.data?.businesses ?? NO_ROWS
  // Kid routines — the same ROUTINES_KEY cache the Routines tab + Réglages fill.
  const routinesQ = useQuery({ queryKey: ROUTINES_KEY, queryFn: () => api<{ routines: Routine[] }>('routines') })
  const routines = routinesQ.data?.routines ?? NO_ROWS
  // Every task, one list (/api/tasks, the Tâches view's own cache): a to-do, a recurring task
  // and a project are all « Tâches ».
  const tasksQ = useQuery({ queryKey: TASKS_KEY, queryFn: () => api<{ tasks: TaskItem[] }>('tasks') })
  const tasks = tasksQ.data?.tasks ?? NO_TASKS
  // Garde-manger: "ce qui s'achève" (running-low) + La réserve (the stash). Both
  // live under the kitchen Pantry tab; each item links there.
  const pantryQ = usePantry()
  const low = pantryQ.data?.low ?? NO_ROWS
  const reserveQ = useQuery({ queryKey: RESERVE_KEY, queryFn: () => api<ReserveData>('reserve') })
  const reserve = reserveQ.data?.reserve ?? NO_ROWS
  // « L'auto » — the household car(s); a name match jumps to the /voiture week view.
  const { cars, read: carsQ } = useCars()
  // « Les carnets » (cared-for things: house/car/appliances) — name/notes match jumps
  // to the carnet scene. Home projects (Projets & Entretien) — a title/notes match jumps
  // to its carnet (if linked) or Réglages ▸ Corvées. Both were missing from search.
  const carnetsQ = useQuery({ queryKey: CARNETS_KEY, queryFn: () => api<{ carnets: Carnet[] }>('carnets') })
  const carnets = carnetsQ.data?.carnets ?? NO_ROWS
  const homeProjectsQ = useQuery({ queryKey: HOME_PROJECTS_KEY, queryFn: () => api<{ projects: HomeProject[] }>('home-projects') })
  const homeProjects = homeProjectsQ.data?.projects ?? NO_ROWS
  // A carnet's SERVICE HISTORY (care_log) and its « en cas de pépin » map pins
  // (home_pins) — both were missing from search (a water-heater invoice note or the
  // "où est la valve d'eau" pin returned nothing). Read the WHOLE household at once
  // (no `?carnet=` → every entry), keyed on the bare CARE_LOG_KEY / HOME_PINS_KEY so
  // this global index never collides with the per-carnet [...KEY, id] caches the scene
  // uses. A hit links to its carnet's « Le carnet » tab (?seg=carnet).
  const careLogQ = useQuery({ queryKey: CARE_LOG_KEY, queryFn: () => api<{ entries: CareLog[] }>('care-log') })
  const careLog = careLogQ.data?.entries ?? NO_ROWS
  const homePinsQ = useQuery({ queryKey: HOME_PINS_KEY, queryFn: () => api<{ pins: HomePin[] }>('home-pins') })
  const homePins = homePinsQ.data?.pins ?? NO_ROWS
  // « Mes dessins » (the kept-drawing gallery) — a drawing carries no text of its own,
  // so it's matched by its AUTHOR's name ("les dessins de Léa"); members give us the
  // name behind each member_id. A hit links to the gallery (/drawings).
  const drawingsQ = useQuery({ queryKey: DRAWINGS_KEY, queryFn: () => api<{ drawings: GalleryDrawing[] }>('drawings') })
  const drawings = drawingsQ.data?.drawings ?? NO_ROWS
  const membersQ = useQuery({ queryKey: MEMBERS_KEY, queryFn: () => api<{ members: Member[] }>('members') })
  const members = membersQ.data?.members ?? NO_ROWS
  // Wave S — five more persistent kinds that were dark to Recherche. Each reads a
  // warm cache (or its shared hook) so no page pays a new fetch on this scene.
  // « Mes habitudes » (live:false — a search scene shouldn't add to the poll cadence).
  // 'defi' is never an ordinary habit row (visibleHabits invariant) — the standing
  // défi carrier must not surface as a searchable « habitude » either.
  const habitsQ = useHabits({ live: false })
  const allHabits = habitsQ.data?.habits ?? NO_ROWS
  const habits = useMemo(() => allHabits.filter((h) => h.kind !== 'defi'), [allHabits])
  // « Mots » — every paper on the fridge since 0142 (the fridge memos and the old « Laisse
  // un mot » are one table): scheduled-but-unsurfaced ones are still the household's own
  // content, so they stay findable; a voice one by its transcript; media-only carry none.
  const motsQ = useAllMotsQuery()
  const mots = motsQ.data ?? NO_ROWS
  // Plan des repas — only the FREE-TEXT suppers; recipe-linked ones surface via the
  // recipe section, so filter them out to avoid a duplicate hit.
  const mealsQ = useMeals()
  const allMeals = mealsQ.data?.days ?? NO_ROWS
  const meals = useMemo(() => allMeals.filter((m: MealRow) => !m.recipe_id), [allMeals])
  // Idées de repas — same free-text-only rule.
  const allIdeasQ = useQuery({ queryKey: MEAL_IDEAS_KEY, queryFn: () => api<MealIdeasData>('meal-ideas') })
  const allIdeas = allIdeasQ.data?.ideas ?? NO_ROWS
  const mealIdeas = useMemo(() => allIdeas.filter((i: MealIdea) => !i.recipe_id), [allIdeas])
  // Voyage (privé) — the trip notebooks; a hit jumps to /voyage/:id.
  const tripsQ = useTrips()
  const trips = tripsQ.data?.trips ?? NO_ROWS
  // « Rien trouvé » is only said once EVERY read above has answered (2026-12-30). A read this
  // session may not make has answered too, and « Réessayer » could not change it: the trips
  // are the operator's, so a guest or a kiosk does not even ask (a disabled query would read
  // as waiting for ever), and a guest link gets a 403 on the care log and the house pins
  // (_lib/guestScope). A 401 is the whole session's: see PairPrompt below.
  const asked = [recipesQ, boardQ, cercleQ, familyNotesQ, businessesQ, routinesQ, tasksQ, pantryQ, reserveQ, carsQ, carnetsQ, homeProjectsQ, careLogQ, homePinsQ, drawingsQ, membersQ, habitsQ, motsQ, mealsQ, allIdeasQ, ...(needsOperator() ? [] : [tripsQ])]
  const signedOut = asked.some((r) => r.data === undefined && isUnauthorized(r.error))
  const reads = allReads(asked.filter((r) => r.data !== undefined || !(isUnauthorized(r.error) || isStatus(r.error, 403))))
  const loadError = reads.isError && <LoadError onRetry={() => void reads.refetch()} />
  // Name lookups for the row subtitles / drawing-author match.
  const carnetName = useMemo(() => new Map(carnets.map((c) => [c.id, c.name])), [carnets])
  const memberName = useMemo(() => new Map(members.map((m) => [m.id, m.display_name])), [members])

  const needle = fold(q.trim())
  // Mark the typed words inside each result row (same calm <mark class="hl"> as
  // the Guide search — lib/richText highlight(), accent-insensitive). No-op on a
  // row field the needle didn't touch (a recipe found via its ingredients keeps a
  // plain title).
  const hl = (s: string) => highlight(s, q.trim())
  const res = useMemo(() => {
    if (!needle) return null
    // Ranked matching (the Guide-search idea, applied per section): being NAMED
    // what you typed beats merely containing it. rank 0 = the name/title IS the
    // query, 1 = the name/title contains it, 2 = only a secondary/body field does
    // (ingredients, prose notes, details…). Each section sorts its hits by rank
    // BEFORE the CAP (so a title hit never loses its spot to a body hit), and the
    // sections themselves render best-hit-first below — a guide card titled
    // « Voyage » outranks a memo that mentions a voyage in passing.
    const rankOf = (primary: string, secondary: string) => {
      const p = fold(primary)
      if (p === needle) return 0
      if (p.includes(needle)) return 1
      return fold(secondary).includes(needle) ? 2 : -1
    }
    // WHICH fields make each kind findable lives in lib/searchIndex (P2-7 — the
    // one contract: searchable = has a SEARCH_INDEX entry). This only ranks+caps.
    const pick = <T,>(xs: T[], fields: SearchFields<T>) => {
      const hits: { x: T; r: number }[] = []
      for (const x of xs) {
        const r = rankOf(fields.primary(x), fields.secondary?.(x) ?? '')
        if (r !== -1) hits.push({ x, r })
      }
      hits.sort((a, b) => a.r - b.r) // stable: ties keep source order
      return { items: hits.slice(0, CAP).map((h) => h.x), best: hits[0]?.r ?? 99 }
    }

    const recipes = pick(recipesData, SEARCH_INDEX.recipe)
    const people = pick(contacts, SEARCH_INDEX.person)
    // Events come across three board buckets; one event can sit in more than one —
    // dedupe by id before matching.
    const seen = new Set<string>()
    const allEvents: EventRow[] = [...(board?.today ?? []), ...(board?.tomorrow ?? []), ...(board?.upcoming ?? [])].filter((e) => {
      if (seen.has(e.id)) return false
      seen.add(e.id)
      return true
    })
    const events = pick(allEvents, SEARCH_INDEX.event)
    const listItems = pick(board?.list ?? [], SEARCH_INDEX.listItem)
    const notes = pick(familyNotes, SEARCH_INDEX.familyNote)
    const petHits = pick(pets, SEARCH_INDEX.pet)
    const bizHits = pick(businesses, SEARCH_INDEX.business)
    const routineHits = pick(routines, SEARCH_INDEX.routine)
    const taskHits = pick(tasks, SEARCH_INDEX.task)
    // Garde-manger + La réserve — one merged ranked pool, tagged so the row can
    // label which list it's from while linking to the same Pantry tab.
    const pantryHits = pick(
      [
        ...low.map((l): PantryRow => ({ id: l.id, item: l.item, reserve: false })),
        ...reserve.map((r): PantryRow => ({ id: r.id, item: r.item, reserve: true })),
      ],
      SEARCH_INDEX.pantry,
    )
    const carHits = pick(cars, SEARCH_INDEX.car)
    const carnetHits = pick(carnets, SEARCH_INDEX.carnet)
    // A project's NOTES are searchable too; a row its title already found under « Tâches »
    // is not listed twice.
    const taskIds = new Set(taskHits.items.map((x) => x.id))
    const projectPick = pick(homeProjects, SEARCH_INDEX.homeProject)
    const projectHits = { ...projectPick, items: projectPick.items.filter((p) => !taskIds.has(p.id)) }
    const careHits = pick(careLog, SEARCH_INDEX.careLog)
    const pinHits = pick(homePins, SEARCH_INDEX.homePin)
    // Kept drawings — no text of their own, so match the author's name.
    const drawingHits = pick(drawings, drawingFields(memberName))
    // Wave S — the five newly-searchable kinds.
    const habitHits = pick(habits, SEARCH_INDEX.habit)
    const motHits = pick(mots, SEARCH_INDEX.mot)
    const mealHits = pick(meals, SEARCH_INDEX.meal)
    const ideaHits = pick(mealIdeas, SEARCH_INDEX.mealIdea)
    const groupHits = pick(groups, SEARCH_INDEX.group)
    const tripHits = pick(trips, SEARCH_INDEX.trip)
    // The Guide / in-app help. Match a card on its title + one-liner + every
    // sub-point (label, detail, why) in the active language, tokens stripped to
    // the words a reader sees. A title/summary hit links to the whole card; when
    // ONLY a sub-point matched, deep-link to that point so the answer lands open.
    // Ranked like the rest: card title (0/1) over one-liner/point prose (2).
    const guideAll: { g: GuideHit; r: number }[] = []
    for (const e of GUIDE) {
      const titleStr = e.title[lang]
      const whatStr = stripTokens(e.what[lang])
      let pointIdx = -1
      for (const [i, p] of e.points.entries()) {
        if (fold(stripTokens(`${p.label[lang]} ${p.detail[lang]} ${p.why?.[lang] ?? ''}`)).includes(needle)) {
          pointIdx = i
          break
        }
      }
      const tf = fold(titleStr)
      const whatHit = fold(whatStr).includes(needle)
      const r = tf === needle ? 0 : tf.includes(needle) ? 1 : whatHit || pointIdx >= 0 ? 2 : -1
      if (r === -1) continue
      const usePoint = r === 2 && !whatHit && pointIdx >= 0
      const point = usePoint ? e.points[pointIdx] : undefined
      guideAll.push({
        r,
        g: {
          id: e.id,
          icon: e.icon,
          title: titleStr,
          sub: point ? stripTokens(point.label[lang]) : whatStr,
          to: guideHref(e.id, usePoint ? pointIdx : null),
        },
      })
    }
    guideAll.sort((a, b) => a.r - b.r)
    const guide = { items: guideAll.slice(0, CAP).map((h) => h.g), best: guideAll[0]?.r ?? 99 }
    return { recipes, people, pets: petHits, businesses: bizHits, routines: routineHits, tasks: taskHits, pantry: pantryHits, cars: carHits, carnets: carnetHits, projects: projectHits, care: careHits, pins: pinHits, drawings: drawingHits, habits: habitHits, mots: motHits, meals: mealHits, ideas: ideaHits, groups: groupHits, trips: tripHits, events, listItems, notes, guide }
  }, [needle, recipesData, contacts, pets, businesses, routines, tasks, low, reserve, cars, carnets, homeProjects, careLog, homePins, drawings, habits, mots, meals, mealIdeas, groups, trips, memberName, board, familyNotes, lang])

  const total = res
    ? res.recipes.items.length +
      res.people.items.length +
      res.pets.items.length +
      res.businesses.items.length +
      res.routines.items.length +
      res.tasks.items.length +
      res.pantry.items.length +
      res.cars.items.length +
      res.carnets.items.length +
      res.projects.items.length +
      res.care.items.length +
      res.pins.items.length +
      res.drawings.items.length +
      res.habits.items.length +
      res.mots.items.length +
      res.meals.items.length +
      res.ideas.items.length +
      res.groups.items.length +
      res.trips.items.length +
      res.events.items.length +
      res.listItems.items.length +
      res.notes.items.length +
      res.guide.items.length
    : 0

  return (
    <div className="scene search" aria-label={t.search.title}>
      <SceneHead card="board" title={t.search.title} icon="magnifying-glass-bold" onClose={close} />
      <div className="scene__body search__body">
        {/* No autoFocus — house rule: the keyboard only ever opens on an
            explicit tap, never when a scene mounts. On a tablet, programmatic
            focus never pops the soft keyboard, and because the field is then
            already focused the user's own tap isn't a focus change, so the
            keyboard never appears at all. Letting the tap do the focusing is
            what summons it. */}
        <SearchField
          className="search__input"
          value={q}
          onChange={setQuery}
          onSubmit={() => {
            if (aiEnabled) void ask()
          }}
          placeholder={t.search.placeholder}
          ariaLabel={t.search.placeholder}
        />

        {/* #12 — the shared answer card (src/lib/askAnswer.tsx): AskDialog (E-22,
            the board mic) renders the SAME card, so the two "ask" entry points
            never drift into two answer looks. */}
        {(asking || answer || askErr || aiOff) && (
          <AskAnswerCard
            t={t}
            status={asking ? 'asking' : answer ? 'answer' : aiOff ? 'off' : 'error'}
            answer={answer ? { text: answer.text, kind: answer.kind } : null}
          />
        )}

        {/* ONE line between the box and the first hit: how many were found, and the
            door to « Demander à l'IA ». They used to be two full rows — the ask CTA
            camping over every result before you had read one (LEAN #5: a "not what I
            meant" thought comes AFTER reading), and a count line wearing the empty
            state's 1.4rem padding. Together they cost ~95px above the first hit. The
            count keeps `role="status"` (the grouped rows summarise nothing for a
            screen reader) and the ask chip is now found exactly where the eye lands
            after typing. Rendered only once something is typed. */}
        {needle && (total > 0 || (q.trim() && aiEnabled && !aiOff)) && (
          <Cluster justify="between" className="search__meta">
            {total > 0 ? (
              <StatusMessage icon={null} className="search__count">{t.search.resultsCount(total)}</StatusMessage>
            ) : (
              <span />
            )}
            {q.trim() && aiEnabled && !aiOff && (
              <button type="button" className="btn btn--sm search__ask" onClick={ask} disabled={asking}>
                <Icon name="sparkle-bold" size={16} /> {t.search.ask}
              </button>
            )}
          </Cluster>
        )}

        {!needle || !res ? (
          <p className="search__hint mono">{t.search.hint}</p>
        ) : total === 0 ? (
          // A cold deep-link (/search?q=… with no warm cache) has its queries in flight —
          // say "searching" rather than the misleading "no results" until they settle.
          signedOut ? (
            <PairPrompt />
          ) : loadError ? (
            loadError
          ) : reads.data === undefined ? (
            <p className="search__hint mono">{t.search.searching}</p>
          ) : (
            <EmptyState>{t.search.noResults}</EmptyState>
          )
        ) : (
          <>
            {/* Sections render best-hit-first: a section whose top row is NAMED
                what you typed floats above sections that only contain it in a
                body field (see the rank comment in the memo). Ties keep the
                familiar fixed order (stable sort); an empty section's node is
                `false` and renders nothing. */}
            {[
              {
                best: res.recipes.best,
                node: res.recipes.items.length > 0 && (
              <Section key="recipes" label={t.search.recipes}>
                {res.recipes.items.map((r) => ({ r, img: recipeImg(r.image) })).map(({ r, img }) => (
                  <Link key={r.id} to={landingFor({ kind: 'recipe', id: r.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      {img ? <Img src={img} alt="" /> : pictoFor(r.title, '🍳')}
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(r.title)}</span>
                      {(r.tags ?? []).length > 0 && <span className="search__sub mono">{hl(r.tags.join(' · '))}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.people.best,
                node: res.people.items.length > 0 && (
              <Section key="people" label={t.search.people}>
                {res.people.items.map((c) => (
                  <Link key={c.id} to={landingFor({ kind: 'person', id: c.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      <Avatar kind={c.photoKey ? 'photo' : null} photo={c.photoKey} colour={CATS.cercle.deep} name={c.firstName} size={34} />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl([c.firstName, c.lastName].filter(Boolean).join(' ') || c.nickname || '')}</span>
                      {c.nickname && <span className="search__sub mono">« {hl(c.nickname)} »</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.pets.best,
                node: res.pets.items.length > 0 && (
              <Section key="pets" label={t.search.pets}>
                {res.pets.items.map((p) => (
                  <Link key={p.id} to={landingFor({ kind: 'pet', id: p.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      <Avatar kind={p.photoKey ? 'photo' : null} photo={p.photoKey} colour={colourFor('pet', p.colour)} name={p.name} size={34} />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(p.name)}</span>
                      {(p.species || p.breed) && <span className="search__sub mono">{hl([p.species, p.breed].filter(Boolean).join(' · '))}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.businesses.best,
                node: res.businesses.items.length > 0 && (
              <Section key="businesses" label={t.search.businesses}>
                {res.businesses.items.map((b) => (
                  <Link key={b.id} to={landingFor({ kind: 'business', id: b.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: b.colour ?? BUSINESS_COLOUR }}>
                      <InlineIcon name="storefront-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(b.name)}</span>
                      {b.category && <span className="search__sub mono">{hl(b.category)}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.carnets.best,
                node: res.carnets.items.length > 0 && (
              <Section key="carnets" label={t.search.carnets}>
                {res.carnets.items.map((x) => (
                  <Link key={x.id} to={landingFor({ kind: 'carnet', id: x.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: x.color ?? undefined }}>
                      <InlineIcon name="book-open-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(x.name)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.projects.best,
                node: res.projects.items.length > 0 && (
              <Section key="projects" label={t.search.homeProjects}>
                {res.projects.items.map((p) => (
                  <Link
                    key={p.id}
                    to={landingFor({ kind: 'project', carnetId: p.carnet_id ?? null })}
                    className="search__row"
                  >
                    <span className="search__pic" aria-hidden="true" style={{ color: p.color ?? undefined }}>
                      <InlineIcon name="calendar-blank-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(p.title)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.care.best,
                node: res.care.items.length > 0 && (
              <Section key="care" label={t.search.careLog}>
                {res.care.items.map((e) => (
                  <Link key={e.id} to={landingFor({ kind: 'carnetEntry', carnetId: e.carnetId })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.chore.deep }}>
                      <InlineIcon name="receipt-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(e.title)}</span>
                      {carnetName.get(e.carnetId) && <span className="search__sub mono">{carnetName.get(e.carnetId)}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.pins.best,
                node: res.pins.items.length > 0 && (
              <Section key="pins" label={t.search.homePins}>
                {res.pins.items.map((p) => (
                  <Link key={p.id} to={landingFor({ kind: 'carnetEntry', carnetId: p.carnetId })} className="search__row">
                    <span className="search__pic" aria-hidden="true">{PIN_EMOJI[p.kind]}</span>
                    <span className="search__main">
                      <span className="search__title">{hl(p.label)}</span>
                      {carnetName.get(p.carnetId) && <span className="search__sub mono">{carnetName.get(p.carnetId)}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.drawings.best,
                node: res.drawings.items.length > 0 && (
              <Section key="drawings" label={t.search.drawings}>
                {res.drawings.items.map((d) => (
                  <Link key={d.id} to={landingFor({ kind: 'drawing', id: d.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      <Img src={imgUrl(d.media_key)} alt="" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(d.member_id ? memberName.get(d.member_id) ?? t.notes.drawing : t.notes.drawing)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.habits.best,
                node: res.habits.items.length > 0 && (
              <Section key="habits" label={t.search.habits}>
                {res.habits.items.map((h) => (
                  <Link key={h.id} to={landingFor({ kind: 'habit', id: h.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      {h.icon ? h.icon : <InlineIcon name="repeat-bold" />}
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(h.title)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.mots.best,
                node: res.mots.items.length > 0 && (
              <Section key="mots" label={t.search.mots}>
                {res.mots.items.map((m) => (
                  <Link key={m.id} to={landingFor({ kind: 'mot', id: m.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.routine.deep }}>
                      <InlineIcon name="envelope-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(firstLine(m.text) || m.text)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.meals.best,
                node: res.meals.items.length > 0 && (
              <Section key="meals" label={t.search.meals}>
                {res.meals.items.map((m) => (
                  <Link key={m.id} to={landingFor({ kind: 'meal', date: m.date })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.meal.deep }}>
                      <InlineIcon name="fork-knife-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(m.title)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.ideas.best,
                node: res.ideas.items.length > 0 && (
              <Section key="ideas" label={t.search.ideas}>
                {res.ideas.items.map((i) => (
                  <Link key={i.id} to={landingFor({ kind: 'idea', id: i.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.meal.deep }}>
                      <InlineIcon name="cooking-pot-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(i.title)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.groups.best,
                node: res.groups.items.length > 0 && (
              <Section key="groups" label={t.search.groups}>
                {res.groups.items.map((g) => (
                  <Link key={g.id} to={landingFor({ kind: 'group', id: g.id, family: g.kind === 'family' })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: g.colour ?? CATS.cercle.deep }}>
                      <InlineIcon name="users-three-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(g.name)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.trips.best,
                node: res.trips.items.length > 0 && (
              <Section key="trips" label={t.search.trips}>
                {res.trips.items.map((tr) => (
                  <Link key={tr.id} to={landingFor({ kind: 'trip', id: tr.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: tr.colour ?? CATS.event.deep }}>
                      <InlineIcon name={VOYAGE_ICON} />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(tr.title)}</span>
                      <span className="search__sub mono">{tripDateLabel(tr, lang)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.events.best,
                node: res.events.items.length > 0 && (
              <Section key="events" label={t.search.events}>
                {res.events.items.map((e) => (
                  <Link key={e.id} to={landingFor({ kind: 'event', at: e.start_at })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      <InlineIcon name={e.birthday ? 'cake-bold' : 'calendar-blank-bold'} />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(e.title)}</span>
                      <span className="search__sub mono">{new Date(e.start_at * 1000).toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.routines.best,
                node: res.routines.items.length > 0 && (
              <Section key="routines" label={t.search.routines}>
                {res.routines.items.map((r) => (
                  <Link key={r.id} to={landingFor({ kind: 'routine', id: r.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.routine.deep }}>
                      <InlineIcon name="smiley-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(r.name)}</span>
                      {r.memberName && <span className="search__sub mono">{r.memberName}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                // One word, one section: a to-do and a recurring task are both « Tâches ».
                best: res.tasks.best,
                node: res.tasks.items.length > 0 && (
              <Section key="tasks" label={t.search.tasks}>
                {res.tasks.items.map((c) => (
                  <Link key={c.key} to={landingFor({ kind: 'task', id: c.id, onBoard: c.onBoard })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.chore.deep }}>
                      <InlineIcon name="check-square-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(c.title)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.listItems.best,
                node: res.listItems.items.length > 0 && (
              <Section key="listItems" label={t.search.listItems}>
                {res.listItems.items.map((li) => (
                  <Link key={li.id} to={landingFor({ kind: 'listItem', id: li.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">{pictoFor(li.text, '🛒')}</span>
                    <span className="search__main">
                      <span className="search__title">{hl(li.text)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.pantry.best,
                node: res.pantry.items.length > 0 && (
              <Section key="pantry" label={t.search.pantry}>
                {res.pantry.items.map((it) => (
                  <Link key={(it.reserve ? 'r:' : 'l:') + it.id} to={landingFor({ kind: 'pantry' })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: CATS.pantry.deep }}>
                      <InlineIcon name={it.reserve ? 'cloud-snow-bold' : 'carrot-bold'} />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(it.item)}</span>
                      <span className="search__sub mono">{it.reserve ? t.kitchen.reserve : t.kitchen.tabPantry}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.cars.best,
                node: res.cars.items.length > 0 && (
              <Section key="cars" label={t.search.auto}>
                {res.cars.items.map((c) => (
                  <Link key={c.id} to={landingFor({ kind: 'car' })} className="search__row">
                    <span className="search__pic" aria-hidden="true" style={{ color: c.color ?? CATS.work.deep }}>
                      <InlineIcon name="car-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(c.name)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.notes.best,
                node: res.notes.items.length > 0 && (
              <Section key="notes" label={t.search.notes}>
                {res.notes.items.map((n) => (
                  <Link key={n.id} to={landingFor({ kind: 'note', id: n.id })} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      <InlineIcon name="file-text-bold" />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(n.title.trim() || firstLine(n.text) || t.cercle.familyNotes.untitled)}</span>
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },

              {
                best: res.guide.best,
                node: res.guide.items.length > 0 && (
              <Section key="guide" label={t.search.help}>
                {res.guide.items.map((g) => (
                  <Link key={g.id} to={g.to} className="search__row">
                    <span className="search__pic" aria-hidden="true">
                      <InlineIcon name={g.icon} />
                    </span>
                    <span className="search__main">
                      <span className="search__title">{hl(g.title)}</span>
                      {g.sub && <span className="search__sub mono">{hl(g.sub)}</span>}
                    </span>
                    <Icon name="arrow-right-bold" size={16} />
                  </Link>
                ))}
              </Section>
                ),
              },
            ]
              .sort((a, b) => a.best - b.best)
              .map((s) => s.node)}
            {/* What did not load may hold more hits: one line, after the ones there are. */}
            {loadError}
          </>
        )}
      </div>
    </div>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="search__section">
      <h2 className="search__sectionhead mono">{label}</h2>
      <div className="search__rows">{children}</div>
    </section>
  )
}

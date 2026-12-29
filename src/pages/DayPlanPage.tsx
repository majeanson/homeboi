import { useCallback, useEffect, useMemo, useState } from 'react'
import { StaleBounce } from '../components/StaleBounce'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, isUnauthorized } from '../lib/api'
import { useWrite, writeFailed, wrote } from '../lib/write'
import { useCreateWithUndo } from '../lib/undoCreate'
import { isGuest } from '../lib/device'
import { useLang, useT } from '../i18n'
import { useOperatorT } from '../i18n.operator'
import { live } from '../lib/query'
import { useProfile } from '../lib/profile'
import { useRecordUndo } from '../lib/toast'
import { formatDayLong, formatTime, capitalize } from '../lib/format'
import { addLocalDays, daysUntilLocal, inputFromLocalDay, localDayStart, todayLocalDay } from '../lib/localDay'
import { weatherIcon, weatherTint, weatherTip, type Weather, type DayOutlook } from '../lib/weather'
import { useSceneClose, useEscapeKey } from '../lib/sceneNav'
import { LoadState, PairPrompt } from '../components/Fallback'
import { Icon, InlineIcon } from '../components/Icon'
import { Cluster } from '../components/Layout'
import { SceneHead } from '../components/SceneHead'
import { SubTabs } from '../components/SubTabs'
import { useTabParam } from '../lib/tabParam'
import { Act, SharedMark } from '../components/board/Act'
import { SecLabel } from '../components/board/BoardCard'
import { SectionAdd, useSectionAdd } from '../components/SectionAdd'
import { CATS } from '../lib/cats'
import { eventMembers, memberFaces } from '../lib/eventPeople'
import { useFaceRoster } from '../lib/petFaces'
import { colorOf, type Member } from '../components/board/types'
import { Fil } from '../components/board/Fil'
import { EditField } from '../components/EditField'
import { tripCategoryIcon, type TripCategory } from '../components/voyage/voyage'
import { TodoSection } from '../components/todos/TodoSection'
import { FormDelete } from '../components/FormDelete'
import { EventForm, type EventInit } from '../components/forms/EventForm'
import { TaskForm } from '../components/forms/TaskForm'
import { emptyDraft } from '../lib/taskSave'
import type { TaskCell } from '../lib/tasks'
import { useEventPeekActions } from '../components/detail/EventPeekActions'
import { useChoreRemovals } from '../components/detail/EntityRemovals'
import { useDeferredRemoval } from '../lib/useDeferredRemoval'
import { DetailProvider, useEntityDetail } from '../components/detail/DetailProvider'
import { buildChore, type DetailCtx } from '../components/detail/adapters'
import { type Recipe, type RecipeTagsData, RECIPE_TAGS_KEY } from '../lib/recipes'
import { DEFAULT_PILLS } from '../lib/recipePills'
import { useLoves } from '../lib/loves'
import { useMealPrefs } from '../lib/mealPrefs'
import { useMeals, useRecipes, useDayNotes, usePantry, useLeftovers } from '../lib/queryHooks'
import { DayEditor } from '../components/kitchen/DayEditor'
import { useMealPlanning } from '../components/kitchen/useMealPlanning'
import { useRecipeForMeal } from '../components/kitchen/mealLookup'
import { useAnnounceLeftover, usePlanLeftover } from '../components/kitchen/Leftovers'
import { isMealSlot, type MealSlot, WINDOW_DAYS_DEFAULT } from '../lib/mealSlots'
import { Sheet } from '../components/Sheet'
import { MealPlanPicker } from '../components/kitchen/MealPlanPicker'
import { useWeekLabeled } from '../components/kitchen/week'
import { reschedule, restoreMeals, planMealRecipe, unplaceMeal, placeMeal } from '../components/kitchen/mealMutations'
import {
  type Leftover,
  type MealRow,
  type MealsData,
  type DayNotesData,
  MEALS_KEY,
  MEAL_HISTORY_KEY,
  DAY_NOTES_KEY,
} from '../components/kitchen/types'
import { MONTH_KEY, BOARD_KEY, EVENTS_KEY, WEATHER_KEY, CAR_KEY } from '../lib/queryKeys'

/* oxlint-disable jsx-a11y/no-autofocus -- revealed in place by the tap that asked to type: the day note’s edit, and the todo SectionAdd (the keyboard opens on a tap, never on its own) */

// Intl lowercases the French weekday ("lundi 14 juin"); the scene title wants it
// capitalized.

// The slice of /api/month this page needs: the day's events (one-off + expanded
// recurring), every task occurrence, and the day notes (the only read that carries a PAST
// day's; see `noteQ`). Meals come from their own cache via DayEditor, so they're ignored here.
interface DayItemsData {
  dayNotes: { id: string; text: string; member_id: string | null; day: number }[]
  events: { id: string; title: string; at: number; all_day: number; end_at?: number | null; car_id?: string | null; member_id: string | null; passengers?: string | null; contact_name?: string | null; business_name?: string | null; business_colour?: string | null; birthday?: boolean; age?: number | null; work?: boolean; end?: number; color?: string | null; notes?: string | null }[]
  // Every task on this day, the calendar's one rule (lib/tasks TaskCell). Absent on a
  // frame cached before 2026-11-08 → [].
  tasks?: TaskCell[]
  // « Voyage » bands overlapping this day — surfaces a "Voyage — Jour N" header that
  // taps into the trip's itinerary for this exact day. null trips = older payload → [].
  // `shared` = a « Voyage partagé » (promoted/joined): same header, tap deep-links to
  // /voyage/partage/:id instead of /voyage/:id.
  trips?: { id: string; title: string; colour: string; start_at: number; end_at: number; shared?: boolean }[]
  // The DATED itinerary entries the operator wrote inside a trip, for THIS day — shown
  // under the trip header so the actual plans (not just "you're travelling") are here.
  // null = older payload → []. `media_kind`-only notes fall back to their category label.
  tripPlans?: { id: string; trip_id: string; category: string; label: string | null; text: string; media_kind: string | null; colour: string }[]
}

// /kitchen/day/:date — one day's planner, as a full-screen .scene route (was the
// DayManageSheet bottom sheet). A height-capped sheet floats
// above the mobile keyboard, so its lower inputs (add a meal, the note) stranded
// under the keyboard; as a scene the page pins to the visible viewport and scrolls.
// This page OWNS the editing state + handlers (lifted off the
// Kitchen page, which is now a read-only glance); DayEditor renders them.
//
// The scene has TWO FACES behind one sub-tab row (`?vue=`, the Voyage pattern):
// « Journée » (default) — the day's agenda (rendez-vous, corvées, projets, à
// compléter, the Avant-de-partir door); « Repas » — the full meal planner
// (DayEditor). One day scene had grown both jobs stacked, and which one you came
// for depended on the door: a MEAL door (the kitchen grid's pencil, the ＋
// « Planifier un repas » picker, the history pencil, a meal search hit, the
// calendar ⋯ « Planifier un repas », a tapped MEAL's own peek — buildMeal's
// « Voir la journée », src/components/detail/adapters.ts, Marc 2026-09-04) lands
// `?vue=repas`; every DAY door (« Voir la journée » from a DAY panel/peek — not a
// meal's, « Planifier aujourd'hui/demain », the calendar cell) lands the
// default « Journée » (Marc, 2026-09-02). The SUB-TAB ROW IS THE FIRST THING in the
// body, and the weather strip + the day's note-headline live INSIDE « Journée »:
// they are context for the agenda, not for the meal planner, and above the picker
// they pushed the face choice down the screen (Marc, on review).
//
// This page edits INLINE rather than peeking: a meal that carries a recipe navigates
// straight to that recipe's view, MealRows owns the per-row remove / move / rename /
// restants actions, and a rendez-vous / corvée row expands its own form. ONE row kind
// has no inline form — a projet / entretien, edited only in Réglages — so since
// 2026-09-16 that row opens the same peek the board and the month panel use (« Modifier »
// → Réglages + « Supprimer »), which is why the page carries its own DetailProvider:
// it is a standalone scene, outside the hub's.
export function DayPlanPage() {
  return (
    <DetailProvider>
      <DayPlanScene />
    </DetailProvider>
  )
}

function DayPlanScene() {
  const t = useT()
  const o18n = useOperatorT()
  const { lang } = useLang()
  // The day's hero meal (Réglages ▸ Repas) — it owns the grocery-staples step.
  const heroSlot = useMealPrefs().hero
  const qc = useQueryClient()
  const { memberId: profileId } = useProfile()
  const recordUndo = useRecordUndo()
  // « Retirer le repas » is HELD behind the undo toast, the row hidden meanwhile
  // (useDeferredRemoval, MEALS_KEY scope — the past-day read below shares the key's
  // head, so a held row hides there too). Until 2026-11-05 this DELETEd at once and
  // « Annuler » re-POSTed a copy: a new id, a new position, and a meal the board had
  // already dropped mid-undo. Now the write does not happen until the toast commits.
  const mealRemoval = useDeferredRemoval(MEALS_KEY)
  const write = useWrite()
  const createWithUndo = useCreateWithUndo()
  const close = useSceneClose('/kitchen')
  const nav = useNavigate()
  useEscapeKey(close)

  // Which face is showing — « Journée » (the agenda) or « Repas » (the meal
  // planner). URL-held (useTabParam) so a meal door can land `?vue=repas` and the
  // pick survives the return from a nested add/edit scene.
  const [vue, setVue] = useTabParam('vue', 'jour', ['jour', 'repas'] as const)
  // A one-shot "open this" param — consumed on arrival (see the effect below), unlike
  // `vue`, which is durable state the scene keeps.
  const [params, setParams] = useSearchParams()
  const focusParam = params.get('focus')
  const setFocusParam = useCallback(
    (v: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (v) next.set('focus', v)
          else next.delete('focus')
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  const { date: dateParam } = useParams()
  // A malformed :date (a stale link, an ISO string where day-seconds are expected)
  // must not CRASH the page. The « bad date → back to the grid » guard lives at the
  // bottom of this component, after the hooks — but the render above it already
  // called daysUntilLocal(NaN), which throws RangeError inside Intl and hit the
  // error boundary before the guard could ever run. Keep `bad` for the redirect and
  // feed the render a real day, so the guard is the thing that decides, not a throw.
  const parsed = Number(dateParam)
  const bad = !Number.isFinite(parsed)
  // Snapped to its local midnight: the server stores a note under that day whatever instant
  // the link names, so an unsnapped date would look note-free and then overwrite one.
  const date = bad ? todayLocalDay() : localDayStart(new Date(parsed * 1000))

  // — server state (live-polled, same caches the Kitchen grid reads) —
  const meals = useMeals()
  // /api/meals' plain read is a ROLLING WINDOW from today (functions/api/meals.ts) —
  // it never carries a date already in the past, so a day scene reaching one (the
  // Historique pencil, the calendar's ⋯ « Planifier un repas ») would otherwise
  // render that day's meal planner EMPTY even though a meal is already there. This
  // is a second, narrow read for exactly that ONE day, only ever fetched when it's
  // actually past — merged into `days` below. Its key is a MEALS_KEY prefix, so
  // every existing meal write (they all already invalidate MEALS_KEY) refreshes it
  // too, same trick as MEAL_HISTORY_SUMMARY_KEY.
  const isPast = date < todayLocalDay()
  const pastMealsQ = useQuery({
    queryKey: [...MEALS_KEY, 'past', date],
    queryFn: () => api<MealsData>(`meals?date=${date}`),
    enabled: isPast,
    ...live,
  })
  const dayNotesQ = useDayNotes()
  const pantry = usePantry()
  const recipesQ = useRecipes()
  const leftoversQ = useLeftovers()
  // The household's recipe-pill config (a "Dîner & Souper" pill lifts its matching
  // recipes to the top of that slot's picker) + who loved what (a pill can test
  // "favorite"). Same cache RecipesTab/Réglages ▸ Recettes read — no extra fetch.
  const pillsQ = useQuery({ queryKey: RECIPE_TAGS_KEY, queryFn: () => api<RecipeTagsData>('recipe-tags') })
  const { lovedSet } = useLoves()
  const boardQ = useQuery({
    queryKey: BOARD_KEY,
    queryFn: () => api<{ list: { text: string }[]; members?: Member[] }>('board'),
    ...live,
  })
  // This day's events + recurring-chore occurrences (the calendar's day page plans
  // these too, not just meals/notes). One narrow /api/month window for [date, +1d);
  // it already expands recurrence in local time. Keyed by the day so a return from
  // the add scenes (which invalidate ['month']) refetches.
  const dayItemsQ = useQuery({
    queryKey: [...MONTH_KEY, date],
    queryFn: () => api<DayItemsData>(`month?from=${date}&to=${addLocalDays(date, 1)}`),
    ...live,
  })
  const dayEvents = dayItemsQ.data?.events ?? []
  // The animals join the faces only when a rendez-vous is FOR one (review #31).
  const faces = useFaceRoster(boardQ.data?.members ?? [], dayEvents)
  // The delete doors, shared with the board and the month panel (EntityRemovals): a task
  // whose removal is settling hides here too.
  const removals = useChoreRemovals()
  const dayTasks = removals.visibleTasks(dayItemsQ.data?.tasks ?? [])
  // A rendez-vous edited inline can be deleted from the same place: the ONE event
  // delete (confirm → DELETE) lives in EventPeekActions; its modals render below.
  const eventActions = useEventPeekActions()
  const detail = useEntityDetail()
  const dayTrips = dayItemsQ.data?.trips ?? []
  const dayTripPlans = dayItemsQ.data?.tripPlans ?? []
  // Which day of the trip this is (1-based). Both dates are local-midnight; round
  // absorbs a DST ±1 h. Used for the "Voyage — Jour N" header.
  const tripDayNum = (startAt: number) => Math.round((date - startAt) / 86400) + 1
  // Full editable rows (recur_json, lead_seconds, rotation…) so a day row taps open
  // to its inline form pre-filled. The /api/month occurrence carries only display
  // fields; we resolve the series by its base id (recurring ids are `base#at`).
  const eventsFullQ = useQuery({ queryKey: EVENTS_KEY, queryFn: () => api<{ events: EventInit[] }>('events'), ...live })

  const baseId = (id: string) => id.split('#')[0]
  const formMembers = boardQ.data?.members ?? []

  // Weather as day-planning context — the same slow 15-min poll the board reads
  // (shared cache key). The endpoint only knows today (current) and tomorrow
  // (high/low outlook), so the strip shows only when this day IS today or
  // tomorrow; any other planned day simply has no forecast to show.
  const wxQ = useQuery({
    queryKey: WEATHER_KEY,
    queryFn: () => api<{ weather: Weather | null; tomorrow: DayOutlook | null }>('weather'),
    staleTime: 15 * 60_000,
  })
  const dayOffset = daysUntilLocal(date) // 0 = today, 1 = tomorrow
  const todayWx = dayOffset === 0 ? wxQ.data?.weather ?? null : null
  const tomoWx = dayOffset === 1 ? wxQ.data?.tomorrow ?? null : null
  const todayTip = todayWx ? weatherTip(todayWx) : null

  // Calm "Bientôt" flag (migration 0038) — same predicate the board uses
  // (functions/_lib/reminder.isSoon): NOW sits in [at − lead, at). The /api/month
  // occurrences carry no lead, so resolve it off the full series we already load
  // for the edit forms, then quiet-chip the imminent rows. Never hides anything.
  const nowSec = Math.floor(Date.now() / 1000)
  const isSoonAt = (at: number, lead: number | null | undefined) => lead != null && nowSec >= at - lead && nowSec < at
  const eventSoon = (occId: string, at: number) =>
    isSoonAt(at, eventsFullQ.data?.events.find((e) => e.id === baseId(occId))?.lead_seconds)

  // « À compléter »'s template picker waits behind that section's header ＋ (the shared
  // SectionAdd), like every other composer on this page — see the TodoSection call.
  const todoAdd = useSectionAdd()

  // Inline add (no value) / edit (value) for events + chores on this day. null = closed.
  const [eventForm, setEventForm] = useState<{ value?: EventInit } | null>(null)
  // The one task form, inline: a new task on this day. An existing task opens its peek, whose
  // « Modifier » is the same form in its own scene, whatever table the task is in.
  const [choreForm, setChoreForm] = useState(false)
  const openEventEdit = (occId: string) => {
    const full = eventsFullQ.data?.events.find((e) => e.id === baseId(occId))
    if (full) setEventForm({ value: full })
  }

  const afterEventSave = () => {
    setEventForm(null)
    qc.invalidateQueries({ queryKey: BOARD_KEY })
    qc.invalidateQueries({ queryKey: EVENTS_KEY })
    qc.invalidateQueries({ queryKey: MONTH_KEY })
    qc.invalidateQueries({ queryKey: CAR_KEY }) // the rendez-vous may take the car
  }
  const afterChoreSave = () => {
    setChoreForm(false)
    qc.invalidateQueries({ queryKey: BOARD_KEY })
    qc.invalidateQueries({ queryKey: MONTH_KEY })
  }

  const recipes = recipesQ.data?.recipes ?? []
  const days = mealRemoval.visible(isPast ? [...(meals.data?.days ?? []), ...(pastMealsQ.data?.days ?? [])] : (meals.data?.days ?? []))
  const mealsFor = (d: number, slot: string) => days.filter((m) => m.date === d && m.slot === slot)
  // The day's note, from the ONE read that owns this date: /api/day-notes answers from today
  // forward only, so a past day's rides the page's own /api/month window. A save REPLACES the
  // note, so until that read holds data nothing here may offer an empty composer: « unknown »
  // is not « none ». `data`, not the status: a failed poll keeps the note on screen.
  const noteQ = isPast ? dayItemsQ : dayNotesQ
  const noteKnown = noteQ.data !== undefined
  const dayNote = isPast
    ? dayItemsQ.data?.dayNotes.find((n) => n.day === date)
    : dayNotesQ.data?.notes.find((n) => n.date === date)
  const dayNoteText = dayNote?.text
  const lowItems = useMemo(() => (pantry.data?.low ?? []).map((l) => l.item), [pantry.data])
  const listItems = useMemo(() => (boardQ.data?.list ?? []).map((i) => i.text), [boardQ.data])
  const recipeForMeal = useRecipeForMeal(recipes)
  // For the entretien peek (buildChore) — same shape the board and the month panel pass.
  const detailCtx: DetailCtx = { t, lang, members: formMembers, recipeFor: recipeForMeal }
  const memberName = (id: string | null | undefined) =>
    (id && faces.find((m) => m.id === id)?.display_name) || ''
  // « Qui » faces for an event row — only when SEVERAL people share it (solo keeps its
  // plain name; the edit sheet / peek lists everyone).
  const eventFaces = (e: DayItemsData['events'][number]) => {
    const f = memberFaces(eventMembers(e), faces)
    return f.length > 1 ? f : undefined
  }

  // — the souper planning flow (type a title → save) —
  const { editDate, setEditDate, mealText, setMealText, mealErr, beginSetMeal } = useMealPlanning(profileId)

  // — the lighter side slots' inline title editor —
  const [editSlot, setEditSlot] = useState<{ date: number; slot: string } | null>(null)
  const [slotText, setSlotText] = useState('')
  async function saveSlot(d: number, slot: string, title: string, recipeId?: string | null) {
    const v = title.trim()
    if (!v) {
      setEditSlot(null)
      setSlotText('')
      return
    }
    try {
      await createWithUndo({
        endpoint: 'meals',
        body: { date: d, slot, title: v, recipeId },
        affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY],
        message: t.undo.added(v),
        rethrow: true,
      })
      // Only close the editor once the write lands (offline: queued) — a real
      // failure keeps the typed title so it can be retried (like the grocery bar).
      setEditSlot(null)
      setSlotText('')
    } catch {
      /* keep the editor open with the text intact */
    }
  }

  // — the day's free-text memo —
  const [editNote, setEditNote] = useState<number | null>(null)
  const [noteText, setNoteText] = useState('')
  async function saveNote(d: number, text: string) {
    const v = text.trim()
    if (!v) {
      setEditNote(null)
      setNoteText('')
      return
    }
    try {
      // BOARD too: /api/board carries today's day note, so a DAY_NOTES-only
      // invalidate left the wall showing the old memo until poll (the clear's
      // undo below already had the right list — the drift proved itself). MONTH
      // carries every day's, and is where a past day's note is read.
      await write('day-notes', {
        method: 'POST',
        body: { date: d, text: v },
        affectedKeys: [DAY_NOTES_KEY, BOARD_KEY, MONTH_KEY],
        optimistic: () => paintNote(d, v),
      })
      setEditNote(null)
      setNoteText('')
    } catch {
      paintNote(d, dayNoteText)
      /* keep the editor open with the text intact */
    }
  }
  // Show the change without waiting for the refetch: a note just saved (or queued offline)
  // would otherwise read as « none » until one lands, with ＋ offering to write over it.
  // `undefined` = no note. A refused write paints the old text back.
  function paintNote(d: number, text: string | undefined) {
    const row = { id: dayNote?.id ?? 'painted', member_id: profileId }
    if (isPast)
      qc.setQueryData<DayItemsData>([...MONTH_KEY, d], (c) =>
        c && { ...c, dayNotes: [...c.dayNotes.filter((n) => n.day !== d), ...(text === undefined ? [] : [{ ...row, day: d, text }])] },
      )
    else
      qc.setQueryData<DayNotesData>(DAY_NOTES_KEY, (c) =>
        c && { notes: [...c.notes.filter((n) => n.date !== d), ...(text === undefined ? [] : [{ ...row, date: d, text, updated_at: nowSec }])] },
      )
  }
  async function clearNote(d: number) {
    const text = dayNoteText
    try {
      await write('day-notes', {
        method: 'DELETE',
        body: { date: d },
        affectedKeys: [DAY_NOTES_KEY, BOARD_KEY, MONTH_KEY],
        optimistic: () => paintNote(d, undefined),
      })
      setEditNote(null)
      setNoteText('')
      if (text !== undefined)
        recordUndo({
          message: t.undo.dayNoteCleared,
          onUndo: () =>
            void write('day-notes', {
              method: 'POST',
              body: { date: d, text },
              affectedKeys: [DAY_NOTES_KEY, BOARD_KEY, MONTH_KEY],
              optimistic: () => paintNote(d, text),
            }).catch((e) => {
              paintNote(d, undefined)
              writeFailed(e)
            }),
        })
    } catch {
      paintNote(d, text)
      /* keep the editor open so the clear can be retried */
    }
  }

  // Wipe a planned slot entirely (the ✕ beside the picker). The row hides at once,
  // the editor closes and the day goes back to its open "＋" state; the DELETE itself
  // is held behind the undo toast and « Annuler » simply un-hides (nothing was
  // written). The commit RETURNS the write and lets it reject: a rejection means
  // « the delete did not happen » (the row comes back, writeFailed says so), a 404
  // « already gone » — never a swallowed refusal read as success.
  function clearMeal(id: string) {
    // `days` (not a fresh MEALS_KEY read): the meal may live in the past-day query
    // instead, which a plain MEALS_KEY lookup would miss entirely.
    const meal = days.find((m) => m.id === id)
    if (!meal) return
    setEditDate(null)
    setMealText('')
    setEditSlot(null)
    setSlotText('')
    mealRemoval.remove([id], t.undo.mealRemoved(meal.title), () =>
      write('meals', { method: 'DELETE', body: { id }, affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY] }),
    )
  }

  // Reorder one meal within its slot (↑/↓). The server renumbers the slot.
  async function moveMeal(id: string, dir: 'up' | 'down') {
    await write('meals', { method: 'POST', body: { action: 'move', id, dir }, affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY] }).catch(writeFailed)
  }
  // Rename one meal in place (✏️) — keeps its slot/position/recipe link. Optimistic;
  // the board re-reads too (today's supper headline shows there).
  async function renameMeal(id: string, title: string) {
    const v = title.trim()
    if (!v) return
    await write('meals', {
      method: 'PATCH',
      body: { id, title: v },
      affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY],
      optimistic: (c) => {
        const patch = (d: MealsData | undefined) =>
          d ? { ...d, days: d.days.map((m) => (m.id === id ? { ...m, title: v } : m)) } : d
        c.setQueryData<MealsData>(MEALS_KEY, patch)
        // The meal may live in the past-day query instead of the window (see `isPast`).
        if (isPast) c.setQueryData<MealsData>([...MEALS_KEY, 'past', date], patch)
      },
    }).catch(writeFailed)
  }

  // "Il en reste ?" from a meal row — announce leftovers into the Restants pool,
  // through the ONE shared hook (components/kitchen/Leftovers).
  const announceLeftover = useAnnounceLeftover()

  // Easy clearing: wipe one slot's meals, or the whole day's. Snapshot the rows
  // first so Annuler can put them back (compensating undo).
  async function clearSlotMeals(d: number, slot: string) {
    const removed = days.filter((m) => m.date === d && m.slot === slot)
    // Like clearDay below: « Annuler » only for a clear that landed (a refusal says so once).
    if (!(await wrote(write('meals', { method: 'POST', body: { action: 'clear', date: d, slot }, affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY] })))) return
    if (removed.length) recordUndo({ message: t.undo.slotCleared, onUndo: () => restoreMeals(qc, removed) })
  }
  // Clearing the whole day empties the editor — leave the scene back to the grid.
  async function clearDay(d: number) {
    const removed = days.filter((m) => m.date === d)
    if (!(await wrote(write('meals', { method: 'POST', body: { action: 'clear', date: d }, affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY] })))) return
    if (removed.length) recordUndo({ message: t.undo.dayCleared, onUndo: () => restoreMeals(qc, removed) })
    close()
  }

  // Plan a recipe onto any slot — a clean quick-add (links the recipe, saves now).
  async function planRecipe(d: number, slot: string, r: Recipe) {
    setEditDate(null)
    setEditSlot(null)
    setMealText('')
    setSlotText('')
    await planMealRecipe(qc, d, slot, r)
  }

  // Plan a pooled leftover onto a day — the ONE shared implementation
  // (usePlanLeftover, Leftovers.tsx). This page carried a hand-rolled copy until
  // 2026-09-03, and it drifted exactly as that file's header warns: the fork's
  // key list was missing MEAL_HISTORY_KEY, so planning a leftover from the day
  // scene left Historique stale until the next poll.
  const planLeftover = usePlanLeftover()
  // The leftover-pick path: close whichever add-editor was open, then plan.
  function planLeftoverOnDay(d: number, slot: string, l: Leftover) {
    setEditDate(null)
    setEditSlot(null)
    setMealText('')
    setSlotText('')
    void planLeftover(l, d, slot as MealSlot)
  }

  // Drag a meal to another slot (same day) — shares the grid's reschedule helper.
  const rescheduleMeal = (id: string, toDate: number, slot?: string) => void reschedule(qc, id, toDate, slot)

  // « Déplacer… » — the row ⋯'s picker (day + slot), the mouse/keyboard MIRROR of
  // both drags (the week grid's day→day, this scene's slot→slot). Until 2026-11-05 a
  // meal could only change days by a press-and-hold on the grid — no door for a mouse
  // or a keyboard, though PARITY.md called the row ✅. Same owner (reschedule,
  // mealMutations.ts); the undo is the inverse move, so nothing is recreated.
  const [moving, setMoving] = useState<MealRow | null>(null)
  const [moveSlot, setMoveSlot] = useState<MealSlot>(heroSlot)
  const moveWeek = useWeekLabeled(meals.data?.weekStart ?? 0, meals.data?.windowDays ?? WINDOW_DAYS_DEFAULT, lang)
  const moveMealTo = (m: MealRow) => {
    setMoveSlot(isMealSlot(m.slot) ? m.slot : heroSlot)
    setMoving(m)
  }
  const moveTo = (toDate: number) => {
    const m = moving
    if (!m) return
    setMoving(null)
    if (toDate === m.date && moveSlot === m.slot) return
    void reschedule(qc, m.id, toDate, moveSlot)
    recordUndo({ message: t.undo.mealMoved(m.title), onUndo: () => void reschedule(qc, m.id, m.date, m.slot) })
  }
  // …or off every day, into « À placer » (mig 0155) — the mirror of dragging it onto
  // the grid's first card. Same id both ways, so the undo is a place back, not a copy.
  const moveToUnplaced = () => {
    const m = moving
    if (!m) return
    setMoving(null)
    void unplaceMeal(qc, m)
    recordUndo({
      message: t.undo.mealMoved(m.title),
      onUndo: () =>
        void placeMeal(qc, { id: m.id, title: m.title, recipe_id: m.recipe_id ?? null, slot: m.slot, is_leftover: m.is_leftover ?? 0, position: 0 }, m.date, m.slot),
    })
  }

  // ?focus= — LAND ON THE THING, not merely on the page that contains it.
  //
  // « Note du jour » in the calendar's ⋯ menu navigated here and stopped: the composer
  // was right there, closed, so asking for the note cost a second tap to find it. A
  // door should open onto its target ready to act. Same grammar as Réglages'
  // `?focus=` (pages/Operator.tsx): act on it, then CONSUME the param with one
  // functional setParams, so a refresh or a back-nav doesn't reopen the composer.
  //
  //   ?focus=note  the day's note composer, seeded with whatever is already written
  //   ?focus=meal  the hero slot's meal composer (paired with ?vue=repas)
  //
  // Waits until the note is KNOWN (see `noteQ`) so the composer opens with the existing text
  // rather than blanking it — the note arrives a beat after the page does.
  const focus = focusParam
  useEffect(() => {
    if (!focus || isGuest()) return
    if (focus === 'note') {
      if (!noteKnown) return // not loaded yet — try again next render
      setEditNote(date)
      setNoteText(dayNoteText ?? '')
    } else if (focus === 'meal' || focus.startsWith('meal:')) {
      // `meal` = the headline composer; `meal:<slot>` = that slot's own. The slot form
      // is what a free-text meal needs: « Choisir une recette » on a collation has to
      // land on the COLLATION, not on the supper (the door-lands-on-its-target rule).
      // The HERO slot has its own composer state (editDate/mealText); the side slots
      // share editSlot/slotText — so which one to open depends on which slot was named.
      const named = focus.startsWith('meal:') ? focus.slice(5) : ''
      if (named && isMealSlot(named) && named !== heroSlot) {
        setEditSlot({ date, slot: named })
        setSlotText('')
      } else {
        setEditDate(date)
        setMealText('')
      }
    }
    setFocusParam(null)
  }, [focus, date, heroSlot, noteKnown, dayNoteText, setFocusParam, setEditDate, setMealText])

  // A bad date in the URL → back to the grid rather than an empty editor.
  if (bad) return <StaleBounce to="/kitchen" message={t.kitchen.dayGone} />
  if (isUnauthorized(meals.error)) return <PairPrompt />

  // Read-only guest: DayEditor already gates its own controls; here the day-agenda
  // section's row-taps open edit forms and the ＋ buttons add — hide all of that, so
  // the events/chores read as plain Act cards.
  const ro = isGuest()
  const suppers = mealsFor(date, heroSlot)
  const title = capitalize(formatDayLong(date, lang))

  // « Le fil du jour » — the day read as a SHAPE (a soft time axis + a « maintenant »
  // marker), reusing the board's ribbon. Same threshold as the board: only when the
  // day has ≥2 timed things is a timeline worth drawing. Timed = an event with a clock
  // (work windows included via `until`); all-day/birthday rows aren't on the ribbon.
  const filTimed = dayEvents.filter((e) => !e.all_day && !e.birthday)
  const filShown = filTimed.length >= 2
  // One event row, shared by the ribbon (its `node`) and the Rendez-vous bucket, so
  // both render identically. The « Partager » affordance stays a bucket-only control.
  const eventActNode = (e: DayItemsData['events'][number]) => (
    <Act
      cat={e.work ? 'work' : e.birthday ? 'birthday' : 'event'}
      title={e.work ? e.title || t.auto.work : e.title}
      when={
        e.work
          ? t.auto.range(formatTime(e.at, lang), e.end != null ? formatTime(e.end, lang) : '')
          : e.birthday
            ? e.age != null
              ? t.cercle.turnsN(e.age)
              : t.board.birthday
            : e.all_day
              ? t.board.allDay
              : formatTime(e.at, lang)
      }
      who={e.work ? memberName(e.member_id) || undefined : e.business_name ?? e.contact_name ?? memberName(eventMembers(e)[0]) ?? undefined}
      whoFaces={e.work ? undefined : eventFaces(e)}
      color={e.work ? e.color ?? undefined : e.business_colour ?? undefined}
      // 🚗 when this rendez-vous takes the shared car. A work window already gets
      // its own glyph via `cat="work"`; this gives the same cue to a rendez-vous
      // that ties up the vehicle, so the day page reads like the board.
      icon={!e.work && e.car_id ? 'car-bold' : undefined}
      soon={e.birthday || e.work ? undefined : eventSoon(e.id, e.at)}
      // Its own note (migration 0121) — « apporter la carte d'assurance maladie ».
      // A derived birthday/work window has none by construction.
      note={e.work || e.birthday ? undefined : e.notes?.trim() || undefined}
      onActivate={e.work ? () => nav('/voiture') : ro || e.birthday ? undefined : () => openEventEdit(e.id)}
    />
  )
  // When the ribbon is on it OWNS the timed events (board's "steal" idiom) — the
  // Rendez-vous bucket then lists only the all-day/birthday rows + the add button.
  const bucketEvents = filShown ? dayEvents.filter((e) => e.all_day || e.birthday) : dayEvents

  return (
    <div className="scene" aria-label={title}>
      <SceneHead title={title} card="board" onClose={close} closeLabel={t.common.close} />
      <div className="scene__body">

        {/* « Journée » | « Repas » — the scene's two faces. The day's agenda and its
            meal planner had grown into one long stack; one job at a time now, with
            the door deciding the landing (?vue=repas from the meal doors). */}
        <SubTabs
          options={[
            { key: 'jour', label: t.kitchen.dayVues.jour, icon: 'calendar-blank-bold' },
            { key: 'repas', label: t.kitchen.dayVues.repas, icon: CATS.meal.icon },
          ]}
          value={vue}
          onSelect={setVue}
          ariaLabel={title}
        />


        {vue === 'jour' && (
          <>
        {/* Day weather — only today/tomorrow have a forecast (see wxQ). A calm
            glance of "what's it like out" while planning this day's meals/events. */}
        {(todayWx || tomoWx) && (
          <div className="day-plan__wx">
            {/* No aria-label on the two spans below: it only restated the visible text,
                and ARIA drops a label on a role-less span anyway (its role is `generic`),
                so it was never read. The icons are aria-hidden; the words speak. */}
            {todayWx && (
              <span className="tomorrow-wx mono">
                <span aria-hidden="true" style={{ display: 'inline-flex' }}>
                  <Icon name={weatherIcon(todayWx)} size={17} color={weatherTint(todayWx)} />
                </span>{' '}
                {todayWx.tempC}° · {t.weather[todayWx.bucket]}
                {todayTip ? ` · ${t.weather.tip[todayTip]}` : ''}
              </span>
            )}
            {tomoWx && (
              <span className="tomorrow-wx mono">
                <span aria-hidden="true" style={{ display: 'inline-flex' }}>
                  <Icon
                    name={weatherIcon({ bucket: tomoWx.bucket, isDay: true, tempC: tomoWx.highC })}
                    size={17}
                    color={weatherTint({ bucket: tomoWx.bucket, isDay: true, tempC: tomoWx.highC })}
                  />
                </span>{' '}
                {tomoWx.highC}° / {tomoWx.lowC}°
              </span>
            )}
          </div>
        )}

        {/* The day's free-text note as its HEADLINE — "what's today about", pulled up
            under the date so the day itself leads (it used to sit under the meals).
            The page owns this state; DayEditor hides its own note copy (hideNote). */}
        <div className="day-plan__note">
          {!noteKnown ? (
            // Not « no note »: not known yet, so no ＋ and no composer (see `noteQ`).
            <LoadState q={noteQ}>{null}</LoadState>
          ) : ro ? (
            // Guest: the note reads as plain text (or nothing) — no edit affordance.
            dayNote ? (
              <span className="kitchen__note-chip" aria-disabled="true">
                <span aria-hidden="true"><Icon name="pencil-simple-bold" size={16} /></span>
                <span className="kitchen__note-text">{dayNote.text}</span>
              </span>
            ) : null
          ) : editNote === date ? (
            <EditField
              value={noteText}
              onChange={setNoteText}
              onSubmit={(v) => saveNote(date, v)}
              submitLabel={t.kitchen.setMeal}
              autoFocus
              placeholder={t.kitchen.notePlaceholder}
              ariaLabel={t.kitchen.note}
            >
              {dayNote && (
                <button
                  type="button"
                  className="btn btn--ghost mono kitchen__clear-meal"
                  onClick={() => clearNote(date)}
                >
                  <InlineIcon name="trash-bold" /> {t.kitchen.clearNote}
                </button>
              )}
            </EditField>
          ) : dayNote ? (
            <button
              type="button"
              className="kitchen__note-chip"
              onClick={() => {
                setEditNote(date)
                setNoteText(dayNote.text)
              }}
            >
              <span aria-hidden="true"><Icon name="pencil-simple-bold" size={16} /></span>
              <span className="kitchen__note-text">{dayNote.text}</span>
            </button>
          ) : (
            <button
              type="button"
              className="kitchen__note-add mono"
              onClick={() => {
                setEditNote(date)
                setNoteText('')
              }}
            >
              <InlineIcon name="plus-bold" /> {t.kitchen.note}
            </button>
          )}
        </div>
        {/* « Voyage » — this day sits inside a trip. A calm header that taps into the
            trip's itinerary for this exact day, followed by the actual plans entered
            for the day (the dated itinerary notes), so the right info is right here. */}
        {dayTrips.map((tr) => {
          const jour = tripDayNum(tr.start_at)
          // A « Voyage partagé » (promoted/joined) taps into the shared scene; the sub-tab
          // param (`vue`/`jour`) is read identically there (SharedVoyagePage reuses VoyageItinerary).
          const base = tr.shared ? `/voyage/partage/${tr.id}` : `/voyage/${tr.id}`
          return (
            <div key={tr.id} className="day-plan__trip">
              <Act
                cat="event"
                title={`${t.voyage.title} · ${tr.title}`}
                when={t.voyage.dayN(jour)}
                color={tr.colour}
                // « Partagé » — a quiet icon marker (no loud pill), calm + subtle.
                badge={
                  tr.shared ? (
                    <SharedMark label={t.sharedVoyage.badge} />
                  ) : undefined
                }
                onActivate={() => nav(`${base}?vue=itineraire`)}
              />
              {dayTripPlans
                .filter((p) => p.trip_id === tr.id)
                .map((p) => (
                  <Act
                    key={p.id}
                    cat="event"
                    icon={tripCategoryIcon(p.category as TripCategory)}
                    title={p.label || p.text || t.voyage.cat[p.category as TripCategory]}
                    who={p.label && p.text ? p.text : undefined}
                    color={p.colour}
                    // Deep-link to this exact day: `&jour=N` (1-based day-of-trip) lands on
                    // that day's section inside the itinerary instead of its top.
                    onActivate={() => nav(`${base}?vue=itineraire&jour=${jour}`)}
                  />
                ))}
            </div>
          )
        })}

        {/* The day's sections, in the order the day is actually PLANNED: what is
            already booked and can't move (Rendez-vous ▸ Corvées ▸ Projets), then what
            you decide around it (the day's own list). It used to open on the todo
            list and the meal editor, with the day's own schedule scrolled off below
            them — you had to leave the page to remember what the day held (Marc,
            2026-08-26). Les repas is the « Repas » face now, one tab over.

            One anatomy for every section, so the page reads as one thing: a `SecLabel`
            header (category glyph, title, rule, quiet count) whose trailing ＋ is the
            shared `SectionAdd`, the rows, then the composer the ＋ opened — folded away
            again once something is written. That replaces four hand-rolled `.sec-label`
            divs and the two full-width « Ajouter un rendez-vous / une corvée » bars that
            camped under each list. Editing a recurring row still edits the whole
            series. */}
        <section className="day-plan__sections">
          {/* Rendez-vous — the day's schedule leads. When the day has ≥2 timed things,
              « Le fil du jour » draws it as a ribbon INSIDE this section (it owns the
              timed rows; the bucket keeps the all-day ones) rather than under a second
              heading of its own — one section, one header, one subject. */}
          <section className="day-plan__sec" style={{ '--sec-tint': CATS.event.color } as React.CSSProperties}>
            <SecLabel
              label={t.monthView.legendEvents}
              icon={CATS.event.icon}
              count={dayEvents.length}
              action={
                <SectionAdd
                  open={!!eventForm}
                  onToggle={() => setEventForm(eventForm ? null : {})}
                  label={o18n.addEvent}
                  readOnly={ro}
                />
              }
            />
            {filShown && (
              <Fil
                timed={filTimed.map((e) => ({ id: e.id, start_at: e.at, until: e.work ? e.end : undefined, node: eventActNode(e) }))}
                untimed={[]}
                anytimeLabel={t.board.anytime}
                nowLabel={t.board.now}
                showNow={dayOffset === 0}
                freeLabel={t.board.free}
                lang={lang}
              />
            )}
            {!filShown && dayEvents.length === 0 && !eventForm ? (
              <EmptyState tone="calm">{t.monthView.empty}</EmptyState>
            ) : (
              // « Partager » lives in the event PEEK (`EventPeekActions`), which every
              // row here opens — PARITY.md:102 records it as a peek action and nothing
              // else. This list used to hang a second, inline ↗ beside each row, and the
              // cost only became visible once the sweep shot below the fold: the ribbon
              // (`Fil`) takes the TIMED rows on any day with two or more of them, so the
              // inline button survived on the all-day leftovers alone — one unexplained
              // arrow floating in the gutter beside a row narrowed to make space for it,
              // on the busiest days, which are the ones you open this page for. A door
              // that appears on some rows and not others is worse than one door.
              bucketEvents.map((e) => <div key={e.id}>{eventActNode(e)}</div>)
            )}
            {!ro && eventForm && (
              <>
                <EventForm
                  key={eventForm.value?.id ?? 'new-event'}
                  members={formMembers}
                  value={eventForm.value}
                  initialDate={eventForm.value ? undefined : date}
                  onSaved={afterEventSave}
                  onCancel={() => setEventForm(null)}
                />
                {/* Editing an existing rendez-vous: « Supprimer » right under the form
                    (2026-09-16) — the day page edits inline instead of opening the peek,
                    so it needs the peek's delete door here. Same confirm, same DELETE. */}
                {eventForm.value?.id && (
                  <FormDelete
                    label={t.detail.deleteEventLabel}
                    onDelete={() => {
                      const ev = eventForm.value
                      const del = ev?.id ? eventActions.optsFor({ id: ev.id, title: ev.title ?? '' })?.onDelete : undefined
                      if (!del) return
                      setEventForm(null)
                      del()
                    }}
                  />
                )}
              </>
            )}
            {eventActions.node}
          </section>

                    {/* Tâches — every task on this day, one rule (the calendar's): every dated task,
              every occurrence, whose turn riding along; a ticked one-off stays, struck. A
              row opens the same peek as the board and the month panel: « Modifier » (the
              one task form, in its scene) and « Supprimer » (deferred). The ＋ writes a new
              task on this day. */}
          <section className="day-plan__sec" style={{ '--sec-tint': CATS.chore.color } as React.CSSProperties}>
            <SecLabel
              label={t.board.chores}
              icon={CATS.chore.icon}
              count={dayTasks.length}
              action={
                <SectionAdd
                  open={choreForm}
                  onToggle={() => setChoreForm(!choreForm)}
                  label={o18n.addChore}
                  readOnly={ro}
                />
              }
            />
            {dayTasks.length === 0 && !choreForm ? (
              <EmptyState tone="calm">{t.monthView.empty}</EmptyState>
            ) : (
              dayTasks.map((c) => {
                const who = memberName(c.who_id) || null
                return (
                  <Act
                    key={c.id}
                    cat="chore"
                    title={c.title}
                    who={who ?? undefined}
                    color={c.color ?? colorOf(formMembers, c.who_id) ?? undefined}
                    soon={c.soon}
                    past={c.done}
                    onOpen={() =>
                      detail.open(
                        buildChore({ id: c.taskId, title: c.title, color: c.color ?? colorOf(formMembers, c.who_id) ?? null, at: date, who, who_id: c.who_id, recurring: c.recurring }, detailCtx, {
                          editHref: ro ? undefined : removals.taskEditHref(c),
                          onDelete: ro ? undefined : () => removals.removeTask(c),
                        }),
                      )
                    }
                  />
                )
              })
            )}
            {!ro && choreForm && (
              <TaskForm
                key="new-chore"
                seed={emptyDraft({ date: inputFromLocalDay(date) })}
                onSaved={afterChoreSave}
                onCancel={() => setChoreForm(false)}
              />
            )}
          </section>

                    {/* This day's departure checklists (migration 0116), with check-in-place and
              one-tap templates. A loose to-do on this day is a task now, listed once in
              « Tâches » above. Its picker waits behind the header ＋ like every section here. */}
          <TodoSection
            day={date}
            title={t.departure.title}
            show="checklists"
            members={formMembers}
            bento={false}
            icon="check-square-bold"
            tint={CATS.list.color}
            picker={todoAdd.open ? 'templates' : 'none'}
            addAutoFocus={todoAdd.autoFocus}
            onAdded={todoAdd.close}
            action={<SectionAdd open={todoAdd.open} onToggle={todoAdd.toggle} label={t.todos.addPlaceholder} readOnly={ro} />}
          />

          {/* « Avant de partir » — this day's calm "before you go" screen (its departure
              checklists, that day's schedule + corvées, the weather tip, L'auto). A DOOR,
              so it sits at the FOOT now (LEAN #5): it opened the page above the day's own
              content, and "let me check what to grab" is a thought you have after reading
              the day, not before. Hidden for a read-only guest — the checklist it opens
              onto writes. */}
          {!ro && (
            <Cluster className="day-plan__doors">
              <button
                type="button"
                className="btn btn--ghost mono day-plan__add"
                onClick={() => nav(`/board/departure?day=${date}`)}
              >
                <Icon name="key-bold" size={16} /> {t.departure.title}
              </button>
            </Cluster>
          )}
        </section>
          </>
        )}

        {vue === 'repas' && (
          <section className="day-plan__sections">
            {/* Les repas — the full meal planner (DayEditor). No « Les repas » SecLabel:
                the « Repas » pill above already names the face (LEAN — a heading that
                repeats the tab is chrome). The day's note is the shared headline above
                the tabs, so DayEditor hides its own copy. */}
            <section className="day-plan__sec" style={{ '--sec-tint': CATS.meal.color } as React.CSSProperties}>
              <DayEditor
                date={date}
                recipes={recipes}
                lowItems={lowItems}
                listItems={listItems}
                pills={pillsQ.data?.pills ?? DEFAULT_PILLS}
                tagSlots={pillsQ.data?.tagSlots ?? {}}
                loved={lovedSet}
                suppers={suppers}
                mealsFor={mealsFor}
                note={dayNote}
                recipeFor={recipeForMeal}
                memberName={memberName}
                onOpenRecipe={(r) => nav(`/kitchen/recipe/${r.id}`)}
                mealErr={mealErr}
                plan={{ editDate, setEditDate, mealText, setMealText, beginSetMeal }}
                picker={{ planRecipe }}
                leftovers={{
                  pool: leftoversQ.data?.leftovers ?? [],
                  plan: planLeftoverOnDay,
                }}
                slotEdit={{ editSlot, setEditSlot, slotText, setSlotText, saveSlot }}
                noteEdit={{ editNote, setEditNote, noteText, setNoteText, saveNote, clearNote }}
                actions={{ clearMeal, moveMeal, renameMeal, clearSlotMeals, clearDay, announceLeftover, rescheduleMeal, moveMealTo }}
                hideNote
              />
            </section>
          </section>
        )}

      </div>
      {/* « Déplacer… » (the row ⋯): the shared day + slot picker, in a Sheet. */}
      <Sheet open={moving !== null} onClose={() => setMoving(null)} title={moving ? t.kitchen.moveToTitle(moving.title) : undefined} className="meal-move">
        {moving && (
          <MealPlanPicker slot={moveSlot} onSlot={setMoveSlot} week={moveWeek} onPickDay={moveTo} onPickUnplaced={moveToUnplaced} />
        )}
      </Sheet>
    </div>
  )
}



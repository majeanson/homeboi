import type { Page } from '@playwright/test'
import type { BoardEvent, BoardMealBrief, BoardNote, CercleContact, DealRow, EventsWire, HabitsWire, HealthWire, MealRow, MemberRow, RecipeWireRow, TaskItem, TransfersWire, Wire } from '../functions/_lib/wire'
import { addLocalDays, localDayStart } from '../src/lib/localDay'

// Deterministic API stubs so screenshots render populated, calm surfaces with
// no backend. Shapes mirror the page-level interfaces (Board.tsx, Kitchen.tsx,
// Routines/ToddlerView.tsx, Liste.tsx, Operator.tsx). Timestamps are fixed unix
// seconds — the server already buckets events into today/tomorrow/upcoming, so
// the client renders them under those headings regardless of the wall clock.

const DAY = 86400
// A fixed Monday-ish anchor (2026-06-08 08:00 local-ish). Only relative slotting
// and clock formatting use these; exact values don't matter for visual review.
// Exported so board specs can FREEZE the test clock to this epoch (page.clock
// .setFixedTime) — the board lifecycle (lib/itemLife) folds "past" timed items into
// a collapsed « Déjà passé » disclosure vs the REAL clock, so a spec asserting on a
// timed item (a breakfast meal, the Garderie event) is otherwise time-of-day-flaky.
// Frozen at BASE (04:00 local), every "today" item reads as upcoming-and-live.
export const BASE = 1_749_369_600 // 2025-06-08T08:00:00Z (a fixed PAST anchor, ~a year back)
// Local midnight (America/Toronto, the household TZ) of BASE's day. The meal week
// + month grids bucket meals at LOCAL midnight (src/lib/localDay addLocalDays), so
// the fixture's meal `date`s must be local-midnight-aligned or they fall off the
// grid entirely (every kitchen day would render empty).
// Exported so a spec needing another local-day-keyed fixture (school-year bounds,
// a break window…) can build off the SAME anchor as the frozen clock instead of
// re-deriving a slightly-off local midnight by hand.
export const MMID = 1_749_355_200 // 2025-06-08T00:00:00-04:00 (a Sunday — the same day as BASE)
// An ISO date N days from the real clock — for flyer run dates, since the store
// browser's current/upcoming split keys on the live Date.now() (not BASE).
// « Mots » live on the fridge notes since migration 0142. A spec that thinks in MOTS
// (member_id = the RECIPIENT, author_member_id = who left it) serves /api/notes through
// this — the ONE place the two shapes swap, mirroring src/lib/mots.ts motFromNote.
export function notesFromMots(mots: Record<string, unknown>[]): { notes: Record<string, unknown>[] } {
  return {
    notes: mots.map((m) => ({
      ...m,
      member_id: m.author_member_id ?? null,
      for_member_id: m.member_id ?? null,
      transcript: m.transcript ?? null,
      dismissed_at: m.dismissed_at ?? null,
      author_label: m.author_label ?? null,
    })),
  }
}
export const flyerIso = (days: number): string => new Date(Date.now() + days * DAY * 1000).toISOString()

const member = (id: string, display_name: string, colour: string, is_child: number): MemberRow => ({
  id, display_name, avatar_kind: 'color', avatar_ref: colour, colour, is_child,
})
const MEMBERS = [
  member('m1', 'Maman', '#B06A93', 0),
  member('m2', 'Papa', '#5891AC', 0),
  member('m3', 'Léa', '#88A36F', 1),
  member('m4', 'Noah', '#F2A03D', 1),
]

// A row builder per wire shape that has more columns than a spec cares about: a fixture
// row names what matters to it and the rest stays what the Worker answers for an unset
// column. Written after the 2026-11-06 pass over the real wire, which found the rows
// here several keys short of what D1 serves. A `null` read differently from `undefined`
// is exactly the bug a mock like this would hide.
const boardEvent = (e: Pick<BoardEvent, 'id' | 'title' | 'start_at' | 'all_day' | 'member_id'> & Partial<BoardEvent>): BoardEvent => ({
  end_at: null, car_id: null, passengers: null, contact_id: null, contact_name: null, contact_address: null,
  business_id: null, business_name: null, business_colour: null, business_address: null,
  bring_template_id: null, notes: null, soon: false,
  ...e,
})
const mealBrief = (m: Pick<BoardMealBrief, 'id' | 'title' | 'cook_member_id'> & Partial<BoardMealBrief>): BoardMealBrief => ({ is_leftover: 0, recipe_id: null, ...m })
// One task row as _lib/taskItem.ts stamps it: due today unless the fixture says otherwise.
export const boardTask = (t: Pick<TaskItem, 'source' | 'id' | 'title'> & Partial<TaskItem>): TaskItem => ({
  key: `${t.source}:${t.id}`,
  color: null,
  icon: null,
  effort: null,
  subject: null,
  kind: null,
  recurring: false,
  recurJson: null,
  day: localDayStart(new Date()),
  dueToday: true,
  overdueSince: null,
  snoozedUntil: null,
  soon: false,
  done: 'open',
  doneAt: null,
  who_id: null,
  team: [],
  announceEvening: false,
  onBoard: true,
  ...t,
})
// A someday task: in the Tâches view, never on the bento board.
export const somedayTask = (t: Pick<TaskItem, 'source' | 'id' | 'title'> & Partial<TaskItem>): TaskItem =>
  boardTask({ day: null, dueToday: false, onBoard: false, ...t })
// The same task as /api/tasks/one serves it (every task, with its schedule): the
// edit scene reads it there (lib/taskSave `taskRead`). Its day is the start a fixture gave it.
export const choreRowOf = (t: TaskItem) => ({
  id: t.id,
  title: t.title,
  rotation_json: JSON.stringify(t.team),
  current_idx: 0,
  last_done_at: t.doneAt,
  last_done_by: null,
  color: t.color,
  recur_json: t.recurJson,
  recur_start: t.day,
  lead_seconds: null,
  announce_evening: t.announceEvening ? 1 : null,
  subject_kind: t.subject?.kind ?? null,
  subject_id: t.subject?.id ?? null,
  icon: t.icon,
  effort: t.effort,
})

const boardMeal = (m: Pick<BoardMealBrief, 'id' | 'title' | 'cook_member_id'> & { slot: string; position: number; recipe_id?: string | null }) => ({ is_leftover: 0, recipe_id: null, ...m })
const mealRow = (m: Omit<MealRow, 'suggested_by' | 'recipe_id' | 'is_leftover'> & Partial<MealRow>): MealRow => ({ suggested_by: null, recipe_id: null, is_leftover: 0, ...m })
const fridgeNote = (n: Pick<BoardNote, 'id' | 'text' | 'member_id' | 'created_at'>): BoardNote => ({
  media_kind: null, media_key: null, scene_key: null, author_label: null, for_member_id: null, opened_at: null, saved_at: null, transcript: null,
  ...n,
})
const eventRow = (e: Pick<BoardEvent, 'id' | 'title' | 'start_at' | 'all_day' | 'member_id'>): EventsWire['events'][number] => ({
  end_at: null, contact_id: null, business_id: null, recur_json: null, lead_seconds: null, car_id: null, passengers: null,
  bring_template_id: null, notes: null, contact_name: null, business_name: null, business_colour: null,
  ...e,
})
const recipeRow = (r: Pick<RecipeWireRow, 'id' | 'title' | 'ingredients' | 'steps' | 'updatedAt'> & Partial<RecipeWireRow>): RecipeWireRow => ({
  servings: null, servingsUnit: null, prepMin: null, cookMin: null, totalMin: null, notes: null, source: null, image: null,
  tags: [], stepImages: [], lang: null, // null = unset: read aloud in the UI's language
  ...r,
})
const listRow = (id: string, text: string, source = 'manual') => ({
  id, text, source, added_by: null as string | null, deal_json: null as string | null, search_terms: null, checked_at: null, non_urgent: null,
})
const dealRow = (d: Omit<DealRow, 'cutout' | 'merchantId' | 'box'>): DealRow => ({ ...d, cutout: d.image, merchantId: null, box: null })

// Exported so a spec can clone it and serve a richer variant via its own route
// override (e.g. the cashier spec stages deals on several list lines for a true
// multi-tile grid — the default fixture stages just one, and the mock board is
// static so writes can't add more).
export const BOARD = {
  syncedAt: BASE,
  scope: 'today',
  members: MEMBERS,
  today: [
    boardEvent({ id: 'e0', title: 'Rappel: facture', start_at: BASE + 2 * 3600, all_day: 0, member_id: null }),
    boardEvent({ id: 'e1', title: 'Garderie', start_at: BASE + 3600, all_day: 0, member_id: 'm3' }),
    // The dentist rendez-vous rides a BUSINESS with an address, so its peek offers
    // « Itinéraire » (turn-by-turn directions) — event-peek-actions.spec exercises it.
    boardEvent({ id: 'e2', title: 'Rendez-vous dentiste', start_at: BASE + 6 * 3600, all_day: 0, member_id: 'm4', business_id: 'b1', business_name: 'Clinique dentaire Sourire', business_colour: '#4A90A4', business_address: '18 boul. Jacques-Cartier, Sherbrooke' }),
    boardEvent({ id: 'e3', title: 'Soccer', start_at: BASE + 9 * 3600, all_day: 0, member_id: 'm3' }),
  ],
  tomorrow: [boardEvent({ id: 'e4', title: 'Épicerie', start_at: BASE + DAY + 4 * 3600, all_day: 0, member_id: 'm1' })],
  upcoming: [boardEvent({ id: 'e5', title: 'Fête de Léa', start_at: BASE + 5 * DAY, all_day: 1, member_id: 'm3' })],
  // Nobody's shift falls on the fixture's day: the board's work line stays off.
  work: [],
  tonight: mealBrief({ id: 'meal1', title: 'Spaghetti maison', cook_member_id: 'm2' }),
  // ALL of today's suppers — "Ce soir" lists every one (two here, to exercise it).
  tonightMeals: [
    boardMeal({ id: 'meal1', slot: 'supper', title: 'Spaghetti maison', cook_member_id: 'm2', position: 0 }),
    boardMeal({ id: 'meal5', slot: 'supper', title: 'Salade César', cook_member_id: null, position: 1 }),
  ],
  tomorrowMeal: mealBrief({ id: 'meal2', title: 'Tacos', cook_member_id: 'm1' }),
  // The full per-day meal table + day memo (new board fields; the Now/Next and
  // per-person Lanes views read these). Absent → those views must not crash.
  // Time-ordered (breakfast → supper) with a slot holding two meals.
  todayMeals: [
    boardMeal({ id: 'meal4', slot: 'breakfast', title: 'Crêpes', cook_member_id: null, position: 0 }),
    boardMeal({ id: 'meal1', slot: 'supper', title: 'Spaghetti maison', cook_member_id: 'm2', position: 0 }),
    boardMeal({ id: 'meal5', slot: 'supper', title: 'Salade César', cook_member_id: null, position: 1 }),
  ],
  heroSlot: 'supper',
  dayNote: { id: 'dn1', text: 'Sans gluten ce soir', member_id: 'm1' },
  tomorrowMeals: [boardMeal({ id: 'meal2', slot: 'supper', title: 'Tacos', cook_member_id: 'm1', position: 0 })],
  tomorrowNote: null,
  list: [
    // l1 carries a staged flyer deal (deal_json) — the cashier set now lives on the
    // list, so this is what drives the "show the cashier" button and the row's ✓.
    {
      ...listRow('l1', 'Lait'),
      added_by: 'm1',
      // Its dates ride flyerIso (the LIVE clock, like the flyer fixtures) rather than
      // BASE: they are the thing a cashier checks, and a deal dated a year back reads
      // as expired on every surface that asks « est-ce encore l’aubaine ? ». Both were
      // null until 2026-09-10 — so the till PEEK, the one screen whose whole job is to
      // be read by someone else across a counter, was photographed with no validity.
      deal_json: JSON.stringify({ id: 101, flyerId: 5001, name: 'Lait 2% 4L', price: 4.99, wasPrice: 6.49, unitPrice: 1.25, unitLabel: '/L', unitKind: 'volume', unitApprox: false, merchant: 'Super C', logo: 'data:image/svg+xml,%3Csvg xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 viewBox%3D%220 0 96 24%22%3E%3Crect width%3D%2296%22 height%3D%2224%22 rx%3D%224%22 fill%3D%22%23d33%22%2F%3E%3Ctext x%3D%2248%22 y%3D%2217%22 font-size%3D%2214%22 font-weight%3D%22700%22 fill%3D%22%23fff%22 text-anchor%3D%22middle%22 font-family%3D%22sans-serif%22%3ESUPER C%3C%2Ftext%3E%3C%2Fsvg%3E', premium: true, image: 'data:image/svg+xml,%3Csvg xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 viewBox%3D%220 0 60 60%22%3E%3Crect width%3D%2260%22 height%3D%2260%22 fill%3D%22%23cfe8d6%22%2F%3E%3Ctext x%3D%2230%22 y%3D%2235%22 font-size%3D%2210%22 text-anchor%3D%22middle%22%3E🥛%3C%2Ftext%3E%3C%2Fsvg%3E', validFrom: flyerIso(-2), validTo: flyerIso(4) }),
    },
    listRow('l2', 'Pain'),
    listRow('l3', 'Pommes', 'ghost'),
    listRow('l4', 'Couches'),
  ],
  // Two notes, so the strip's « Tout effacer » (shown only past one note) is
  // exercised alongside the per-note tap-to-clear.
  notes: [
    fridgeNote({ id: 'n1', text: 'Bonne chance à ton examen !', member_id: 'm1', created_at: BASE }),
    fridgeNote({ id: 'n2', text: 'Rendez-vous dentiste jeudi', member_id: 'm2', created_at: BASE }),
  ],
  // Every task due, owed or ticked today, in ONE list (_lib/taskViews `boardTasks`): a
  // recurring chore due today (Léa's turn) and the loose to-do pinned to today (the same
  // row TODOS lists, as the payload carries it since 2026-11-08).
  tasks: [
    boardTask({ source: 'task', id: 'c1', title: 'Sortir les poubelles', color: '#88A36F', recurring: true, who_id: 'm3', team: ['m3'] }),
    boardTask({ source: 'task', id: 'td1', title: 'Clés + téléphone + portefeuille' }),
  ],
  // « À venir »: a recurring task coming later this week (Papa's turn).
  tasksAhead: [
    boardTask({ source: 'task', id: 'c2', title: 'Vaisselle', color: '#7BB0C9', recurring: true, day: BASE + 3 * DAY, dueToday: false, onBoard: false, who_id: 'm2', team: ['m2'] }),
  ],
    // Undated leftovers to finish — the "Restants à finir" reminder card.
  leftovers: [{ id: 'lo1', title: 'Pâté chinois', recipe_id: null, source_meal_id: null }],
}

export const MEALS = {
  weekStart: MMID,
  windowDays: 10, // full 10-day countdown block (see functions/api/meals.ts)
  days: [
    // Linked to the saved recipe rc1 (recipe_id) — the grid's 📖 opens it exactly.
    mealRow({ id: 'meal1', date: MMID, slot: 'supper', title: 'Spaghetti maison', cook_member_id: 'm2', recipe_id: 'rc1', position: 0 }),
    // A SECOND supper in the same slot (N per slot) — the grid lists both, each
    // with its own ✕ / ↑↓.
    mealRow({ id: 'meal5', date: MMID, slot: 'supper', title: 'Salade César', cook_member_id: null, position: 1 }),
    mealRow({ id: 'meal2', date: MMID + DAY, slot: 'supper', title: 'Tacos', cook_member_id: 'm1', position: 0 }),
    // A kid-suggested supper (Léa, m3) sitting in a slot that was empty — shows the
    // "💡 Léa" note in the parent week. cook is null until a parent decides.
    mealRow({ id: 'meal3', date: MMID + 3 * DAY, slot: 'supper', title: 'Saumon & riz', cook_member_id: null, suggested_by: 'm3', position: 0 }),
    // A déjeuner (breakfast) side slot on day one.
    mealRow({ id: 'meal4', date: MMID, slot: 'breakfast', title: 'Crêpes', cook_member_id: null, position: 0 }),
  ],
  // The last few days of non-leftover meals (deduped by title) — the Restants
  // "Suggestions" quick-pick source (see functions/api/meals.ts `recent`).
  recent: [
    mealRow({ id: 'meal1', date: MMID, slot: 'supper', title: 'Spaghetti maison', cook_member_id: 'm2', recipe_id: 'rc1', position: 0 }),
    mealRow({ id: 'meal5', date: MMID, slot: 'supper', title: 'Salade César', cook_member_id: null, position: 1 }),
    mealRow({ id: 'meal4', date: MMID, slot: 'breakfast', title: 'Crêpes', cook_member_id: null, position: 0 }),
  ],
}

const PANTRY = {
  low: [
    { id: 'p1', item: 'Beurre', marked_at: BASE - 2 * 3600 },
    { id: 'p2', item: 'Café', marked_at: BASE - 5 * 3600 },
    { id: 'p3', item: 'Papier hygiénique', marked_at: BASE - DAY },
  ],
}

// Cards store an emoji (the CardDeckEditor palette / DECK_EMOJIS), NOT a named
// icon — ToddlerView renders card.icon as text, so the fixture must use real emoji.
const ROUTINE_CARDS = [
  { icon: '👕', label: 'Habille-toi', narration: "C'est l'heure de s'habiller" },
  { icon: '🥞', label: 'Déjeuner' },
  { icon: '🪥', label: 'Brosse tes dents' },
  { icon: '🎒', label: 'Sac à dos' },
]

// « Mes habitudes » — one habit of each kind, plus a week-quota one and an
// intra-day one. `due_days` are LOCAL midnights around MMID, so a spec freezing
// the clock to BASE sees them all due today. `days: []` = nothing marked yet (the
// check-in scene's start state). A household habit (member_id null) and two of
// Maman's (m1) exercise the private-ish face filter. hb6 is archived (paused) —
// exercises the « En pause » fold (it must be invisible everywhere else on the
// scene). hb7 rides the 'hours' rhythm: no due_days (it's due EVERY day), its
// day_times computed server-side from the window, and its moments ARE its
// reminders — 08:00 · 12:00 · 16:00 · 20:00.
const HABITS = {
  today: MMID,
  days: [] as HabitsWire['days'],
  marks: [] as HabitsWire['marks'],
  habits: [
    { id: 'hb1', member_id: null, title: 'Marcher dehors', icon: '🚶', colour: '#88A36F', kind: 'do', target: null, unit: '', cadence: 'recur', recur: null, week_times: null, day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [540], position: 0, archived: false, due_days: [MMID - DAY, MMID, MMID + DAY] },
    { id: 'hb2', member_id: 'm1', title: 'Boire de l’eau', icon: '💧', colour: '#5891AC', kind: 'count', target: 8, unit: 'verres', cadence: 'recur', recur: null, week_times: null, day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [], position: 1, archived: false, due_days: [MMID - DAY, MMID, MMID + DAY] },
    { id: 'hb3', member_id: 'm1', title: 'Cigarettes', icon: '🚬', colour: '#C87941', kind: 'limit', target: 5, unit: '', cadence: 'recur', recur: null, week_times: null, day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [], position: 2, archived: false, due_days: [MMID - DAY, MMID, MMID + DAY] },
    { id: 'hb4', member_id: null, title: 'Pas de chocolat', icon: '🍫', colour: '#B06A93', kind: 'avoid', target: null, unit: '', cadence: 'recur', recur: null, week_times: null, day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [], position: 3, archived: false, due_days: [MMID - DAY, MMID, MMID + DAY] },
    { id: 'hb5', member_id: null, title: 'Sortie à vélo', icon: '🚲', colour: '#F2A03D', kind: 'do', target: null, unit: '', cadence: 'week', recur: null, week_times: 2, day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [], position: 4, archived: false, due_days: [] },
    // Due today (like hb1) so « Reprendre » lands it straight back in the ASKING
    // list — no fold to open first to see it reappear.
    { id: 'hb6', member_id: null, title: 'Méditer', icon: '🧘', colour: '#7C9885', kind: 'do', target: null, unit: '', cadence: 'recur', recur: null, week_times: null, day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [], position: 5, archived: true, due_days: [MMID - DAY, MMID, MMID + DAY] },
    { id: 'hb7', member_id: null, title: 'Bouger un peu', icon: '🧍', colour: '#7C9885', kind: 'do', target: null, unit: '', cadence: 'hours', recur: null, week_times: null, day_times: 4, every_hours: 4, window_start: 480, window_end: 1200, reminders: [], position: 6, archived: false, due_days: [] },
  ],
}

// One object that satisfies BOTH the parent RoutineRow (name/memberName/cards)
// and the toddler Routine (color/avatarPhoto/cards[].icon/doneIdx).
const ROUTINES = {
  routines: [
    {
      id: 'r1',
      name: 'Matin',
      memberId: 'm3',
      memberName: 'Léa',
      color: '#88A36F',
      avatarPhoto: null,
      timeOfDay: 'morning',
      cards: ROUTINE_CARDS,
      cardsNarration: ROUTINE_CARDS.map(() => ''),
      cardsPhoto: ROUTINE_CARDS.map(() => ''),
      timers: {},
      doneIdx: [0],
      // Léa picked the fox. Without a companion the buddy simply doesn't render, so
      // the fixture has to carry one for any spec that drives « le truc » (or the
      // creature at all) to have something to tap.
      companion: 'fox',
    },
    {
      id: 'r2',
      name: 'Dodo',
      memberId: 'm4',
      memberName: 'Noah',
      color: '#F2A03D',
      avatarPhoto: null,
      timeOfDay: 'evening',
      cards: ROUTINE_CARDS.slice(0, 3),
      cardsNarration: ['', '', ''],
      cardsPhoto: ['', '', ''],
      timers: {},
      doneIdx: [],
      companion: null,
    },
  ],
  date: MMID,
}

// image null → the card shows the 🍳 placeholder (offline-safe; a remote URL
// wouldn't load in the frontend-only harness).
export const RECIPES = {
  recipes: [
    recipeRow({
      id: 'rc1',
      title: 'Spaghetti maison',
      ingredients: ['400 g de pâtes', '1 pot de sauce tomate', '500 g de bœuf haché', '1 oignon', '15 ml (1 c. à soupe) d’huile d’olive', '1 c. à thé de sel', '1/4 c. à thé de poivre'],
      steps: ['Faire bouillir les pâtes 10 minutes.', 'Faire revenir le bœuf et l’oignon.', 'Ajouter la sauce et mijoter 20 minutes.'],
      servings: 4,
      prepMin: 15,
      cookMin: 30,
      totalMin: null,
      notes: 'Ajoute du parmesan au service.',
      source: null,
      image: null,
      tags: ['rapide', 'préféré'],
      updatedAt: BASE - DAY,
    }),
    // Sectioned recipe ("## " markers) + a named yield unit — exercises the
    // grouped sheet/cook-mode rendering and the "24 biscuits" servings label.
    recipeRow({
      id: 'rc4',
      title: 'Biscuits glacés',
      ingredients: [
        '## Biscuits',
        '250 g de farine',
        '125 g de beurre mou',
        '100 g de sucre',
        '1 œuf',
        '## Glaçage',
        '120 g de sucre en poudre',
        '30 ml de lait',
      ],
      steps: [
        '## Biscuits',
        'Crémer le beurre et le sucre.',
        'Incorporer l’œuf, puis la farine.',
        'Cuire 12 minutes à 180 °C.',
        '## Glaçage',
        'Fouetter le sucre en poudre et le lait.',
        'Étaler sur les biscuits refroidis.',
      ],
      servings: 24,
      servingsUnit: 'biscuits',
      prepMin: 20,
      cookMin: 12,
      totalMin: null,
      notes: null,
      source: null,
      image: null,
      tags: ['dessert'],
      updatedAt: BASE - DAY / 2,
    }),
    recipeRow({
      id: 'rc2',
      title: 'Tacos au poulet',
      ingredients: ['Tortillas', 'Poitrines de poulet', 'Salsa', 'Laitue', 'Fromage râpé'],
      steps: ['Cuire le poulet en lanières.', 'Garnir les tortillas.'],
      servings: 4,
      notes: null,
      source: 'https://exemple.ca/tacos',
      image: null,
      tags: ['rapide'],
      updatedAt: BASE - 2 * DAY,
    }),
    recipeRow({
      id: 'rc3',
      title: 'Saumon & riz',
      ingredients: ['Filets de saumon', 'Riz', 'Citron', 'Brocoli'],
      steps: ['Cuire le riz.', 'Griller le saumon.', 'Vapeur le brocoli.'],
      servings: 2,
      notes: null,
      source: null,
      image: null,
      tags: [],
      updatedAt: BASE - 3 * DAY,
    }),
  ],
}

const GHOSTS = {
  ghosts: [
    { key: 'lait', label: 'Lait', status: 'due', cadenceDays: 5, lastAt: BASE - 6 * DAY, count: 12 },
    { key: 'oeufs', label: 'Œufs', status: 'soon', cadenceDays: 7, lastAt: BASE - 5 * DAY, count: 8 },
    // Tracked but nowhere near renewal — rendered as a quiet untagged chip.
    { key: 'cafe', label: 'Café', status: 'later', cadenceDays: 14, lastAt: BASE - 2 * DAY, count: 3 },
  ],
  staples: [],
}

// list?view=history — everything the household has added/bought before; feeds
// the add bar's typeahead chips. 'Beurre' also sits on the done shelf above.
const LIST_HISTORY = {
  items: [
    // Beurre carries its last flyer synonyms — a quick-add re-add must restock them.
    { key: 'beurre', text: 'Beurre', count: 5, lastAt: BASE - 3600, searchTerms: '["beurre","butter"]' },
    { key: 'yogourt grec', text: 'Yogourt grec', count: 4, lastAt: BASE - 2 * DAY, searchTerms: null },
    { key: 'bananes', text: 'Bananes', count: 3, lastAt: BASE - 4 * DAY, searchTerms: null },
  ],
}

const GHOST_MANAGE = {
  // Tracking is conscious: only staples + operator-added rows appear as items;
  // frequent untracked buys are offered separately as opt-in candidates.
  items: [
    { key: 'lait', label: 'Lait', cadenceDays: 5, source: 'staple', muted: false, count: 12, lastAt: BASE - 6 * DAY },
    { key: 'oeufs', label: 'Œufs', cadenceDays: 7, source: 'staple', muted: false, count: 8, lastAt: BASE - 5 * DAY },
    { key: 'café', label: 'Café', cadenceDays: 14, source: 'manual', muted: true, count: 3, lastAt: null },
  ],
  candidates: [
    { key: 'yogourt', label: 'Yogourt grec', count: 4, cadenceDays: 9 },
    { key: 'bananes', label: 'Bananes', count: 3, cadenceDays: 6 },
  ],
}

// The tasks the one form can open, in /api/tasks/one's row shape (it was the /api/chores
// alias's list, deleted in review #37).
type TaskOneRow = NonNullable<Wire['tasks/one']['task']>
const TASK_ROWS: TaskOneRow[] = [
    { id: 'c1', title: 'Sortir les poubelles', rotation_json: JSON.stringify(['m1', 'm2']), current_idx: 0, last_done_at: null, last_done_by: null, color: '#88A36F', recur_json: null, recur_start: null, lead_seconds: null, announce_evening: null, subject_kind: null, subject_id: null, icon: null, effort: null },
    { id: 'c2', title: 'Vaisselle', rotation_json: JSON.stringify(['m2', 'm1']), current_idx: 1, last_done_at: BASE - DAY, last_done_by: null, color: '#7BB0C9', recur_json: null, recur_start: null, lead_seconds: null, announce_evening: null, subject_kind: null, subject_id: null, icon: null, effort: null },
    // The two tasks TODOS lists too, so their edit scenes open on a row.
    { id: 'td1', title: 'Clés + téléphone + portefeuille', rotation_json: '[]', current_idx: 0, last_done_at: null, last_done_by: null, color: null, recur_json: null, recur_start: localDayStart(new Date()), lead_seconds: null, announce_evening: null, subject_kind: null, subject_id: null, icon: null, effort: null },
    { id: 'td2', title: 'Boîte à lunch des enfants', rotation_json: '[]', current_idx: 0, last_done_at: null, last_done_by: null, color: null, recur_json: null, recur_start: null, lead_seconds: null, announce_evening: null, subject_kind: null, subject_id: null, icon: null, effort: null },
]

const EVENTS = {
  events: [
    eventRow({ id: 'e1', title: 'Garderie', start_at: BASE + 3600, all_day: 0, member_id: 'm3' }),
    eventRow({ id: 'e5', title: 'Fête de Léa', start_at: BASE + 5 * DAY, all_day: 1, member_id: 'm3' }),
  ],
}

// « L'année » horizon (/api/year → YearView). Two constraints the other fixtures
// don't have:
//   • The view's window is [first of THIS month, +12 months) off the live clock and
//     it isn't polled, so BASE (a year in the past) would fall outside it entirely.
//   • Its mini-month dots are keyed by LOCAL-midnight day (lib/monthgrid), so a raw
//     `now + n*86400` misses every grid cell by the clock's time-of-day and paints
//     nothing. Step the same DST-safe way the grid does.
const yearDay = (n: number): number => addLocalDays(localDayStart(new Date()), n)
const YEAR = {
  birthdays: [{ id: 'yb1', name: 'Léa', day: yearDay(12), age: 5, memberId: 'm3' }],
  events: [{ id: 'ye1', title: 'Rendez-vous chez le dentiste', day: yearDay(40) }],
  tasks: [{ id: 'yu1', kind: 'upkeep' as const, title: 'Pneus d’hiver', color: null, day: yearDay(120), done: false }],
  life: [{ carnetId: 'yc1', name: 'Chauffe-eau', color: null, day: yearDay(220) }],
  trips: [{ id: 'yt1', title: 'Gaspésie', colour: '#2a8f85', start_at: yearDay(20), end_at: yearDay(27) }],
}

const DEVICES = {
  devices: [
    { id: 'd1', label: 'Tablette cuisine', kind: 'kiosk', last_seen_at: BASE - 600, created_at: BASE - 30 * DAY, revoked_at: null },
  ],
}

// `fresh` (the brand-new household) empties every route's arrays but keeps its shape.
// These routes are NOT household content — a new household still has an identity, a
// working service, a sky, and this week's flyers — so they answer normally.
const FRESH_EXEMPT = new Set(['auth/me', 'household', 'health', 'weather', 'wonder', 'flyer', 'flyers', 'deals', 'recipe-tags', 'todo-templates'])
function emptyArrays(v: unknown): unknown {
  if (Array.isArray(v)) return []
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = emptyArrays(val)
    return out
  }
  return v
}

// « L'auto » (#28) read model — the board AutoCard reads today, /voiture reads a
// week. A populated model so the board's L'auto glance card and the /voiture editor
// both render with real content. `today` MUST equal a days[].day or AutoCard finds
// no day. NOTE: this also makes the board mount the AutoCard (the old empty `{}`
// fallthrough left it absent — and would in fact have CRASHED AutoCardView's
// model.days.find if it had mounted); the real shape is the safe, covered state.
export const CAR = {
  cars: [{ id: 'car1', name: 'La familiale', color: '#5891AC' }],
  primaryCarId: 'car1',
  hasSchedule: true,
  now: BASE,
  today: MMID,
  status: { free: false, until: BASE + 9 * 3600, span: { start: BASE - 3600, end: BASE + 9 * 3600, label: 'Travail', holderId: 'm2' }, committed: true },
  membersOut: ['m2'],
  days: [
    {
      day: MMID,
      spans: [{ start: MMID + 8 * 3600, end: MMID + 17 * 3600, label: 'Travail', holderId: 'm2' }],
      // spans + the day's car-taking rendez-vous (ride1 at 18 h, 2 h default window).
      carSpans: [
        { start: MMID + 8 * 3600, end: MMID + 17 * 3600, label: 'Travail', holderId: 'm2' },
        { start: MMID + 18 * 3600, end: MMID + 20 * 3600, label: 'Soccer de Léa', holderId: 'm1' },
      ],
      rides: [{ id: 'ride1', title: 'Soccer de Léa', at: MMID + 18 * 3600, allDay: 0, carId: 'car1', passengers: ['m3'], memberId: 'm1', contactId: null, contactName: null, businessId: null, businessName: null, conflict: false }],
      override: null,
    },
    {
      day: MMID + DAY,
      spans: [{ start: MMID + DAY + 8 * 3600, end: MMID + DAY + 16 * 3600, label: 'Travail', holderId: 'm2' }],
      // No rendez-vous takes the car, so the resolved busy set IS the schedule.
      carSpans: [{ start: MMID + DAY + 8 * 3600, end: MMID + DAY + 16 * 3600, label: 'Travail', holderId: 'm2' }],
      rides: [],
      override: null,
    },
    {
      day: MMID + 2 * DAY,
      // No work window at all — but a rendez-vous DOES take the car. This is the
      // regression fixture: the day is busy 14–16 h even though `spans` is empty, and
      // /voiture must not print « Libre toute la journée » above the rendez-vous below.
      spans: [],
      carSpans: [{ start: MMID + 2 * DAY + 14 * 3600, end: MMID + 2 * DAY + 16 * 3600, label: 'Rendez-vous dentiste', holderId: 'm1' }],
      rides: [{ id: 'ride2', title: 'Rendez-vous dentiste', at: MMID + 2 * DAY + 14 * 3600, allDay: 0, carId: 'car1', passengers: ['m4'], memberId: 'm1', contactId: null, contactName: null, businessId: null, businessName: null, conflict: false }],
      override: null,
    },
  ],
}

// The todos list, served at /api/todos (board glance = global + today). Two tasks (the
// « Tâches » card reads them from the board's `tasks` list) plus an instantiated « Avant de
// partir » checklist pinned to TODAY (source_template_id set, mig 0116 — the departure card +
// scene render these; the « Tâches » card must NOT). Same
// day helper as every other mock anchor (yearDay) so the fixture and the app agree
// on what "today" means whatever timezone the runner sits in.
const TODAY_DAY = localDayStart(new Date())
const TODOS = {
  todos: [
    { id: 'td1', title: 'Clés + téléphone + portefeuille', day: TODAY_DAY, member_id: null, done_at: null, position: 0, section: null, source_template_id: null, created_at: BASE, subject_kind: null, subject_id: null, icon: null, color: null, effort: null },
    { id: 'td2', title: 'Boîte à lunch des enfants', day: null, member_id: 'm1', done_at: null, position: 1, section: null, source_template_id: null, created_at: BASE, subject_kind: null, subject_id: null, icon: null, color: null, effort: null },
    { id: 'td3', title: 'Vérifier les portes', day: TODAY_DAY, member_id: null, done_at: null, position: 0, section: 'Avant de partir', source_template_id: 'tpl1', created_at: BASE, subject_kind: null, subject_id: null, icon: null, color: null, effort: null },
    { id: 'td4', title: 'Bouteille d’eau', day: TODAY_DAY, member_id: null, done_at: null, position: 1, section: 'Avant de partir', source_template_id: 'tpl1', created_at: BASE, subject_kind: null, subject_id: null, icon: null, color: null, effort: null },
  ],
}

// Reusable checklist TEMPLATES — instantiated into real todos from the TodoSection
// add field (Réglages ▸ À compléter authors them). A list with a nested ref to a
// second list, to exercise composed sections.
const TODO_TEMPLATES = {
  templates: [
    { id: 'tpl1', title: 'Avant de partir', position: 0, items: [{ kind: 'item', label: 'Vérifier les portes' }, { kind: 'item', label: 'Clés + téléphone + portefeuille' }, { kind: 'ref', refId: 'tpl2' }] },
    { id: 'tpl2', title: 'Sac des enfants', position: 1, items: [{ kind: 'item', label: 'Boîte à lunch' }, { kind: 'item', label: 'Bouteille d’eau' }] },
  ],
}

// « Le cercle » — a populated people graph so the directory, the family COLOURS, the
// Liens (ego) graph and the generational Arbre all render with real content. Members
// are the Maisonnée; contacts add an extended family + a few social ties. The named
// groups carry the colours the tree/Liste paint families with (the new family-colour
// + grouping pass — commit 0dd7b9a). Shapes mirror src/lib/cercle.ts wire types.
const CERCLE_MEMBERS = [
  { id: 'm1', displayName: 'Maman', avatarKind: 'color', avatarRef: '#B06A93', colour: '#B06A93', isChild: false, email: 'maman@exemple.ca', phone: '514-555-0101', birthday: '1988-04-12', notes: null, gender: 'f' },
  { id: 'm2', displayName: 'Papa', avatarKind: 'color', avatarRef: '#5891AC', colour: '#5891AC', isChild: false, email: null, phone: '514-555-0102', birthday: '1986-09-03', notes: null, gender: 'm' },
  { id: 'm3', displayName: 'Léa', avatarKind: 'color', avatarRef: '#88A36F', colour: '#88A36F', isChild: true, email: null, phone: null, birthday: '2017-06-25', notes: null, gender: 'f' },
  { id: 'm4', displayName: 'Noah', avatarKind: 'color', avatarRef: '#F2A03D', colour: '#F2A03D', isChild: true, email: null, phone: null, birthday: '2019-11-30', notes: null, gender: 'm' },
]
// c1–c3 are the Maisonnée's own extended family (Famille). Everyone from c4 down is
// SOCIAL: two friends who have families of their OWN (Gagnon, Roy — so Social ▸ Arbre
// has real trees to draw side by side), a hockey group of three unrelated people, one
// colleague, and a neighbour in no circle at all (« Autres personnes »).
const CERCLE_CONTACTS = [
  { id: 'c1', firstName: 'Rose', lastName: 'Tremblay', nickname: 'Mamie', photoKey: null, birthday: '1958-03-19', email: null, phone: '450-555-0201', address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'f' },
  { id: 'c2', firstName: 'Jean', lastName: 'Tremblay', nickname: 'Papi', photoKey: null, birthday: '1956-07-08', email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c3', firstName: 'Marc', lastName: 'Tremblay', nickname: null, photoKey: null, birthday: '1990-12-01', email: 'marc@exemple.ca', phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c4', firstName: 'Sophie', lastName: 'Gagnon', nickname: null, photoKey: null, birthday: '1989-05-22', email: null, phone: '514-555-0303', address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'f' },
  { id: 'c5', firstName: 'Thomas', lastName: 'Roy', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c6', firstName: 'Luc', lastName: 'Bélanger', nickname: 'Voisin', photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c7', firstName: 'Étienne', lastName: 'Gagnon', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c8', firstName: 'Zoé', lastName: 'Gagnon', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'f' },
  { id: 'c9', firstName: 'Malik', lastName: 'Gagnon', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c10', firstName: 'Julie', lastName: 'Roy', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'f' },
  { id: 'c11', firstName: 'Alice', lastName: 'Roy', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'f' },
  { id: 'c12', firstName: 'Karim', lastName: 'Benali', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c13', firstName: 'Nadia', lastName: 'Fortin', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'f' },
  { id: 'c14', firstName: 'Pierre-Luc', lastName: 'Caron', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
  { id: 'c15', firstName: 'Éric', lastName: 'Nadeau', nickname: null, photoKey: null, birthday: null, email: null, phone: null, address: null, notes: null, tags: [], memberId: null, customFields: [], gender: 'm' },
]
// Inverse-paired links: the relationship engine stores both type + reverseType.
const L = (id: string, aK: string, aId: string, bK: string, bId: string, type: string, reverseType: string) => ({
  id, personAKind: aK, personAId: aId, personBKind: bK, personBId: bId, type, reverseType, label: null, notes: null,
})
const CERCLE_LINKS = [
  L('k1', 'member', 'm1', 'member', 'm3', 'parent', 'child'),
  L('k2', 'member', 'm1', 'member', 'm4', 'parent', 'child'),
  L('k3', 'member', 'm2', 'member', 'm3', 'parent', 'child'),
  L('k4', 'member', 'm2', 'member', 'm4', 'parent', 'child'),
  L('k5', 'member', 'm1', 'member', 'm2', 'spouse', 'spouse'),
  L('k6', 'contact', 'c1', 'member', 'm1', 'parent', 'child'),
  L('k7', 'contact', 'c2', 'member', 'm1', 'parent', 'child'),
  L('k8', 'contact', 'c1', 'contact', 'c2', 'spouse', 'spouse'),
  L('k9', 'contact', 'c3', 'member', 'm1', 'sibling', 'sibling'),
  // Social ties reach the household but never cross into Famille (best_friend and
  // colleague are not family rels), so a friend's own family stays on the Social side.
  L('k10', 'contact', 'c4', 'member', 'm1', 'best_friend', 'best_friend'),
  L('k11', 'contact', 'c5', 'member', 'm2', 'colleague', 'colleague'),
  // Sophie's family.
  L('k12', 'contact', 'c4', 'contact', 'c7', 'spouse', 'spouse'),
  L('k13', 'contact', 'c4', 'contact', 'c8', 'parent', 'child'),
  L('k14', 'contact', 'c4', 'contact', 'c9', 'parent', 'child'),
  L('k15', 'contact', 'c7', 'contact', 'c8', 'parent', 'child'),
  L('k16', 'contact', 'c7', 'contact', 'c9', 'parent', 'child'),
  // Thomas's family.
  L('k17', 'contact', 'c5', 'contact', 'c10', 'spouse', 'spouse'),
  L('k18', 'contact', 'c5', 'contact', 'c11', 'parent', 'child'),
  L('k19', 'contact', 'c10', 'contact', 'c11', 'parent', 'child'),
  // The friendships that tie those families together — what Social ▸ Arbre draws as
  // dashed connectors, and aligns the two trees on.
  L('k20', 'contact', 'c4', 'contact', 'c5', 'friend', 'friend'),
  L('k21', 'contact', 'c7', 'contact', 'c6', 'friend', 'friend'),
  L('k22', 'contact', 'c4', 'contact', 'c12', 'friend', 'friend'),
]
const CERCLE_GROUPS = [
  { id: 'g1', name: 'Famille Tremblay', kind: 'family', colour: '#C2563A', memberKeys: [{ personId: 'c1', personKind: 'contact' }, { personId: 'c2', personKind: 'contact' }, { personId: 'c3', personKind: 'contact' }] },
  // A « friends »-kind group implies a friend tie between its members (friendLinksFromGroups).
  { id: 'g2', name: 'Le hockey', kind: 'friends', colour: '#5891AC', memberKeys: [{ personId: 'c12', personKind: 'contact' }, { personId: 'c13', personKind: 'contact' }, { personId: 'c14', personKind: 'contact' }] },
  { id: 'g3', name: 'Collègues', kind: 'work', colour: '#7BB0C9', memberKeys: [{ personId: 'c15', personKind: 'contact' }] },
]
export const CERCLE = {
  members: CERCLE_MEMBERS,
  contacts: CERCLE_CONTACTS.map((c): CercleContact => ({ ...c, giftIdeas: null })),
  links: CERCLE_LINKS,
  groups: CERCLE_GROUPS,
  pets: [],
}

const AUTH_ME = {
  signedIn: true,
  email: 'famille@exemple.ca',
  household: { id: 'h1', name: 'Maison Tremblay', tier: 'free' },
  memberId: null,
  verified: true,
}

// « Les virements » read model (`/api/transfers`, mig 0126) — ONE composed shape:
// the standing agreements with their derived `due` midnights + catch-up projection,
// and the transfers already sent. Every date is an MMID-relative LOCAL midnight, so
// the fixture reads the same in any timezone and the state matrix can rebase it onto
// its own clock.
//
// One plan, deliberately mid-flight: a payment two weeks back that nobody has logged
// (the composer's whole reason to exist — it arrives with that date ticked), today's,
// and the next one. Two sent transfers: an ordinary share and a « renflou » top-up,
// so the history shows both line kinds rather than one repeated.
const TRANSFER_PLAN = {
  id: 'p1',
  title: 'Hypothèque',
  amountCents: 81282,
  recur: { freq: 'weekly', interval: 2 },
  anchorAt: MMID - 14 * DAY,
  shares: { m1: 25641, m2: 55641 },
  catchup: { behindMemberId: 'm2', gapCents: 7_200_000, asOf: MMID - 14 * DAY, termEnd: MMID + 365 * DAY },
  colour: null,
  position: 0,
  note: null,
  due: [MMID - 14 * DAY, MMID, MMID + 14 * DAY],
  projection: {
    behindMemberId: 'm2',
    aheadMemberId: 'm1',
    gapCents: 7_200_000,
    asOf: MMID - 14 * DAY,
    termEnd: MMID + 365 * DAY,
    extraPerPayment: 30_000,
    paymentsSoFar: 1,
    caughtUpCents: 200_000,
    remainingCents: 7_000_000,
    paymentsLeft: 25,
    projectedRemainingCents: 6_250_000,
  },
}
const TRANSFERS: TransfersWire = {
  today: MMID,
  more: false,
  plans: [TRANSFER_PLAN],
  transfers: [
    {
      id: 't1',
      memberId: 'm2',
      sentAt: MMID - 28 * DAY,
      lines: [{ kind: 'plan', planId: 'p1', dueAt: MMID - 28 * DAY, amountCents: 55641 }],
      totalCents: 55641,
      // A memo with NO date in it, deliberately. A real one reads « Hypotheque 11 mai »
      // — the composer writes the covered dates into the string — but a memo is stored
      // TEXT: the state matrix can rebase `sentAt` onto today and cannot rebase the
      // sentence beside it, so a dated memo would print a month its own row contradicts
      // and read as an app bug on sight. journey-virements.spec.ts supplies its own fixture and
      // still pins the dated form, which is where that assertion belongs.
      memo: 'Hypotheque',
      reference: 'CArR4A3Q',
      note: null,
    },
    {
      id: 't2',
      memberId: 'm2',
      sentAt: MMID - 30 * DAY,
      lines: [{ kind: 'topup', amountCents: 200000 }],
      totalCents: 200000,
      memo: 'renflouement',
      reference: null,
      note: null,
    },
  ],
}

// Map of route suffix (after /api/) -> JSON body. Matched by pathname start so
// query strings (?view=manage, ?id=…) still hit. GET only; writes get a generic ok.
// Exported so a spec can build a VARIANT of a fixture (spread + tweak one field)
// instead of hand-writing a whole payload that then drifts from this one.
// Typed against the handler's wire (functions/_lib/wire.ts) — `tsc -b` fails if the two
// drift. The VALUES are what every spec effectively saw before the fixture was typed
// (2026-11-05: it carried 4 of these 15 keys, the other 11 read as undefined): photos,
// realtime, cloudOcr OFF. Flip one here only when a spec means to exercise that door.
const HEALTH: HealthWire = {
  ok: true,
  app: 'Babillard',
  ai: true,
  aiAvailable: true,
  cloudOcr: false,
  browserRun: false,
  invite: false,
  sessionSecret: true,
  photos: false,
  mail: true,
  rateLimit: true,
  alerts: true,
  deployHook: false,
  realtime: false,
  contact: null,
}

export const ROUTES: Partial<Wire> = {
  'auth/me': AUTH_ME,
  board: BOARD,
  weather: {
    weather: { tempC: 21, bucket: 'clear', isDay: true },
    tomorrow: { bucket: 'rain', highC: 18, lowC: 11 },
    // The few-hours-ahead outlook — the 3 windows the weather card (full + mini) shows.
    hours: [
      { hour: 15, tempC: 22, bucket: 'clear' },
      { hour: 18, tempC: 19, bucket: 'cloud' },
      { hour: 21, tempC: 16, bucket: 'cloud' },
    ],
  },
  wonder: { wonder: null }, // daily-wonder band hides in screenshots; set a {source,title,explanation,imgUrl} object to exercise it
  photos: { photos: [] },
  meals: MEALS,
  // « Historique » (La cuisine ▸ Historique) — a short newest-first past, one page
  // (nextBefore: null = no « Voir plus loin » button). Today rides along (the tab
  // includes it), then two earlier days spanning a month boundary is overkill for
  // a fixture — a same-month trio keeps the grouping assertion simple.
  'meal-history': {
    days: [
      mealRow({ id: 'meal1', date: MMID, slot: 'supper', title: 'Spaghetti maison', cook_member_id: 'm2', recipe_id: 'rc1', position: 0 }),
      mealRow({ id: 'mh1', date: MMID - DAY, slot: 'supper', title: 'Tacos', cook_member_id: 'm1', position: 0 }),
      mealRow({ id: 'mh2', date: MMID - 2 * DAY, slot: 'supper', title: 'Soupe poulet-nouilles', cook_member_id: null, position: 0, is_leftover: 1 }),
      mealRow({ id: 'mh3', date: MMID - 2 * DAY, slot: 'breakfast', title: 'Gruau', cook_member_id: null, position: 0 }),
    ],
    nextBefore: null,
    // ?summary=1 (« Déjà mangé », the IdeasDrawer's 🕰 source) hits the SAME fixture
    // (the harness matches on pathname, query stripped) — each consumer reads its
    // own field, so `dishes` rides alongside the paged shape.
    dishes: [
      { title: 'Spaghetti maison', recipe_id: 'rc1', last_at: MMID },
      { title: 'Tacos', recipe_id: null, last_at: MMID - DAY },
      { title: 'Soupe poulet-nouilles', recipe_id: null, last_at: MMID - 2 * DAY },
    ],
    // ?lastServed=1 (the recipe book's « Oubliées » sort) — same fixture, own field.
    served: [{ recipe_id: 'rc1', last_at: MMID }],
  },
  'meal-ideas': {
    ideas: [
      { id: 'idea1', title: 'Soupe poulet-nouilles', recipe_id: null, suggested_by: null, date: null, created_at: BASE - DAY },
      // A recipe-linked idea (rc1) — shows the 📖 marker in the pool.
      { id: 'idea2', title: 'Spaghetti maison', recipe_id: 'rc1', suggested_by: 'm3', date: null, created_at: BASE - 2 * DAY },
    ],
  },
  pantry: PANTRY,
  'use-soon': { soon: [{ id: 'u1', item: 'Épinards', marked_at: BASE - 3 * 3600 }, { id: 'u2', item: 'Crème', marked_at: BASE - 8 * 3600 }] },
  // Per-day kitchen memos (La cuisine grid). One note on day-one so the feature
  // renders; an empty/absent `notes` must never crash the page (Kitchen guards it).
  'day-notes': { notes: [{ id: 'dn1', date: BASE, text: 'Sans gluten ce soir', member_id: 'm1', updated_at: BASE }] },
  // AI-failure journal (Réglages). Empty is the normal, healthy state.
  'ai-errors': { errors: [] },
  // « Les remarques » (0136). Empty by default: the section's own spec seeds what it
  // needs, and every OTHER spec that lands on Réglages must see the calm empty state.
  remarks: { remarks: [] },
  // Voyage's trip list. Empty by default (voyage.spec stubs its own); the shape
  // matters, because the `{}` fallback crashed /voyage/new into the ErrorBoundary.
  trips: { trips: [] },
  carnets: { carnets: [], soon: [] },
  recipes: RECIPES,
  // ONE recipe’s as-imported snapshot, fetched only when the sheet’s « Original »
  // toggle is tapped. It is deliberately NOT part of `recipes` above: that payload is
  // read by nine surfaces, re-polled live and restored from IndexedDB before first
  // paint, and the snapshot is a second copy of the whole recipe (functions/_lib/
  // recipeWire.ts). A fixture with a snapshot that DIFFERS from the live card, so a
  // spec can tell the two views apart.
  'recipe-original': {
    original: {
      title: 'Crêpes (carte de grand-maman)',
      ingredients: ['2 tasses de farine', '3 oeufs', '500 ml de lait'],
      steps: ['Melanger le tout.', 'Cuire dans un poelon beurre.'],
      servings: 4,
      importedAt: BASE - 30 * 86400,
    },
  },
  'recipe-tags': {
    presets: [],
    used: [
      { tag: 'rapide', count: 2 },
      { tag: 'préféré', count: 1 },
      { tag: 'Collation', count: 1 },
    ],
    colors: { rapide: '#88a36f' },
    // What the handler answers for a household that never touched them: the built-in
    // pills all on, no per-tag slot. An absent `pills` let the client fall back to its
    // own DEFAULT_PILLS, which is a different code path from production's.
    pills: [{ k: 'cookable' }, { k: 'useSoon' }, { k: 'fast' }, { k: 'neglected' }, { k: 'favorites' }, { k: 'recent' }],
    tagSlots: {},
  },
  routines: ROUTINES,
  habits: HABITS,
  // The calendar window (/api/month). Habits ride it as DERIVED occurrences (the
  // birthdays pattern): a household one on MMID, one on MMID+DAY (tomorrow — so a
  // spec can assert the FUTURE day panel still reads read-only off this derived
  // list), and one of Maman's — so a spec can assert the private-ish filter
  // applies on the grid too.
  month: {
    events: [],
    meals: [],
    tasks: [],
    dayNotes: [],
    todos: [],
    trips: [],
    tripPlans: [],
    habits: [
      { id: 'hb1#0', habit_id: 'hb1', title: 'Marcher dehors', icon: '🚶', colour: '#88A36F', kind: 'do', member_id: null, day: MMID, done: false },
      { id: 'hb1#1', habit_id: 'hb1', title: 'Marcher dehors', icon: '🚶', colour: '#88A36F', kind: 'do', member_id: null, day: MMID - DAY, done: true },
      { id: 'hb1#2', habit_id: 'hb1', title: 'Marcher dehors', icon: '🚶', colour: '#88A36F', kind: 'do', member_id: null, day: MMID + DAY, done: false },
      { id: 'hb2#0', habit_id: 'hb2', title: 'Boire de l’eau', icon: '💧', colour: '#5891AC', kind: 'count', member_id: 'm1', day: MMID, done: false },
      { id: 'hb2#1', habit_id: 'hb2', title: 'Boire de l’eau', icon: '💧', colour: '#5891AC', kind: 'count', member_id: 'm1', day: MMID - DAY, done: true },
    ],
  },
  members: {
    members: MEMBERS.map((m, i) => ({ ...m, sort_order: i, email: null, phone: null, birthday: null, notes: null, gender: null, companion: null })),
  },
  'pair/devices': DEVICES,
  // Answered per id by the handler in mockApi (TASK_ROWS / opts.taskRows); this is its shape.
  'tasks/one': { task: null },
  events: EVENTS,
  year: YEAR,
  health: HEALTH,
  // The nightly copies the restore door lists (STATE §4-L L8). Empty by default: the
  // shared fixture is a household, not a backup history; journey-takeout.spec.ts
  // registers its own route when it wants rows.
  'takeout/backups': { backups: [] },
  // Every key the handler answers, at the value a household that changed nothing reads.
  household: {
    name: 'Maison Tremblay',
    tz: 'America/Toronto',
    postal: 'H2X 1Y4',
    flippLang: null,
    includedStores: [],
    cashierExcludedStores: [],
    mealColors: {},
    mealHidden: [],
    mealOrder: ['breakfast', 'lunch', 'snack', 'supper', 'dessert'],
    mealHero: 'supper',
    mealHours: { breakfast: 420, lunch: 720, snack: 900, supper: 1050, dessert: 1200 },
    mealWindowDays: 10,
    measureColors: {},
    reserveLocations: null,
    cars: null,
    aisleOrder: null,
    aisleOverrides: {},
    aiEnabled: true,
    schoolYear: null,
    wifiSsid: null,
    wifiPassword: null,
    houseRules: null,
    binDay: null,
  },
  // « Le cercle » people graph (members + contacts + links + coloured groups).
  cercle: CERCLE,
  // Business sub-tab — isolated services directory. Empty is the calm default.
  businesses: { businesses: [] },
  deals: {
    query: 'lait',
    postal: 'H2X1Y4',
    count: 2,
    deals: [
      dealRow({ id: 101, flyerId: 5001, name: 'Lait 2% 4L', price: 4.99, wasPrice: 6.49, unitPrice: 1.25, unitLabel: '/L', unitKind: 'volume', unitApprox: false, merchant: 'Super C', logo: 'data:image/svg+xml,%3Csvg xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 viewBox%3D%220 0 96 24%22%3E%3Crect width%3D%2296%22 height%3D%2224%22 rx%3D%224%22 fill%3D%22%23d33%22%2F%3E%3Ctext x%3D%2248%22 y%3D%2217%22 font-size%3D%2214%22 font-weight%3D%22700%22 fill%3D%22%23fff%22 text-anchor%3D%22middle%22 font-family%3D%22sans-serif%22%3ESUPER C%3C%2Ftext%3E%3C%2Fsvg%3E', premium: true, image: 'data:image/svg+xml,%3Csvg xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 viewBox%3D%220 0 60 60%22%3E%3Crect width%3D%2260%22 height%3D%2260%22 fill%3D%22%23cfe8d6%22%2F%3E%3Ctext x%3D%2230%22 y%3D%2235%22 font-size%3D%2210%22 text-anchor%3D%22middle%22%3E🥛%3C%2Ftext%3E%3C%2Fsvg%3E', validFrom: flyerIso(-2), validTo: flyerIso(4) }),
      dealRow({ id: 102, flyerId: 5002, name: 'Lait 1% 2L', price: 2.99, wasPrice: null, unitPrice: 1.5, unitLabel: '/L', unitKind: 'volume', unitApprox: false, merchant: 'IGA', logo: null, premium: true, image: null, validFrom: flyerIso(-2), validTo: flyerIso(4) }),
    ],
  },
  flyers: {
    // Dates are relative to the real clock (the store browser splits current vs
    // upcoming by Date.now(), which these tests don't freeze): two flyers in effect
    // this week + one IGA flyer Flipp already published for next week (future start).
    postal: 'H2X1Y4',
    count: 3,
    flyers: [
      { flyerId: 5001, merchant: 'Super C', logo: null, premium: true, validFrom: flyerIso(-1), validTo: flyerIso(5) },
      { flyerId: 5002, merchant: 'IGA', logo: null, premium: true, validFrom: flyerIso(-1), validTo: flyerIso(5) },
      { flyerId: 5003, merchant: 'IGA', logo: null, premium: false, validFrom: flyerIso(7), validTo: flyerIso(13) },
    ],
  },
  flyer: {
    flyerId: 5001,
    postal: 'H2X1Y4',
    // ISO strings (not the unix-seconds BASE) so the viewer's date header renders a
    // real range, like the live feed — the rest of the mock uses seconds for slotting.
    // …and relative to the LIVE clock (flyerIso), matching the staged deal and the
    // flyers list: a June flyer under a September till card was two weeks on one flow
    // (2026-09-10). The deal says -2/+4, so the flyer says the same.
    validFrom: flyerIso(-2),
    validTo: flyerIso(4),
    // Page 1 carries the item; page 2 is an empty cover/feature page (no item
    // clippings) — premium flyers open on one of these, and the viewer must SKIP
    // it instead of rendering a blank white box (the "blank pages" bug).
    pages: [
      { id: 1, page: 1, left: 0, top: 0, right: 100, bottom: -100 },
      { id: 2, page: 2, left: 100, top: 0, right: 200, bottom: -100 },
    ],
    // A tiny inline SVG so the clipping renders in the offline screenshot.
    items: [{ id: 101, name: 'Lait 2% 4L', price: 4.99, unitPrice: 1.25, unitLabel: '/L', unitKind: 'volume', validFrom: null, validTo: null, priceText: null, image: 'data:image/svg+xml,%3Csvg xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22 viewBox%3D%220 0 60 60%22%3E%3Crect width%3D%2260%22 height%3D%2260%22 fill%3D%22%23cfe8d6%22%2F%3E%3Ctext x%3D%2230%22 y%3D%2235%22 font-size%3D%2210%22 text-anchor%3D%22middle%22%3E🥛%3C%2Ftext%3E%3C%2Fsvg%3E', left: 10, top: -10, right: 40, bottom: -40 }],
  },
  ghost: GHOSTS,
  // « Les notes » (its own hub tab since the nav restructure — CercleNotes + global
  // search). Empty is the normal calm state; an absent `notes` must never crash it.
  'family-notes': { notes: [], more: false },
  // « Les virements » — the money face of Les notes (`?section=virements`, mig 0126).
  // ONE composed read model: the standing agreements (with their derived `due` dates
  // and catch-up projection) and what has actually been sent. Anchored on MMID like
  // every other dated fixture, so a spec that freezes the clock there reads a plan
  // with one payment behind and one coming — the shape the composer exists for.
  // e2e/journey-virements.spec.ts still routes `**/api/transfer**` itself (a later route
  // wins) to drive its own cases; this default is what every OTHER surface sees.
  transfers: TRANSFERS,
  recap: { recap: 'Belle semaine : 3 soupers planifiés, 2 sorties, liste à jour.' },
  // « À régler » cross-domain scan — empty by default (the card hides; calm). Set a
  // [{kind,key,label,sub?,at?,href}] to exercise the heads-up.
  'a-regler': { signals: [] },
  // « L'auto » read model (board glance card + /voiture week). Same body for the
  // today and ?from=&to= week reads — the path is 'car' either way.
  car: CAR,
  // « À compléter » todos (#17) — board glance, day pages + the departure screen.
  todos: TODOS,
  // Reusable checklist templates (instantiated into real todos from the add field).
  'todo-templates': TODO_TEMPLATES,
  // The kept-drawing collection / gallery (#14). Two works so /drawings renders a
  // populated wall; the images resolve via /api/img/* (served a tiny SVG below).
  drawings: {
    drawings: [
      { id: 'dg1', member_id: 'm3', media_key: 'nm_g1', scene_key: 'ns_g1', created_at: BASE, saved_at: null },
      { id: 'dg2', member_id: 'm1', media_key: 'nm_g2', scene_key: null, created_at: BASE - DAY, saved_at: null },
    ],
    more: false,
  },
  // The calm default of the twenty a page read and got `{}` for, until the recorder named
  // them (2026-11-06): empty, in the handler's shape. A spec that needs rows routes its
  // own, as it always has, and a later route wins.
  'care-log': { entries: [] },
  'chores-ledger': { since: BASE - 30 * DAY, ledger: [] },
  'guest-links': { links: [] },
  // Only ever asked by a guest session. `kind: null` is what the client reads as a legacy
  // Démo link, and it is what `{}` amounted to.
  'guest/whoami': { scope: 'guest', kind: null },
  'home-pins': { pins: [] },
  'home-projects': { projects: [] },
  tasks: {
    tasks: [
      boardTask({ source: 'task', id: 'c1', title: 'Sortir les poubelles', color: '#88A36F', recurring: true, who_id: 'm3', team: ['m3', 'm4'], recurJson: JSON.stringify({ freq: 'weekly', interval: 1, weekdays: [] }) }),
      boardTask({ source: 'home', id: 'hp1', title: 'Nettoyer les gouttières', kind: 'upkeep', recurring: true, subject: { kind: 'carnet', id: 'car1' }, dueToday: false, overdueSince: BASE - 10 * DAY, day: BASE + 90 * DAY }),
      boardTask({ source: 'task', id: 'td1', title: 'Clés + téléphone + portefeuille' }),
      somedayTask({ source: 'task', id: 'td2', title: 'Boîte à lunch des enfants', who_id: 'm1' }),
      somedayTask({ source: 'task', id: 'c9', title: 'Réparer la clôture', subject: { kind: 'project', id: 'hp9' } }),
    ],
    subjects: {
      carnets: [{ id: 'car1', name: 'La maison', kind: 'home', color: '#5891AC', facts: null }],
      contacts: [],
      pets: [{ id: 'pet1', name: 'Rex', colour: '#F2A03D', icon: null }],
      projects: [{ id: 'hp9', title: 'Le jardin', color: '#88A36F', icon: null }],
      trips: [],
    },
    history: [],
  },
  intake: { submissions: [] },
  'meal-leftovers': { leftovers: [] },
  notes: { notes: [], more: false },
  // Never empty on the real wire: whoever asks is the first operator on it.
  'operator-invite': { operators: [{ email: 'famille@exemple.ca', createdAt: BASE - 30 * DAY, isSelf: true }] },
  postbox: { messages: [] },
  'recipe-loves': { loves: [] },
  reserve: { reserve: [] },
  schedule: { blocks: [] },
  // 0 = no sample rows left. Anything above it raises the examples banner on the board.
  seed: { count: 0 },
  share: { shares: [] },
  'shared-trip': { trips: [] },
  'shared-trip-claims': { claims: [] },
  'this-week': {
    today: MMID,
    weekStart: MMID,
    weekEnd: MMID + 7 * DAY,
    ahead: { meals: [], events: [], birthdays: [], work: [], projects: [] },
    behind: { chores: [], routines: [], projects: [] },
  },
  'trip-notes': { notes: [] },
  'trip-packing': { items: [] },
  // « Depuis ce matin » (A-3) — the board greeting's pull-only peek. Fields are
  // camelCase (this is a bespoke composed shape, not a raw D1 row passthrough —
  // see functions/api/today-changes.ts). One of each source, newest first, plus a
  // face-less event (decided, A-3) so the peek's calm edge (no face claimed on a
  // fact) is exercised too.
  'today-changes': {
    entries: [
      { id: 'tc1', kind: 'list_item', at: BASE + 3 * 3600, text: 'du lait', memberId: 'm2', name: 'Papa', avatarKind: 'color', avatarRef: '#5891AC', colour: '#5891AC', authorLabel: null },
      { id: 'tc2', kind: 'meal', at: BASE + 2 * 3600, text: 'une pizza', memberId: 'm3', name: 'Léa', avatarKind: 'color', avatarRef: '#88A36F', colour: '#88A36F', authorLabel: null },
      { id: 'tc3', kind: 'event', at: BASE + 3600, text: 'Dentiste', memberId: null, name: null, avatarKind: null, avatarRef: null, colour: null, authorLabel: null },
    ],
  },
}

// A tiny placeholder image for any /api/img/<key> in the offline harness (avatars,
// note/gallery drawings…) so thumbnails render instead of broken-image icons.
const IMG_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="%23fffdf7"/><text x="40" y="48" font-size="34" text-anchor="middle">🎨</text></svg>'

// signedIn defaults true (the populated household). Pass { signedIn: false } to
// simulate a brand-new visitor — used by the `/` marketing-page screenshot, since
// the smart entry only shows marketing when nobody's signed in.
// `unauthorized: true` 401s every data route (auth/me and health stay 200) —
// simulates a revoked device token / dead session for the recovery flows.
// `fresh: true` empties members + board — the just-signed-up household.
// `longText: true` stuffs every text-ish field with a long phrase + an unbreakable
// long word — a layout stress test for truncation / overflow / word-break.
export async function mockApi(
  page: Page,
  opts: {
    signedIn?: boolean | undefined
    unauthorized?: boolean
    fresh?: boolean | undefined
    longText?: boolean | undefined
    /** The demo SANDBOX session — a real operator whose email marks it throwaway
     *  (lib/demo.ts). Drives the board's « Garder ma maisonnée » claim banner. */
    sandbox?: boolean | undefined
    // Hold every data response this many ms so a page's <Loading/> frame is
    // capturable before data lands (auth/me + health stay instant so the shell
    // still boots signed-in).
    delay?: number
    // Fail every data GET (beyond the 401 `unauthorized` case): '500' returns a
    // server error, 'network' aborts the request (a dropped connection). auth/me +
    // health stay healthy so we land on the signed-in surface and see ITS degraded
    // state, not the recovery/login flow.
    error?: '500' | 'network'
    /** Per-call fixture overrides, keyed by the same route path as ROUTES
     *  ('family-notes', 'liste', …). The state matrix uses this to photograph a
     *  surface with CONTENT on it: several fixtures are deliberately empty for the
     *  behavioural specs, which made the lean ratchet measure an empty state — i.e.
     *  not the screen anyone actually uses. Merged over ROUTES, so an unlisted path
     *  keeps its default. */
    overrides?: Record<string, unknown>
    /** The rows GET /api/tasks/one?id= answers from (the one form's read), by id. Default:
     *  TASK_ROWS. A spec that edits a task of its own frame passes its row here. */
    taskRows?: TaskOneRow[]
  } = {},
) {
  // Imported here, not at the top: /dev/kit loads this file's ROUTES in the browser
  // (src/lib/devFixtures.ts), where the node:fs import in fonts.ts throws.
  const { serveFonts } = await import('./fonts')
  await serveFonts(page)
  const signedIn = opts.signedIn ?? true
  // Deep-replace user-content strings with a worst-case value: a real long phrase
  // (wrap stress) plus an unbreakable word (word-break / overflow stress).
  const LONG = 'à la bolognaise maison avec béchamel gratinée Supercalifragilisticexpialidocieux'
  const TEXT_KEYS = new Set(['display_name', 'title', 'text', 'name', 'label', 'merchant', 'memberName'])
  const longify = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(longify)
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {}
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        o[k] = typeof val === 'string' && TEXT_KEYS.has(k) && val ? `${val} ${LONG}` : longify(val)
      }
      return o
    }
    return v
  }
  // Silence on-device read-aloud (src/lib/speak.ts). Toddler surfaces narrate on
  // every tap via window.speechSynthesis, which routes through the OS voice and is
  // audible while e2e drives the browser. No-op ONLY `speak` (and `cancel`) — leave
  // getVoices()/hasVoiceFor() intact so the 🔊 affordances render identically in
  // screenshots; we suppress the audio, not the feature.
  // It also COUNTS, on `window.__spoke`. A test that wants to prove the app went
  // quiet (e2e/journey-settings.spec.ts, « Le son ») cannot install its own counter:
  // this script runs after any the test added and would silently overwrite it,
  // leaving a counter that never moves — which reads exactly like "muting works".
  // One place owns the stub, so there is nothing to overwrite.
  await page.addInitScript(() => {
    const w = window as unknown as { __spoke: number }
    w.__spoke = 0
    try {
      const ss = window.speechSynthesis
      if (ss) {
        ss.speak = () => {
          w.__spoke++
        }
        ss.cancel = () => {}
        // Headless Chromium ships NO voices, and lib/speak deliberately waits for
        // one before it utters (so the first word gets the right accent) — with an
        // empty list nothing would ever reach `speak` and the counter would stay at
        // zero for a reason that has nothing to do with the mute. Hand it one.
        const voice = { lang: 'fr-CA', name: 'E2E', voiceURI: 'e2e', default: true, localService: true }
        ss.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
        // …and the utterance must accept that plain object on `.voice`. The real one
        // throws a TypeError for anything but a SpeechSynthesisVoice, and lib/speak's
        // never-throw-on-a-tap catch would swallow it — silent for the wrong reason.
        ;(window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
          text: string
          lang = ''
          rate = 1
          voice: unknown = null
          onend: (() => void) | null = null
          constructor(text: string) {
            this.text = text
          }
        }
      }
    } catch {
      /* no speech support — nothing to silence */
    }
  })
  const serve = (body: unknown) => JSON.stringify(opts.longText ? longify(body) : body)
  // The fixture table this call serves from: the defaults, with any per-call
  // override merged over the top.
  const DATA: Record<string, unknown> = opts.overrides ? { ...ROUTES, ...opts.overrides } : ROUTES
  // A little server-side state so optimistic flows that DELETE then refetch read
  // back the change (else the board GET would resurrect a just-cleared note).
  const dismissedNotes = new Set<string>()
  // The list is one active list: a check is a MARK (the item stays, checked_at
  // set), and "Clear checked" removes the ticked ones. Track both so the board
  // refetch confirms the optimistic UI rather than reverting it.
  const checkedItems = new Set<string>()
  const clearedItems = new Set<string>()
  // « Pas pressé »: a presentation flag written from the item edit scene. Tracked
  // so the board refetch keeps the row faded instead of reverting it.
  const noRushItems = new Set<string>()
  // « Mes habitudes » day marks, keyed `${habitId}:${day}` — the server upserts an
  // ABSOLUTE per-day value on (habit_id, day), so the mock does the same and the
  // check-in refetch confirms the tap instead of reverting it.
  const habitDays = new Map<string, { habit_id: string; day: number; value: number; slips: number; member_id: null; note: string }>()
  // « En pause » ▸ « Reprendre »: habit ids explicitly un-archived this session
  // (a plain field-edit PATCH, not a day mark), so the check-in refetch confirms
  // the resume instead of reverting to the fixture's static `archived: true`.
  const resumedHabits = new Set<string>()
  // « Le défi du jour » (migration 0115): the committed défi text for today + the
  // faces that checked it off. The défi is a standing kind='defi' habit; its text
  // rides a habit_days.note and who-tried-it lives in `marks`. Null until a défi is
  // drawn, so specs that never touch it see the fixture unchanged.
  // A routine's RUN for today (ticks + step timers), mutated by the player's PATCHes exactly as
  // functions/api/routines.ts does (a Set per run; reset wipes both). The player now invalidates
  // routines after every write, as the rest of the app does, so a static GET would snap each
  // tick straight back to the fixture — the mock has to remember what the child did.
  const routineRuns = new Map<string, { doneIdx: number[]; timers: Record<number, unknown> }>()
  const DEFI_ID = 'defidaily'
  let defiText: string | null = null
  const defiMarks = new Set<string>()
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\//, '')
    const method = route.request().method()

    // Loading lever: hold data responses so the <Loading/> frame is capturable.
    if (opts.delay && path !== 'auth/me' && path !== 'health') {
      await new Promise((r) => setTimeout(r, opts.delay))
    }

    // Error lever (beyond 401): fail every data GET. auth/me + health stay healthy so
    // the signed-in shell still boots and we capture ITS degraded state, not login.
    if (opts.error && method === 'GET' && path !== 'auth/me' && path !== 'health') {
      if (opts.error === 'network') {
        await route.abort('failed')
        return
      }
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Erreur serveur' }) })
      return
    }

    if (opts.unauthorized && path !== 'auth/me' && path !== 'health') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Non autorisé' }) })
      return
    }

    // One task with its schedule, by id — the one form's read (functions/api/tasks/one).
    if (method === 'GET' && path === 'tasks/one') {
      const id = url.searchParams.get('id')
      const task = (opts.taskRows ?? TASK_ROWS).find((r) => r.id === id) ?? null
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ task }) })
      return
    }
    if (method !== 'GET') {
      // Record a note clear so the next board read reflects it (realistic soft-delete).
      if (method === 'DELETE' && path === 'notes') {
        try {
          const body = JSON.parse(route.request().postData() || '{}')
          if (body.id) dismissedNotes.add(body.id)
        } catch {
          /* no body */
        }
      }
      // A swipe-delete removes its row — the next board read must NOT contain it,
      // or the deferred removal's freshness fence un-hides the row straight back
      // out of the refetched frame (the resurrection journey-list.spec.ts
      // guards). Before 2026-10-06 the mock answered a bare ok and KEPT the row,
      // so no spec could ever assert « swiped means gone » — the exact blind spot
      // the production bug lived in.
      if (method === 'DELETE' && path === 'list') {
        try {
          const body = JSON.parse(route.request().postData() || '{}')
          if (body.id) clearedItems.add(body.id)
        } catch {
          /* no body */
        }
      }
      // Record list writes so the next board read confirms the optimistic UI: a
      // check marks in place (checked_at), clearChecked removes the ticked rows.
      if (method === 'PATCH' && path === 'list') {
        try {
          const body = JSON.parse(route.request().postData() || '{}')
          if (body.clearChecked) {
            const ids = Array.isArray(body.ids) ? body.ids : [...checkedItems]
            ids.forEach((id: string) => {
              clearedItems.add(id)
              checkedItems.delete(id)
            })
          } else if (body.id && body.checked === true) checkedItems.add(body.id)
          else if (body.id && body.checked === false) checkedItems.delete(body.id)
          if (body.id && body.non_urgent === true) noRushItems.add(body.id)
          else if (body.id && body.non_urgent === false) noRushItems.delete(body.id)
        } catch {
          /* no body */
        }
      }
      // A habit check-in tap: absolute upsert on (habit, day), like functions/api/habits.
      if (method === 'PATCH' && path === 'habits') {
        try {
          const body = JSON.parse(route.request().postData() || '{}')
          if (body.id && body.mark) {
            const { day, value, slips } = body.mark
            habitDays.set(`${body.id}:${day}`, {
              habit_id: body.id,
              day,
              value: value ?? 0,
              slips: slips ?? 0,
              member_id: null,
              note: '',
            })
          }
          // « Reprendre » — a plain field edit (archived: false), not a day mark.
          if (body.id && typeof body.archived === 'boolean') {
            if (body.archived) resumedHabits.delete(body.id)
            else resumedHabits.add(body.id)
          }
          // « Le défi du jour » — a per-face check-in toggle. The acting face rides
          // the X-Profile header (like the real server's profileMemberId).
          if (body.defiMark) {
            const face = route.request().headers()['x-profile']
            if (face) {
              if (body.defiMark.on) defiMarks.add(face)
              else defiMarks.delete(face)
            }
          }
        } catch {
          /* no body */
        }
      }
      // The routine player's progress: tick / un-tick one step, set or clear a step timer,
      // or « Recommencer » (reset). Field edits (name/cards…) carry no routineId + these keys.
      if (method === 'PATCH' && path === 'routines') {
        try {
          const body = JSON.parse(route.request().postData() || '{}')
          if (body.routineId) {
            const seed = (DATA.routines as { routines: { id: string; doneIdx?: number[]; timers?: Record<number, unknown> }[] }).routines.find((r) => r.id === body.routineId)
            const run = routineRuns.get(body.routineId) ?? { doneIdx: [...(seed?.doneIdx ?? [])], timers: { ...(seed?.timers ?? {}) } }
            if (body.reset) {
              run.doneIdx = []
              run.timers = {}
            } else if (typeof body.cardIdx === 'number' && body.timer !== undefined) {
              if (body.timer === null) delete run.timers[body.cardIdx]
              else run.timers[body.cardIdx] = body.timer
            } else if (typeof body.cardIdx === 'number') {
              const set = new Set(run.doneIdx)
              if (body.done === false) set.delete(body.cardIdx)
              else set.add(body.cardIdx)
              run.doneIdx = [...set]
            }
            routineRuns.set(body.routineId, run)
          }
        } catch {
          /* no body */
        }
      }
      // « Le défi du jour » — commit today's drawn/typed défi (POST { defi: {text} }).
      if (method === 'POST' && path === 'habits') {
        try {
          const body = JSON.parse(route.request().postData() || '{}')
          if (body.defi?.text) defiText = String(body.defi.text)
        } catch {
          /* no body */
        }
      }
      // Media uploads (note-media) hand back a usable key + kind so save flows
      // (drawing notes, gallery keeps) get a real key instead of a bare {ok}.
      if (path === 'note-media') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: 'nm_e2e', kind: 'drawing' }) })
        return
      }
      // The photo frame takes a blob and creates a ROW: it answers with the id too, so
      // « Ajouter aux photos » can offer an undo that deletes exactly that row.
      if (path === 'photos') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'ph_e2e', key: 'ph_e2e' }) })
        return
      }
      // « Vide-frigo » (#5): step 'ideas' → dish names, step 'recipes' → full recipes.
      if (path === 'empty-fridge') {
        let step = ''
        try {
          step = JSON.parse(route.request().postData() || '{}').step ?? ''
        } catch {
          /* no body */
        }
        const body =
          step === 'recipes'
            ? {
                recipes: [
                  {
                    title: 'Frittata aux épinards',
                    ingredients: ['6 œufs', '2 t. épinards', '1/2 t. crème'],
                    steps: ['Battre les œufs.', 'Ajouter les épinards.', 'Cuire au four 20 min.'],
                  },
                ],
              }
            : { ideas: ['Frittata aux épinards', 'Soupe minestrone', 'Gratin de restes', 'Quiche express', 'Sauté express'] }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
        return
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
      return
    }

    // Stored images (avatars, drawings…) — a tiny SVG so thumbnails render offline.
    if (path.startsWith('img/') || path === 'flyer-img') {
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG_SVG.replace(/%23/g, '#') })
      return
    }

    if (path === 'auth/me') {
      // `sandbox` — the per-visitor throwaway household (functions/api/demo.ts). The
      // ONLY thing that marks it is the operator's demo-<id>@babillard.invalid email,
      // which /api/auth/me hands the SPA (lib/demo.ts useSandbox), so simulating the
      // real thing needs nothing more than this address.
      const body = opts.sandbox
        ? { ...AUTH_ME, email: 'demo-abc123@babillard.invalid' }
        : signedIn
          ? AUTH_ME
          : { signedIn: false }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
      return
    }

    if (opts.fresh && path === 'members') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ members: [] }) })
      return
    }
    // A brand-new household has no MEALS and no paired TABLET either. `fresh` used to
    // empty only members + board, so the welcome checklist — whose steps are data-driven
    // (a step ticks when the thing exists) — read the still-seeded meals/devices and
    // showed 2 of its 3 setup steps already ✓ on a first-run screenshot: the fixture
    // was teaching "skip these". Empty what a fresh household actually lacks.
    // (Derived from the real fixtures — an invented shape crashed the board.)
    // `DATA[path]`, not the module-level MEALS: a per-call OVERRIDE has to survive
    // `fresh`, and spreading the constant silently threw it away. The state matrix
    // rebases the meal week onto its own clock, so `first-kitchen` was photographing
    // the fixture's June week (« AUJ. DIM 8 ») while the board beside it said
    // « jeu. 10 sept. » — the same two-weeks-on-one-screen bug the rebase was for,
    // hiding one branch further down (2026-09-10).
    if (opts.fresh && path === 'meals') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...(DATA[path] as object), days: [] }) })
      return
    }
    if (opts.fresh && path === 'pair/devices') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...DEVICES, devices: [] }) })
      return
    }
    // …and a brand-new household has no recipes, no routines, no pantry, no cercle —
    // NOTHING. Rather than list every endpoint (and forget one, which is exactly how
    // the checklist came to read the seeded meals), empty the fixture GENERICALLY:
    // keep each route's shape and its scalars (weekStart, windowDays…), empty every
    // array. Config and non-household data are exempt — a new household still has a
    // sky, a health check and an identity. Any page that can't cope with real
    // emptiness now crashes the state-matrix instead of hiding behind a seeded row.
    if (opts.fresh && !FRESH_EXEMPT.has(path) && Object.prototype.hasOwnProperty.call(DATA, path)) {
      const body = emptyArrays(DATA[path])
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
      return
    }
    // NOTE (2026-08-27) — what `fresh` does NOT empty, since it has surprised two
    // specs now: `emptyArrays` empties ARRAYS and keeps every scalar and OBJECT
    // field, so `board.tonight`, `board.tomorrowMeal` and `board.dayNote` survive a
    // `fresh` run with their seeded values. (A hand-written board-nulling branch used
    // to sit here; it was unreachable — the generic branch above matches `board`
    // first — so it was removed rather than left looking load-bearing.) A spec that
    // needs a genuinely empty board passes both: `{ fresh: true, overrides: { board:
    // { ...BOARD, tonight: null, tomorrowMeal: null, … } } }` — `fresh` still empties
    // the arrays of the OVERRIDE, so the two compose.

    // meals?date=<epoch> is a SEPARATE, narrow read (functions/api/meals.ts) for one
    // day OUTSIDE the rolling window — DayPlanPage's own past-date query, `pastMealsQ`
    // (journey-day-page.spec.ts). Default it to EMPTY: without this branch it would fall
    // through to the plain `meals` fixture below, so a spec whose frozen fixture dates
    // (BASE/MMID) happen to read as "past" against the real wall clock would get the
    // WINDOW rows echoed back a second time here and render duplicate meal rows (same
    // ids, "two children with the same key"). A spec that DOES want a past day's
    // content registers its own page.route('**/api/meals**', ...) AFTER mockApi so it
    // wins (Playwright tries routes newest-first) — see journey-day-page.spec.ts.
    if (path === 'meals' && url.searchParams.get('date')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ days: [], weekStart: MMID, windowDays: 10, recent: [] }),
      })
      return
    }

    // ghost?view=manage is a distinct shape.
    if (path === 'ghost' && url.searchParams.get('view') === 'manage') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(GHOST_MANAGE) })
      return
    }

    // list?view=history is a distinct shape (the add bar's typeahead haystack).
    if (path === 'list' && url.searchParams.get('view') === 'history') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIST_HISTORY) })
      return
    }

    // events?id=<id> → the single event, looked up directly (no date window), like the
    // server. The peek's edit modal uses this, so return just that row (not the whole list).
    //
    // Look across EVERY seeded event, not just EVENTS.events. On the server this endpoint
    // is a primary-key read: any event that exists is findable, whichever list a client
    // happened to meet it in. The mock only searched the agenda-list fixture, so the board's
    // own rows (BOARD.today/tomorrow/upcoming — the dentist « e2 » among them) came back
    // EMPTY and the peek's « Modifier » opened on « Ce rendez-vous n'est plus dans la
    // liste. » The board renders them; by-id must find them.
    if (path === 'events' && url.searchParams.has('id')) {
      const id = url.searchParams.get('id')
      const pool = [...EVENTS.events, ...BOARD.today, ...BOARD.tomorrow, ...BOARD.upcoming]
      const found = pool.find((e) => e.id === id)
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: serve({ events: found ? [found] : [] }),
      })
      return
    }

    // todos?date=<sec> is DAY-SCOPED: the server returns ONLY todos pinned to that day
    // (WHERE day = ?), not the standing globals the board glance (no date) mixes in. The
    // fixture's todos are all global (day null), so a date-scoped query (e.g. the Demain
    // card's embedded TodoSection) is correctly empty → it hides. Honour the param so the
    // mock matches server semantics instead of returning globals for every todos query.
    if (path === 'todos' && url.searchParams.has('date')) {
      const day = Number(url.searchParams.get('date'))
      const todos = TODOS.todos.filter((td) => td.day === day)
      await route.fulfill({ status: 200, contentType: 'application/json', body: serve({ todos }) })
      return
    }

    // Board read reflects this session's writes (cleared notes, list checks +
    // clears), so an optimistic UI's refetch confirms instead of reverting. A
    // checked row STAYS on the list with checked_at set; a cleared row is gone.
    if (path === 'board' && (dismissedNotes.size || checkedItems.size || clearedItems.size || noRushItems.size)) {
      const b = {
        ...BOARD,
        notes: BOARD.notes.filter((n) => !dismissedNotes.has(n.id)),
        list: BOARD.list
          .filter((i) => !clearedItems.has(i.id))
          .map((i) => (checkedItems.has(i.id) ? { ...i, checked_at: BASE } : i))
          .map((i) => (noRushItems.has(i.id) ? { ...i, non_urgent: 1 } : i))
          // Flagging a line « pas pressé » settles it at the BOTTOM (the real server
          // rewrites `position` on the flip) — a stable partition reproduces that.
          .sort((a, b) => (noRushItems.has(a.id) ? 1 : 0) - (noRushItems.has(b.id) ? 1 : 0)),
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
      return
    }

    // The routines read serves this session's ticks + step timers, so the refetch that
    // follows a tap confirms it instead of reverting to the fixture's doneIdx.
    if (path === 'routines' && routineRuns.size) {
      const base = DATA.routines as { routines: Record<string, unknown>[] }
      const routines = base.routines.map((r) => {
        const run = routineRuns.get(r.id as string)
        return run ? { ...r, doneIdx: run.doneIdx, timers: run.timers } : r
      })
      await route.fulfill({ status: 200, contentType: 'application/json', body: serve({ ...base, routines }) })
      return
    }

    // The check-in read serves this session's day marks + any « Reprendre », so a
    // tap survives the refetch that follows it (the same trick as the board's list
    // checks above).
    if (path === 'habits' && (habitDays.size || resumedHabits.size || defiText || defiMarks.size)) {
      const habits: Record<string, unknown>[] = HABITS.habits.map((h) => (resumedHabits.has(h.id) ? { ...h, archived: false } : h))
      const days: Record<string, unknown>[] = [...habitDays.values()]
      const marks: { habit_id: string; day: number; member_id: string }[] = []
      // « Le défi du jour »: append the standing kind='defi' habit + today's text
      // (a habit_days.note, value 1) + the faces that checked it off.
      if (defiText) {
        habits.push({
          id: DEFI_ID, member_id: null, title: 'Le défi du jour', icon: '🎯', colour: null,
          kind: 'defi', target: null, unit: '', cadence: 'recur', recur: null, week_times: null,
          day_times: null, every_hours: null, window_start: null, window_end: null, reminders: [],
          position: 99, archived: false, due_days: [],
        })
        days.push({ habit_id: DEFI_ID, day: HABITS.today, value: 1, slips: 0, member_id: null, note: defiText })
      }
      for (const face of defiMarks) marks.push({ habit_id: DEFI_ID, day: HABITS.today, member_id: face })
      await route.fulfill({ status: 200, contentType: 'application/json', body: serve({ ...HABITS, habits, days, marks }) })
      return
    }

    // Longest-prefix match so 'pair/devices' wins over 'pair'.
    const key = Object.keys(DATA)
      .filter((k) => path === k || path.startsWith(k + '/'))
      .sort((a, b) => b.length - a.length)[0]

    if (key) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: serve(DATA[key]) })
      return
    }

    // Unknown GET → empty object (keeps the UI from hanging on a real fetch). Named on the
    // running test first: e2e/unknownGets.reporter.ts holds the list of these to a ratchet.
    await noteUnknownGet(path)
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
}

// The annotation an unknown GET leaves on its test. A dynamic import on purpose: this
// module also reaches the browser (lib/devFixtures borrows ROUTES for /dev/kit), where
// the Playwright runtime cannot load and this path never runs.
export const UNKNOWN_GET = 'unknown-get'
async function noteUnknownGet(path: string) {
  try {
    const { test } = await import('@playwright/test')
    const { annotations } = test.info()
    if (!annotations.some((a) => a.type === UNKNOWN_GET && a.description === path)) {
      annotations.push({ type: UNKNOWN_GET, description: path })
    }
  } catch {
    /* no test is running: a response landing after its test ended */
  }
}

export type Theme = 'day' | 'night'
export type Audience = 'parent' | 'toddler' | 'simple'
export type Lang = 'fr' | 'en'
export type Surface = 'kiosk' | 'mobile'

export interface AppState {
  theme?: Theme
  // `| undefined` is meaningful on these: app.boot merges { ...DEFAULT_STATE, ...state }, so
  // an explicit undefined CLEARS a default — the first-visitor specs rely on it.
  audience?: Audience | undefined
  lang?: Lang
  calm?: boolean
  // The device role. When set, the `/` smart entry treats the device as "chosen"
  // and skips the marketing page. Leave undefined to exercise a first-time visitor.
  surface?: Surface | undefined
  // The parent board layout (bento = Grille | month = Mois | annee = L'année).
  // Defaults to bento.
  boardView?: 'bento' | 'semaine' | 'month' | 'annee' | undefined
  // Per-device board card layout (« Disposition du babillard », lib/boardCards). Lets a
  // spec exercise a custom layout without hand-injecting the localStorage key.
  // Unset → the canonical zones/order, everything at its default size and mode.
  //
  // BOTH persisted shapes are accepted, on purpose:
  //   • v2 `{band, grid, size, mode}` — what the app writes today.
  //   • v1 `{order, hidden}` — what every ALREADY-SHIPPED device still has in its
  //     localStorage. Seeding it here is the e2e guard on `reconcile`'s migration: a
  //     silent failure would reset a household's wall tablet on upgrade.
  cardPrefs?: {
    band?: string[]
    grid?: string[]
    size?: Record<string, number | 'full'>
    mode?: Record<string, 'always' | 'auto' | 'never'>
    /** @deprecated v1 — kept so the migration stays covered. */
    order?: string[]
    /** @deprecated v1 — kept so the migration stays covered. */
    hidden?: string[]
  }
  // Pretend this device holds a (possibly revoked) device token — pairs with
  // mockApi({ unauthorized: true }) to exercise the pairing-lost recovery.
  paired?: boolean
  // The per-section first-visit welcome cards (SectionIntro). Suppressed by
  // default so screenshots/interaction specs see the real section content, not a
  // first-run card on top — same idea as pre-seeding the tour as "seen". Pass
  // `intros: true` to leave them un-dismissed and exercise the feature.
  intros?: boolean
  // The first-login guided tour (lib/tour.tsx) auto-starts for a signed-in parent
  // when it isn't marked seen — and its centred welcome card sits OVER the page,
  // so every spec that clicks something would time out. Pre-mark it seen by
  // default; pass `tour: true` to leave it un-seeded and exercise the tour itself.
  tour?: boolean
  // « Le point du jour » opens ITSELF on the first app open of a new local day (and
  // at a habit's reminder times), which would navigate every board spec straight off
  // /board. Answered-for-today by default — same idea as pre-seeding the tour as
  // "seen". Pass `habitCheckin: true` to leave it armed and exercise the trigger.
  habitCheckin?: boolean
  // « Le défi du jour » on this device: opt-IN since review #23, so off unless a spec asks.
  defi?: boolean
  // « Ma liste Flipp » (operator/shopping FlippSection): has THIS device already
  // copied the signet? Unset/false = a first-timer, so the five-step one-time setup
  // renders open — which is what every other state photographs. Pass `true` for the
  // returning face, where those steps fold behind « Refaire la mise en place ».
  //
  // It needs a lever because the fold is the POINT of the change and a fresh browser
  // can never show it: the sweep would have photographed the open steps forever and
  // called the lean pass reviewed (2026-09-15).
  flippSetup?: boolean | undefined
  // Réglages ▸ Affichage ▸ Texte: 'normal' (100%) | 'large' (115%) | 'x-large' (130%).
  // Worth a lever because the ramp scales the whole rem tree while ~20% of declarations
  // are px — precisely the shape that produces horizontal overflow — and nothing
  // photographed the enlarged app until the third step landed (2026-09-15).
  textScale?: 'normal' | 'large' | 'x-large' | undefined
}

// Seed localStorage BEFORE any document script runs, so theme-bootstrap.js picks
// the right surface on first paint (no wrong-theme flash) and main.tsx reads the
// audience/lang/calm/surface we want.
export async function seedState(page: Page, s: AppState) {
  await page.addInitScript((state) => {
    try {
      if (state.theme) localStorage.setItem('babillard-theme', state.theme)
      if (state.audience) localStorage.setItem('babillard-audience', state.audience)
      if (state.lang) localStorage.setItem('babillard-lang', state.lang)
      if (state.calm !== undefined) localStorage.setItem('babillard-calm', state.calm ? 'on' : 'off')
      if (state.surface) localStorage.setItem('babillard-surface', state.surface)
      if (state.boardView) localStorage.setItem('babillard-boardview', state.boardView)
      if (state.cardPrefs) localStorage.setItem('babillard-card-prefs', JSON.stringify(state.cardPrefs))
      // Pin the day-part ambient drift OFF (feature #1): otherwise the board palette
      // tints by wall-clock time, making every screenshot non-deterministic. Tests
      // assert the fixed day/night palette; the drift is covered by unit tests.
      localStorage.setItem('babillard-daypart-auto', '0')
      if (state.paired) {
        localStorage.setItem('babillard-device-token', 'e2e-device-token')
        localStorage.setItem('babillard-device-household', 'h1')
      }
      // Pre-dismiss the per-section welcome cards unless a test opts in, so they
      // never sit on top of the content a screenshot/interaction spec is after.
      if (!state.intros) {
        // Maison shows the card of the pill you are on (routines, cercle) since solidify 4.4,
        // so those ids sit here beside the tab ids.
        localStorage.setItem('babillard-sections-seen', JSON.stringify(['board', 'kitchen', 'liste', 'maison', 'routines', 'cercle', 'notes']))
      }
      // Pre-mark the first-login guided tour seen unless a test opts in, so its
      // auto-started welcome card / spotlight never covers the elements a spec is
      // driving — the cause of the whole suite timing out once the tour shipped.
      // (Several specs already seeded this by hand; doing it here covers them all.)
      // A spec that opts into the section cards (`intros`) is a device that has met NO
      // tutorial yet: since review #19 a device that has seen the essentials tour gets no
      // section cards at all (that tour WAS its tutorial). The tour only auto-starts on
      // /board, so the intro specs (on other tabs) are not covered by it.
      if (!state.tour && !state.intros) {
        localStorage.setItem('babillard-tours-seen', JSON.stringify(['essentials']))
      }
      // Same reasoning for « Le point du jour »: its morning open would navigate a
      // board spec away before it could click anything. Off unless opted into.
      if (!state.habitCheckin) {
        localStorage.setItem(
          'babillard-habitudes-checkin',
          JSON.stringify({ autoOpen: false, reminders: false, defi: state.defi === true, lastShownDay: 0, fired: { day: 0, minutes: [] } }),
        )
      }
      // Opt-IN (unlike the three above): the default is the first-timer, because that
      // is the face a stranger meets and the one worth defending by default.
      if (state.flippSetup) localStorage.setItem('babillard-flipp-setup', '1')
      // The accessibility text ramp (lib/accessibility TextScale). Seeded as the
      // KEY rather than the attribute on purpose: theme-bootstrap.js reads this
      // before first paint, so this exercises the real boot path — a scale that
      // only took effect after hydration would photograph the same layout and
      // prove nothing about how the app actually starts.
      if (state.textScale && state.textScale !== 'normal') {
        localStorage.setItem('babillard-text-scale', state.textScale)
      }
    } catch {
      /* noop */
    }
  }, s)
}

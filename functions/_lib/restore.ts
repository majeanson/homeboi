import type { Env } from './env'
import { newId } from './ids'
import { CHILD_TABLES, HOUSEHOLD_TABLES, SELF_REFS, collectMediaKeys, scopeColumn } from './demoHousehold'
import { deleteR2Blob } from './r2'
import { parseRecur } from './recur'
import { nowSec } from './ids'
import { taskDay } from './taskDay'
import { TAKEOUT_EXCLUDE, type Takeout } from './takeout'

// Takeout IMPORT — the one restore door (STATE.md §4-L, item L8).
//
// The nightly cron had kept 14 dated dumps per household in R2 for months, and NOTHING
// read one back: no endpoint, no procedure, never rehearsed. A backup never restored is
// a hope. This module turns a takeout JSON (a nightly copy from R2, or the file
// « Emporter mes données » gave the household) back into the household's content:
//
//   1. validate the shape (format 1, tables of arrays of objects);
//   2. WIPE the content tables — the household's tables minus takeout's own EXCLUDE set
//      (operators, devices, guests, shares, pairing, idempotency, ai_errors, domains
//      stay: a restore replaces what the household HOLDS, not who may open it) — with
//      the same statements the sandbox sweep uses, so the two cannot drift;
//   3. ids: after the wipe, any id in the dump that still collides with a row anywhere
//      (the dump came from ANOTHER household that is still alive) makes every id fresh
//      and rewrites every soft reference by token — ids are 12 chars of a 56-letter
//      alphabet, so a token-equal scan of every string cell (JSON columns included:
//      `rotation_json` holds member ids) is exact. No collision → ids are kept, so a
//      same-household restore keeps the device preferences that remember a face;
//   4. INSERT with the intersection of the dump's keys and the live table's columns (a
//      backup from before a migration gets defaults; a dropped column is ignored),
//      parents before children, self-references (carnets.parent_id) in a
//      second pass; the household row's preference columns are updated, its identity
//      (id, tier, status, created_at, invite_nonce) kept;
//   5. R2 keys are NOT remapped: the blobs are still there for a same-household
//      restore, and a cross-household one keeps working while the source lives.
//
// Statements go out in chunked D1 batches (each batch is one transaction). A failure
// mid-way therefore CAN leave the household half-restored — the recovery is to run the
// same restore again (it wipes first), and the nightly copy is never touched by this.

export const MAX_RESTORE_BYTES = 20 * 1024 * 1024
export const BATCH = 40

// The households row's identity: never overwritten by a restore.
// `is_sandbox` (0157) above all: a sandbox's dump restored into a real household
// would otherwise mark it for the demo sweep.
export const HOUSEHOLD_KEEP: ReadonlySet<string> = new Set(['id', 'tier', 'status', 'stripe_customer_id', 'created_at', 'invite_nonce', 'is_sandbox'])

// The columns that name a household on a row, rewritten from the dump's household to
// the target's (a no-op on a same-household restore).
const HOUSEHOLD_COLUMNS = ['household_id', 'owner_household_id', 'author_household_id', 'source_household_id'] as const

// The content tables, in DELETE order (children → parents); INSERT runs it reversed.
export const CONTENT_TABLES: readonly string[] = HOUSEHOLD_TABLES.filter((t) => !TAKEOUT_EXCLUDE.has(t))

// Foreign keys from a table the wipe KEEPS into one it DELETES. D1 enforces REFERENCES
// and a batch is one transaction, so one such row rolls the WHOLE wipe back: a family
// whose AI once failed while a face was picked could neither restore nor start over
// (found 2026-09-23 by reviewing the reset; the restore had carried it since L8). Each
// is nulled before its parent goes — the row stays, detached. worker/reset.d1.test.ts
// reads every foreign key off the live schema and fails when one is missing here.
export const KEPT_REFS: ReadonlyArray<readonly [table: string, column: string, parent: string]> = [
  ['ai_errors', 'profile', 'members'],
]

// The wipe of a set of content tables, with the sweep's statements (kept rows detached
// and self-references nulled first, children through their parent, rows other
// households left on a trip this one owns) — ONE builder for the restore and
// « Repartir à neuf », so the two wipes cannot drift. `tables` must be a subset of
// CONTENT_TABLES, in its order.
export function wipeStatements(env: Env, householdId: string, tables: readonly string[]): D1PreparedStatement[] {
  const P = env.DB.prepare.bind(env.DB)
  const set = new Set(tables)
  return [
    ...KEPT_REFS.filter(([, , parent]) => set.has(parent)).map(([t, c]) => P(`UPDATE ${t} SET ${c} = NULL WHERE ${scopeColumn(t)} = ? AND ${c} IS NOT NULL`).bind(householdId)),
    ...SELF_REFS.filter(([t]) => set.has(t)).map(([t, c]) => P(`UPDATE ${t} SET ${c} = NULL WHERE ${scopeColumn(t)} = ? AND ${c} IS NOT NULL`).bind(householdId)),
    ...CHILD_TABLES.filter(([, , parent]) => set.has(parent)).map(([t, fk, parent]) =>
      P(`DELETE FROM ${t} WHERE ${fk} IN (SELECT id FROM ${parent} WHERE ${scopeColumn(parent)} = ?)`).bind(householdId),
    ),
    ...(set.has('shared_trips')
      ? ['shared_trip_members', 'shared_trip_notes', 'shared_trip_packing', 'shared_trip_claims'].map((t) =>
          P(`DELETE FROM ${t} WHERE shared_trip_id IN (SELECT id FROM shared_trips WHERE owner_household_id = ?)`).bind(householdId),
        )
      : []),
    ...tables.map((t) => P(`DELETE FROM ${t} WHERE ${scopeColumn(t)} = ?`).bind(householdId)),
  ]
}

// « Repartir à neuf » (2026-09-23): everything the household HOLDS goes; who may OPEN
// it stays — the restore's own line (TAKEOUT_EXCLUDE: the account, paired devices,
// guest and share links, pairing codes), because a family starting over should not
// have to re-pair the wall tablet. Two content tables survive on top of that, each for
// a reason the restore does not have (it puts both back from the dump):
//   · household_preferences — the settings. « Start over » is about the content, and
//     the households row's own preference columns are never touched either;
//   · usage_daily — the day's AI/R2 spend (0137). A reset must not refill the budget.
export const RESET_KEEP: ReadonlySet<string> = new Set(['household_preferences', 'usage_daily'])
export const RESET_TABLES: readonly string[] = CONTENT_TABLES.filter((t) => !RESET_KEEP.has(t))

// Unlike the restore, the blobs are freed too: nothing will point at them again. The
// keys are collected from the rows BEFORE the rows go, but the blobs are deleted only
// AFTER the batch commits — the opposite of deleteHousehold, on purpose: that household
// is gone either way, while this one lives on, and a failed wipe must leave its photos
// where its rows still point. One batch, one transaction: never left half done.
export async function resetHouseholdContent(env: Env, householdId: string): Promise<void> {
  const blobKeys = await collectMediaKeys(env, householdId).catch(() => [] as string[])
  await env.DB.batch([
    ...wipeStatements(env, householdId, RESET_TABLES),
    env.DB.prepare('UPDATE households SET updated_at = ? WHERE id = ?').bind(nowSec(), householdId),
  ])
  for (const key of blobKeys) await deleteR2Blob(env, key, householdId)
}

export type Row = Record<string, unknown>

export function validateTakeout(x: unknown): { ok: true; takeout: Takeout } | { ok: false; error: string } {
  if (!x || typeof x !== 'object') return { ok: false, error: 'not an object' }
  const t = x as Partial<Takeout>
  if (t.format !== 1) return { ok: false, error: 'unknown format' }
  if (typeof t.householdId !== 'string' || !t.householdId) return { ok: false, error: 'no householdId' }
  if (!t.tables || typeof t.tables !== 'object' || Array.isArray(t.tables)) return { ok: false, error: 'no tables' }
  for (const [name, rows] of Object.entries(t.tables)) {
    if (!/^[A-Za-z0-9_]+$/.test(name)) return { ok: false, error: `bad table name ${name}` }
    if (!Array.isArray(rows)) return { ok: false, error: `table ${name} is not an array` }
    for (const r of rows) if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false, error: `table ${name} holds a non-row` }
  }
  if (t.household != null && (typeof t.household !== 'object' || Array.isArray(t.household))) return { ok: false, error: 'bad household row' }
  return { ok: true, takeout: t as Takeout }
}

// Every row id in the dump (strings only, the id column).
export function idsIn(t: Takeout): string[] {
  const out = new Set<string>()
  for (const rows of Object.values(t.tables)) for (const r of rows) if (typeof r.id === 'string' && r.id.length >= 8) out.add(r.id)
  return [...out]
}

// Fresh ids of the same length for every id in the dump.
export function freshIdMap(ids: Iterable<string>): Map<string, string> {
  const map = new Map<string, string>()
  for (const id of ids) map.set(id, newId(id.length))
  return map
}

// Rewrite every mapped token in every string cell — plain columns AND JSON text.
export function rewriteIds(rows: Row[], map: Map<string, string>): Row[] {
  if (map.size === 0) return rows
  const re = /[A-Za-z0-9]{8,32}/g
  const sub = (s: string) => s.replace(re, (tok) => map.get(tok) ?? tok)
  return rows.map((r) => {
    const out: Row = {}
    for (const [k, v] of Object.entries(r)) out[k] = typeof v === 'string' ? sub(v) : v
    return out
  })
}

// Keep only the columns the live table has; the household columns re-pointed.
//
// The SCOPE column (household_id, or owner_household_id on shared_trips — whichever a
// read filters on) is FORCED to the target, whatever the dump says. It used to be
// re-pointed only when it equalled the dump's own declared id, so a hand-edited dump
// carrying another household's id wrote rows INTO that household (review 2026-11-17,
// P0 #2): the restore is the target household's door, and nothing it carries may land
// anywhere else. The other household columns are ATTRIBUTION (`author_household_id`:
// a participant who wrote on a trip we own), never scope, so a foreign value there is
// real history and stays; the dump's own id is still re-pointed.
export function fitRow(row: Row, live: Set<string>, fromHousehold: string, toHousehold: string, scope?: string): Row {
  const out: Row = {}
  for (const [k, v] of Object.entries(row)) {
    if (!live.has(k)) continue
    out[k] = (HOUSEHOLD_COLUMNS as readonly string[]).includes(k) && v === fromHousehold ? toHousehold : v
  }
  if (scope && live.has(scope)) out[scope] = toHousehold
  return out
}

export function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}

export interface RestoreSummary {
  tables: number
  rows: number
  remapped: boolean
  skippedTables: string[]
}

// A copy taken BEFORE migration 0142 holds its mots in a `mots` table that no longer
// exists. Skipping it (what an unknown table gets) would lose every mot the household
// had, silently, on the one day they asked for their things back. So the dump is brought
// forward the way the migration brought the database: each live mot becomes a fridge
// note — its author (`author_member_id`) as `member_id`, its recipient (`member_id`) as
// `for_member_id` — and the `mots` table leaves the dump. Pure; unit-tested.
export function upgradeTakeout(t: Takeout): Takeout {
  return toLiveSpine(upgradeTasks(upgradeMots(fromLiveSpine(t))))
}

// 0162 renamed the spine `home_projects` → `tasks`, and `tasks` already meant something in a
// copy: before 0150 it held the OLD chores, which upgradeTasks folds into the spine. So a copy
// says which one it holds — `spine: 'tasks'` (every takeout since 0162, _lib/takeout.ts): its
// `tasks` IS the spine. The chain below speaks the spine's old name, so such a copy is read
// into it first, and whatever the chain leaves is handed back under the live name. A copy
// with no marker keeps its meaning: `home_projects` is the spine, `tasks` the old chores.
function fromLiveSpine(t: Takeout): Takeout {
  if (t.spine !== 'tasks' || !t.tables.tasks) return t
  const { tasks, ...rest } = t.tables
  return { ...t, tables: { ...rest, home_projects: tasks } }
}
function toLiveSpine(t: Takeout): Takeout {
  const { home_projects, ...rest } = t.tables
  if (!home_projects) return t
  return { ...t, spine: 'tasks', tables: { ...rest, tasks: home_projects } }
}

// A copy taken BEFORE migration 0150 holds its chores in `tasks` (a table that no longer exists)
// and its loose to-dos in `todos`. Skipping `tasks` would lose every chore, and inserting the
// loose to-dos into `todos` would put them where nothing reads tasks any more. So the dump is
// brought forward the way 0150 brought the database, column by column (the migration's header
// is the map): each chore becomes a spine row of kind 'chore' (its start, `recur_start`, in
// `at`), each loose to-do one of kind 'todo' (its day in `at`, its tick in `last_done_at`), and
// the departure instances stay in `todos`. Ids are kept, so `task_participants.task_id` still
// points at its chore. A row the dump already holds on the spine is never duplicated. Pure;
// unit-tested, and worker/taskMerge.d1.test.ts restores a real pre-merge copy end to end.
const v = (x: unknown): unknown => (x === undefined ? null : x)
//
// 0152 is brought forward too: a recurring chore with no start gets its `created_at` as `at`
// (what every reader read the NULL as before), whether it comes from `tasks` (a pre-0150 copy)
// or already sits on the spine (a copy taken between 0150 and 0152). Same test as the
// migration: `parseRecur` accepts the recurrence.
const recurs = (r: Record<string, unknown>): boolean => parseRecur(typeof r.recur_json === 'string' ? r.recur_json : null) != null
const startOf = (r: Record<string, unknown>, at: unknown): unknown => (at == null && recurs(r) ? r.created_at : v(at))
export function upgradeTasks(t: Takeout): Takeout {
  return shrinkKinds(upgradeChoreStarts(mergeTasks(t)))
}
// 0153 is brought forward last: a task has no kind but 'plan' or 'upkeep' (the CHECK would
// refuse a 'chore' or a 'todo'), and its day goes through the one encoder (_lib/taskDay), the
// local midnight of the day every reader already showed. A copy taken after 0153 passes
// through unchanged: its kinds are already NULL and its days already midnights.
function shrinkKinds(t: Takeout): Takeout {
  const spine = t.tables.home_projects
  if (!spine) return t
  const kindOf = (k: unknown) => (k === 'plan' || k === 'upkeep' ? k : null)
  const dayOf = (at: unknown) => (typeof at === 'number' ? taskDay(at) : v(at))
  if (spine.every((r) => r.kind === kindOf(r.kind) && r.at === dayOf(r.at))) return t
  return { ...t, tables: { ...t.tables, home_projects: spine.map((r) => ({ ...r, kind: kindOf(r.kind), at: dayOf(r.at) })) } }
}
function upgradeChoreStarts(t: Takeout): Takeout {
  const spine = t.tables.home_projects
  if (!spine || !spine.some((r) => r.kind === 'chore' && r.at == null && recurs(r))) return t
  return { ...t, tables: { ...t.tables, home_projects: spine.map((r) => (r.kind === 'chore' ? { ...r, at: startOf(r, r.at) } : r)) } }
}
function mergeTasks(t: Takeout): Takeout {
  const chores = t.tables.tasks
  const todos = t.tables.todos ?? []
  const loose = todos.filter((r) => r.source_template_id == null && r.section == null)
  if (!chores && loose.length === 0) return t
  const rest = { ...t.tables }
  delete rest.tasks
  const spine = rest.home_projects ?? []
  const known = new Set(spine.map((r) => r.id))
  const moved = [
    ...(chores ?? []).map((r) => ({
      id: r.id,
      household_id: r.household_id,
      kind: 'chore',
      title: r.title,
      colour: v(r.colour ?? r.color ?? '#88a36f'),
      at: startOf(r, r.recur_start),
      recur_json: v(r.recur_json),
      recur_from: 'anchor',
      lead_seconds: v(r.lead_seconds),
      announce_evening: v(r.announce_evening),
      last_done_at: v(r.last_done_at),
      last_done_by: v(r.last_done_by),
      cleared_at: v(r.cleared_at),
      rotation_json: v(r.rotation_json ?? '[]'),
      current_idx: v(r.current_idx ?? 0),
      subject_kind: v(r.subject_kind),
      subject_id: v(r.subject_id),
      icon: v(r.icon),
      effort: v(r.effort),
      is_sample: v(r.is_sample ?? 0),
      created_at: r.created_at,
      updated_at: r.created_at,
    })),
    ...loose.map((r) => ({
      id: r.id,
      household_id: r.household_id,
      kind: 'todo',
      title: r.title,
      colour: v(r.colour),
      at: v(r.day),
      last_done_at: v(r.done_at),
      member_id: v(r.member_id),
      position: v(r.position ?? 0),
      subject_kind: v(r.subject_kind),
      subject_id: v(r.subject_id),
      icon: v(r.icon),
      effort: v(r.effort),
      is_sample: v(r.is_sample ?? 0),
      created_at: r.created_at,
      updated_at: v(r.updated_at ?? r.created_at),
    })),
  ].filter((r) => !known.has(r.id))
  return {
    ...t,
    tables: { ...rest, todos: todos.filter((r) => !loose.includes(r)), home_projects: [...spine, ...moved] },
  }
}

function upgradeMots(t: Takeout): Takeout {
  const mots = t.tables.mots
  if (!mots) return t
  const rest = { ...t.tables }
  delete rest.mots
  const known = new Set((rest.notes ?? []).map((r) => r.id))
  const moved = mots
    .filter((m) => m.deleted_at == null && !known.has(m.id))
    .map((m) => ({
      id: m.id,
      household_id: m.household_id,
      text: m.text ?? '',
      member_id: m.author_member_id ?? null,
      for_member_id: m.member_id ?? null,
      created_at: m.created_at,
      media_kind: m.media_kind ?? null,
      media_key: m.media_key ?? null,
      scene_key: m.scene_key ?? null,
      opened_at: m.opened_at ?? null,
      saved_at: m.saved_at ?? null,
      surface_at: m.surface_at ?? null,
      transcript: m.transcript ?? null,
      updated_at: m.updated_at ?? null,
      is_sample: m.is_sample ?? 0,
    }))
  return { ...t, tables: { ...rest, notes: [...(rest.notes ?? []), ...moved] } }
}

export async function restoreHousehold(env: Env, householdId: string, dump: Takeout): Promise<RestoreSummary> {
  const upgraded = upgradeTakeout(dump)
  const P = env.DB.prepare.bind(env.DB)
  const from = upgraded.householdId
  // A dump carries the trips the household is only a MEMBER of (a friend's). They are
  // never inserted (step 4), so they leave before the id-collision check: the friend's
  // trip is still alive after the wipe, and counting it made EVERY same-household
  // restore of a trip member remap all its ids — which then cut the member's own rows
  // off that trip (found 2026-11-17 by the P0 #2 test).
  const trips = upgraded.tables.shared_trips
  const takeout: Takeout = trips ? { ...upgraded, tables: { ...upgraded.tables, shared_trips: trips.filter((r) => r.owner_household_id === from) } } : upgraded
  const selfRefTables = new Map(SELF_REFS.map(([t, c]) => [t, c]))
  const childSet = new Set(CHILD_TABLES.map(([t]) => t))
  const contentSet = new Set(CONTENT_TABLES)

  // 1. Which dump tables can land, and their live columns.
  const live = new Map<string, Set<string>>()
  const skippedTables: string[] = []
  for (const name of Object.keys(takeout.tables)) {
    if (!contentSet.has(name) && !childSet.has(name)) {
      skippedTables.push(name)
      continue
    }
    const info = await P(`PRAGMA table_info(${name})`).all<{ name: string }>()
    const cols = new Set((info.results ?? []).map((c) => c.name))
    if (cols.size === 0) skippedTables.push(name)
    else live.set(name, cols)
  }

  // Who was on which trip BEFORE the wipe: every membership on a trip this household
  // owns, and this household's own memberships on friends' trips. The wipe takes both
  // (its rows on a friend's trip are its own content), and the restore may put back
  // only what this set already allowed — never a NEW household on a trip (step 4).
  const priorMembers = new Set(
    (
      await P(
        'SELECT shared_trip_id, household_id FROM shared_trip_members WHERE household_id = ? OR shared_trip_id IN (SELECT id FROM shared_trips WHERE owner_household_id = ?)',
      )
        .bind(householdId, householdId)
        .all<{ shared_trip_id: string; household_id: string }>()
    ).results.map((r) => `${r.shared_trip_id} ${r.household_id}`),
  )

  // 2. Wipe the content (the sweep's statements, minus the identity tables).
  await runBatches(env, wipeStatements(env, householdId, CONTENT_TABLES))

  // 3. Ids: collide with anything still alive? Then everything gets a fresh id.
  const ids = idsIn(takeout)
  let remapped = false
  outer: for (const [name] of live) {
    const own = (takeout.tables[name] ?? []).map((r) => r.id).filter((v): v is string => typeof v === 'string')
    for (const part of chunk(own, 50)) {
      const q = `SELECT id FROM ${name} WHERE id IN (${part.map(() => '?').join(',')})`
      const hit = await P(q).bind(...part).first<{ id: string }>()
      if (hit) {
        remapped = true
        break outer
      }
    }
  }
  const map = remapped ? freshIdMap(ids) : new Map<string, string>()

  // 4. Insert, parents first. Everything a dump carries lands in THIS household and
  //    nowhere else (review 2026-11-17, P0 #2: a hand-edited dump wrote into others):
  //    · a scoped row's scope column is forced to the target (fitRow);
  //    · a child row (no household column) is kept only when its parent is a row THIS
  //      restore inserted — never a foreign habit, routine or remark;
  //    · shared trips: only the ones this household owns. A trip's rows by THIS
  //      household land on a trip it owns or was already on; a row by ANOTHER
  //      household only on a trip this one owns, where that household already was
  //      (priorMembers). A restore never puts a household on a trip it was not on.
  const order = [...[...CONTENT_TABLES].reverse(), ...CHILD_TABLES.map(([t]) => t)].filter((t) => live.has(t))
  const childParent = new Map(CHILD_TABLES.map(([t, fk, parent]) => [t, [fk, parent] as const]))
  const tripWho = new Map([['shared_trip_members', 'household_id'], ['shared_trip_packing', 'household_id'], ['shared_trip_notes', 'author_household_id'], ['shared_trip_claims', 'author_household_id']])
  const inserted = new Map<string, Set<string>>()
  const statements: D1PreparedStatement[] = []
  const selfRefFixes: D1PreparedStatement[] = []
  let rowCount = 0
  for (const name of order) {
    const cols = live.get(name)
    if (!cols) continue
    let rows = rewriteIds(takeout.tables[name] ?? [], map)
    const ownedBy = (fk: string, parent: string) => (r: Row) => typeof r[fk] === 'string' && (inserted.get(parent)?.has(r[fk] as string) ?? false)
    if (name === 'shared_trips') rows = rows.filter((r) => r.owner_household_id === from)
    const whoCol = tripWho.get(name)
    if (whoCol) {
      const owned = inserted.get('shared_trips') ?? new Set<string>()
      rows = rows.filter((r) => {
        const trip = r.shared_trip_id
        if (typeof trip !== 'string') return false
        const who = r[whoCol] == null || r[whoCol] === from ? householdId : r[whoCol]
        if (who === householdId) return owned.has(trip) || priorMembers.has(`${trip} ${householdId}`)
        return owned.has(trip) && priorMembers.has(`${trip} ${String(who)}`)
      })
    }
    const child = childParent.get(name)
    if (child) rows = rows.filter(ownedBy(child[0], child[1]))
    const selfRef = selfRefTables.get(name)
    const mine = new Set(rows.map((r) => r.id).filter((x): x is string => typeof x === 'string'))
    inserted.set(name, mine)
    const scope = childSet.has(name) || name.startsWith('shared_trip_') ? undefined : scopeColumn(name)
    for (const raw of rows) {
      const row = fitRow(raw, cols, from, householdId, scope)
      if (selfRef && row[selfRef] != null) {
        if (mine.has(row[selfRef] as string)) selfRefFixes.push(P(`UPDATE ${name} SET ${selfRef} = ? WHERE id = ?`).bind(row[selfRef], row.id))
        row[selfRef] = null
      }
      const keys = Object.keys(row)
      if (!keys.length) continue
      statements.push(P(`INSERT INTO ${name} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).bind(...keys.map((k) => row[k] as never)))
      rowCount++
    }
  }
  await runBatches(env, statements)
  await runBatches(env, selfRefFixes)

  // 5. The household row's preferences (never its identity).
  if (takeout.household) {
    const info = await P('PRAGMA table_info(households)').all<{ name: string }>()
    const cols = new Set((info.results ?? []).map((c) => c.name))
    const sets: string[] = []
    const vals: unknown[] = []
    for (const [k, v] of Object.entries(takeout.household)) {
      if (!cols.has(k) || HOUSEHOLD_KEEP.has(k)) continue
      sets.push(`${k} = ?`)
      vals.push(v)
    }
    // `updated_at` rides the dump like every other preference — a restore puts the row
    // back AS IT WAS, and stamping "now" here would make a same-household restore
    // differ from its own copy by one column (caught by worker/restore.d1.test.ts's
    // byte-for-byte assertion, which is the guarantee worth having).
    if (sets.length) await P(`UPDATE households SET ${sets.join(', ')} WHERE id = ?`).bind(...(vals as never[]), householdId).run()
  }

  return { tables: live.size, rows: rowCount, remapped, skippedTables }
}

async function runBatches(env: Env, statements: D1PreparedStatement[]): Promise<void> {
  for (const part of chunk(statements, BATCH)) if (part.length) await env.DB.batch(part)
}

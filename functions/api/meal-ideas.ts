import { badRequest, ok, readJson, okWire } from '../_lib/json'
import { authed } from '../_lib/route'
import { newId, nowSec } from '../_lib/ids'
import type { Wire } from '../_lib/wire'

// The "general ideas" pool (see migration 0025). A reusable shortlist of meal
// ideas not yet pinned to a day — free text ("tacos") or a saved-recipe shortcut
// (recipe_id set). Generalizes the toddler "suggest a meal" path: a suggestion
// can land here for anyone to plan onto a real day later, instead of only filling
// an empty slot. Planning an idea writes a meals row but LEAVES the idea here —
// ideas are reusable, not consumed.
export const onRequestGet = authed(async (ctx, actor) => {
  const { results } = await ctx.env.DB.prepare(
    'SELECT id, title, recipe_id, suggested_by, date, created_at FROM meal_ideas WHERE household_id = ? ORDER BY created_at DESC',
  )
    .bind(actor.householdId)
    .all<Wire['meal-ideas']['ideas'][number]>()
  return okWire('meal-ideas', { ideas: results })
})

export const onRequestPost = authed(async (ctx, actor) => {
  const body = await readJson<{
    title?: string
    recipeId?: string // optional: the saved recipe this idea points at
    suggestedBy?: string // optional: member id who added it
    // Optional local-midnight day (functions/_lib/ids localDayStart) this idea is
    // suggested FOR — a soft scope, not a plan (migration 0107 / C-14). The kid-
    // suggest flow is the main writer; a plain pool idea leaves this null.
    date?: number
  }>(ctx.request)
  const title = body?.title?.trim()
  if (!title) return badRequest('Titre requis.')
  const id = newId()
  await ctx.env.DB.prepare(
    'INSERT INTO meal_ideas (id, household_id, title, recipe_id, suggested_by, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      actor.householdId,
      title,
      body?.recipeId?.trim() || null,
      body?.suggestedBy ?? null,
      typeof body?.date === 'number' && Number.isFinite(body.date) ? body.date : null,
      nowSec(),
    )
    .run()
  return ok({ id, title })
})

// Rename an idea in place — keeps its recipe link + suggested_by (a delete +
// re-add would lose both and reshuffle the pool order).
export const onRequestPatch = authed(async (ctx, actor) => {
  const body = await readJson<{ id?: string; title?: string }>(ctx.request)
  if (!body?.id) return badRequest('id requis.')
  const title = body.title?.trim()
  if (!title) return badRequest('Titre requis.')
  await ctx.env.DB.prepare('UPDATE meal_ideas SET title = ? WHERE id = ? AND household_id = ?')
    .bind(title.slice(0, 200), body.id, actor.householdId)
    .run()
  return ok({ ok: true })
})

export const onRequestDelete = authed(async (ctx, actor) => {
  const body = await readJson<{ id?: string }>(ctx.request)
  if (!body?.id) return badRequest('id requis.')
  await ctx.env.DB.prepare('DELETE FROM meal_ideas WHERE id = ? AND household_id = ?')
    .bind(body.id, actor.householdId)
    .run()
  return ok({ ok: true })
})

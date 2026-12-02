import { badRequest, notFound, ok, readJson, okWire } from '../_lib/json'
import { authed } from '../_lib/route'
import { CAP_SQL, capped } from '../_lib/listCap'
import { newId, nowSec } from '../_lib/ids'
import { profileMemberId } from '../_lib/profile'
import { deleteR2Blob } from '../_lib/r2'
import { isValidR2Key } from '../_lib/validate'

// « Le cercle » → Famille → "Notes & recommandations". iOS-Notes-style quick notes
// scoped to ONE household member (the "Moi" list) or to the whole Maisonnée (the
// family-wide list), each optionally carrying MEDIA (#38 audio memo / #14 drawing /
// #13 shared photo) uploaded via /api/note-media. DELIBERATELY separate from the
// board `notes` table: those are transient fridge memos on Aujourd'hui; these are
// durable directory notes living under the Famille tab.
//
//   GET    /api/family-notes  -> all live household notes (both scopes), manual order
//                               first (position, migration 0111), newest first within
//   POST   /api/family-notes  -> add { title?, text?, scope, member_id?, media_kind?, media_key?, scene_key? }
//   PATCH  /api/family-notes  -> edit { id, title?, text?, scope?, member_id?, position?, media_kind?, media_key?, scene_key? }
//                               (title/body edit + re-scope Moi↔Maisonnée + drag-reorder
//                                + add/replace/remove the photo|drawing)
//   DELETE /api/family-notes  -> soft-clear one { id } (sets deleted_at; frees media)
//
// Scope is chosen on the composer (Moi / Maisonnée toggle) and sent EXPLICITLY, so
// it overrides the X-Profile header: scope==='family' -> member_id NULL; scope==='self'
// -> the picked member. author_member_id always records who wrote it (pick-your-face).

interface FamilyNoteRow {
  id: string
  member_id: string | null
  author_member_id: string | null
  title: string
  text: string
  media_kind: string | null
  media_key: string | null
  scene_key: string | null
  position: number
  created_at: number
  updated_at: number | null
}

const TEXT_CAP = 2000
const TITLE_CAP = 120

export const onRequestGet = authed(async (ctx, actor) => {
  const rows = await ctx.env.DB.prepare(
    // Capped: a durable note is never removed, so this grows for the life of the
    // household — and it carries every note's full 2 KB body, on a query the Notes tab
    // re-polls. Ordered newest-first WITHIN each position so the cap sheds the oldest.
    `SELECT id, member_id, author_member_id, title, text, media_kind, media_key, scene_key, position, created_at, updated_at FROM family_notes WHERE household_id = ? AND deleted_at IS NULL ORDER BY position, created_at DESC ${CAP_SQL}`,
  )
    .bind(actor.householdId)
    .all<FamilyNoteRow>()
  const { rows: notes, more } = capped(rows.results)
  return okWire('family-notes', { notes, more })
})

export const onRequestPost = authed(async (ctx, actor) => {
  const body = await readJson<{
    title?: string
    text?: string
    scope?: string
    member_id?: string | null
    media_kind?: string
    media_key?: string
    scene_key?: string
  }>(ctx.request)
  const title = body?.title?.trim() ?? ''
  const text = body?.text?.trim() ?? ''
  // A note is a written line (title and/or Markdown body) or a media memo: an audio
  // clip (#38), a drawing (#14), or a shared photo (#13 — 'image'). At least one of
  // title / text / media must be present.
  const kind =
    body?.media_kind === 'audio' || body?.media_kind === 'drawing' || body?.media_kind === 'image'
      ? body.media_kind
      : null
  const mediaKey = kind ? body?.media_key?.trim() || null : null
  if (!title && !text && !(kind && mediaKey)) return badRequest('Note vide.')
  // The editable drawing scene (#1) — only meaningful for a drawing.
  const postedScene = body?.scene_key?.trim()
  const sceneKey = kind === 'drawing' && isValidR2Key(postedScene) ? postedScene : null

  // Scope resolution — the composer toggle is authoritative over X-Profile.
  //   'family' -> Maisonnée note (member_id NULL)
  //   'self'   -> the picked member (validated to this household), else the actor's face
  let scopeMemberId: string | null = null
  if (body?.scope !== 'family') {
    const wanted = body?.member_id?.trim() || profileMemberId(ctx.request)
    if (wanted) {
      const m = await ctx.env.DB.prepare('SELECT 1 FROM members WHERE id = ? AND household_id = ?')
        .bind(wanted, actor.householdId)
        .first<{ 1: number }>()
      scopeMemberId = m ? wanted : null
    }
  }

  const id = newId()
  await ctx.env.DB.prepare(
    'INSERT INTO family_notes (id, household_id, member_id, author_member_id, title, text, media_kind, media_key, scene_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      actor.householdId,
      scopeMemberId,
      profileMemberId(ctx.request),
      title.slice(0, TITLE_CAP),
      text.slice(0, TEXT_CAP),
      kind,
      mediaKey,
      sceneKey,
      nowSec(),
    )
    .run()
  return ok({ ok: true, id })
})

export const onRequestPatch = authed(async (ctx, actor) => {
  // Edit a note in place (iOS Notes are editable): change the TITLE and/or the Markdown
  // BODY, RE-SCOPE it between Moi and Maisonnée, and/or add / replace / remove the single
  // photo|drawing ATTACHMENT.
  //   { id, title?, text?, scope?, member_id?, media_kind?, media_key?, scene_key? }
  // scope ∈ 'self' | 'family' (present means "move this note"): 'family' -> member_id NULL
  // (Maisonnée); 'self' -> the picked member (validated to this household). author_member_id
  // is left intact — re-scoping changes WHO it's FOR, not who wrote it.
  // media_kind ∈ 'image' | 'drawing' | null. Present (incl. null) means "change the
  // attachment": null clears it, 'image'/'drawing' sets/replaces it (media_key required,
  // scene_key only meaningful for a drawing). Superseded/cleared blobs are freed. Audio
  // memos are created via the quick-add flow, not edited here.
  const body = await readJson<{
    id?: string
    title?: string
    text?: string
    scope?: string
    member_id?: string | null
    position?: number
    media_kind?: string | null
    media_key?: string
    scene_key?: string
  }>(ctx.request)
  const id = body?.id?.trim()
  if (!id) return badRequest('id requis.')
  const newTitle = typeof body?.title === 'string' ? body.title.trim().slice(0, TITLE_CAP) : null
  const newText = typeof body?.text === 'string' ? body.text.trim().slice(0, TEXT_CAP) : null
  const hasTitle = newTitle !== null
  const hasText = newText !== null
  const hasScope = 'scope' in (body ?? {}) || 'member_id' in (body ?? {})
  // Drag-reorder (migration 0111): the client renumbers the displayed list 0..n-1
  // (one PATCH per moved row); GET's `ORDER BY position, created_at DESC` pins it.
  const newPosition =
    typeof body?.position === 'number' && Number.isFinite(body.position) ? Math.max(0, Math.trunc(body.position)) : null
  const hasPosition = newPosition !== null
  const hasMediaField = 'media_kind' in (body ?? {})
  // Legacy re-draw: an older caller PATCHes { id, media_key } without media_kind to swap
  // a drawing's blob in place. Treat that as a media change keeping the existing kind.
  const legacyRedraw = !hasMediaField && !!body?.media_key?.trim()
  if (!hasTitle && !hasText && !hasScope && !hasPosition && !hasMediaField && !legacyRedraw) return badRequest('Rien à modifier.')

  // Re-scope resolution — mirrors POST: 'family' -> NULL, 'self' -> a validated member.
  let scopeMemberId: string | null = null
  if (hasScope) {
    if (body?.scope !== 'family') {
      const wanted = body?.member_id?.trim()
      if (wanted) {
        const m = await ctx.env.DB.prepare('SELECT 1 FROM members WHERE id = ? AND household_id = ?')
          .bind(wanted, actor.householdId)
          .first<{ 1: number }>()
        scopeMemberId = m ? wanted : null
      }
    }
  }

  const row = await ctx.env.DB.prepare(
    'SELECT media_kind, media_key, scene_key FROM family_notes WHERE id = ? AND household_id = ? AND deleted_at IS NULL',
  )
    .bind(id, actor.householdId)
    .first<{ media_kind: string | null; media_key: string | null; scene_key: string | null }>()
  if (!row) return notFound('Note introuvable.')

  // Resolve the attachment: default = leave the row's current media untouched.
  let mediaKind = row.media_kind
  let mediaKey = row.media_key
  let sceneKey = row.scene_key
  if (hasMediaField || legacyRedraw) {
    const wantKind = legacyRedraw ? row.media_kind : body?.media_kind
    if (wantKind === null || wantKind === '' || wantKind === undefined) {
      // Clear the attachment → text-only note. Free both blobs.
      mediaKind = null
      mediaKey = null
      sceneKey = null
    } else if (wantKind === 'image' || wantKind === 'drawing') {
      const newKey = body?.media_key?.trim()
      if (!isValidR2Key(newKey)) return badRequest('media_key invalide.')
      mediaKind = wantKind
      mediaKey = newKey
      // Only a drawing carries an editable scene; an image never does.
      const postedScene = body?.scene_key?.trim()
      sceneKey = wantKind === 'drawing' && isValidR2Key(postedScene) ? postedScene : null
    } else {
      return badRequest('media_kind invalide.')
    }
    // Free any superseded blobs (no-op on an unset bucket).
    if (row.media_key && row.media_key !== mediaKey) await deleteR2Blob(ctx.env, row.media_key)
    if (row.scene_key && row.scene_key !== sceneKey) await deleteR2Blob(ctx.env, row.scene_key)
  }

  await ctx.env.DB.prepare(
    'UPDATE family_notes SET title = COALESCE(?, title), text = COALESCE(?, text), member_id = CASE WHEN ? = 1 THEN ? ELSE member_id END, position = COALESCE(?, position), media_kind = ?, media_key = ?, scene_key = ?, updated_at = ? WHERE id = ? AND household_id = ?',
  )
    .bind(
      newTitle,
      newText,
      hasScope ? 1 : 0,
      scopeMemberId,
      newPosition,
      mediaKind,
      mediaKey,
      sceneKey,
      nowSec(),
      id,
      actor.householdId,
    )
    .run()
  return ok({ ok: true })
})

export const onRequestDelete = authed(async (ctx, actor) => {
  const body = await readJson<{ id?: string }>(ctx.request)
  const id = body?.id?.trim()
  if (!id) return badRequest('id requis.')
  // Free any R2 attachment first — a cleared note is never shown again, so the blob
  // is dead weight (mirrors the fridge-note + routine voice-clip cleanup).
  // Best-effort: a failed R2 delete must not block clearing the note.
  const row = await ctx.env.DB.prepare(
    'SELECT media_key, scene_key FROM family_notes WHERE id = ? AND household_id = ? AND deleted_at IS NULL',
  )
    .bind(id, actor.householdId)
    .first<{ media_key: string | null; scene_key: string | null }>()
  await deleteR2Blob(ctx.env, row?.media_key)
  await deleteR2Blob(ctx.env, row?.scene_key)
  await ctx.env.DB.prepare('UPDATE family_notes SET deleted_at = ? WHERE id = ? AND household_id = ?')
    .bind(nowSec(), id, actor.householdId)
    .run()
  return ok({ ok: true })
})

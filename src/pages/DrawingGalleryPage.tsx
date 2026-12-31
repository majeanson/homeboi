import { useItemPulse } from '../lib/useItemPulse'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useT, useLang } from '../i18n'
import { api, ApiError, isStatus } from '../lib/api'
import { writeFailed } from '../lib/write'
import { useNotice } from '../lib/toast'
import { live } from '../lib/query'
import { useLens } from '../lib/audience'
import { isGuest } from '../lib/device'
import { imgUrl } from '../lib/image'
import { useSceneClose, useEscapeKey } from '../lib/sceneNav'
import { useGallery, useSaveToGallery, useUpdateInGallery, useDeleteFromGallery, usePinToFridge, useKeepDrawing } from '../lib/drawingGallery'
import { useDrawingToRoutine } from '../lib/drawingToRoutine'
import { useDrawEdit } from '../lib/drawEdit'
import { useConfirm } from '../lib/confirm'
import { MEMBERS_KEY } from '../lib/queryKeys'
import { SceneHead } from '../components/SceneHead'
import { EmptyState } from '../components/EmptyState'
import { loadStateOf } from '../components/Fallback'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { DrawPad } from '../components/DrawPad'
import { DrawEditChoice } from '../components/DrawEditChoice'
import { ZoomableImg } from '../components/ZoomableImg'
import { ageAt, groupByYear } from '../lib/year'
import type { GalleryDrawing } from '../lib/drawingGallery'
import type { OperatorMember } from '../lib/members'
import { Img } from '../components/Img'
import { StatusMessage } from '../components/StatusMessage'

// A drawing whose save failed. `id` = the drawing it edits, undefined for a new one or a
// copy; `key` = its idempotency key, the same on every retry.
interface UnsavedDrawing {
  png: Blob
  scene: string
  id: string | undefined
  key: string
}
// It no longer edits anything: a new drawing, so a new write with its own key.
const asNew = (d: UnsavedDrawing): UnsavedDrawing => ({ ...d, id: undefined, key: crypto.randomUUID() })

// /drawings — the drawing COLLECTION / gallery (#14). "Mes dessins": a lasting wall
// of kept drawings, especially a toddler's growing collection (big tap targets,
// tap any to keep drawing on it). Parents get the same wall plus delete. Adding or
// continuing opens the full DrawPad and saves a fresh entry (non-destructive — the
// original stays). A read-only guest can browse but not add/remove.
export function DrawingGalleryPage() {
  const t = useT()
  const { lang } = useLang()
  const close = useSceneClose('/board')
  useItemPulse()
  useEscapeKey(close)
  const { toddler } = useLens()
  const ro = isGuest()
  const galleryQuery = useGallery()
  // Who drew it + when — the gallery should credit the author and the date, not just
  // show anonymous works. Members give us the face/name behind each drawing's member_id.
  // The FULL member rows (/api/members) — birthday included, so a drawing can
  // credit the child's age at the time (B-11).
  const { data: membersData } = useQuery({ queryKey: MEMBERS_KEY, queryFn: () => api<{ members: OperatorMember[] }>('members'), ...live })
  const members = membersData?.members ?? []
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const fmtDate = (sec: number) => new Date(sec * 1000).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' })
  const save = useSaveToGallery()
  const update = useUpdateInGallery()
  const remove = useDeleteFromGallery()
  const keep = useKeepDrawing()
  const toRoutine = useDrawingToRoutine()
  const pinToFridge = usePinToFridge()
  const confirm = useConfirm()
  const notice = useNotice()
  // Re-opening a kept drawing (#14): the shared chooser (modify / copy / calquer) and
  // the pad load props it resolves to. `draw.isNew` = copy/trace (→ a new gallery row).
  const draw = useDrawEdit<GalleryDrawing>()
  // The ＋ "new blank drawing" flow (no chooser — there's no original to continue).
  const [adding, setAdding] = useState(false)
  // Ids freshly pinned to the fridge this session — a calm "✓ épinglé" acknowledgement
  // (the drawing stays in the gallery; pinning makes an independent board copy).
  const [pinned, setPinned] = useState<Set<string>>(new Set())
  // Drawings whose save failed, oldest first. The ref is what `send` reads after an await
  // (two saves can overlap); the state is what the screen shows.
  const unsavedRef = useRef<UnsavedDrawing[]>([])
  const [unsaved, setUnsaved] = useState<UnsavedDrawing[]>([])
  const [retrying, setRetrying] = useState(false)
  const setWaiting = (next: UnsavedDrawing[]) => {
    unsavedRef.current = next
    setUnsaved(next)
  }
  const drawings = galleryQuery.data?.drawings ?? []
  // « Aucun dessin » is only said once the server did.
  const wait = loadStateOf(galleryQuery, { shape: 'card' })

  async function onPin(d: { media_key: string; scene_key: string | null }, id: string) {
    try {
      await pinToFridge(d.media_key, d.scene_key)
      setPinned((s) => new Set(s).add(id))
    } catch (err) {
      // A pin uploads a copy, so it never goes through the outbox: a dropped connection or
      // an unbound R2 rejects with something writeFailed stays quiet about. Say it here.
      if (err instanceof ApiError) writeFailed(err)
      else notice(t.common.saveFailed)
    }
  }

  // Modify replaces a row in place; the ＋ flow and copy/trace keep a new one. By now the
  // pad is closed and its draft is gone, so a drawing that fails to land exists only here:
  // it stays in `unsaved` until a retry lands it.
  async function send(d: UnsavedDrawing) {
    try {
      await (d.id ? update(d.id, d.png, d.scene, d.key) : save(d.png, d.scene, d.key))
      // An older edit of this same drawing may still be waiting. Retried in place it would
      // overwrite the one that just landed, so it becomes a drawing of its own.
      setWaiting(
        unsavedRef.current.filter((u) => u.png !== d.png).map((u) => (u.id && u.id === d.id ? asNew(u) : u)),
      )
    } catch (err) {
      const current = unsavedRef.current.find((u) => u.png === d.png) ?? d
      // 404: the drawing was deleted meanwhile, so there is no row left to edit.
      const kept = isStatus(err, 404) ? asNew(current) : current
      setWaiting([...unsavedRef.current.filter((u) => u.png !== d.png), kept])
    }
  }
  async function retryUnsaved() {
    if (retrying) return
    setRetrying(true)
    // One at a time, each read fresh: landing one can turn a later one into a new drawing.
    for (const { png } of unsavedRef.current) {
      const d = unsavedRef.current.find((u) => u.png === png)
      if (d) await send(d)
    }
    setRetrying(false)
  }
  async function onDelete(id: string) {
    if (await confirm({ message: t.memo.galleryDeleteConfirm, tone: 'danger' })) await remove(id)
  }

  return (
    <div className="scene drawgallery" aria-label={t.memo.galleryTitle}>
      <SceneHead title={t.memo.galleryTitle} icon="paint-brush-bold" card="mots" onClose={close} />
      {/* Above the scrolling body, so it shows however far down the wall you were. One line
          and one button, however many drawings wait. */}
      {unsaved.length > 0 && (
        <div className="load-error drawgallery__unsaved">
          <StatusMessage tone="error">{t.common.saveFailed}</StatusMessage>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void retryUnsaved()} disabled={retrying}>
            {t.load.retry}
          </button>
        </div>
      )}
      <div className="scene__body drawgallery__body">
        {!ro && (
          <button type="button" className="btn btn--primary drawgallery__add" onClick={() => setAdding(true)}>
            <Icon name="plus-bold" size={18} /> {t.memo.draw}
          </button>
        )}
        {wait ?? (drawings.length === 0 ? (
          <EmptyState tone="calm">{t.memo.galleryEmpty}</EmptyState>
        ) : (
          // B-11 (bmad/09): the gallery reads as the family album — grouped by
          // YEAR once more than one year exists (a young gallery stays one calm
          // grid), each drawing crediting the child's AGE at the time when the
          // birth year is known (« Léa · 3 ans »). Pure regrouping, no new rows.
          groupByYear(drawings, (d) => d.created_at).map(([year, items]) => (
            <section key={year ?? 'all'}>
              {year != null && <h2 className="drawgallery__year mono">{year}</h2>}
              <div className={'drawgallery__grid' + (toddler ? ' drawgallery__grid--kid' : '')}>
                {items.map((d) => {
                  const author = members.find((m) => m.id === d.member_id)
                  const age = author ? ageAt(author.birthday, d.created_at) : null
                  return (
                  <div key={d.id} className="drawgallery__item" data-item={d.id}>
                    {ro ? (
                      // Read-only guest: can't open the pad, so the thumbnail IS the
                      // viewer — tap to inspect full-screen (pinch-zoom + drag to pan).
                      <ZoomableImg className="drawgallery__img" src={imgUrl(d.media_key)} alt={t.notes.drawing} />
                    ) : (
                      // Parent / toddler: tap opens the pad to keep drawing on it; zoom
                      // (pinch + pan) is available there too once it's open.
                      <button
                        type="button"
                        className="drawgallery__open"
                        onClick={() => draw.begin(d)}
                        aria-label={t.memo.editTitle}
                      >
                        <Img src={imgUrl(d.media_key)} alt={t.notes.drawing} loading="lazy" />
                      </button>
                    )}
                    {/* « Garder » (C1): keep it for the board's « Souvenirs » shelf — distinct
                        from the fridge pin beside it (that one copies it onto today's board;
                        this one says "this stays"). A toggle; pressed state = confirmation. */}
                    {!ro && (
                      <button
                        type="button"
                        className={'drawgallery__keep' + (d.saved_at ? ' is-done' : '')}
                        onClick={() => void keep(d.id, !d.saved_at).catch(writeFailed)}
                        aria-pressed={!!d.saved_at}
                        aria-label={d.saved_at ? t.mots.kept : t.mots.keep}
                        title={d.saved_at ? t.mots.kept : t.mots.keep}
                      >
                        <Icon name="hand-heart-bold" size={14} />
                      </button>
                    )}
                    {!ro && (
                      <button
                        type="button"
                        className={'drawgallery__pin' + (pinned.has(d.id) ? ' is-done' : '')}
                        onClick={() => void onPin(d, d.id)}
                        aria-label={pinned.has(d.id) ? t.memo.pinnedToFridge : t.memo.pinToFridge}
                        title={pinned.has(d.id) ? t.memo.pinnedToFridge : t.memo.pinToFridge}
                      >
                        <Icon name={pinned.has(d.id) ? 'check-bold' : 'push-pin-bold'} size={14} />
                      </button>
                    )}
                    {!ro && !toddler && (
                      <button type="button" className="drawgallery__del" onClick={() => void onDelete(d.id)} aria-label={t.common.delete}>
                        <Icon name="trash-bold" size={14} />
                      </button>
                    )}
                    {/* Credit: who drew it (face + name, + their age then) and when. */}
                    <div className="drawgallery__meta">
                      {author && (
                        <span className="drawgallery__by">
                          <Avatar kind={author.avatar_kind} photo={author.avatar_ref} colour={author.colour} name={author.display_name} size={18} />
                          {author.display_name}
                          {age != null && <span className="drawgallery__age"> · {t.memo.ageN(age)}</span>}
                        </span>
                      )}
                      <time className="drawgallery__date">{fmtDate(d.created_at)}</time>
                    </div>
                  </div>
                  )
                })}
              </div>
            </section>
          ))
        ))}
      </div>
      {/* Ask how to continue a kept drawing before opening the pad (#14): modify in
          place, an independent copy, or a faded calque. */}
      <DrawEditChoice open={draw.chooserOpen} onCancel={draw.cancelChoice} onSelect={draw.pick} />
      {(adding || draw.editing) && (
        <DrawPad
          open
          toddler={toddler}
          draftId="gallery"
          {...(draw.editing ? draw.padProps ?? {} : {})}
          onCancel={() => { setAdding(false); draw.close() }}
          onSave={(png, scene) => {
            // Modify edits this row in place; ＋ new and copy/trace make a new entry.
            const id = draw.editing && !draw.isNew ? draw.editing.id : undefined
            setAdding(false)
            draw.close()
            void send({ png, scene, id, key: crypto.randomUUID() })
          }}
          // Modifying an existing item is already in the gallery (keep:false avoids a
          // duplicate); a new / copied / traced drawing keeps a copy so it's never lost.
          onMakeRoutine={toddler ? undefined : (png, scene) => void toRoutine(png, scene, { keep: adding || draw.isNew })}
        />
      )}
    </div>
  )
}

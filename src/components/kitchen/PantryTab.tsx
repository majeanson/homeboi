import { useState, type ReactNode } from 'react'
import { useT } from '../../i18n'
import { useWrite, writeFailed } from '../../lib/write'
import { useCreateWithUndo } from '../../lib/undoCreate'
import { useDeferredRemoval } from '../../lib/useDeferredRemoval'
import { useVoiceInput } from '../../lib/useVoiceInput'
import { EditField } from '../EditField'
import { SectionAdd, useSectionAdd } from '../SectionAdd'
import { CheckRow } from '../CheckRow'
import { EmptyState } from '../EmptyState'
import { ModeToggle } from '../ModeToggle'
import { usePantryAdvanced, setPantryAdvanced } from '../../lib/surfaceMode'
import { CATS } from '../../lib/cats'
import { BOARD_KEY, GHOSTS_KEY, HISTORY_KEY } from '../../lib/queryKeys'
import { HelpTitle, type HelpMode } from '../../lib/helpMode'
import { type LowRow, type PantryData, PANTRY_KEY, USE_SOON_KEY } from './types'

/* oxlint-disable jsx-a11y/no-autofocus -- revealed in place by the tap that asked to type: two SectionAdd ＋ (the keyboard opens on a tap, never on its own) */

// Garde-manger: the "running low" list (never a full inventory — brief tenet 3)
// and the "use soon" list. Owns its own adds + undo-deferred clears; the parent
// page only passes the rows (it keeps the queries for the unauth gate). `help` is
// the kitchen's page-level help mode — makes the two headings explainable in place.
// `between` is slotted after "à utiliser bientôt" and before "ce qui s'achève"
// (La réserve sits there) so the low list reads last — the calmest, least-urgent
// thing at the bottom of the garde-manger.
// `lowWait` / `soonWait` = what `loadStateOf` says while that list's read holds no data:
// it stands where the rows go, so « rien ne manque » is only said once the server did.
// The add fields stay, and paint no row of their own over a list that never loaded.
export function PantryTab({
  low,
  soon,
  lowWait,
  soonWait,
  help,
  between,
}: {
  low: LowRow[]
  soon: LowRow[]
  lowWait: ReactNode
  soonWait: ReactNode
  help?: HelpMode
  between?: ReactNode
}) {
  const t = useT()
  const write = useWrite()
  const createWithUndo = useCreateWithUndo()
  // Bulletproof calm-delete for these two LIVE-POLLED lists: hide the row in local
  // state + filter it out of the render, hold the real write behind the undo toast,
  // and await a refetch before un-hiding — so a background poll can't resurrect it
  // mid-undo (the "remove fast, it comes back, then vanishes" glitch). One instance
  // per list (low / use-soon), since each has its own query key + poll.
  const lowRemoval = useDeferredRemoval(PANTRY_KEY)
  const soonRemoval = useDeferredRemoval(USE_SOON_KEY)
  // The low/use-soon adds are EditField — it hides its own box for a read-only guest.
  // CheckRow already hides its own check/rename/delete for a guest.
  const [newLow, setNewLow] = useState('')
  const [newSoon, setNewSoon] = useState('')
  // …and each add box now waits behind its section's ＋ (SectionAdd). Three
  // permanently-open composers — one per list, plus La réserve's between them —
  // filled the whole first screen of the garde-manger with fields, pushing the two
  // or three things actually running low below the fold. The ＋ is one tap and the
  // section leads with its content again.
  const soonAdd = useSectionAdd()
  const lowAdd = useSectionAdd()
  // SIMPLE ↔ AVANCÉ (lib/surfaceMode, one flag for the whole garde-manger tab incl.
  // La réserve between the two lists). Simple keeps the DO actions — the check and
  // the réserve's 🛍 restock — and folds the ✏️ rename + the low list's 🗑 discard
  // behind the ⚙: that toggle is the door to managing, same as La liste and Les
  // notes. Device-local, so a guest gets it too.
  const advanced = usePantryAdvanced()

  // Add one low item. `viaVoice` skips the put-it-back-on-failure (the field is
  // already cleared by the voice path and the spoken word is gone anyway).
  async function postLow(item: string, viaVoice = false) {
    const v = item.trim()
    if (!v) return
    try {
      await createWithUndo({ endpoint: 'pantry', body: { item: v }, affectedKeys: [PANTRY_KEY], message: t.undo.added(v), rethrow: true })
    } catch {
      // A failed write must not eat what was typed — put it back to retry. (Offline
      // queues instead of throwing, so the field clears and the item syncs later.)
      if (!viaVoice) setNewLow(v)
    }
  }
  // Speak a string of items into the low list, hands-free — same continuous +
  // split + pause-cut mic as La liste, so "patate … blé d'inde … tarte" lands as
  // three. Each finished phrase posts straight away. [shared VoiceButton]
  const lowVoice = useVoiceInput(
    (text) => {
      setNewLow('')
      void postLow(text, true)
    },
    { continuous: true, split: true },
  )

  // Checking a low item is the ONLY thing that puts it on the shopping list:
  // marking something low never touched the list (see api/pantry POST). The tap
  // adds it to the shared list AND clears the low flag — deferred behind the undo
  // toast so a mis-tap costs nothing and never round-trips.
  function checkLowItem(l: LowRow) {
    lowRemoval.remove([l.id], t.undo.addedToList(l.item), async () => {
      // Add to the shared list first, then drop the low flag. Invalidate the quick-add
      // prediction caches too (GHOSTS/HISTORY), like the canonical Liste.postAdd — else
      // the now-listed item lingers in the quick-add candidate set until the next poll.
      await write('list', { method: 'POST', body: { text: l.item }, affectedKeys: [BOARD_KEY, GHOSTS_KEY, HISTORY_KEY] })
      await write('pantry', { method: 'DELETE', body: { id: l.id }, affectedKeys: [PANTRY_KEY] })
    })
  }
  // Delete a low item WITHOUT putting it on the list (the 🗑️) — a real gap before:
  // a mis-typed "running low" could only leave by being shopped. Deferred undo.
  function removeLowItem(l: LowRow) {
    lowRemoval.remove([l.id], t.undo.cleared(l.item), () =>
      write('pantry', { method: 'DELETE', body: { id: l.id }, affectedKeys: [PANTRY_KEY] }),
    )
  }
  // Rename a low item in place (the ✏️). Optimistic via useWrite (guest-safe, one
  // invalidate path), then persist.
  async function renameLowItem(l: LowRow, item: string) {
    const v = item.trim()
    if (!v || v === l.item) return
    await write('pantry', {
      method: 'PATCH',
      body: { id: l.id, item: v },
      affectedKeys: [PANTRY_KEY],
      optimistic: (qc) =>
        qc.setQueryData<PantryData>(PANTRY_KEY, (d) =>
          d ? { low: d.low.map((x) => (x.id === l.id ? { ...x, item: v } : x)) } : d,
        ),
    }).catch(writeFailed)
  }

  async function postSoon(item: string, viaVoice = false) {
    const v = item.trim()
    if (!v) return
    try {
      await write('use-soon', { method: 'POST', body: { item: v }, affectedKeys: [USE_SOON_KEY] })
    } catch {
      if (!viaVoice) setNewSoon(v)
    }
  }
  const soonVoice = useVoiceInput(
    (text) => {
      setNewSoon('')
      void postSoon(text, true)
    },
    { continuous: true, split: true },
  )

  // Clear a use-soon item (used it / tossed it). Deferred behind the undo toast,
  // like the low list. No list side-effects — use-soon never touches shopping.
  function clearSoonItem(s: LowRow) {
    soonRemoval.remove([s.id], t.undo.cleared(s.item), () =>
      write('use-soon', { method: 'DELETE', body: { id: s.id }, affectedKeys: [USE_SOON_KEY] }),
    )
  }
  async function renameSoonItem(s: LowRow, item: string) {
    const v = item.trim()
    if (!v || v === s.item) return
    await write('use-soon', {
      method: 'PATCH',
      body: { id: s.id, item: v },
      affectedKeys: [USE_SOON_KEY],
      optimistic: (qc) =>
        qc.setQueryData<{ soon: LowRow[] }>(USE_SOON_KEY, (d) =>
          d ? { soon: d.soon.map((x) => (x.id === s.id ? { ...x, item: v } : x)) } : d,
        ),
    }).catch(writeFailed)
  }

  return (
    <>
      <section>
        <div className="kitchen__head">
          <HelpTitle help={help} k="useSoon">{t.kitchen.useSoon}</HelpTitle>
          <span className="kitchen__head-actions">
            <SectionAdd open={soonAdd.open} onToggle={soonAdd.toggle} label={t.kitchen.useSoonAdd} />
            {/* ⚙ once, in the tab's first header — it governs all three lists. */}
            <ModeToggle
              advanced={advanced}
              onToggle={() => setPantryAdvanced(!advanced)}
              toSimple={t.mode.toSimple}
              toAdvanced={t.mode.toAdvanced}
              tint={CATS.pantry.deep}
            />
          </span>
        </div>
        {help?.bubbleFor('useSoon')}
        {soonAdd.open && (
          <EditField
            value={newSoon}
            onChange={setNewSoon}
            onSubmit={(v) => {
              setNewSoon('')
              void postSoon(v)
              soonAdd.close()
            }}
            voice={soonVoice}
            submitLabel={t.common.add}
            autoFocus={soonAdd.autoFocus}
            placeholder={soonVoice.listening ? t.capture.listening : t.kitchen.useSoonAdd}
            ariaLabel={t.kitchen.useSoonAdd}
          />
        )}
        {soonWait ?? (soonRemoval.visible(soon).length === 0 ? (
          <EmptyState>{t.kitchen.useSoonEmpty}</EmptyState>
        ) : (
          <ul className="kitchen__soon">
            {soonRemoval.visible(soon).map((s) => (
              <CheckRow
                key={s.id}
                item={s.item}
                onCheck={() => clearSoonItem(s)}
                checkLabel={t.kitchen.useSoonCheck}
                onRename={advanced ? (item) => renameSoonItem(s, item) : undefined}
              />
            ))}
          </ul>
        ))}
      </section>

      {between}

      <section>
        <div className="kitchen__head">
          <HelpTitle help={help} k="low">{t.kitchen.low}</HelpTitle>
          <SectionAdd open={lowAdd.open} onToggle={lowAdd.toggle} label={t.kitchen.lowAdd} />
        </div>
        {help?.bubbleFor('low')}
        {lowAdd.open && (
          <EditField
            value={newLow}
            onChange={setNewLow}
            onSubmit={(v) => {
              setNewLow('')
              void postLow(v)
              lowAdd.close()
            }}
            voice={lowVoice}
            submitLabel={t.common.add}
            autoFocus={lowAdd.autoFocus}
            placeholder={lowVoice.listening ? t.capture.listening : t.kitchen.lowAdd}
            ariaLabel={t.kitchen.lowAdd}
          />
        )}
        {lowWait ?? (lowRemoval.visible(low).length === 0 ? (
          <EmptyState>{t.kitchen.lowEmpty}</EmptyState>
        ) : (
          <ul className="kitchen__low">
            {lowRemoval.visible(low).map((l) => (
              <CheckRow
                key={l.id}
                item={l.item}
                // No per-row « → ajouter à la liste » note: it repeated the same five
                // words down every row and, on a 390px phone, wrapped straight over
                // the item's own name. The check button already carries the action as
                // its accessible name AND its tooltip (checkLabel below), and the
                // section's "?" explains it once — the same "say who/what once, not
                // per row" rule the note rows and the aisle tags follow.
                onCheck={() => checkLowItem(l)}
                checkLabel={t.kitchen.addToList}
                onRename={advanced ? (item) => renameLowItem(l, item) : undefined}
                onDelete={advanced ? () => removeLowItem(l) : undefined}
              />
            ))}
          </ul>
        ))}
      </section>
    </>
  )
}

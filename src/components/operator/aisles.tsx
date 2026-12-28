import { loadStateOf } from '../Fallback'
import { useState } from 'react'
import { useLang } from '../../i18n'
import { useOperatorT } from '../../i18n.operator'
import { useHouseholdRead } from '../../lib/householdRead'
import { useWrite } from '../../lib/write'
import { HOUSEHOLD_KEY } from '../../lib/queryKeys'
import { isGuest } from '../../lib/device'
import { useConfirm } from '../../lib/confirm'
import { usePointerDnd, DragGhost, DND_HOLD_MS, dropCueOf } from '../../lib/dnd'
import { DragPill } from '../DragPill'
import { StatusMessage } from '../StatusMessage'
import { OperatorSection } from './OperatorSection'
import { InlineIcon } from '../Icon'
import { AISLES, AISLE_BY_ID, type AisleId } from '../../lib/aisle'

// Réglages ▸ Magasinage. The household's grocery AISLE ORDER — drag the aisles into
// the layout of YOUR store, so La liste's "Par allée" sort follows your actual walk
// (produce → bakery → meat → …). Reorder-only (the aisle SET is fixed in phase 1):
// 'autres' is omitted because it's always pinned last (see aisleRanks). Persists on
// /api/household; saving invalidates HOUSEHOLD_KEY so the list re-sorts live (it
// reads the same key via useAisleOrder). Items are CLASSIFIED by reusing the row
// pictures (pictoFor) — this only sets the order, never counts anything (calm).
const ORDERABLE: AisleId[] = AISLES.filter((a) => a.id !== 'autres').map((a) => a.id)

// Filter a saved order to the orderable set, append any missing aisle in default
// order (e.g. a future built-in), so the editable list is always complete.
function normalize(saved: AisleId[] | null | undefined): AisleId[] {
  const seen = new Set<AisleId>()
  const out: AisleId[] = []
  for (const id of saved ?? []) if (ORDERABLE.includes(id) && !seen.has(id)) { seen.add(id); out.push(id) }
  for (const id of ORDERABLE) if (!seen.has(id)) out.push(id)
  return out
}

export function AisleOrderSection() {
  const o18n = useOperatorT()
  const { lang } = useLang()
  const write = useWrite()
  const confirm = useConfirm()
  const ro = isGuest()
  const [order, setOrder] = useState<AisleId[] | null>(null)
  const [status, setStatus] = useState<'idle' | 'saved' | 'bad'>('idle')

  const read = useHouseholdRead<{ aisleOrder?: AisleId[] | null }>((r) => setOrder(normalize(r.aisleOrder)))

  function save(next: AisleId[]) {
    setOrder(next)
    setStatus('idle')
    write('household', { method: 'PATCH', body: { aisleOrder: next }, affectedKeys: [HOUSEHOLD_KEY] })
      .then(() => setStatus('saved'))
      .catch(() => setStatus('bad'))
  }

  // Shared by the drop handler and the ↑/↓ keyboard mirror below.
  function move(from: number, to: number) {
    if (!order || !Number.isInteger(from) || !Number.isInteger(to) || from === to) return
    if (from < 0 || from >= order.length || to < 0 || to >= order.length) return
    const next = [...order]
    next.splice(to, 0, ...next.splice(from, 1))
    save(next)
  }

  // Reuse the shared pointer DnD (same grip + ghost as La liste's reorder). A drop
  // moves the dragged aisle to the target index; we read the live order at drop time.
  const dnd = usePointerDnd({
    onDrop: (fromId, toZone) => move(Number(fromId), Number(toZone)),
    holdMs: DND_HOLD_MS,
  })

  return (
    <OperatorSection
      helpKey="aisleOrder"
      title={o18n.aisleOrder}
      hint={o18n.aisleOrderHint}
      action={
        !ro && order !== null ? (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={async () => {
              if (await confirm({ message: o18n.resetConfirm, confirmLabel: o18n.aisleReset, tone: 'default' })) save([...ORDERABLE])
            }}
          >
            <InlineIcon name="arrows-counter-clockwise-bold" /> {o18n.aisleReset}
          </button>
        ) : undefined
      }
    >
      {order === null ? (
        loadStateOf(read, { shape: 'row', count: 5 })
      ) : (
        <ul className="operator__list aisle-order">
          {order.map((id, i) => {
            const a = AISLE_BY_ID[id]
            return (
              <DragPill
                key={id}
                dnd={dnd}
                index={i}
                label={a.label[lang]}
                className="aisle-order__row"
                showGrip={!ro}
                onMove={ro ? undefined : (dir) => move(i, dir === 'up' ? i - 1 : i + 1)}
                edge={dropCueOf(dnd, String(i))}
              >
                <span className="aisle-order__pos mono" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="aisle-order__emoji" aria-hidden="true">
                  {a.emoji}
                </span>
                <span className="aisle-order__name">{a.label[lang]}</span>
              </DragPill>
            )
          })}
          {/* "Autres" is always last — shown greyed so it's clear unclassified items
              land at the end, but it can't be reordered. */}
          <li className="aisle-order__row aisle-order__row--pinned" aria-hidden="true">
            <span className="aisle-order__pos mono">{order.length + 1}</span>
            <span className="aisle-order__emoji">{AISLE_BY_ID.autres.emoji}</span>
            <span className="aisle-order__name">{AISLE_BY_ID.autres.label[lang]}</span>
          </li>
        </ul>
      )}
      {status === 'saved' && <StatusMessage tone="success">{o18n.postalSaved}</StatusMessage>}
      {status === 'bad' && <StatusMessage tone="error">{o18n.postalBad}</StatusMessage>}
      <DragGhost ghost={dnd.ghost} />
    </OperatorSection>
  )
}

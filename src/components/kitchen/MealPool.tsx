import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { QueryKey } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { useWrite, writeFailed } from '../../lib/write'
import { useDeferredRemoval } from '../../lib/useDeferredRemoval'
import { useCreateWithUndo } from '../../lib/undoCreate'
import { isGuest } from '../../lib/device'
import { type MealSlot } from '../../lib/mealSlots'
import { useMealPrefs } from '../../lib/mealPrefs'
import { EntityCombobox, type ComboOption } from '../EntityCombobox'
import { EmptyState } from '../EmptyState'
import { MealPlanPicker } from './MealPlanPicker'
import { Icon } from '../Icon'
import { Chip } from '../Chip'
import { EditField } from '../EditField'
import { useInlineEdit } from '../../lib/useInlineEdit'
import { RowActions } from '../RowActions'
import { SectionAdd, useSectionAdd } from '../SectionAdd'
import { ModeToggle } from '../ModeToggle'
import { Cluster } from '../Layout'
import { useMealPoolAdvanced, setMealPoolAdvanced } from '../../lib/surfaceMode'
import { CATS } from '../../lib/cats'
import { useSingleOpen } from '../Disclosure'
import { HelpTitle, type HelpMode } from '../../lib/helpMode'

/* oxlint-disable jsx-a11y/no-autofocus -- revealed in place by the tap that asked to type: the SectionAdd ＋ and a row’s rename (the keyboard opens on a tap, never on its own) */

export interface MealPoolLabels {
  heading: string
  addAria: string
  addPlaceholder: string // shown when there are no pick options (else t.combo.typeOrPick)
  empty: string
  removeLabel: string
  removedUndo: (title: string) => string
}

// A "meal pool" — a reusable shortlist of meal candidates under the week grid that
// you plan onto a day. TWO instances share this EXACT behaviour + markup: « Idées de
// repas » (reusable ideas) and « Restants » (leftovers — consumed when planned). They
// were ~85% copy-pasted; the genuine differences are injected here: the endpoint, the
// add body, the lead picto, the plan action (reusable vs consumed-with-compensating-
// undo), the combobox options, and the copy. Everything else — add via EntityCombobox,
// live-poll-safe deferred delete + undo (useDeferredRemoval), inline rename
// (useInlineEdit + EditField, optimistic PATCH), tap-to-reveal the one-at-a-time plan
// picker (useSingleOpen + MealPlanPicker) — lives here so the two pools can't drift.
//
// Pantry/Todos are deliberately NOT folded in: their primary action (check-and-add-to
// -list / toggle-in-place) and CheckRow markup differ — only the two meal pools are
// true twins. `T` is the row type, `O` the combobox option's entity (a Recipe for
// ideas, a MealRow for leftovers).
export function MealPool<T extends { id: string; title: string }, O>({
  items,
  wait,
  queryKey,
  collectionKey,
  endpoint,
  options,
  buildAddBody,
  onPlan,
  onPark,
  renderLead,
  leadTo,
  leadToLabel,
  week,
  help,
  helpKey,
  labels,
  noMatchLabel,
  guide,
  hideHeading = false,
}: {
  items: T[]
  // What `loadStateOf` says while the pool's read holds no data, shown where the rows go:
  // « pas de restants » is only said once the server did. The add field stays.
  wait?: ReactNode
  queryKey: QueryKey
  collectionKey: string // the field holding the array in the query data ('ideas' | 'leftovers')
  endpoint: string
  options: ComboOption<O>[]
  buildAddBody: (title: string, picked: ComboOption<O> | null) => object
  onPlan: (item: T, date: number, slot: MealSlot) => void
  // « À placer » — offer the week grid's dateless first card as the picker's first chip.
  // Ideas pass it (the idea stays, a copy waits for its day); Restants do not.
  onPark?: ((item: T, slot: MealSlot) => void) | undefined
  renderLead: (item: T) => ReactNode // the leading picto inside the chip (e.g. a recipe book glyph)
  // Route for that picto, when the row points at a real entity (an idea linked to a
  // recipe → its page). Same deal as the combobox's `iconTo`: the glyph leaves the
  // chip and becomes its own tight icon-only link, so tapping anywhere else on the
  // chip still opens the plan picker. Return undefined → the picto stays inert.
  leadTo?: (item: T) => string | undefined
  leadToLabel?: string
  week: { date: number; label: string }[]
  help?: HelpMode | undefined
  helpKey: string
  labels: MealPoolLabels
  noMatchLabel?: string | undefined
  // Optional first-run guide deep-link on the empty state (e.g. « À finir » → the
  // leftovers card). Undefined → a plain empty line (the add field above instructs).
  guide?: { card: string; point?: number }
  // C-14 — the IdeasDrawer hosts several MealPool instances under its OWN chip
  // heading (the active source chip already names the concept), so a second
  // "Idées de repas" <h2> inside the sheet would be a redundant heading. Skip it
  // there; every other caller keeps the default (a labelled section, same as before).
  hideHeading?: boolean
}) {
  const t = useT()
  const write = useWrite()
  // Bulletproof calm-delete for this LIVE-POLLED pool (see useDeferredRemoval): hide +
  // filter the removed row and await a refetch before un-hiding, so a poll can't
  // resurrect it mid-undo. Undo cancels the held DELETE — the row keeps its id.
  const removal = useDeferredRemoval(queryKey)
  const ro = isGuest() // read-only guest: no add / pick / plan / edit
  const [text, setText] = useState('')
  // Tap a row to reveal its plan-onto-a-day picker — one open at a time.
  const { isOpen, toggle, close } = useSingleOpen()
  // null = "not picked yet" → follow the household's hero meal (Réglages ▸ Repas).
  // Can't seed useState with it: the household settings land after the first render.
  const mealPrefs = useMealPrefs()
  const [planSlotPick, setPlanSlot] = useState<MealSlot | null>(null)
  const planSlot = planSlotPick ?? mealPrefs.hero
  const [busy, setBusy] = useState(false)
  const edit = useInlineEdit() // which row is renaming + its draft
  // SIMPLE ↔ AVANCÉ — one flag for every pool (lib/surfaceMode): simple = a row is
  // its chip and the tap-to-plan; Avancé restores ✏️/🗑 per row. Read HERE so both
  // pools (Idées / Restants) and every host (kitchen page, drawer) can't drift.
  const advanced = useMealPoolAdvanced()
  // The add box, folded behind the section’s ＋ (see the head row below). The drawer
  // (hideHeading) never consults it — its field is always open.
  const composer = useSectionAdd()
  // An add gets its « Annuler » too (Marc, 2026-09-24: « no pills for reverts on adds »,
  // an idée de repas the example) — the compensating tier: the row appears at once and
  // Annuler DELETEs exactly it. On the kitchen page the pill is right there; inside the
  // IdeasDrawer (a sheet, z-index 156 over the pill's 40) it waits behind the drawer —
  // the layer rule in PARITY.md, recorded rather than fought.
  const createWithUndo = useCreateWithUndo()

  function add(rawTitle: string, picked: ComboOption<O> | null) {
    const v = rawTitle.trim()
    if (!v || busy) return
    setBusy(true)
    createWithUndo({ endpoint, body: buildAddBody(v, picked), affectedKeys: [queryKey], message: t.undo.added(v) })
      .then((res) => {
        // null = the write failed: keep the typed text so it can be retried. A queued
        // (offline) write is a success — it will land, and the field clears.
        if (!res) return
        setText('')
        composer.close()
      })
      .finally(() => setBusy(false))
  }

  function removeItem(item: T) {
    removal.remove([item.id], labels.removedUndo(item.title), () =>
      write(endpoint, { method: 'DELETE', body: { id: item.id }, affectedKeys: [queryKey] }),
    )
  }

  function rename(item: T, title: string) {
    const v = title.trim()
    if (!v || v === item.title) return
    // Optimistic rename, then persist (the pool is live-polled, so reflect it now).
    write(endpoint, {
      method: 'PATCH',
      body: { id: item.id, title: v },
      affectedKeys: [queryKey],
      optimistic: (c) =>
        c.setQueryData<Record<string, T[]>>(queryKey, (d) =>
          d ? { ...d, [collectionKey]: (d[collectionKey] ?? []).map((x) => (x.id === item.id ? { ...x, title: v } : x)) } : d,
        ),
    }).catch(writeFailed)
  }

  const planOn = (item: T, date: number, slot: MealSlot) => {
    close()
    onPlan(item, date, slot)
  }

  const visible = removal.visible(items)
  // Not gated on the guest: a device-local presentation pref renders for everyone
  // (ModeToggle's own rule) — the rows' RowActions hide themselves.
  const modeToggle = (
    <ModeToggle
      advanced={advanced}
      onToggle={() => setMealPoolAdvanced(!advanced)}
      toSimple={t.mode.toSimple}
      toAdvanced={t.mode.toAdvanced}
      tint={CATS.meal.deep}
    />
  )
  const combo = (
    // Type a free-text candidate OR pick an existing entity (a recipe / a recent
    // meal) from the same box — the dropdown filters as you type.
    <EntityCombobox
      value={text}
      onChange={setText}
      options={options}
      onSelect={(o) => add(o.label, o)}
      onSubmit={(v) => add(v, null)}
      submitIcon="plus-bold"
      placeholder={options.length > 0 ? t.combo.typeOrPick : labels.addPlaceholder}
      ariaLabel={labels.addAria}
      noMatchLabel={noMatchLabel}
      frequentsKey="meal"
      busy={busy}
      className="kitchen__ideas-combo"
      // The ＋ that opened it lands the caret too — an expand that costs a second
      // tap is worse than the always-open box it replaced (useSectionAdd’s note).
      autoFocus={composer.autoFocus}
    />
  )
  // In the drawer (no heading) the ⚙ rides the FIELD's row: on its own line it cost a
  // whole row above the one thing the page is for (UX walk, 2026-10-01). A read-only
  // guest has no field, so there it keeps the quiet right-aligned line below.
  const toolsBesideField = hideHeading && !ro
  return (
    <section className="kitchen__ideas">
      {/* The ⚙ rides the heading row; a heading-less pool (the drawer, whose chip
          already names the concept) still gets it, right-aligned on its own quiet
          line — it is the only door back to the ✏️/🗑, so it can't be host-optional. */}
      {!toolsBesideField && (
      <div className={'kitchen__head' + (hideHeading ? ' kitchen__head--end' : '')}>
        {!hideHeading && <HelpTitle help={help} k={helpKey}>{labels.heading}</HelpTitle>}
        <span className="kitchen__head-actions">
          {/* The composer waits behind its ＋, the garde-manger's three lists' shape
              (PantryTab). « Restants » and « Idées de repas » each led with a
              permanently-open combobox sitting ABOVE its own empty state — heading,
              empty field, « Pas de restants. Tant mieux ! » — LEAN's first smell, on
              the one part of the kitchen tab no screenshot had ever reached (it lives
              below the fold; the sweep only learned to scroll on 2026-09-13).
              NOT in the drawer: `hideHeading` is the IdeasDrawer, a surface you
              deliberately opened to write in, where the field IS the page and folding
              it would be the opposite mistake. Lean to scan, generous once inside. */}
          {!hideHeading && <SectionAdd open={composer.open} onToggle={composer.toggle} label={labels.addAria} />}
          {modeToggle}
        </span>
      </div>
      )}
      {help?.bubbleFor(helpKey)}

      {toolsBesideField ? (
        <Cluster className="kitchen__ideas-composer">
          {combo}
          {modeToggle}
        </Cluster>
      ) : (
        !ro && composer.open && combo
      )}

      {wait ?? (visible.length === 0 ? (
        <EmptyState guide={guide}>{labels.empty}</EmptyState>
      ) : (
        <ul className="kitchen__ideas-list">
          {visible.map((item) => {
            const lead = renderLead(item)
            const to = lead ? leadTo?.(item) : undefined
            const openLabel = leadToLabel ?? item.title
            return (
            <li key={item.id} className="kitchen__idea">
              <div className="kitchen__idea-row">
                {edit.editId === item.id && !ro ? (
                  <EditField
                    value={edit.text}
                    onChange={edit.setText}
                    onSubmit={(v) => {
                      edit.cancel()
                      rename(item, v)
                    }}
                    onCancel={edit.cancel}
                    clearable={false}
                    ariaLabel={t.common.edit}
                    autoFocus
                  />
                ) : (
                  <>
                    {to && (
                      <Link to={to} className="kitchen__idea-open" aria-label={openLabel} title={openLabel}>
                        {lead}
                      </Link>
                    )}
                    {ro ? (
                      <Chip className="kitchen__idea-name" disabled>
                        {!to && lead}
                        {item.title}
                      </Chip>
                    ) : (
                      <Chip
                        className={'kitchen__idea-name' + (isOpen(item.id) ? ' is-open' : '')}
                        onClick={() => toggle(item.id)}
                        expanded={isOpen(item.id)}
                      >
                        {!to && lead}
                        {item.title}
                        <span className="kitchen__idea-caret" aria-hidden="true">
                          <Icon name="caret-down-bold" size={12} />
                        </span>
                      </Chip>
                    )}
                    {advanced && (
                      <RowActions
                        editLabel={t.common.edit}
                        deleteLabel={labels.removeLabel}
                        onEdit={() => edit.open(item.id, item.title)}
                        onDelete={() => removeItem(item)}
                      />
                    )}
                  </>
                )}
              </div>
              {!ro && isOpen(item.id) && (
                <MealPlanPicker
                  slot={planSlot}
                  onSlot={setPlanSlot}
                  week={week}
                  onPickDay={(date) => planOn(item, date, planSlot)}
                  onPickUnplaced={
                    onPark
                      ? () => {
                          close()
                          onPark(item, planSlot)
                        }
                      : undefined
                  }
                />
              )}
            </li>
            )
          })}
        </ul>
      ))}
    </section>
  )
}

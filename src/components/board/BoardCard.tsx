import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../../i18n'
import { Icon, type IconName } from '../Icon'
import { type HelpMode } from '../../lib/helpMode'
import { fitRows, WG_MINI_MAX_ITEMS } from '../../lib/widgetGrid'
import { useCardLens } from './CardLens'

// One row of a compact list face. A bare string names a thing (a leading dot anchors
// it); the object form leads the row with a short fixed token — a time (« 9 h ») or a
// day (« sam ») — so a chronological card SAYS when, not just what, in the same 142px.
// The lead replaces the dot (the token already anchors the row) and is never a count.
// `dim` marks a row whose moment has PASSED (a struck meal/event) — the same reading the
// grown card gives it, struck and faded at the foot of its list. The mini used to drop
// those rows outright, so on an evening whose every item had gone by « Auj. » rendered an
// empty body. Live rows always come first, so a dim row only ever takes the room nothing
// else claimed.
export type CompactRow = string | { lead?: string | undefined; label: string; dim?: boolean }

// A small secondary action pinned to a mini tile's bottom-right corner — its own tap
// target, a `<Link>` rendered OUTSIDE the tile's button (never nested-interactive). One
// or two per tile (« Aujourd'hui » carries a pencil → « Planifier » and a key → « Avant
// de partir »); « Demain » just the pencil. The GROWN card mirrors the same one-or-two
// icon-only buttons in its header via `SecLabel`'s `action` slot (Board.tsx), so the
// shortcut stays one tap away whichever size the card is at.
export type CornerAction = { to: string; icon: IconName; label: string }

// The ONE board-card header — a category glyph disc + bold label + rule + an optional
// quiet count (never a score), with optional contextual help. This is the `.sec-label`
// anatomy that every board glance card shares; extracted so the four cards that hand
// -rolled it (Section/AutoCard/CarnetsCard/SeasonUpkeepCard) can't drift apart.
//
// `icon` draws a Phosphor glyph; `iconNode` lets a card pass an emoji/arbitrary node
// (the season card's 🍂) into the same tinted disc. The disc + rule pick up the
// card's `--sec-tint` (set on the wrapper), so a tint flows through automatically.
//
// When `help` is armed (lib/helpMode), the TITLE becomes a tappable button → an
// in-place HelpBubble (rendered right below the header). Outside help mode it's a plain
// title — identical DOM, no dead tab stops. The bubble is part of this fragment so the
// whole "explainable header" contract lives in one place.
//
// Compact lens, Phase 3 — the way BACK: `SecLabel` reads `useCardLens()` itself (rather
// than needing a prop threaded through every one of its ~15 callers) so that the moment
// a card is `expanded`, its header grows a quiet reduce affordance for free: tapping
// anywhere on the header — or the small ⌃ chip — shrinks the card back to its compact
// form (`CardMini`). Inert everywhere else (`lens` is null outside a slot, or the card
// was never expanded), so this changes nothing for the other ~10 callers that don't sit
// inside a halved `CardSlot`.
export function SecLabel({
  label,
  count,
  icon,
  iconNode,
  action,
  help,
  helpKey,
  nested = false,
}: {
  label: string
  count?: number | undefined
  icon?: IconName | undefined
  iconNode?: ReactNode
  /** One or two quiet controls pinned to the header's trailing edge — a card's own ＋
   *  (the notes card's quick composer), or the pencil/key pair « Aujourd'hui » mirrors
   *  from its mini's corner actions (see `CornerAction`). Sits BEFORE the reduce chip so
   *  growing/shrinking a card never moves it.
   *
   *  This is where a card's DOORS live — all of them. « Aujourd'hui » carries three
   *  (plan · cook · before-you-leave), which is the ceiling: past that the header stops
   *  reading as a glance label and starts reading as a toolbar, and the reduce chip can
   *  make it four. Adding a fourth means finding one to merge, not widening the row. */
  action?: ReactNode
  help?: HelpMode | undefined
  helpKey?: string | undefined
  /** A section INSIDE a card: the card's own header owns the reduce, not this one. */
  nested?: boolean
}) {
  const t = useT()
  const lens = useCardLens()
  const helpable = !!help && !!helpKey && help.active
  // The lens only when THIS header owns the reduce, so both reduce doors below read it narrowed.
  const reducer = !nested && lens?.expanded ? lens : null
  const reducible = reducer != null
  const Heading = nested ? 'h3' : 'h2'
  return (
    <>
      <div
        className={'sec-label' + (reducible ? ' sec-label--reducible' : '')}
        onClick={reducer ? reducer.collapse : undefined}
      >
        {(icon || iconNode) && (
          <span className="sec-label__ico" aria-hidden="true">
            {icon ? <Icon name={icon} size={16} /> : iconNode}
          </span>
        )}
        {/* A REAL heading (review #33): a card title was a <b> in a <div>, so the board's
            heading list held the H1 and nothing else. h2 for a card, h3 for a section
            nested in one; `.sec-label__h` resets it so nothing looks different. */}
        <Heading className="sec-label__h">
          {helpable ? (
            <button
              type="button"
              className="help-title"
              data-help={helpKey}
              onClick={(e) => {
                e.stopPropagation()
                if (help && helpKey) help.pick(helpKey, () => {})()
              }}
              title={t.help.learnMore}
            >
              <b>{label}</b>
            </button>
          ) : (
            <b>{label}</b>
          )}
        </Heading>
        <span className="ln" />
        {count ? <span className="ct">{count}</span> : null}
        {/* Stop the click here: an expanded card's whole header collapses it, and the
            action's own job is not "shrink me". */}
        {action ? (
          <span className="sec-label__act" onClick={(e) => e.stopPropagation()}>
            {action}
          </span>
        ) : null}
        {reducer && (
          <button
            type="button"
            className="sec-label__reduce"
            onClick={(e) => {
              e.stopPropagation()
              reducer.collapse()
            }}
            aria-expanded="true"
            aria-label={t.board.collapseCard(label)}
            title={t.board.collapseCard(label)}
          >
            <Icon name="caret-up-bold" size={14} />
          </button>
        )}
      </div>
      {help && helpKey ? help.bubbleFor(helpKey) : null}
    </>
  )
}

// The COMPACT LENS's generic body: what `Section` / `BoardCard` render instead of the
// full header + children when the card's MEASURED width falls under the compact
// threshold (`lib/widgetGrid.isCompact`, read via `useCardLens`). The whole tile IS the
// tap target: a real `<button>` (never nested inside the card's own `<Link>`, which is
// why `BoardCard` swaps its Link/div for this button outright rather than wrapping it)
// that calls `lens.expand()` to grow the card back to the zone's full width in place.
//
// A mini has THREE faces, in order of how much it manages to say. Every tile is exactly
// `--wg-mini-h` tall whichever it picks (`WG_MINI_ROWS`), so a shelf of minis is a shelf.
// The LIST and the GLANCE share ONE header — a tinted disc pinned top-left beside the
// title, with an optional trailing extra (the weather chip). Only the BODY differs:
//
//  1. `body` — a FULL override, for a card whose compact form isn't text at all (the
//     photo frame's picture, the weather hero's wonder backdrop). Wins outright.
//  2. THE LIST — `items`, whenever there's at least one. Each row wraps onto up to two
//     lines instead of being clamped to one and ellipsized mid-word (a title used to come
//     out "Rendez-vous chez l…"). Past `WG_MINI_MAX_ITEMS` FULL rows, the rest fold into
//     one quiet trailing "+N de plus" row rather than a title getting cut — this is the
//     point of the lens: « À finir » should say *what* is left to finish, not just that
//     two are, and admitting seven more exist beats pretending they don't.
//  3. The GLANCE — the shared header (so an empty card's icon still sits top-left, never a
//     lonely centred badge) over at most one quiet line (`hint`: a count like '3' or a name
//     like 'Spaghetti' — never a score, never per-person). What a card falls back to when
//     it has no `items` to list at all, and when it has no hint either it still says
//     « Rien » rather than nothing — see THE FLOOR below.
//
// A card that can list passes BOTH `items` and a counting `hint`; the hint only shows when
// `items` is empty (naming what's there always beats a bare count).
export function CardMini({
  className,
  style,
  label,
  compactLabel,
  icon,
  iconNode,
  hint,
  head,
  items,
  body,
  to,
  corner,
  onExpand,
}: {
  className?: string | undefined
  style?: CSSProperties | undefined
  label: string
  /** A shorter title JUST for the mini — the full `label` ellipsizes in a 142px header
   *  once a weather chip shares it (« Aujourd'hui » → « Auj. »). Falls back to `label`. */
  compactLabel?: string | undefined
  icon?: IconName | undefined
  iconNode?: ReactNode
  hint?: ReactNode
  /** A small extra pinned to the trailing edge of the header — a weather chip on
   *  « Aujourd'hui » / « Demain ». Shows on both faces (it rides the shared header). */
  head?: ReactNode
  /** One row per thing the card holds, up to `WG_MINI_MAX_ITEMS` full ones — past that
   *  the rest fold into a trailing "+N de plus" row instead of listing further (see
   *  above). A row may lead with a short time/day token (see `CompactRow`). */
  items?: readonly CompactRow[] | undefined
  body?: ReactNode
  /** When set, tapping the mini NAVIGATES here instead of growing the card in place — for
   *  a card whose compact form has nothing worth expanding into (an empty « L'auto » →
   *  « /voiture », an empty placeholder → the page that adds one). Skips tap-to-grow. */
  to?: string | undefined
  /** One or two small actions pinned to the tile's bottom-right corner — each its OWN tap
   *  target (« Aujourd'hui » → a pencil to « Planifier » + a key to « Avant de partir »).
   *  Rendered as sibling `<Link>`s outside the tile's button, so they're real controls, not
   *  nested-interactive HTML; tapping one navigates, tapping the rest of the tile grows. */
  corner?: CornerAction | readonly CornerAction[] | undefined
  onExpand: () => void
}) {
  const t = useT()
  // Index keys: this is a static, never-reordered projection of the card's rows, rebuilt
  // whole on every data change. A stable id would buy nothing and cost every call site.
  const rows = items && items.length > 0 ? items.slice(0, WG_MINI_MAX_ITEMS) : null
  // HOW MANY OF THOSE ROWS ACTUALLY FIT — measured, not assumed.
  //
  // The count used to be the constant above, which had to be the number that survives
  // the WORST case (every row wrapping onto two lines). Most rows are one line, so a
  // card of short things ("Lait", "Pain", "Œufs"…) showed two and « +3 de plus » where
  // five had fitted before: information lost to arithmetic that assumed the worst about
  // text it could simply look at.
  //
  // The tile is a fixed height that clips (widget-grid.css), so this is a real
  // measurement, and a safe one: nothing here can change the tile's height or the row
  // span its slot already claimed. The arithmetic lives in `fitRows` (lib/widgetGrid).
  const listRef = useRef<HTMLUListElement>(null)
  const [fit, setFit] = useState<number | null>(null)
  // Keyed on the rows' CONTENT, never their identity: callers rebuild the array inline
  // on every render, so an identity dep would re-measure forever.
  const sig = rows ? rows.map((r) => (typeof r === 'string' ? r : `${r.lead ?? ''}~${r.label}`)).join('|') : ''
  useLayoutEffect(() => {
    const ul = listRef.current
    if (!ul) return
    const measure = () => {
      const lis = Array.from(ul.querySelectorAll<HTMLLIElement>('[data-mini-row]'))
      if (lis.length === 0) return
      const more = ul.querySelector<HTMLLIElement>('[data-mini-more]')
      // Un-hide everything to measure the FULL list, then put it back — all inside one
      // layout effect, so this happens before paint and React never sees the mutation.
      // Measuring the already-trimmed list would be measuring our own answer, and the
      // rows could then only ever shrink, never grow back.
      const was = lis.map((li) => ({ li, hidden: li.hidden }))
      const wasMore = more?.hidden ?? true
      lis.forEach((li) => (li.hidden = false))
      if (more) more.hidden = false
      const top = ul.getBoundingClientRect().top
      const bottoms = lis.map((li) => li.getBoundingClientRect().bottom - top)
      const gap = parseFloat(getComputedStyle(ul).rowGap) || 0
      const moreH = more ? more.getBoundingClientRect().height + gap : 0
      // The room the list has is the TILE's, not the list's own box — the list is a flex
      // child that happily grows past the tile and gets clipped.
      const tile = ul.closest('.cardmini') as HTMLElement | null
      const avail = tile
        ? tile.getBoundingClientRect().bottom - parseFloat(getComputedStyle(tile).paddingBottom || '0') - top
        : ul.getBoundingClientRect().height
      was.forEach(({ li, hidden }) => (li.hidden = hidden))
      if (more) more.hidden = wasMore
      // `capped`: the slice above may already have dropped rows, so a remainder exists
      // however well these fit — and the summary row has to be paid for either way.
      const k = fitRows(bottoms, moreH, avail, (items?.length ?? 0) > lis.length)
      setFit((prev) => (prev === k ? prev : k))
    }
    measure()
    // The tile's width changes with the column count (a rotation, a resize, a card
    // resized in edit mode) and rewrapping changes what fits.
    const ro = new ResizeObserver(measure)
    ro.observe(ul)
    return () => ro.disconnect()
  }, [sig, items?.length])

  // Before the first measurement, render every row: the effect runs before paint, so
  // this state is never seen — and if it somehow were, showing too much and clipping
  // beats showing too little.
  const shown = fit == null ? (rows?.length ?? 0) : fit
  // What's left past the rows shown — named by a trailing "+N de plus" row instead of a
  // further title getting shown at all (never a silent drop).
  const moreCount = items ? Math.max(0, items.length - shown) : 0
  const glyph = icon ? <Icon name={icon} size={15} /> : iconNode
  // BOTH faces share one header — the tinted disc pinned TOP-LEFT beside the title, with an
  // optional trailing extra (the weather chip). The glance face used to centre a big icon
  // over the title, which wasted the tile's height and made an empty card read as a lonely
  // badge; anchoring every mini's icon top-left keeps a shelf of tiles visually aligned and
  // frees the body below to actually say something (a hint, a temp, a count).
  const header = (
    <span className="cardmini__head">
      {glyph && (
        <span className="cardmini__ico" aria-hidden="true">
          {glyph}
        </span>
      )}
      <b className="cardmini__title">{compactLabel ?? label}</b>
      {/* `''` = RESERVE the chip's slot without showing one: the weather query can
          resolve minutes after first paint, and a chip that pops in later used to
          reflow the title. The ghost holds the width; real content replaces it. */}
      {head === '' ? (
        <span className="cardmini__headx cardmini__headx--ghost" aria-hidden="true">
          0°
        </span>
      ) : (
        head != null && <span className="cardmini__headx">{head}</span>
      )}
    </span>
  )
  const inner = body ?? (
    <>
      {header}
      {rows ? (
        <ul className="cardmini__rows" ref={listRef}>
          {rows.map((row, i) => {
            const lead = typeof row === 'string' ? undefined : row.lead
            const text = typeof row === 'string' ? row : row.label
            const dim = typeof row === 'string' ? false : !!row.dim
            return (
              // Every row stays MOUNTED — the ones past the fit are `hidden`, not
              // dropped, so the effect above can un-hide them and re-measure.
              <li
                key={i}
                className={'cardmini__row' + (dim ? ' cardmini__row--dim' : '')}
                data-mini-row=""
                hidden={i >= shown}
              >
                {lead ? (
                  <span className="cardmini__lead mono">{lead}</span>
                ) : (
                  <span className="cardmini__dot" aria-hidden="true" />
                )}
                <span className="cardmini__rowlabel">{text}</span>
              </li>
            )
          })}
          {rows.length > 0 && (
            <li className="cardmini__row cardmini__row--more" data-mini-more="" hidden={moreCount <= 0}>
              <span className="cardmini__dot" aria-hidden="true" />
              <span className="cardmini__rowlabel">{t.board.moreN(moreCount)}</span>
            </li>
          )}
        </ul>
      ) : hint != null && hint !== '' ? (
        <span className="cardmini__hint">{hint}</span>
      ) : (
        // THE FLOOR: a mini never draws its header over a void. A card reaching its
        // compact face with nothing to list AND no hint used to render a tile that was
        // pure chrome — « Auj. » and « Demain » both did, and neither call site knew it
        // (each thought its `undefined` hint meant "the rows will cover it"). Falling
        // back to the same « Rien » the empty-slot placeholder uses (CardSlot) makes the
        // blank tile unreachable from any call site rather than one bug at a time; a card
        // with something better to say still says it, by passing a hint.
        <span className="cardmini__hint cardmini__hint--none">{t.board.cardEmptyMini}</span>
      )}
    </>
  )
  const cls = 'cardmini' + (rows ? ' cardmini--list' : ' cardmini--glance') + (className ? ` ${className}` : '')
  // A card with nothing worth growing into taps straight through to a useful place (its
  // config / add page) rather than expanding to an empty shell — a `<Link>`, not a
  // grow-`<button>`. Everything else keeps tap-to-grow.
  const tile = to ? (
    <Link to={to} className={cls} style={style} aria-label={label}>
      {inner}
    </Link>
  ) : (
    <button
      type="button"
      className={cls}
      style={style}
      aria-expanded={false}
      aria-label={t.board.expandCard(label)}
      onClick={onExpand}
    >
      {inner}
    </button>
  )
  const corners = corner ? (Array.isArray(corner) ? corner : [corner as CornerAction]) : []
  if (corners.length === 0) return tile
  // The corner actions are SIBLINGS of the tile (not children) so they aren't interactive
  // elements nested inside the tile's button/link. The host span carries the fixed mini
  // height and positions the cluster over the tile's bottom-right; `--corner-n` lets the
  // list face reserve room on its last row so text ellipsizes clear of the discs.
  return (
    <span className="cardmini-host" style={{ ['--corner-n']: corners.length } as CSSProperties}>
      {tile}
      <span className="cardmini__corners">
        {corners.map((c) => (
          <Link key={c.to} className="cardmini__corner" to={c.to} aria-label={c.label} title={c.label}>
            <Icon name={c.icon} size={15} />
          </Link>
        ))}
      </span>
    </span>
  )
}

// A board glance card SHELL — the standalone (non-bento-grid) cards that sit in the
// board's status band or full-width strips (« L'auto », « Les carnets », « Cette
// saison »). It wraps the shared `SecLabel` header + arbitrary content in a card
// container, optionally a navigating `<Link>` (pass `to`) instead of a plain `<div>`.
// The wrapper `className` (`auto-card`/`carnets-card`/…) + `style` (a `--sec-tint`/
// `--car-tint`) stay the caller's, since each band card keeps its own deliberate
// layout CSS — only the header anatomy is shared. Empty-hiding stays at the call site
// (each card's "nothing to show" rule differs and reads clearer inline).
//
// Bento grid sections use `Section` (Act.tsx) instead — same header, different shell.
export function BoardCard({
  to,
  className,
  style,
  ariaLabel,
  label,
  count,
  icon,
  iconNode,
  action,
  help,
  helpKey,
  // The compact lens (see `CardMini` above): the rows to NAME when they fit, a quiet
  // one-line hint when they don't, or a full override of the compact body. All ignored
  // when the card isn't rendered compact (outside a slot, or wide enough not to need
  // it) — the ordinary header + children render untouched.
  compactItems,
  compactHint,
  compactHead,
  compactLabel,
  compactTo,
  compactCorner,
  compact,
  children,
}: {
  to?: string
  className: string
  style?: CSSProperties
  ariaLabel?: string
  label: string
  count?: number | undefined
  icon?: IconName
  iconNode?: ReactNode
  /** A quiet trailing control in the header (see `SecLabel.action`). */
  action?: ReactNode
  help?: HelpMode | undefined
  helpKey?: string
  compactItems?: readonly CompactRow[]
  compactHint?: ReactNode
  compactHead?: ReactNode
  /** A shorter title for the mini face only (see `CardMini.compactLabel`). */
  compactLabel?: string | undefined
  /** When set, the mini navigates here instead of growing (see `CardMini.to`). */
  compactTo?: string | undefined
  /** One or two small corner actions on the mini (see `CardMini.corner`). */
  compactCorner?: CornerAction | readonly CornerAction[] | undefined
  compact?: ReactNode
  children: ReactNode
}) {
  const lens = useCardLens()
  const isMini = !!lens && lens.compact && !lens.expanded
  // Compact swaps the Link/div for a plain `<button>` outright — nesting a button
  // inside `to`'s `<Link>` would be invalid HTML (and untappable in most browsers).
  // Tapping the mini tile GROWS the card in place; the ordinary `to` navigation comes
  // back once it's expanded to its full form.
  if (isMini) {
    return (
      <CardMini
        className={className}
        style={style}
        label={label}
        compactLabel={compactLabel}
        icon={icon}
        iconNode={iconNode}
        hint={compactHint}
        head={compactHead}
        items={compactItems}
        body={compact}
        to={compactTo}
        corner={compactCorner}
        onExpand={lens.expand}
      />
    )
  }
  const inner = (
    <>
      <SecLabel label={label} count={count} icon={icon} iconNode={iconNode} action={action} help={help} helpKey={helpKey} />
      {children}
    </>
  )
  // `is-expanded` only ever applies on the render right after a compact→full growth
  // (never on an ordinary wide card, since `lens` is null or `lens.expanded` is false
  // there) — see the one-shot grow animation scoped to it in widget-grid.css.
  const grownClass = className + (lens?.expanded ? ' is-expanded' : '')
  if (to) {
    return (
      <Link to={to} className={grownClass} style={style} aria-label={ariaLabel}>
        {inner}
      </Link>
    )
  }
  return (
    <div className={grownClass} style={style} aria-label={ariaLabel}>
      {inner}
    </div>
  )
}

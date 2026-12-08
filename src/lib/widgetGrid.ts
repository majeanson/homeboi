// The board widget-space geometry — pure arithmetic, no React, no DOM, so it can be
// exhaustively tested. `components/board/WidgetGrid.tsx` is the thin React shell that
// feeds these a measured width/height.
//
// THESE CONSTANTS ARE LOAD-BEARING: they must match `--wg-row` / `--wg-gap` in
// styles/board/widget-grid.css. Change one, change both, or every card's height is
// quietly wrong (the card would claim too few rows and clip, or too many and leave a gap).

/** The fine row ruler a card's height is quantised to. */
export const WG_ROW = 8
/** The gutter between cards, on both axes. */
export const WG_GAP = 16
/** The narrowest a single column may get before we drop one. Matches the old `columns: 300px`. */
export const WG_COL_MIN = 300

/**
 * The smallest row span whose usable height covers `height`.
 *
 * A grid item spanning N rows also covers the N-1 row-gaps *between* those rows, so its
 * usable height is `N*ROW + (N-1)*GAP`, not `N*ROW`. Requiring that to be ≥ h and solving
 * for N gives `N = ceil((h + GAP) / (ROW + GAP))`. Forgetting the gap term is the classic
 * masonry bug: cards clip their last line at large spans.
 *
 * The gap left over *after* the item is what draws the gutter — which is why a card inside
 * a slot must carry no bottom margin of its own.
 */
export function rowSpan(height: number): number {
  if (!Number.isFinite(height) || height <= 0) return 1
  return Math.max(1, Math.ceil((height + WG_GAP) / (WG_ROW + WG_GAP)))
}

/**
 * The narrowest a HALF card may get. Two of these + a gap must fit the grid on a 360px
 * phone — which is NOT 360px wide: the wall's padding and the scrollbar leave ~301px, so
 * a half is ~143px. Measured, not assumed; 150 here silently cost 360px phones their
 * second column.
 */
export const WG_PHONE_COL_MIN = 132

/** The width one column actually gets, once the gaps between them are paid for. */
export const colWidth = (width: number, cols: number): number =>
  cols <= 0 ? 0 : (width - (cols - 1) * WG_GAP) / cols

/**
 * Are this grid's columns narrower than a comfortable card?
 *
 * A phone's two columns are ~172px — fine for a card that opted into being a half, far
 * too tight for « Aujourd'hui »'s rows. So a card nobody has sized renders FULL width
 * here (see `CardSlot`); the columns exist only so a card *can* be halved.
 *
 * Derived from the MEASURED width, never from `surface === 'mobile'` — a wall tablet
 * signed in as the operator reports `mobile`, and would otherwise be treated as a phone.
 */
export const isNarrow = (width: number, cols: number): boolean =>
  Number.isFinite(width) && width > 0 && cols >= 2 && colWidth(width, cols) < WG_COL_MIN

/**
 * How many columns fit `width`, capped at `maxCols` and never below 1.
 *
 * Two rules, and the answer is the LARGER of them, which keeps the count monotonic in
 * width (a threshold-based rule put a cliff at the boundary: 599px got two columns and
 * 600px got one):
 *
 *  1. As many comfortable columns of `colMin` as fit. N of them need
 *     `N*colMin + (N-1)*GAP` — hence the `+ GAP` on both sides.
 *  2. **Always two, if two halves of `WG_PHONE_COL_MIN` physically fit.** Otherwise a
 *     phone has `cols === 1`, every size clamps to 1, and the size chip can do nothing:
 *     a card could only ever be full width. Two columns is what makes "small" mean
 *     *half*, exactly as a phone home screen fits two small widgets side by side.
 *
 * Counted in JS rather than left to `repeat(auto-fill, minmax(...))` because a card's size
 * has to be clamped against the count: a size-3 widget on a narrow grid must render
 * span-1 rather than overflow the viewport.
 */
export function colsFor(width: number, maxCols: number, colMin: number = WG_COL_MIN): number {
  if (!Number.isFinite(width) || width <= 0) return 1
  const cap = Math.max(1, maxCols)
  const min = Number.isFinite(colMin) && colMin > 0 ? colMin : WG_COL_MIN
  const comfortable = Math.floor((width + WG_GAP) / (min + WG_GAP))
  const halves = width >= 2 * WG_PHONE_COL_MIN + WG_GAP ? 2 : 1
  return Math.max(1, Math.min(Math.max(comfortable, halves), cap))
}

/**
 * Below this RENDERED width (px) a card reads as compact: icon + title + at most one
 * quiet line, per the compact-lens design (see `CardLens` / `CardSlot`). Chosen so a
 * genuine half card is compact — a phone's ~301px grid gives a span-1 card ~142px,
 * well under — while a span-2 card on that same phone (~301px, i.e. the WHOLE grid)
 * reads as its normal full form.
 */
export const WG_COMPACT_MAX = 220

/**
 * Is a card spanning `span` columns, in a grid whose columns are `colW` wide, compact?
 *
 * Rendered width = `span*colW + (span-1)*GAP` — the card's own columns plus the gaps
 * BETWEEN them (not around them; the grid's outer gutter isn't the card's). Keys on
 * this MEASURED width, never on `surface === 'mobile'` — a wall tablet signed in as
 * the operator reports `mobile` and must not compact its cards, while a phone with a
 * card explicitly sized to 3-of-4 columns must not either, if that happens to render
 * wide.
 */
export function isCompact(colW: number, span: number): boolean {
  if (!Number.isFinite(colW) || colW <= 0 || !Number.isFinite(span) || span <= 0) return false
  const width = span * colW + (span - 1) * WG_GAP
  return width < WG_COMPACT_MAX
}

/**
 * Every compact tile claims exactly this many rows — a CONSTANT, never measured.
 *
 * A mini used to be measured like any other card, and it staggered the board: two tiles
 * whose natural heights differ by a single pixel can land on different spans (the ruler
 * is coarse — see `WG_MINI_H`), and from there the two columns never realign. So the
 * compact lens fixes the span instead: a shelf of minis is a shelf, and the tile is sized
 * to fill it (`--wg-mini-h`, widget-grid.css).
 */
export const WG_MINI_ROWS = 7

/**
 * The pixel height that span is worth — what `--wg-mini-h` must equal.
 *
 * Note what the arithmetic says about the ruler: a row is `WG_ROW` (8px) but every row
 * carries a `WG_GAP` (16px) gap after it, so spans step in 24px, not 8. A mini height
 * chosen off that lattice would leave dead space inside the slot; 7 rows lands exactly.
 * (`rowSpan(WG_MINI_H) === WG_MINI_ROWS` is asserted in the tests.)
 */
export const WG_MINI_H = WG_MINI_ROWS * WG_ROW + (WG_MINI_ROWS - 1) * WG_GAP

/**
 * The CEILING on how many item rows a compact tile will name — a calm limit, not a fit
 * one. How many it actually shows is MEASURED (see `fitRows`).
 *
 * This was 2 for a while and that was the bug: a row may wrap onto two lines, so 2 was
 * the number that survives the WORST case (every row wrapping) — and the worst case is
 * rare. Cards whose rows are short ("Lait", "Pain", "Œufs") used to show five and
 * suddenly showed two and "+3 de plus", which is information lost to arithmetic that
 * assumed the worst about text it could simply look at.
 *
 * 5 is both the calm ceiling and, as it happens, the physical one: five one-line rows
 * plus their gaps are 97px of the ~108px a shelf leaves under the header. A mini's job
 * is to ANSWER at a glance, not to become a list view.
 */
export const WG_MINI_MAX_ITEMS = 5

/**
 * How many of a mini's rows to actually show, given where each one ENDS.
 *
 * The tile is a fixed height (`WG_MINI_H`) that clips, so "how many fit" is a
 * measurement, not a guess — this is the arithmetic half of it, kept pure so the
 * awkward cases can be tested without a browser.
 *
 * `bottoms[i]` is row i's bottom edge in px from the list's content top (so it already
 * carries whether that row wrapped). `moreH` is what a trailing "+N de plus" row would
 * add, its gap included. `avail` is the height the list actually has.
 *
 * `capped` says the caller ALREADY dropped rows to obey `WG_MINI_MAX_ITEMS`, so a
 * remainder exists no matter what fits. Getting that wrong is not cosmetic: with eight
 * items and a ceiling of five, all five fitted, the "everything fits" branch reserved
 * nothing — and the "+3 de plus" row the caller rendered anyway hung 5px below the
 * tile's clip. The list can only see the rows it was handed.
 *
 * Three rules that are easy to get wrong:
 *  • the "+N" row only costs anything when there IS a remainder — if everything fits
 *    and nothing was capped, there is no summary row and no space reserved for one;
 *  • when something WAS capped, always reserve it, however well the rest fit;
 *  • never return every row while claiming a remainder ("+0 de plus"), and never return
 *    zero — a mini that names nothing and only counts is exactly the all-or-nothing
 *    fallback this replaced. One named row beats a bare count even when it has to clip.
 */
export function fitRows(bottoms: number[], moreH: number, avail: number, capped = false): number {
  const all = bottoms.length
  if (all === 0) return 0
  if (!capped) {
    let free = 0
    while (free < all && (bottoms[free] ?? Infinity) <= avail) free++
    if (free === all) return all // everything fits; no summary row is needed at all
  }
  let withMore = 0
  while (withMore < all && (bottoms[withMore] ?? Infinity) + moreH <= avail) withMore++
  // Capped: every row may be shown and still be followed by "+N". Uncapped: showing all
  // of them would leave "+0 de plus", so one has to stay behind to be counted.
  return capped ? Math.max(1, withMore) : Math.min(Math.max(1, withMore), all - 1)
}

/**
 * Which grid row (1-based) a slot sitting `offsetTop` px below the grid's content top
 * starts on.
 *
 * The inverse of the ruler `rowSpan` quantises to: row N starts at
 * `(N-1) * (WG_ROW + WG_GAP)`, because every row carries its gap AFTER it. Rounding (not
 * flooring) is deliberate — a sub-pixel measurement must not read as the row above.
 *
 * WHY IT EXISTS: expanding a compact tile grows it to the zone's full column count, and a
 * full-width item can no longer share a row with anything — so `grid-auto-flow: dense`
 * re-places it at the first row where ALL columns are free, which is *below every card
 * already placed*. A tile tapped open beside a tall card jumped hundreds of pixels down,
 * off screen: you never saw the thing you opened. Pinning the expanded slot to the row it
 * was ALREADY on (`grid-row-start`) keeps it exactly where the eye left it and pushes the
 * other cards around and beneath it instead — explicitly-placed items are laid out before
 * auto-placed ones, so the flow works around the pin rather than over it.
 */
export function rowIndexAt(offsetTop: number): number {
  if (!Number.isFinite(offsetTop) || offsetTop <= 0) return 1
  return Math.max(1, Math.round(offsetTop / (WG_ROW + WG_GAP)) + 1)
}

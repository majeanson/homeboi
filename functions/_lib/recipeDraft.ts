import type { Env } from './env'
import { type AiAttempt, SELECTION_MODEL, type LineSelection, type Lang, selectRecipeLines, selectionLines } from './ai'
import { detectLang } from './langDetect'
import { ING_HEADING, MAX_NOTES_LEN, MAX_STEPS, NOISE_END, NO_TIMES, NOTE_HEADING, PAGE_FOOTER, type RecipeTimes, STEP_HEADING, STEP_MARKED, VERSION_LABEL, isMetaLine, parseRecipeText, parseYield, refineSteps, textToMinutes } from './recipeImport'
import { jsonFragmentsToText, repairRecipeRead, stripTranscriptPreamble } from './recipeRepair'
import { dropDanglingHeadings, makeSectionHeading } from '../../shared/recipeSections'

// THE ONE text → draft path (2026-09-24). It lived inline in api/recipe-import's paste
// branch, and api/recipe-vision had its own: the vision model was asked to read AND
// structure a photo in one generative pass, and on a paragraph card it put the method
// in the ingredients, the footer in the steps, invented prep/cook times from the
// durations in the method, and — cut off by max_tokens — left the prose fallback
// reading raw JSON lines, quotes and all. The same card pasted as TEXT came out
// perfect through this path. So the vision model only TRANSCRIBES now, and its
// transcript comes here like a paste does: deterministic headings parser first, the
// text model to organise free-form text, the shape heuristic when AI is off or
// empty-handed, and repairRecipeRead over whatever comes out.

export interface DraftOut {
  title: string | null
  ingredients: string[]
  steps: string[]
  servings: number | null
  servingsUnit: string | null
  times: RecipeTimes
  image: string | null
  source: string | null
  // Auto-detected reading language ('fr' | 'en' | null = couldn't tell → the form
  // leaves its language on "Auto"). Set here so every import path fills it.
  lang: 'fr' | 'en' | null
  // The recipe's own notes (« Notes », « Conseils », « Astuces » — the lines under that
  // heading, word for word). Never a model's: the site path harvests them from the page
  // text, the paste path from the paste. Capped at the save cap (2000).
  notes?: string | null
  // Several recipes on the page (C4): each one's title — the draft is candidate `pick`.
  candidates?: { i: number; title: string | null }[]
  // The site's own photo per step (C3), aligned to `steps`; the endpoint stores them
  // and answers `stepImages` (R2 keys) instead.
  stepImageUrls?: (string | null)[]
  // HOW this draft was structured, for the photo-read report (RecipeReadReview's
  // « Rapport » tab): 'headings' = the deterministic no-AI parser (real section
  // headings found), 'ai' = the text model CHOSE the lines (named in `model`; every word
  // is still the source's — it picks line numbers, never writes),
  // 'heuristic' = the shape-based best effort (no AI available or AI empty-handed),
  // 'jsonld' / 'microdata' = the page's own structured data (URL import, no AI).
  structuring?: 'headings' | 'ai' | 'heuristic' | 'jsonld' | 'microdata'
  model?: string | null
  // The source the model chose from, NUMBERED as the model saw it (structuring 'ai'
  // only, capped) — the verify panel shows it beside the lines, the way the photo read
  // shows the photo.
  transcript?: string
  // The structuring model was TRIED and did not answer (the day's budget, an error,
  // nothing usable) — so the draft is the shape read's, and the cook is told.
  attempts?: AiAttempt[]
  empty?: boolean
  // Why we came back empty-handed, so the UI can say something true instead of one
  // catch-all "rien trouvé":
  //   'blocked'    — the page refused us (bot manager); pasting the text still works.
  //   'no-recipe'  — we read the page fine, there was just no recipe on it.
  reason?: 'blocked' | 'no-recipe'
}

export const draft = (d: Partial<DraftOut>): DraftOut => {
  const base: DraftOut = {
    title: null,
    ingredients: [],
    steps: [],
    servings: null,
    servingsUnit: null,
    times: NO_TIMES,
    image: null,
    source: null,
    lang: null,
    ...d,
  }
  // repairRecipeRead (recipeRepair.ts): leaked JSON and field lines out, the footer
  // out, and a paragraph recipe gets its ingredients lifted word for word from the
  // method. An honest read passes through untouched. NOT on the site's own
  // structured data: the site delimited every step, and the footer rule deleted a real
  // last step there (« Conserver au réfrigérateur jusqu'au service », 2026-10-27).
  const siteData = d.structuring === 'jsonld' || d.structuring === 'microdata'
  // A model SELECTION's steps are source lines a model was told are steps: the footer
  // rule (a « Se conserve… » line out of the method) is for a generative read that put
  // the footer there — on a cookbook page that numbers « Se conserve de 1 à 2 jours » as
  // its step 7, the rule deleted step 7 (photo corpus, 2026-10-30).
  const merged: DraftOut = siteData ? base : repairRecipeRead(base, { footer: d.structuring !== 'ai' })
  // Detect the recipe's language from its own words (title + the lines), unless a
  // caller already supplied one. Runs on every path — incl. the no-AI JSON-LD /
  // paste ones — so the read-aloud voice matches the recipe wherever it came from.
  merged.lang = merged.lang ?? detectLang([merged.title, ...merged.ingredients, ...merged.steps].join('\n'))
  return merged
}

// The no-model draft is good enough to ship when it has a title, a real ingredient
// list, and a method of sentence-steps that all close — a transcript that lost its
// punctuation (a weak OCR, a handwritten card) fails this and gets the model.
export function heuristicIsGood(d: DraftOut): boolean {
  const steps = d.steps.filter((s) => !s.startsWith('## '))
  const ings = d.ingredients.filter((s) => !s.startsWith('## '))
  if (!d.title || ings.length < 2 || steps.length < 2 || steps.length > MAX_STEPS) return false
  const closed = steps.filter((s) => /[.!?]$/.test(s)).length
  return closed * 10 >= steps.length * 8
}

type Known = Pick<DraftOut, 'title' | 'servings' | 'servingsUnit' | 'times'> & { notes?: string | null }

// The text model CHOOSES the lines of `text` (one call, behind runModel's budget —
// _lib/ai selectRecipeLines); the draft is then built from the source by index, so no
// word in it was written by a model. Null when the model came back empty-handed.
// Servings, times and the title come from the TEXT's own read (`known`) first; the lines
// the model pointed at only fill what that read left empty.
export async function draftByModel(env: Env, text: string, lang: Lang, known: Known, hint?: string, report?: { attempts?: AiAttempt[] }): Promise<DraftOut | null> {
  const lines = selectionLines(text)
  const sel = await selectRecipeLines(env, lines, lang, hint, report)
  if (!sel) return null
  const d = draftFromSelection(lines, sel, known)
  if (!d) return null
  return draft({
    ...d,
    structuring: 'ai',
    model: SELECTION_MODEL,
    // The source the verify panel shows beside the lines — numbered, as the model saw it.
    transcript: lines.map((l, i) => `${i}: ${l}`).join('\n').slice(0, 16_000),
  })
}

// A selection → the draft's fields, every line VERBATIM from `lines` (only a list
// bullet is dropped, and a label's closing colon). A part label becomes a « ## » line
// before the first selected line of its part.
export function draftFromSelection(lines: string[], sel: LineSelection, known: Known): Omit<DraftOut, 'image' | 'source' | 'lang'> | null {
  // The list markers cookbooks print, « › », « ⇨ » included (a reader keeps them) — and a
  // lone leading comma, which is a « › » one reader could not tell from a comma.
  const lineAt = (i: number) => lines[i] ?? ''
  const bare = (i: number) => lineAt(i).replace(/^(?:[-•·▪◦‣*–—›»▸►⇨➜→]+|,)\s*/, '').trim()
  const label = (i: number) => bare(i).replace(/\s*:\s*$/, '')
  // A part's label heads the lines printed UNDER it: its place is where it physically
  // sits, before the first picked line after it — not where the model's `before` says
  // (« Pour la marinade » was put above the whole list, 2026-10-30). A label with no
  // picked line after it heads nothing and is dropped.
  type Part = { line: number; before: number; title?: string }
  // A label that only names the list itself (« Ingredients », « Préparation ») heads
  // nothing: the form already says which list this is (« ## Ingredients » over the whole
  // list, 2026-11-05). A part that says more (« Ingrédients de la sauce ») is a part.
  const namesTheList = (l: string) => ING_HEADING.exec(l)?.[1] === '' || STEP_HEADING.exec(l)?.[1] === ''
  const withParts = (items: number[], parts: Part[]): string[] => {
    const pending = parts
      .filter((p) => p.title != null || !namesTheList(label(p.line)))
      .map((p) => ({ line: p.line, before: items.find((i) => i > p.line) ?? -1, title: p.title ?? label(p.line) }))
      .filter((p) => p.before >= 0)
      .sort((a, b) => a.before - b.before)
    const out: string[] = []
    for (const i of items) {
      for (let next = pending[0]; next && next.before <= i; next = pending[0]) {
        out.push(makeSectionHeading(next.title))
        pending.shift()
      }
      out.push(bare(i))
    }
    return dropDanglingHeadings(out)
  }
  // A page's ALTERNATIVE (« pour une version bol », « Variante »): the label opens a
  // second way of making the dish, and everything printed AFTER it — up to the next such
  // label — is that version's: its part labels become « ## <version> — <part> » sections
  // in both lists, and a version with no part label of its own heads its lines itself.
  // The client (lib/recipeSections recipeVersions) reads the matched pair back and shows
  // it behind a switch (Marc, 2026-10-30: « a full "this is another way if you want"
  // thing »). The label is structure: never a line, never a stray note.
  const labelAt = lines.map((l, i) => (VERSION_LABEL.test(l.trim()) && !STEP_MARKED.test(l) ? i : -1)).filter((i) => i >= 0)
  const versionSet = new Set(labelAt)
  // A version OPENS at `at` (every line after it is the version's) under `title`. A
  // page that names none but RESTARTS its numbering at 1 for the second way (« 1 2 3 »
  // then « 1 2 ») opens one at the base's last step, as « Version 2 » — a figure, never
  // an invented word (Marc, 2026-10-30). A page whose label already covers the restart
  // keeps its own label.
  type Version = { at: number; title: string }
  const versions: Version[] = labelAt.map((i) => ({ at: i, title: label(i) }))
  {
    const printed = [...sel.steps].sort((a, b) => a - b).map((i) => ({ i, n: Number(/^(\d{1,2})(?!\d)/.exec(lineAt(i).trim())?.[1] ?? NaN) }))
    let n = 2
    for (const [k, { i, n: num }] of printed.entries()) {
      const prev = printed[k - 1]
      if (!prev || num !== 1 || !(prev.n >= 2)) continue
      if (versions.some((v) => v.at < i && v.at > prev.i)) continue // the page's own label opens it
      if (versions.some((v) => v.at < i)) continue // already inside a named version
      versions.push({ at: prev.i + 0.5, title: `Version ${n++}` })
    }
  }
  const versionOf = (i: number): Version | null => {
    let v: Version | null = null
    for (const a of versions) if (a.at < i) v = a
    return v
  }
  // Sections printed under a version carry its name; a version whose first lines come
  // before any part label gets a section of its own at its opening.
  const versioned = (items: number[], parts: Part[]): Part[] => {
    const out: Part[] = parts.filter((p) => !versionSet.has(p.line)).map((p) => {
      const v = versionOf(p.line)
      return v ? { ...p, title: `${v.title} — ${label(p.line)}` } : p
    })
    for (const v of versions) {
      const first = items.find((i) => i > v.at)
      if (first == null) continue
      const covered = out.some((p) => p.line > v.at && p.line < first)
      if (!covered) out.push({ line: v.at, before: first, title: v.title })
    }
    return out
  }
  // A NOTE is a tip. A heading (« Astuces », « Notes »), a bare label (« Pour la sauce : »)
  // is not one and is dropped; a NUMBERED line is a step wherever the model filed it —
  // the « version bol »'s « 1. Dans un bol, mélanger… » went to the notes (2026-10-30).
  const noteIdx = sel.notes.filter((i) => !NOTE_HEADING.test(bare(i)) && !/:\s*$/.test(bare(i)))
  const numberedNotes = noteIdx.filter((i) => STEP_MARKED.test(bare(i)))
  // A BULLETED printed line is a list item — the page's author made it one — and a list
  // item the model filed nowhere (not an ingredient, a step, a note, a label, the title)
  // is still on the page. The selector left out « › Chou rouge émincé » and its three
  // sisters under « Garnitures (au choix et au goût) : » on every run (2026-10-30): it
  // read « au choix » as « not an ingredient ». Restored at their place in the source,
  // under the label printed right above the run — copied, never written.
  const filed = new Set<number>([
    ...sel.ingredients,
    ...sel.steps,
    ...sel.notes,
    ...sel.ingredientSections.map((s) => s.line),
    ...sel.stepSections.map((s) => s.line),
    ...(sel.title != null ? [sel.title] : []),
  ])
  const isBullet = (i: number) => /^[-•·▪◦‣*–—›»▸►⇨➜→]\s+\S/.test(lineAt(i))
  const isLabel = (i: number) => /:\s*$/.test(lineAt(i)) || (/^[A-ZÀ-ÖŒ][^\d.!?;]{0,40}$/.test(lineAt(i)) && lineAt(i).split(/\s+/).length <= 6)
  const restored: number[] = []
  const restoredSections: { line: number; before: number }[] = []
  for (let i = 0; i < lines.length; i++) {
    if (filed.has(i) || !isBullet(i)) continue
    const runStart = i
    while (i + 1 < lines.length && !filed.has(i + 1) && isBullet(i + 1)) i++
    for (let k = runStart; k <= i; k++) restored.push(k)
    // The label printed right above the run heads it — when that label is not already
    // a section the model named (then its lines simply join that section).
    const above = runStart - 1
    if (above >= 0 && !filed.has(above) && isLabel(above)) restoredSections.push({ line: above, before: runStart })
  }
  // Marc, live, 2026-10-30: « it's easy for a user to remove extra text than find missing
  // one ». Every OTHER line the model filed nowhere is still a line of the page, and it
  // is kept where the page puts it: between two picked steps it is a step, inside the
  // picked list an ingredient (an amount-led line between the list and the method too),
  // anywhere else a note — a stray goes in a tap, a lost line is hunted for an hour.
  // Only the page's FURNITURE stays out: the header above the title, the time/yield
  // strip, a label heading nothing, a badge (« SE CONGÈLE »), a page number.
  const restoredSet = new Set(restored)
  const ingAll = [...sel.ingredients, ...restored]
  const stepAll = [...sel.steps, ...numberedNotes]
  const span = (xs: number[]): [number, number] => (xs.length ? [Math.min(...xs), Math.max(...xs)] : [Infinity, -Infinity])
  const [firstIng, lastIng] = span(ingAll)
  const [firstStep, lastStep] = span(stepAll)
  // A chapter mark or a badge: a few words, no figure, no sentence (the shape read's rule).
  const isBadge = (l: string) => !/\d/.test(l) && !/[.!?]$/.test(l) && l.split(/\s+/).length <= 3
  // A label heading nothing: a colon, or a short capitalised line — « Servir chaud avec du
  // pain » (five words, no period) is a step, so a bare label stays under four words.
  const isBareLabel = (i: number) => isLabel(i) && (/:\s*$/.test(lineAt(i)) || lineAt(i).split(/\s+/).length <= 4)
  // The page's FOOTER starts at the first end marker after the method (a disclaimer, the
  // comment form, © — the same NOISE_END that ends a pasted recipe): the rule above keeps
  // a printed line because it might be the recipe's, and these never are. Only after the
  // last step: an « Abonnez-vous » slot between two steps ends nothing.
  const isFooterMark = (i: number) => lastStep >= 0 && i > lastStep && NOISE_END.test(bare(i))
  const footerAt = lines.findIndex((_, i) => isFooterMark(i))
  const isFurniture = (i: number) => {
    const l = lineAt(i)
    return (
      (footerAt >= 0 && i >= footerAt) ||
      (sel.title != null && i < sel.title) ||
      l === known.title ||
      isMetaLine(l) ||
      PAGE_FOOTER.test(l) ||
      /^\d{1,2}[.)]?$/.test(l) ||
      NOTE_HEADING.test(bare(i)) ||
      versionSet.has(i) ||
      isBareLabel(i) ||
      isBadge(l)
    )
  }
  const strayIng: number[] = []
  const straySteps: number[] = []
  const strayNotes: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if (filed.has(i) || restoredSet.has(i) || isFurniture(i)) continue
    if (i > firstStep && i < lastStep) straySteps.push(i)
    else if ((i > firstIng && i < lastIng) || (i > lastIng && i < firstStep && /^(?:\d|[¼½¾⅓⅔⅛])/.test(bare(i)))) strayIng.push(i)
    else strayNotes.push(i)
  }
  // A picked line that is a bare LABEL — a colon, no figure, a few words (« pour la
  // sauce : ») — heads the lines under it; it is not an ingredient or a step (the
  // selector filed one as an ingredient and it sat in the list with its colon, Marc,
  // 2026-10-30: « "Pour la sauce :" is not clear at all »).
  const isLabelLine = (i: number) => /:\s*$/.test(lineAt(i).trim()) && !/\d/.test(lineAt(i)) && lineAt(i).replace(/\s*:\s*$/, '').split(/\s+/).length <= 6
  const labelled = (items: number[], parts: Part[]): { items: number[]; parts: Part[] } => ({
    items: items.filter((i) => !isLabelLine(i)),
    parts: [...parts, ...items.filter(isLabelLine).map((i) => ({ line: i, before: -1 }))],
  })
  const ingL = labelled([...ingAll, ...strayIng].sort((a, b) => a - b).filter((i) => !versionSet.has(i)), [...sel.ingredientSections, ...restoredSections])
  const ingredientIdx = ingL.items
  const ingredients = withParts(ingredientIdx, versioned(ingredientIdx, ingL.parts))
  // The method's lines as printed — one line, one step; refineSteps only strips a
  // « 1. » the editor numbers itself and splits a run-on past the step cap. 'auto', not
  // 'keep': the ONE case it differs is a method that is a single long paragraph (a paste
  // typed in one go) — now that selectionLines no longer cuts a formatted text's long
  // lines at sentences (2026-10-30), that paragraph reaches here whole, and one
  // 600-char step is not what the cook meant.
  const stL = labelled([...stepAll, ...straySteps].sort((a, b) => a - b).filter((i) => !versionSet.has(i)), sel.stepSections)
  const stepIdx = stL.items
  const steps = dropDanglingHeadings(refineSteps(withParts(stepIdx, versioned(stepIdx, stL.parts)), { blob: 'auto' }))
  if (!ingredients.length && !steps.length) return null
  const at = (i: number | null) => (i == null ? null : (lines[i] ?? null))
  // The model's notes — plus the strays above: the text read's notes on a page without
  // headings are a guess (a « SE CONGÈLE » badge, 2026-10-30), and a model told what
  // notes are chose none for a reason; a printed line it filed nowhere is not a guess.
  // A bare figure joinLoneNumbers glued onto a note (a site's « 1 » heading its tip) comes
  // off: a note needs no number — a numbered line that IS a step went to the steps above.
  const notes =
    [...noteIdx.filter((i) => !numberedNotes.includes(i) && !isFooterMark(i)), ...strayNotes]
      .sort((a, b) => a - b)
      .map((i) => bare(i).replace(/^\d{1,2}\s+(?=[A-ZÀ-ÖŒ«])/, ''))
      .join('\n')
      .slice(0, MAX_NOTES_LEN) || null
  const prepLine = at(sel.prep)
  const cookLine = at(sel.cook)
  return {
    // The TITLE is the model's pick first: a selection among the page's lines, where the
    // text read takes the first line and a cookbook's first line is its chapter kicker
    // (« plaques-bols » titled three recipes, 2026-10-30). Yield and times stay the
    // text's: the model pointed at a whole strip and the first number on it was read.
    title: (sel.title != null ? bare(sel.title).slice(0, 200) : null) ?? known.title,
    ingredients,
    steps,
    servings: known.servings ?? parseYield(at(sel.servings)),
    servingsUnit: known.servingsUnit,
    times: {
      prep: known.times.prep ?? (prepLine ? textToMinutes(prepLine) : null),
      cook: known.times.cook ?? (cookLine ? textToMinutes(cookLine) : null),
      total: known.times.total,
    },
    notes,
  }
}

// Free text (a paste, an OCR transcript, the vision model's transcription) → a draft.
// `aiOn` = the binding is wired AND the household has not switched AI off; when false
// the text model is never called. The result is `empty` only when nothing at all
// could be made of the text.
// `hint` = the cook's optional note for the model (« c'est la 2e recette de la page »);
// it only reaches the prompt when the model actually runs.
export async function draftFromText(env: Env, raw: string, lang: Lang, aiOn: boolean, hint?: string): Promise<DraftOut> {
  const r = readText(raw)
  if (r.read) return r.read
  // Free-form text → the model picks which LINES are what (draftByModel); the words
  // stay the source's. Servings and times come from the TEXT first: the vision read
  // used to turn « cuire 5 minutes » into a prep time.
  if (aiOn) {
    const report: { attempts?: AiAttempt[] } = {}
    const byModel = await draftByModel(env, r.text, lang, r.known, hint, report)
    if (byModel) return byModel
    // AI empty-handed or refused — the heuristic's best effort still beats nothing, and
    // the cook is told WHY the model is not behind this draft.
    return report.attempts?.length ? { ...r.fallback, attempts: report.attempts } : r.fallback
  }
  // AI unbound — the heuristic's best effort still beats nothing.
  return r.fallback
}

// The NO-MODEL half of draftFromText, synchronous: `read` is a draft good enough to
// ship without the model (real headings, or a paragraph card the shape heuristic read
// well), else null; `fallback` is the heuristic's best effort (or an empty draft) for
// when the model is off or empty-handed. `text` is the cleaned text the model would get.
// `known` is the heuristic's own read, empty or not — the title, servings and times a
// model read takes from the TEXT, never from the model.
export interface TextRead {
  text: string
  read: DraftOut | null
  fallback: DraftOut
  known: DraftOut
}
export function readText(raw: string): TextRead {
  // A reply that is JSON, or the broken remains of one, reads as text first; a label a
  // model put before the text it copied (« Transcription… », « Texte ») is not recipe.
  const text = stripTranscriptPreamble(jsonFragmentsToText(raw.trim()))
  // Format first: a recipe with its real headings (Ingrédients / Préparation) parses
  // deterministically — no AI, nothing invented. Markdown-shaped text (the cloud OCR
  // reader answers in markdown) flattens first so its headings hit the same parser.
  const heuristic = parseRecipeText(text)
  const fields = {
    title: heuristic.title,
    ingredients: heuristic.ingredients,
    steps: heuristic.steps,
    servings: heuristic.servings,
    servingsUnit: heuristic.servingsUnit,
    times: heuristic.times,
    notes: heuristic.notes,
  }
  if (heuristic.confident) {
    const read = draft({ ...fields, structuring: 'headings' })
    return { text, read, fallback: read, known: read }
  }
  // A PARAGRAPH card the shape heuristic already read well needs no model: title, a
  // lifted ingredient list and sentence-steps that all close on punctuation. Taking it
  // as is saves the second model call (5–10 s on a phone) AND keeps the printed words
  // — the model rephrased a step on the very card this was measured on. Garbled OCR
  // (sentences that do not close) still goes to the model below.
  const plain = draft({ ...fields, structuring: 'heuristic' })
  const fallback =
    heuristic.ingredients.length || heuristic.steps.length
      ? plain
      : draft({ title: heuristic.title, empty: true })
  return { text, read: heuristicIsGood(plain) ? plain : null, fallback, known: plain }
}

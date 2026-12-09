import { IconButton } from './IconButton'
import { Fragment, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLang, useT } from '../i18n'
import { api } from '../lib/api'
import { useWrite, writeFailed } from '../lib/write'
import { BOARD_KEY, MONTH_KEY } from '../lib/queryKeys'
import { type Recipe, type RecipeTagsData, RECIPES_KEY, RECIPE_TAGS_KEY, recipeImg, recipeLangAttr, tagColor, useRecipeOriginal } from '../lib/recipes'
import { isGuest } from '../lib/device'
import { useLens } from '../lib/audience'
import { wash, tintInk, edge } from '../lib/colors'
import { Chip } from './Chip'
import { formatDuration } from '../lib/duration'
import { scaleIngredients } from '../lib/scale'
import { useRecipeToRoutine } from '../lib/recipeToRoutine'
import { ingredientsForStep, stepSentences, stripStepOrdinal } from '../lib/recipeSteps'
import { applyVersion, groupSections, recipeVersions, versionLabel } from '../lib/recipeSections'
import { Cluster } from './Layout'
import { type MealSlot } from '../lib/mealSlots'
import { useMealPrefs } from '../lib/mealPrefs'
import { loadStateOf } from './Fallback'
import { ZoomableImg } from './ZoomableImg'
import { InlineIcon } from './Icon'
import { IngredientLine } from './IngredientLine'
import { MealPlanPicker } from './kitchen/MealPlanPicker'
import { MEALS_KEY, MEAL_HISTORY_KEY } from './kitchen/types'
import { useAnnounceLeftover } from './kitchen/Leftovers'
import { useModal } from '../lib/useModal'
import { useConfirm } from '../lib/confirm'
import { useAuth } from '../lib/auth'
import { RecipeIngredientPick } from './RecipeIngredientPick'
import { RecipeShareModal } from './RecipeShareModal'
import { SceneHead } from './SceneHead'
import { ActionMenu, type ActionMenuItem } from './ActionMenu'

/* oxlint-disable babillard/dialog-shell -- a routed full-screen scene (the recipe): useModal for Esc and the focus trap, while the router owns its history entry */

// Read a recipe + act on it. Calm, low-chrome: the picture, ingredients, method.
// The footer holds ONLY the two primaries — Cuisiner + Planifier (reveals the
// week; tapping a day sets that supper's title — groceries stay a separate,
// deliberate choice, no surprise list dump). Every secondary action (add
// ingredients to the list, make a kid routine, share, edit, delete) folds into
// the header's ⋯ overflow (ActionMenu), so the recipe keeps its reading space.
// `week` is the Kitchen's 7-day window so planning lands on a real date.
export function RecipeScene({
  recipe,
  week,
  onCook,
  onEdit,
  onClose,
}: {
  recipe: Recipe
  week: { date: number; label: string }[]
  // Cook mode is its own route now; the sheet hands up the chosen batch factor so
  // the cook screen scales to the same amounts shown here.
  onCook: (factor: number) => void
  onEdit: () => void
  onClose: () => void
}) {
  const t = useT()
  const { lang } = useLang()
  const confirm = useConfirm()
  const write = useWrite()
  const { acts, teaches } = useLens()
  // Recipe → toddler picture routine (#19): each step becomes a read-aloud card.
  // Moved here from the recipe peek (now skipped) so the browse path keeps the
  // action; parent-only, gated below with the other write controls (`!ro`).
  const makeRoutine = useRecipeToRoutine()
  // Read-only: the recipe stays fully readable + cookable (reads), but the write
  // actions — add-to-list, plan-a-supper, edit, delete, share — are hidden. True for
  // a guest AND for the toddler lens: a pre-reader who cooks from ToddlerKitchen and taps
  // ✕ lands back on this sheet, and the toddler one-way-door must never expose the
  // parent's edit/delete/plan/share controls (NFR-KID: no escape hatch to admin).
  const ro = isGuest() || !acts
  // A share link is minted by a server write (operator-only), so the « Partager » button
  // shows only for the signed-in operator — not a guest, a kiosk device, or the toddler
  // lens. (The old plain-text Web-Share was client-only; the real link needs an account.)
  const { signedIn } = useAuth()
  const mealPrefs = useMealPrefs()
  const modalRef = useRef<HTMLDivElement>(null)
  useModal(modalRef, onClose)
  const [added, setAdded] = useState(false)
  // « Il en reste ? » — put the dish in the Restants pool without leaving the recipe
  // (bmad/11 tier-2 #10). Tapping a recipe-backed meal ROUTES here, so this was the
  // one surface the pool could not be reached from: you finish supper, tap the dish,
  // and had to walk back out to La cuisine to say there were leftovers.
  //
  // NO undo toast, deliberately — same reason cook mode dropped its own on 2026-08-27:
  // .recipe-modal is z-index 80 and .undo-toast is 40, so an « Annuler » offered from
  // here would be painted underneath the recipe. The label flip IS the confirmation
  // (exactly what « Ajouté à la liste » does one line above), and the pool's own
  // « Fini » is the reachable way back.
  const announceLeftover = useAnnounceLeftover()
  const [leftoverSaved, setLeftoverSaved] = useState(false)
  const [sharing, setSharing] = useState(false)
  // "Add to list" opens the shared « quels ingrédients ? » checklist
  // (RecipeIngredientPick — the shared body; this used to be a second copy of it).
  // The tick state lives in there; this host only says whether the panel is open.
  const [pickingList, setPickingList] = useState(false)
  const [planning, setPlanning] = useState(false)
  // null = "not picked yet" → follow the household's hero meal (Réglages ▸ Repas).
  const [planSlotPick, setPlanSlot] = useState<MealSlot | null>(null)
  const planSlot = planSlotPick ?? mealPrefs.hero
  const [planned, setPlanned] = useState(false)
  const canCook = recipe.steps.length > 0 || recipe.ingredients.length > 0
  const imgSrc = recipeImg(recipe.image)
  // Per-tag household colours (migration 0037) — the same source the form and
  // search read, so a tag's colour is consistent everywhere it shows.
  const tagColors = useQuery({ queryKey: RECIPE_TAGS_KEY, queryFn: () => api<RecipeTagsData>('recipe-tags') }).data?.colors

  // "Original" flips the body into the recipe with nothing we added — no
  // scaling, no measure pills, no per-step ingredients, no sentence bullets.
  // An imported recipe shows its as-imported snapshot; a hand-typed one shows
  // the card as written. Plain title, plain list, plain numbered steps.
  const [showOriginal, setShowOriginal] = useState(false)
  // FETCHED ON THE TAP, not carried by the list. The as-imported snapshot is a second
  // copy of the whole recipe, and `/api/recipes` is read by nine surfaces, re-polled
  // every ~10 s and restored from IndexedDB before first paint — so it lived there at
  // the cost of every cold boot, to serve this one toggle (see lib/recipes).
  const origQ = useRecipeOriginal(recipe.id, showOriginal)
  // `data !== undefined`, never `status === 'success'`: a failed refetch flips the
  // status to 'error' while the last good frame stays cached, and gating on status
  // would throw away a snapshot we are holding.
  const origLoading = showOriginal && origQ.data === undefined
  const orig = origQ.data?.original ?? null
  const origView = {
    title: orig?.title || recipe.title,
    ingredients: orig?.ingredients?.length ? orig.ingredients : recipe.ingredients,
    steps: orig?.steps?.length ? orig.steps : recipe.steps,
    servings: orig ? (orig.servings ?? null) : recipe.servings,
    source: (orig ? orig.source : null) ?? recipe.source,
  }

  // Batch scaler: `factor` is the source of truth (1 = the recipe as written).
  // Quick presets (×½ ×1 ×2 ×3) set it directly and work even with no stated
  // servings; when the recipe DOES state servings, a +/- stepper nudges it and
  // the shown serving count is derived from the factor.
  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : null
  const [factor, setFactor] = useState(1)
  const serv = baseServings ? Math.max(1, Math.round(baseServings * factor)) : 0
  // "24 biscuits" when the recipe yields a named thing, else "4 portions".
  const servLabel = (n: number) => (recipe.servingsUnit ? `${n} ${recipe.servingsUnit}` : t.recipes.servingsN(n))
  // Prep/cook/total pills under the meta line — real fields since 0027.
  const timeParts = (
    [
      [t.recipes.timePrep, recipe.prepMin],
      [t.recipes.timeCook, recipe.cookMin],
      [t.recipes.timeTotal, recipe.totalMin],
    ] as [string, number | null | undefined][]
  )
    .filter((p): p is [string, number] => !!p[1])
    .map(([label, m]) => `${label} ${formatDuration(m * 60)}`)
  const MULTS: [string, number][] = [['½', 0.5], ['1', 1], ['2', 2], ['3', 3]]
  // A recipe with an ALTERNATIVE (« pour une version bol » — lib/recipeSections
  // recipeVersions): a switch above the lists, the base recipe by default; a picked
  // version adds its ingredients and shows ITS steps instead (Marc, 2026-10-30).
  const versions = useMemo(() => recipeVersions(recipe.ingredients, recipe.steps), [recipe.ingredients, recipe.steps])
  const [version, setVersion] = useState<string | null>(null)
  const view = useMemo(() => applyVersion(recipe.ingredients, recipe.steps, version), [recipe.ingredients, recipe.steps, version])
  const scaledIngredients = useMemo(() => scaleIngredients(view.ingredients, factor), [view.ingredients, factor])
  // Sectioned display ("Biscuits" / "Glaçage"): inline "## " markers group the
  // flat lines; a recipe without markers is one untitled group, unchanged. Step
  // numbering runs ACROSS sections (each group's <ol> picks up where the last
  // ended) so cook mode's "étape 5" matches the sheet.
  const ingGroups = useMemo(() => groupSections(scaledIngredients), [scaledIngredients])
  const stepGroups = useMemo(() => {
    let n = 1
    return groupSections(view.steps).map((g) => {
      const start = n
      n += g.items.length
      return { ...g, start }
    })
  }, [view.steps])
  const versionRow = versions.length ? (
    <Cluster className="recipe-versions">
      <Chip selected={version == null} onClick={() => setVersion(null)}>
        {t.recipes.versionBase}
      </Chip>
      {versions.map((v) => (
        <Chip key={v.title} selected={version === v.title} onClick={() => setVersion(v.title)}>
          {versionLabel(v.title)}
        </Chip>
      ))}
    </Cluster>
  ) : null
  // The Original view groups too (the markers are part of the snapshot) —
  // computed inline, it's a handful of lines.
  const origIngGroups = groupSections(origView.ingredients)
  const origStepGroups = (() => {
    let n = 1
    return groupSections(origView.steps).map((g) => {
      const start = n
      n += g.items.length
      return { ...g, start }
    })
  })()
  // NO undo toast here either, for the reason spelled out above the leftovers
  // button: this sheet STAYS open (.recipe-modal, z-index 80) while the toast sits at
  // 40, so an « Annuler » from here would be painted underneath. The POST goes at
  // once and the label flip to « Ajouté à la liste » IS the confirmation; the badge
  // rolls back if the write fails, so the sheet never claims a list it didn't write.
  // (A surface that CLOSES before it commits could defer honestly — see
  // RecipeIngredientPick's header for the whole trade-off, and for why the modal
  // host that did exactly that was deleted rather than kept.)
  async function confirmAddToList(items: string[]) {
    setAdded(true)
    setPickingList(false)
    await write('recipe-to-list', { method: 'POST', body: { items }, affectedKeys: [BOARD_KEY] }).catch(() =>
      setAdded(false),
    )
  }

  // `date: null` = « À placer » (mig 0155): the week grid's first card, the meal
  // planned for the week without a day yet — the same `park` body useParkMeal sends.
  async function planOn(date: number | null) {
    setPlanned(true)
    setPlanning(false)
    // Optimistic badge above; roll it back on failure so the sheet never claims
    // a meal the server doesn't have. Lands on the chosen slot (souper default).
    await write('meals', {
      method: 'POST',
      body:
        date == null
          ? { action: 'park', title: recipe.title, recipeId: recipe.id, slot: planSlot }
          : { date, slot: planSlot, title: recipe.title, staples: [], recipeId: recipe.id },
      // MEAL_HISTORY_KEY: the picked day can be today, which « Historique » shows —
      // and every dish planned here feeds « Déjà mangé » (same key prefix).
      affectedKeys: [MEALS_KEY, BOARD_KEY, MEAL_HISTORY_KEY, MONTH_KEY],
    }).catch(() => setPlanned(false))
  }

  async function del() {
    // A recipe is a HEAVY object to lose by a stray tap — deliberate yes/no via
    // the in-app confirm dialog (not the platform confirm, which e2e can't see).
    if (!(await confirm({ message: t.recipes.deleteConfirm, confirmLabel: t.common.delete, tone: 'danger' }))) return
    await write('recipes', { method: 'DELETE', body: { id: recipe.id }, affectedKeys: [RECIPES_KEY] }).catch(writeFailed)
    onClose()
  }

  // The secondary actions fold into the header's ⋯ overflow (ActionMenu) so the
  // footer keeps ONLY the two primaries (Cuisiner · Planifier) and stops eating
  // the recipe's reading space. Same gating as before: write actions hide for a
  // guest / the toddler lens (`ro`); « Partager » needs the signed-in operator.
  // Modifier + Supprimer stay demoted below a divider (`separated`), delete in
  // the warn tone — the old footer hierarchy, carried into the menu.
  const menuItems: ActionMenuItem[] = []
  if (!ro && recipe.ingredients.length > 0)
    menuItems.push({
      icon: 'shopping-bag-bold',
      label: added ? t.recipes.addedToList : t.recipes.addToList,
      disabled: added,
      onSelect: () => setPickingList((v) => !v),
    })
  if (!ro)
    menuItems.push({
      icon: 'arrow-counter-clockwise-bold',
      label: leftoverSaved ? t.kitchen.leftoversSaved : t.kitchen.leftoversFromMeal,
      disabled: leftoverSaved,
      onSelect: () => {
        setLeftoverSaved(true)
        void announceLeftover({ title: recipe.title, recipe_id: recipe.id }, { undo: false })
      },
    })
  // « En routine pour enfant » — turn the recipe into a toddler picture
  // routine (#19). Parent-only (the toddler lens + guests are `ro`), so the
  // one-way door stays closed.
  if (!ro && recipe.steps.length > 0)
    menuItems.push({ icon: 'baby-bold', label: t.detail.makeRoutine, onSelect: () => makeRoutine(recipe) })
  // « Partager » — mint a real /partage/<id> link (photo + ingredients + steps)
  // anyone can open, not an ugly text paste. A server write, so operator-only
  // (hidden for guests/kiosk/toddler — the one-way door stays closed).
  if (signedIn && teaches)
    menuItems.push({ icon: 'arrow-up-right-bold', label: t.recipes.shareRecipe, onSelect: () => setSharing(true) })
  if (!ro) {
    menuItems.push({ icon: 'pencil-simple-bold', label: t.common.edit, onSelect: onEdit, separated: true })
    menuItems.push({ icon: 'trash-bold', label: t.common.delete, tone: 'danger', onSelect: del })
  }

  return (
    <div ref={modalRef} className="recipe-modal" role="dialog" aria-modal="true" aria-label={recipe.title} lang={recipeLangAttr(recipe.lang, lang)}>
      {/* Shared scene header (like every other full-screen scene) instead of a
          bespoke bar — a consistent title + Guide "?" + close ✕. The "Original"
          mode toggle + the ⋯ overflow ride SceneHead's `action` slot. */}
      <div className="recipe-modal__card surface">
        <SceneHead
          title={recipe.title}
          card="recipes"
          onClose={onClose}
          action={
            <>
              <IconButton
                icon="scroll-bold"
                label={showOriginal ? t.recipes.originalHide : t.recipes.originalShow}
                className="recipe-original-toggle"
                pressed={showOriginal}
                onClick={() => setShowOriginal((s) => !s)}
              />
              <ActionMenu items={menuItems} />
            </>
          }
        />

        {showOriginal && origLoading ? (
          // ONE record on its way, on a surface you just asked for — `Loading`, not a
          // Skeleton: a skeleton promises a shape, and until the snapshot lands we do
          // not know whether this recipe has one. Without this the fallback below
          // would paint the EDITED text under the words « telle qu'importée » — a
          // wrong claim, briefly, which is worse than a wait.
          <div className="recipe-modal__body recipe-original">{loadStateOf(origQ)}</div>
        ) : showOriginal ? (
          <div className="recipe-modal__body recipe-original">
            <p className="recipe-original__tag mono">
              {orig ? t.recipes.originalImported : t.recipes.originalAsWritten}
              {orig?.importedAt ? ` · ${new Date(orig.importedAt * 1000).toLocaleDateString()}` : ''}
            </p>
            {/* The photo this recipe was READ from (photo-import path), so the cook
                can re-check the parsed text against the real card any time. */}
            {/* EVERY page it was read from, in order (a two-page spread shows both —
                Marc, 2026-10-30: « tel qu'importé only gives the first photo »). */}
            {(orig?.sourceImages?.length ? orig.sourceImages : orig?.sourceImage ? [orig.sourceImage] : [])
              .flatMap((k) => {
                const src = recipeImg(k)
                return src ? [{ k, src }] : []
              })
              .map(({ k, src }, i) => (
                <ZoomableImg key={k} className="recipe-original__source" src={src} alt={`${t.recipes.reviewPhotoAlt} ${i + 1}`} />
              ))}
            <h3 className="recipe-original__title">{origView.title}</h3>
            {origView.servings ? <p className="recipe-original__meta">{t.recipes.servingsN(origView.servings)}</p> : null}
            {origView.ingredients.length > 0 && (
              <>
                <h4 className="recipe-original__h">{t.recipes.ingredients}</h4>
                {origIngGroups.map((g, gi) => (
                  <Fragment key={gi}>
                    {g.title && <h5 className="recipe-subsec-h">{g.title}</h5>}
                    <ul className="recipe-original__ings">
                      {g.items.map(({ text, idx }) => (
                        <li key={idx}>{text}</li>
                      ))}
                    </ul>
                  </Fragment>
                ))}
              </>
            )}
            {origView.steps.length > 0 && (
              <>
                <h4 className="recipe-original__h">{t.recipes.steps}</h4>
                {origStepGroups.map((g, gi) => (
                  <Fragment key={gi}>
                    {g.title && <h5 className="recipe-subsec-h">{g.title}</h5>}
                    <ol className="recipe-original__steps" start={g.start}>
                      {g.items.map(({ text, idx }) => (
                        <li key={idx}>{text}</li>
                      ))}
                    </ol>
                  </Fragment>
                ))}
              </>
            )}
            {origView.source && /^https?:\/\//i.test(origView.source) && (
              <p className="recipe-original__meta">
                <a href={origView.source} target="_blank" rel="noreferrer noopener">
                  {t.recipes.sourceLabel}
                </a>
              </p>
            )}
          </div>
        ) : (
        <div className="recipe-modal__body">
          {imgSrc && <ZoomableImg className="recipe-view__img" src={imgSrc} alt={recipe.title} />}

          {recipe.source && (
            <p className="recipe-view__meta mono">
              {/^https?:\/\//i.test(recipe.source) ? (
                <a href={recipe.source} target="_blank" rel="noreferrer noopener">
                  {t.recipes.sourceLabel}
                </a>
              ) : (
                recipe.source
              )}
            </p>
          )}

          {timeParts.length > 0 && (
            <p className="recipe-view__times mono">
              <InlineIcon name="timer-bold" /> {timeParts.join(' · ')}
            </p>
          )}

          {recipe.tags?.length > 0 && (
            <div className="recipe-view__tags">
              {recipe.tags.map((tg) => {
                const hex = tagColor(tagColors, tg)
                return (
                  <Chip
                    key={tg}
                    className="recipe-view__tag"
                    style={hex ? { background: wash(hex), color: tintInk(hex), borderColor: edge(hex) } : undefined}
                  >
                    {tg}
                  </Chip>
                )
              })}
            </div>
          )}

          {versionRow}
          {recipe.ingredients.length > 0 && (
            <>
              <h3 className="recipe-sec-h">{t.recipes.ingredients}</h3>
              <div className="recipe-scale-row">
                {baseServings && (
                  <div className="recipe-scale" role="group" aria-label={t.recipes.servings}>
                    <button
                      type="button"
                      className="recipe-scale__btn"
                      aria-label={t.recipes.scaleLess}
                      onClick={() => setFactor(Math.max(1, serv - 1) / baseServings)}
                      disabled={serv <= 1}
                    >
                      −
                    </button>
                    <span className="recipe-scale__val mono" aria-live="polite">
                      {servLabel(serv)}
                    </span>
                    <button
                      type="button"
                      className="recipe-scale__btn"
                      aria-label={t.recipes.scaleMore}
                      onClick={() => setFactor((serv + 1) / baseServings)}
                    >
                      ＋
                    </button>
                  </div>
                )}
                {/* Quick batch presets — the WHOLE scaling control for a recipe that
                    states no serving count. When it does state one, the stepper beside
                    them already reaches every amount (and says it in portions, which is
                    what you actually want to know), so the presets were a second row of
                    controls saying the same thing above the ingredients on every read —
                    ~50px of the 243 you scrolled past to reach « 400 g de pâtes ».
                    Say it once (LEAN #6); the recipes that need them keep them whole
                    (invariant 3 — this is not a fix to cargo-cult onto the other case). */}
                {!baseServings && (
                <div className="recipe-mult" role="group" aria-label={t.recipes.batch}>
                  {MULTS.map(([lbl, m]) => (
                    <button
                      key={m}
                      type="button"
                      className={'recipe-mult__btn mono' + (factor === m ? ' is-active' : '')}
                      aria-pressed={factor === m}
                      onClick={() => setFactor(m)}
                    >
                      ×{lbl}
                    </button>
                  ))}
                </div>
                )}
              </div>
              {ingGroups.map((g, gi) => (
                <Fragment key={gi}>
                  {g.title && <h4 className="recipe-subsec-h">{g.title}</h4>}
                  <ul className="recipe-view__ings">
                    {g.items.map(({ text, idx }) => (
                      <li key={idx}>
                        <IngredientLine line={text} size="sm" />
                      </li>
                    ))}
                  </ul>
                </Fragment>
              ))}
            </>
          )}

          {recipe.steps.length > 0 && (
            <>
              <h3 className="recipe-sec-h">{t.recipes.steps}</h3>
              {stepGroups.map((g, gi) => (
                <Fragment key={gi}>
                  {g.title && <h4 className="recipe-subsec-h">{g.title}</h4>}
                  <ol className="recipe-view__steps" start={g.start}>
                    {g.items.map(({ text: raw, idx }, p) => {
                      // Drop a leading ordinal that just repeats this step's
                      // number (the <ol> already shows it) — see stripStepOrdinal.
                      const text = stripStepOrdinal(raw, g.start + p)
                      // Each step: its instruction as sentence bullets, then the
                      // ingredients (with scaled quantities) that step uses —
                      // matched within the step's own section when one exists.
                      const used = ingredientsForStep(text, scaledIngredients, g.title)
                      return (
                        <li key={idx}>
                          <ul className="recipe-step__sentences">
                            {stepSentences(text).map((sen, j) => (
                              <li key={j}>{sen}</li>
                            ))}
                          </ul>
                          {used.length > 0 && (
                            <details className="recipe-step__ings-wrap">
                              <summary className="recipe-step__ings-toggle mono">
                                {t.recipes.stepIngredients} ({used.length})
                              </summary>
                              <ul className="recipe-step__ings mono">
                                {used.map((ing, j) => (
                                  <li key={j}>
                                    <IngredientLine line={ing} size="sm" />
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                </Fragment>
              ))}
            </>
          )}

          {recipe.notes && <p className="recipe-view__notes">{recipe.notes}</p>}
        </div>
        )}

        {/* « Quels ingrédients ? » — the shared checklist, inline here. Fed the
            SCALED lines so it reads the servings you're actually cooking; the names
            it derives are the same either way (ingredientName drops the measure). */}
        {pickingList && (
          <RecipeIngredientPick
            lines={scaledIngredients}
            onCancel={() => setPickingList(false)}
            onConfirm={(items) => void confirmAddToList(items)}
          />
        )}

        {/* Plan-a-supper day picker, anchored right above the actions so tapping
            "Planifier un souper" reveals the days next to the button (not lost up
            in the scrolled recipe body). */}
        {planning && (
          <MealPlanPicker
            band
            slot={planSlot}
            onSlot={setPlanSlot}
            week={week}
            onPickDay={planOn}
            onPickUnplaced={() => void planOn(null)}
          />
        )}

        {/* The footer keeps ONLY the two primaries — Cuisiner leads, Planifier
            beside it; everything else lives in the header's ⋯ overflow — so the
            recipe body, not a wall of buttons, owns the screen. */}
        {(canCook || !ro) && (
          <div className="recipe-modal__foot recipe-actions">
            {canCook && (
              <button type="button" className="btn btn--primary" onClick={() => onCook(factor)}>
                <InlineIcon name="cooking-pot-bold" /> {t.recipes.cook}
              </button>
            )}
            {!ro && (
              <button
                type="button"
                className="btn btn--ghost mono"
                onClick={() => setPlanning((p) => !p)}
                disabled={planned}
              >
                {planned ? t.recipes.planned : t.recipes.plan}
              </button>
            )}
          </div>
        )}
      </div>
      {signedIn && <RecipeShareModal recipe={recipe} open={sharing} onClose={() => setSharing(false)} />}
    </div>
  )
}

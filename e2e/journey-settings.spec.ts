import { test, expect, type Locator, type Page } from '@playwright/test'
import { APP, settle, isApi, expectApi, panelsReady } from './interact'
import { mockApi, seedState, BASE, MMID, ROUTES } from './mocks'
import { test as test7, test as test8, test as test9, test as test10, test as test11, test as test13 } from './fixtures'
import { LEGACY_SUB, LEGACY_TAB, SETTINGS_TREE, SUB_LABEL_KEY } from '../src/lib/settingsNav'
import { AISLES } from '../src/lib/aisle'
import { boxOf, fontsReady, settled } from './measure'

const AISLE_IDS: string[] = AISLES.map((a) => a.id).filter((id) => id !== 'autres')
const swapFirst = ([a, b, ...rest]: string[]) => [b, a, ...rest]

// JOURNEY — RÉGLAGES (review #43; was interactions-settings.spec.ts + config-panels-board.spec.ts + config-panels-kitchen.spec.ts + config-panels-liste.spec.ts + config-panels-maison.spec.ts + config-panels-system.spec.ts + settings-advanced.spec.ts + settings-aliases.spec.ts + settings-delete-undo.spec.ts + settings-sections.spec.ts + settings-tree.spec.ts + ai-toggle.spec.ts + sound-toggle.spec.ts).
//
// Interaction coverage, Réglages: its sub-tabs and the settings forms. The harness and its discipline are at the top of interact.ts:
// a form asserts the request it fires, an optimistic flow asserts what the user sees.

// ─────────────────────────── settings tabs ─────────────────────────────

test.describe('interactions-settings', () => {
  test.describe('settings tabs', () => {
    test('every sub-tab selects and shows its panel', async ({ page }) => {
      await APP('/settings')(page)
      await settle(page, '.operator__tabs')
      // Scope to the settings tab strip: each tab's panel now carries its own SubTabs
      // (role=tab) row, so an unscoped getByRole('tab') would also count the sub-tabs.
      const tabs = page.locator('.operator__tabs').getByRole('tab')
      const n = await tabs.count()
      // Découvrir (first/default) + the six themed tabs, one per hub section in the
      // canonical order: Le babillard, La cuisine, La liste, Les notes, Maison,
      // Système (Le cercle + Routines merged into one Maison tab — still seven
      // tabs total). Each themed tab stacks its sections as sub-sections behind its
      // « Régler » lens (so every section is still reachable).
      expect(n).toBe(7)
      for (let i = 0; i < n; i++) {
        await tabs.nth(i).click()
        await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true')
        await expect(page.locator('.operator__panel h2').first()).toBeVisible()
      }
    })
  })

  // ─────────────────────────── settings forms ────────────────────────────

  test.describe('settings forms', () => {
    test.beforeEach(async ({ page }) => {
      // Land on the default tab (Guide). It has no <button>/<form>, so each case
      // below can click its own tab and the panel locators wait for the target
      // panel to render — starting on a form-heavy tab would race the switch.
      await APP('/settings')(page)
      await settle(page, '.operator__tabs')
    })

    test('add a household member', async ({ page }) => {
      // Members live under Maison now (the merged Le cercle + Routines tab), on
      // its « La maisonnée » sub — Routines (the tab's default section) shows first.
      await page.locator('.operator__tabs').getByRole('tab', { name: 'Maison', exact: true }).click()
      await page.locator('.operator__subs').getByRole('tab', { name: 'La maisonnée', exact: true }).click()
      // The member-add box is the shared EditField (form.edit-field) inside the
      // members CARD — scoped by its #op-members anchor, since the pill stacks the
      // cercle groups (and their own EditField) under the same row.
      const form = page.locator('#op-members form.edit-field')
      await form.locator('input.input').first().fill('Mamie')
      await expectApi(page, 'POST', 'members', () => form.locator('button[type="submit"]').click())
    })

    test('add an event', async ({ page }) => {
      // Events live under Le babillard now (its first sub — the board IS the agenda).
      await page.locator('.operator__tabs').getByRole('tab', { name: 'Le babillard' }).click()
      // Adding now opens the full-screen event scene (the panel's inline form is
      // EDIT-only): "Ajouter un rendez-vous" navigates to /event/new with the same
      // EventForm — a scene, not a sheet, so its fields ride above the keyboard.
      // .first(): the agenda tab now stacks events + car + schedule, each with its own
      // .operator__add — the event one is first.
      await page.locator('.operator__add').first().click()
      await page.waitForURL(/\/event\/new/)
      const form = page.locator('.scene form.operator__inline-form')
      await form.locator('input.input').first().fill('Réunion parents')
      await form.locator('input[type="date"]').fill('2026-07-01')
      await expectApi(page, 'POST', 'events', () => form.locator('button[type="submit"]').click())
    })

    test('add a planned task', async ({ page }) => {
      // Tasks left Réglages for the board's Tâches view, whose « Tâche détaillée » button opens the one form.
      // A title alone would be a to-do; giving it a rhythm under « Quand ? » makes it a chore
      // (lib/taskTarget), with no type picked anywhere.
      await APP('/board?view=taches')(page)
      await page.getByRole('link', { name: 'Tâche détaillée' }).click()
      await page.waitForURL(/\/chore\/new/)
      const form = page.locator('.scene .task-form')
      await form.locator('input.input').first().fill('Balayer la cuisine')
      await form.getByRole('button', { name: /^Quand/ }).click()
      await form.locator('.recur select').selectOption('weekly')
      await expectApi(page, 'POST', 'tasks', () => form.locator('button[type="submit"]').click())
    })

    test('add a kid routine', async ({ page }) => {
      // Routines is Maison's own sub-section (and its default section) now —
      // deep-link to it (?tab=maison&sub=routines) so the routines panel renders.
      await APP('/settings?tab=maison&sub=routines')(page)
      await settle(page, '.operator__tabs')
      await page.locator('.operator__section', { hasText: 'Routines (mode enfant)' }).locator('.operator__add').click()
      await page.waitForURL(/\/routine\/new/)
      const form = page.locator('.scene .operator__routine-form')
      await form.locator('.mswitch__opt').first().click() // pick a child (for-who MemberPicker)
      await form.locator('input.input').first().fill('Routine du soir')
      await expectApi(page, 'POST', 'routines', () => form.locator('button[type="submit"]').click())
    })

    test('save the shopping postal code', async ({ page }) => {
      // Shopping config lives under La liste now (its first sub, « Magasinage »).
      await page.locator('.operator__tabs').getByRole('tab', { name: 'La liste', exact: true }).click()
      // The postal form is the shared EditField (form.edit-field) now.
      const form = page.locator('.operator__panel form.edit-field')
      await form.locator('input.input').first().fill('H2X 1Y4')
      await expectApi(page, 'PATCH', 'household', () => form.locator('button[type="submit"]').click())
    })

    test('add a ghost-list staple', async ({ page }) => {
      // Ghost tracking stacks under La liste ▸ « Historique & suivi »; ?focus= names its card.
      await APP('/settings?tab=liste&sub=history&focus=ghost')(page)
      await settle(page, '.operator__tabs')
      const form = page.locator('.operator__section', { hasText: 'Liste fantôme' }).locator('form.operator__inline-form')
      await form.locator('input.input').first().fill('Savon à vaisselle')
      await expectApi(page, 'PATCH', 'ghost', () => form.locator('button[type="submit"]').click())
    })

    test('a frequent buy is offered for tracking — one deliberate tap tracks it', async ({ page }) => {
      await APP('/settings?tab=liste&sub=history&focus=ghost')(page)
      await settle(page, '.operator__tabs')
      // Tracking is conscious: candidates sit apart from the tracked rows, and
      // nothing enters the set until this tap.
      const chip = page.locator('.ghost-admin__candidate-chips .chip').first()
      await expect(chip).toBeVisible()
      await expectApi(page, 'PATCH', 'ghost', () => chip.click())
    })

    test('rename a bought-item history entry to a generic name (merge)', async ({ page }) => {
      // The grocery-history list leads La liste ▸ « Historique & suivi ».
      await APP('/settings?tab=liste&sub=history&focus=history')(page)
      await settle(page, '.operator__tabs')
      // "Yogourt grec" is in the grocery history → rename it to the generic "Yogourt"
      // so quick-add folds it in and suggests the generic item.
      await page.locator('.ghost-admin__row', { hasText: 'Yogourt grec' }).getByRole('button', { name: 'Renommer' }).click()
      // The inline rename editor is now the shared EditField (form.edit-field).
      const form = page.locator('.ghost-admin__row form.edit-field')
      await form.locator('input.input').fill('Yogourt')
      const [req] = await Promise.all([
        page.waitForRequest(isApi('PATCH', 'list')),
        form.getByRole('button', { name: 'Enregistrer' }).click(),
      ])
      expect(JSON.parse(req.postData() || '{}')).toMatchObject({ historyKey: 'yogourt grec', renameTo: 'Yogourt' })
    })

    test('remove a bought-item history entry so quick-add stops suggesting it', async ({ page }) => {
      await APP('/settings?tab=liste&sub=history&focus=history')(page)
      await settle(page, '.operator__tabs')
      const [req] = await Promise.all([
        // « Retirer » holds the DELETE behind the undo toast now (deferred removal),
        // so it fires on commit after the 15 s hold (toast.tsx DEFAULT_UNDO_MS) — the
        // wait must sit ABOVE that, like the expectApi helper above.
        page.waitForRequest(isApi('DELETE', 'list'), { timeout: 20_000 }),
        page.locator('.ghost-admin__row', { hasText: 'Bananes' }).getByRole('button', { name: 'Retirer' }).click(),
      ])
      expect(JSON.parse(req.postData() || '{}')).toMatchObject({ historyKey: 'bananes' })
    })

    test('claim a tablet with a 6-digit code', async ({ page }) => {
      // Pairing lives under Système now (its first sub, « Tablettes jumelées »).
      await page.locator('.operator__tabs').getByRole('tab', { name: 'Système' }).click()
      const form = page.locator('.operator__claim form')
      await form.locator('input.input').first().fill('123456')
      await expectApi(page, 'POST', 'pair/claim', () => form.locator('button[type="submit"]').click())
    })

    test('generate the weekly recap', async ({ page }) => {
      // The AI recap sits with the week glance under Le babillard ▸ « Agenda & semaine ».
      await APP('/settings?tab=board&sub=events&focus=thisWeek')(page)
      await settle(page, '.operator__tabs')
      await expectApi(page, 'GET', 'recap', () => page.getByRole('button', { name: 'Générer le bilan' }).click())
      await expect(page.locator('.operator__panel')).toContainText('Belle semaine')
    })
  })
})

// ── folded from config-panels-board.spec.ts ──────────────────────────────────────────────
test.describe('config-panels-board', () => {
  // Réglages config panels, Le babillard (« La rentrée »). Each test asserts the write fires AND carries the right
  // field: why a settings panel needs that is written out above `panelsReady` in interact.ts.

  test.beforeEach(async ({ page }) => panelsReady(page))

  // D-17 « La rentrée » (bmad/10) — SchoolYearSection stacks under the SAME 'events'
  // pill as EventsSection (Réglages ▸ Le babillard ▸ Rendez-vous, C-15 rule: a new
  // setting merges into an existing sub). Same PATCH /api/household pattern as above.
  test('setting school-year bounds patches household with schoolYear', async ({ page }) => {
    await page.goto('/settings?tab=board&sub=events')
    const section = page.locator('#operator-panel')
    await expect(section.getByRole('heading', { name: 'Année scolaire' })).toBeVisible()
    await section.getByLabel('Rentrée (premier jour)').fill('2026-09-01')
    await section.getByLabel('Dernier jour').fill('2027-06-18')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      section.getByRole('button', { name: 'Enregistrer' }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as {
      schoolYear?: { firstDay: number; lastDay: number; breaks: unknown[] }
    }
    expect(body.schoolYear).toBeTruthy()
    expect(body.schoolYear!.firstDay).toBeLessThan(body.schoolYear!.lastDay)
    expect(Array.isArray(body.schoolYear!.breaks)).toBe(true)
  })

  // The save replaces the whole school year, so a form filled in over a read that had
  // not answered wrote « no breaks » over the stored ones (2026-12-26).
  test('the school year cannot be saved until its read has answered, so stored breaks survive', async ({ page }) => {
    const day = 24 * 3600
    const stored = { firstDay: MMID, lastDay: MMID + 250 * day, breaks: [{ from: MMID + 60 * day, to: MMID + 65 * day, label: 'Relâche' }] }
    let up = false
    await page.route('**/api/household**', (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      return up
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...ROUTES.household, schoolYear: stored }) })
        : route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"panne"}' })
    })
    await page.goto('/settings?tab=board&sub=events')
    const section = page.locator('.operator__section', { hasText: 'Année scolaire' })
    const retry = section.getByRole('button', { name: 'Réessayer' })
    await expect(retry).toBeVisible({ timeout: 20_000 })
    await expect(section.getByRole('button', { name: 'Enregistrer' })).toHaveCount(0)
    up = true
    await retry.click()
    await expect(section.getByText('Relâche', { exact: true })).toBeVisible()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      section.getByRole('button', { name: 'Enregistrer' }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { schoolYear?: { breaks: { label?: string }[] } }
    expect(body.schoolYear?.breaks.map((b) => b.label)).toEqual(['Relâche'])
  })

  // The READ side of the same feature: a household whose school-year bounds make
  // TOMORROW la rentrée must show the board's 🎒 qualifier line — silent every other
  // day by design (lib/year.schoolDayKind), so this is the one day it's provable.
  test('a household schoolYear with tomorrow as la rentrée shows the board Demain 🎒 line', async ({ page }) => {
    await page.clock.setFixedTime(new Date(BASE * 1000))
    await mockApi(page)
    const rentree = MMID + 24 * 3600 // tomorrow, local midnight — MMID's weekday is a Sunday, so +1 day is a Monday
    await page.route('**/api/household', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          name: 'Famille',
          postal: 'H2X 1Y4',
          includedStores: [],
          aiEnabled: true,
          schoolYear: { firstDay: rentree, lastDay: rentree + 250 * 24 * 3600, breaks: [] },
        }),
      })
    })
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/board')
    await page.locator('.hub').first().waitFor({ state: 'visible', timeout: 15_000 })
    await expect(page.locator('.tomorrow-school')).toContainText('École demain', { timeout: 15_000 })
  })
})


// ── folded from config-panels-kitchen.spec.ts ──────────────────────────────────────────────
test.describe('config-panels-kitchen', () => {
  // Réglages config panels, La cuisine (meal slots, réserve, Jours affichés). Each test asserts the write fires AND carries the right
  // field: why a settings panel needs that is written out above `panelsReady` in interact.ts.

  test.beforeEach(async ({ page }) => panelsReady(page))

  // Réglages ▸ Cuisine (tab 'recipes') shows one sub-section at a time behind a SubTabs
  // row (tags / pills / measures / meal-slots / réserve). Deep-link straight to the sub
  // (?tab=recipes&sub=<key>) so only that section renders in the panel, and scope
  // assertions to the tabpanel (#operator-panel).

  test('hiding a meal slot patches household with the hidden slot', async ({ page }) => {
    await page.goto('/settings?tab=recipes&sub=meals')
    const section = page.locator('#operator-panel')
    await expect(section).toBeVisible()
    // Every slot starts « Affiché » (no mealHidden in the fixture). Toggling the first
    // one off saves the whole household setting — a whole-array PATCH via useWrite.
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      section.getByRole('button', { name: 'Affiché' }).first().click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { mealHidden?: string[] }
    expect(Array.isArray(body.mealHidden)).toBe(true)
    expect(body.mealHidden!.length).toBe(1)
    // The button flips to « Masqué » optimistically.
    await expect(section.getByRole('button', { name: 'Masqué' })).toHaveCount(1)
  })

  test('adding a réserve location patches household with the new list', async ({ page }) => {
    await page.goto('/settings?tab=recipes&sub=reserve')
    const section = page.locator('#operator-panel')
    await expect(section).toBeVisible()
    await section.getByLabel('Ajouter un emplacement…').fill('Congélateur du sous-sol')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      // EditField submits on Enter (its submit button also works); Enter is simplest.
      section.getByLabel('Ajouter un emplacement…').press('Enter'),
    ])
    const body = JSON.parse(req.postData() || '{}') as { reserveLocations?: { name: string }[] }
    expect(Array.isArray(body.reserveLocations)).toBe(true)
    expect(body.reserveLocations!.some((l) => l.name === 'Congélateur du sous-sol')).toBe(true)
  })

  // « Jours affichés » — the rolling meal-plan window, added 2026-08-27 with bmad/11
  // tier-1 seam #1 (a Tuesday-anchored block could not reach the coming weekend from a
  // Sunday evening). It stacks under the SAME 'meals' pill as the slot panel above
  // (C-15), so this also asserts the two sections coexist there.
  test('« Jours affichés » patches household with the chosen window', async ({ page }) => {
    await page.goto('/settings?tab=recipes&sub=meals')
    const section = page.locator('#operator-panel')
    await expect(section).toBeVisible()

    // The window select lives in its own section under the slot list.
    const select = section.getByRole('combobox', { name: 'La grille montre' })
    await expect(select).toBeVisible()
    // The fixture household has never set one, so it reads the default.
    await expect(select).toHaveValue('10')

    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      select.selectOption('14'),
    ])
    const body = JSON.parse(req.postData() || '{}') as { mealWindowDays?: number }
    expect(body.mealWindowDays).toBe(14)
    await expect(select).toHaveValue('14')
  })

  test('the window picker only offers what the rest of the app supports', async ({ page }) => {
    // The bounds are load-bearing, not taste: below 7 the toddler kitchen's
    // week.slice(0, 7) would drop days; above 14 the AI snapshot (ask.ts, today+14d)
    // would stop seeing the plan. If someone widens the picker, they have to fix
    // those surfaces first — so the offered set is pinned here.
    await page.goto('/settings?tab=recipes&sub=meals')
    const select = page.locator('#operator-panel').getByRole('combobox', { name: 'La grille montre' })
    await expect(select).toBeVisible()
    const values = await select.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
    expect(values).toEqual(['7', '10', '14'])
  })
})


// ── folded from config-panels-liste.spec.ts ──────────────────────────────────────────────
test.describe('config-panels-liste', () => {
  // Réglages config panels, La liste (stores, aisle order). Each test asserts the write fires AND carries the right
  // field: why a settings panel needs that is written out above `panelsReady` in interact.ts.

  test.beforeEach(async ({ page }) => panelsReady(page))

  // ─────────────────────────────────────────────────────────────────────────────
  // Réglages ▸ La liste — « Mes magasins » and « Ordre des allées ». Both persist on
  // /api/household like the kitchen panels above, and neither had a behavioural test.
  // This class of panel fails SILENTLY when mis-wired: every control here flips
  // optimistically, so the row looks saved whether or not the write ever left. That
  // is the same shape as the two defects this repo has already shipped and caught by
  // hand (NoteEditor's swallowed auto-save, the trip cover that could never be set).

  test('excluding a store patches household with the remaining allowlist', async ({ page }) => {
    await page.goto('/settings?tab=liste&sub=shop&focus=storeFilter')
    const section = page.locator('#operator-panel')
    // The flyer fixture holds Super C + IGA (two IGA flyers fold to one store row),
    // sorted by merchant — so row 0 is IGA. The household has includedStores: [],
    // which the panel reads as « unconfigured = every store kept », so each row
    // starts « Inclus » and toggling one OFF is the write.
    const row = section.locator('.store-filter__row').first()
    await expect(row).toBeVisible()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      row.getByRole('button', { name: 'Inclus', exact: true }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { includedStores?: string[] }
    // The allowlist is sent WHOLE (not a delta), keyed by lowercased merchant.
    expect(body.includedStores).toEqual(['super c'])
    await expect(row.getByRole('button', { name: 'Exclu', exact: true })).toBeVisible()
  })

  test('the à-la-caisse flag is independent of the include allowlist', async ({ page }) => {
    // The two flags are deliberately separate fields (migration 0066): « Inclus »
    // governs whether a store reaches deal/flyer lookups at all, « À la caisse »
    // only hides its deals from the till surface — the store you shop at yourself.
    // Wiring the till toggle into includedStores would silently drop that store's
    // deals everywhere, which is exactly the mistake a screenshot cannot see.
    await page.goto('/settings?tab=liste&sub=shop&focus=storeFilter')
    const row = page.locator('#operator-panel').locator('.store-filter__row').first()
    await expect(row).toBeVisible()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      row.getByRole('button', { name: 'À la caisse : Oui' }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as {
      cashierExcludedStores?: string[]
      includedStores?: string[]
    }
    expect(body.cashierExcludedStores).toEqual(['iga'])
    // The include allowlist must NOT ride along on this PATCH.
    expect(body.includedStores).toBeUndefined()
  })

  test('« Remettre l’ordre de départ » patches household with the full aisle order', async ({ page }) => {
    // The aisle order is otherwise reorderable only by dragging, so the reset button
    // is the one mouse/keyboard-reachable write in this panel — and the only handle
    // a test can pull without simulating a pointer drag.
    await page.goto('/settings?tab=liste&sub=shop&focus=aisleOrder')
    const section = page.locator('#operator-panel')
    // The reset now confirms first (2026-09-03 predictability audit — a one-tap
    // factory reset sharing undo's icon, with no confirm, was finding #1).
    await section.getByRole('button', { name: 'Remettre l’ordre de départ' }).click()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      page.locator('.confirm').getByRole('button', { name: 'Remettre l’ordre de départ', exact: true }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { aisleOrder?: string[] }
    expect(Array.isArray(body.aisleOrder)).toBe(true)
    // Reorder-only: the whole orderable set is sent, and 'autres' is never in it
    // (it is pinned last by aisleRanks, and the panel renders it inert).
    expect(body.aisleOrder!.length).toBeGreaterThan(1)
    expect(body.aisleOrder).not.toContain('autres')
    expect(new Set(body.aisleOrder!).size).toBe(body.aisleOrder!.length)
  })
})


// ── folded from config-panels-maison.spec.ts ──────────────────────────────────────────────
test.describe('config-panels-maison', () => {
  // Réglages config panels, Maison (templates, routines, members, chores, schedule, groups). Each test asserts the write fires AND carries the right
  // field: why a settings panel needs that is written out above `panelsReady` in interact.ts.

  test.beforeEach(async ({ page }) => panelsReady(page))

  // ─────────────────────────────────────────────────────────────────────────────
  // Réglages ▸ Maison — « Listes à compléter » (the todo templates) and the routine
  // moment-of-day chip. The templates panel is the heaviest uncovered writer in
  // Réglages: create / rename / delete / reorder / duplicate all POST or PATCH
  // /api/todo-templates, and every one of them is fire-and-forget (`void write(...)`
  // with a swallowed .catch), so nothing on screen changes if the write is lost.
  //
  // The panel is now a ROW PER LIST (name + item count + ✏/🗑); everything that edits
  // one list lives on its own scene, /liste-modele/:id — so the create test stays here
  // and the rename test goes there.

  test('adding a todo template posts it', async ({ page }) => {
    await page.goto('/settings?tab=maison&focus=todoTemplates')
    const section = page.locator('#operator-panel')
    const add = section.getByLabel('Nom de la liste').last()
    await expect(add).toBeVisible()
    await add.fill('Sac de piscine')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('POST', 'todo-templates'), { timeout: 20_000 }),
      add.press('Enter'),
    ])
    const body = JSON.parse(req.postData() || '{}') as { title?: string; items?: unknown[] }
    expect(body.title).toBe('Sac de piscine')
    // A new template starts empty — items is sent, not left undefined, so the server
    // never has to guess (the JSON column is NOT NULL, defaulted '[]').
    expect(body.items).toEqual([])
  })

  test('a list row opens its editor scene', async ({ page }) => {
    await page.goto('/settings?tab=maison&focus=todoTemplates')
    const section = page.locator('#operator-panel')
    // The row says what the list IS without opening anything: its name, and the count
    // it actually lands (tpl1 is 2 plain items + a ref to tpl2's 2 = 4).
    const row = section.getByRole('button', { name: 'Avant de partir', exact: true })
    await expect(row).toBeVisible()
    await expect(section.getByText('4 éléments')).toBeVisible()
    // The ✏ is the door (the name is its mouse-convenience twin) — same scene.
    await section.getByRole('button', { name: 'Modifier — Avant de partir' }).click()
    await expect(page).toHaveURL(/\/liste-modele\/tpl1/)
    // The scene is a LAZY route: 15 s is the first-visit budget (meal-order, kitchen-meal-plan).
    await expect(page.getByLabel('Ajouter un élément')).toBeVisible({ timeout: 15_000 })
    // …and it STAYS. This test's reds were read as a cold compile until 2026-11-05: Réglages
    // stays mounted while the chunk loads, and the ?focus= timer navigated back to it.
    await page.waitForTimeout(400)
    await expect(page).toHaveURL(/\/liste-modele\/tpl1/)
  })

  test('deleting a list template is HELD behind « Annuler » — the row hides at once, the DELETE waits, undo is the same row', async ({ page }) => {
    // It used to DELETE at once and re-POST a copy on undo — a NEW id, so every other
    // list that included this one was left with a dangling ref (2026-11-05, solidify
    // 1.7). Now useDeferredRemoval: nothing is written until the toast commits.
    const deletes: string[] = []
    await page.route('**/api/todo-templates', (route) => {
      if (route.request().method() === 'DELETE') deletes.push(JSON.parse(route.request().postData() || '{}').id)
      return route.fallback()
    })
    await page.goto('/settings?tab=maison&focus=todoTemplates')
    const section = page.locator('#operator-panel')
    const row = section.getByRole('button', { name: 'Avant de partir', exact: true })
    await expect(row).toBeVisible()
    await section.getByRole('button', { name: 'Supprimer — Avant de partir' }).click()
    await expect(row).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Annuler' })).toBeVisible()
    expect(deletes).toEqual([])

    await page.getByRole('button', { name: 'Annuler' }).click()
    await expect(section.getByRole('button', { name: 'Avant de partir', exact: true })).toBeVisible()
    // Proving nothing happened: nothing marks an absence, so give it the time it would have taken.
    await page.waitForTimeout(400)
    expect(deletes).toEqual([])
  })

  test('renaming a todo template patches it by id', async ({ page }) => {
    await page.goto('/liste-modele/tpl1')
    const section = page.locator('.scene')
    // tpl1 is « Avant de partir » in the fixture; the scene's title is an inline
    // editable field. The id must ride along or the rename lands on the wrong list.
    const name = section.getByLabel('Nom de la liste').first()
    await expect(name).toHaveValue('Avant de partir')
    await name.fill('Avant de sortir')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'todo-templates'), { timeout: 20_000 }),
      name.blur(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { id?: string; title?: string }
    expect(body.id).toBe('tpl1')
    expect(body.title).toBe('Avant de sortir')
  })

  test('the routine moment chip patches that routine’s timeOfDay', async ({ page }) => {
    await page.goto('/settings?tab=maison&sub=routines&focus=routines')
    const section = page.locator('#operator-panel')
    // « Matin » (r1) starts timeOfDay 'morning'; the chip cycles
    // anytime → matin → après-midi → soir → anytime, one write per tap. The routineId
    // must ride along — the cue is per-routine, and the panel lists several.
    const chip = section.getByRole('button', { name: /^Moment :/ }).first()
    await expect(chip).toBeVisible()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'routines'), { timeout: 20_000 }),
      chip.click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { routineId?: string; timeOfDay?: string | null }
    expect(body.routineId).toBe('r1')
    // 'morning' is index 0 of ROUTINE_TODS, so one tap advances to the next cue —
    // whatever it is named, it must not stay 'morning' and must not be omitted.
    expect(body).toHaveProperty('timeOfDay')
    expect(body.timeOfDay).not.toBe('morning')
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // Réglages ▸ Maison ▸ « La maisonnée » and Réglages ▸ Système ▸ « Tablettes ».
  // Member admin is the most consequential panel in Réglages (it is operator-only
  // and kiosk-gated for that reason) and had no write test at all; the household
  // name and the tablet label are both blur-committed fields, the shape most prone
  // to saving nothing while looking saved.

  test('adding a member posts name, child flag and colour', async ({ page }) => {
    await page.goto('/settings?tab=maison&sub=members')
    const section = page.locator('#operator-panel')
    const add = section.getByLabel('Nom', { exact: true }).last()
    await expect(add).toBeVisible()
    await add.fill('Mathis')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('POST', 'members'), { timeout: 20_000 }),
      add.press('Enter'),
    ])
    const body = JSON.parse(req.postData() || '{}') as { name?: string; isChild?: boolean; color?: string }
    expect(body.name).toBe('Mathis')
    // A member is created with a colour already chosen — the avatar disc and every
    // face tint downstream read it, so leaving it to the server would flash a
    // default. isChild is sent explicitly rather than inferred.
    expect(typeof body.isChild).toBe('boolean')
    expect(body.color).toBeTruthy()
  })

  test('renaming the maisonnée patches household on blur', async ({ page }) => {
    await page.goto('/settings?tab=maison&sub=members')
    const field = page.locator('#operator-panel').getByLabel('Nom de la maisonnée')
    await expect(field).toHaveValue('Maison Tremblay')
    await field.fill('Famille Tremblay-Roy')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      field.blur(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { name?: string }
    expect(body.name).toBe('Famille Tremblay-Roy')
  })

  // THE SECOND SWEEP, Maison half: see interact.ts. Navigates by SECTION (?tab=&focus=) and
  // scopes to the card's #op-<key> anchor, never to a pill label.

  test('renaming a member patches it by id, keeping colour and child flag', async ({ page }) => {
    await page.goto('/settings?tab=maison&focus=members')
    const card = page.locator('#op-members')
    await card.getByRole('button', { name: 'Modifier la personne' }).first().click()
    const field = card.locator('.member-card--editing').getByLabel('Nom', { exact: true })
    await expect(field).toHaveValue('Maman')
    await field.fill('Maman R.')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'members'), { timeout: 20_000 }),
      field.press('Enter'),
    ])
    const body = JSON.parse(req.postData() || '{}') as { id?: string; name?: string; colour?: string; isChild?: boolean }
    expect(body.id).toBe('m1')
    expect(body.name).toBe('Maman R.')
    // A rename must not silently reset the face: colour + child flag ride along.
    expect(body.colour).toBeTruthy()
    expect(typeof body.isChild).toBe('boolean')
  })

  test('a season seed posts a dated upkeep with its cadence and lead time', async ({ page }) => {
    // The seeds moved to the Tâches view with the rest of the browsing, behind a button in its action row.
    await page.goto('/board?view=taches')
    await page.locator('.tasks-view__actions').getByRole('button', { name: 'Idées de saison' }).click()
    const card = page.locator('.season-seeds')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('POST', 'tasks'), { timeout: 20_000 }),
      card.getByRole('button', { name: /Poser les pneus/ }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { kind?: string; title?: string; at?: number; recur?: unknown; leadSeconds?: number }
    expect(body.kind).toBe('upkeep')
    expect(body.title).toBe('Poser les pneus d’hiver / d’été')
    expect(typeof body.at).toBe('number')
    expect(body.recur).toEqual({ freq: 'monthly', interval: 6 })
    // A-6: an annual ritual gets a week-scale « Bientôt » — three weeks for the tires.
    expect(body.leadSeconds).toBe(3 * 7 * 86_400)
  })

  // A TimeField (components/TimeField.tsx) is a group of two selects named by its label.
  async function setTime(form: Locator, label: string, h: number, m: number) {
    const group = form.getByRole('group', { name: label, exact: true })
    await group.getByRole('combobox', { name: 'Heure' }).selectOption(String(h))
    await group.getByRole('combobox', { name: 'Minute' }).selectOption(String(m))
  }

  test('a new work-hours block posts the member, the minutes and holdsCar', async ({ page }) => {
    await page.goto('/settings?tab=maison&focus=schedule')
    await page.locator('#op-schedule').getByRole('button', { name: 'Ajouter un horaire' }).click()
    const form = page.locator('.operator__inline-form').last()
    await form.getByRole('button', { name: 'Papa', exact: true }).click()
    await setTime(form, 'De', 8, 0)
    await setTime(form, 'à', 16, 30)
    const [req] = await Promise.all([
      page.waitForRequest(isApi('POST', 'schedule'), { timeout: 20_000 }),
      form.getByRole('button', { name: 'Ajouter', exact: true }).click(),
    ])
    const body = JSON.parse(req.postData() || '{}') as { memberId?: string; startMin?: number; endMin?: number; weekdays?: number[]; holdsCar?: boolean }
    expect(body.memberId).toBe('m2')
    // Minutes since midnight, not "HH:MM" — the car planner does arithmetic on these.
    expect(body.startMin).toBe(8 * 60)
    expect(body.endMin).toBe(16 * 60 + 30)
    expect(Array.isArray(body.weekdays)).toBe(true)
    expect(typeof body.holdsCar).toBe('boolean')
  })

  test('deleting a cercle group confirms first, then deletes it by id', async ({ page }) => {
    await page.route('**/api/cercle**', (route) =>
      route.request().method() === 'GET' && new URL(route.request().url()).pathname === '/api/cercle'
        ? route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              contacts: [],
              links: [],
              members: [],
              groups: [{ id: 'g1', name: 'Les cousins', kind: 'family', colour: null, memberKeys: [] }],
            }),
          })
        : route.fallback(),
    )
    await page.goto('/settings?tab=maison&focus=cercleGroups')
    const card = page.locator('#op-cercleGroups')
    await card.getByRole('button', { name: 'Supprimer le groupe — Les cousins' }).click()
    // A heavy delete: the confirm dialog, not the undo toast.
    const dialog = page.locator('.confirm')
    await expect(dialog).toBeVisible()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('DELETE', 'cercle-groups'), { timeout: 20_000 }),
      dialog.getByRole('button', { name: /^(Supprimer|Confirmer)$/ }).click(),
    ])
    expect(JSON.parse(req.postData() || '{}')).toMatchObject({ id: 'g1' })
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // THE LAST TWO, closed 2026-09-09 (REVIEW-PASS.md's final open box).
  //
  // Both had stood as "needs a richer harness than a body assertion". Neither did — and
  // the note explaining why was itself wrong about the mechanism: the photo upload was
  // filed as "a multipart POST the mock can't shape without a real file", but
  // `uploadMedia` POSTs a RAW BLOB (lib/uploadMedia.ts), and Playwright synthesises a
  // file from a Buffer. The blocker was a description, not a limitation. Grep the claim.

  test('deleting a member asks first, says what is lost, and only then DELETEs by id', async ({ page }) => {
    let deletes = 0
    await page.route('**/api/members**', async (route) => {
      if (route.request().method() !== 'DELETE') return route.fallback()
      deletes += 1
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    await page.goto('/settings?tab=maison&focus=members')
    const card = page.locator('#op-members')
    await card.getByRole('button', { name: 'Supprimer la personne' }).first().click()

    // This is a CASCADE (their routines go; rendez-vous and tâches detach), so it is
    // confirm-gated rather than undo-gated. Two halves, and the first is the one that
    // actually protects someone: backing out must send nothing at all.
    const dialog = page.locator('.confirm')
    await expect(dialog).toBeVisible()
    // …and the dialog must NAME the loss — `confirmCopy.test.ts` owns that rule for the
    // string; this proves the string is what reaches the screen.
    await expect(dialog.locator('.confirm__msg')).toContainText('routines')
    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect(dialog).toHaveCount(0)
    expect(deletes, 'cancelling a cascade must not send the DELETE').toBe(0)

    await card.getByRole('button', { name: 'Supprimer la personne' }).first().click()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('DELETE', 'members'), { timeout: 20_000 }),
      page.locator('.confirm').getByRole('button', { name: 'Supprimer la personne' }).click(),
    ])
    expect(JSON.parse(req.postData() || '{}')).toMatchObject({ id: 'm1' })
  })
})


// ── folded from config-panels-system.spec.ts ──────────────────────────────────────────────
test.describe('config-panels-system', () => {
  // Réglages config panels, Système (tablets, guest links, AI, photos). Each test asserts the write fires AND carries the right
  // field: why a settings panel needs that is written out above `panelsReady` in interact.ts.

  test.beforeEach(async ({ page }) => panelsReady(page))

  test('renaming a paired tablet patches it by id', async ({ page }) => {
    await page.goto('/settings?tab=settings&sub=tablets')
    const section = page.locator('#operator-panel')
    // The pairing form above uses the same field label, so scope to the paired list.
    const list = section.locator('.operator__section', { hasText: 'Tablettes jumelées' })
    await list.getByRole('button', { name: 'Renommer la tablette' }).first().click()
    const field = list.getByLabel('Nom de la tablette')
    await expect(field).toBeVisible()
    await field.fill('Tablette du salon')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'pair/devices'), { timeout: 20_000 }),
      field.press('Enter'),
    ])
    const body = JSON.parse(req.postData() || '{}') as { id?: string; label?: string }
    // The id must ride along: a household can have several tablets, and the panel
    // renders them as identical rows.
    expect(body.id).toBe('d1')
    expect(body.label).toBe('Tablette du salon')
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // THE SECOND SWEEP (2026-09-08). Re-measured after the 28 → 14 merge: of the 17
  // panels that write, these nine still asserted nothing — a settings card commits
  // optimistically, so each read « saved » whether or not its write ever left.
  // Every test below navigates by SECTION (?tab=&focus=, the address that survives a
  // pill reshuffle) and scopes to the card's #op-<key> anchor, never to a pill label.
  // Each was run against a planted bug (the id dropped from the body, the endpoint
  // misspelled) and seen to fail before it was trusted.
  //
  // Deferred deletes (a device revoke, a photo) HOLD their write behind the undo
  // toast; the test asserts the hold (nothing sent), then fires `pagehide` — the
  // teardown flush every held write commits on (lib/toast) — and asserts the write.
  // ─────────────────────────────────────────────────────────────────────────────

  const flushHeldWrites = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('pagehide')))

  test('revoking a paired tablet is held behind the undo, then posts revokeId on teardown', async ({ page }) => {
    let posts = 0
    await page.goto('/settings?tab=settings&focus=devices')
    await page.route('**/api/pair/devices**', async (route) => {
      if (route.request().method() === 'GET') return route.fallback()
      posts += 1
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    const card = page.locator('#op-devices')
    await card.getByRole('button', { name: 'Révoquer' }).first().click()
    await expect(page.locator('.undo-toast')).toBeVisible()
    // Held: a mis-tap must cost nothing, so nothing has left yet.
    expect(posts).toBe(0)
    const [req] = await Promise.all([page.waitForRequest(isApi('POST', 'pair/devices'), { timeout: 20_000 }), flushHeldWrites(page)])
    expect(JSON.parse(req.postData() || '{}')).toMatchObject({ revokeId: 'd1' })
  })

  test('revoking a live guest link posts revokeId (the token dies at once)', async ({ page }) => {
    await page.route('**/api/guest-links**', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              links: [{ id: 'l1', kind: 'sitter', target_key: null, standing: 0, label: 'Mamie', created_at: BASE, expires_at: BASE + 86_400 }],
            }),
          })
        : route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }),
    )
    await page.goto('/settings?tab=settings&focus=guestLinks')
    const list = page.locator('.operator__guest-links')
    await expect(list).toBeVisible()
    const [req] = await Promise.all([
      page.waitForRequest(isApi('POST', 'guest-links'), { timeout: 20_000 }),
      list.getByRole('button', { name: 'Révoquer' }).first().click(),
    ])
    expect(JSON.parse(req.postData() || '{}')).toMatchObject({ revokeId: 'l1' })
  })

  // A withdrawal that failed used to say nothing: the button came back and the link still
  // opened (2027-01-01). `answer.next` is what the next withdrawal gets.
  async function sharedOut(page: Page, first: number | 'abort') {
    const answer = { next: first }
    let links = ['Mamie', 'Voisine'].map((label, i) => ({ id: `l${i + 1}`, kind: 'sitter', target_key: null, standing: 0, label, created_at: BASE, expires_at: BASE + 86_400 }))
    let shares = [{ id: 's1', kind: 'recipe', label: 'Pâté chinois', createdAt: BASE, expiresAt: null }]
    for (const path of ['guest-links', 'share']) {
      await page.route(
        (url) => url.pathname === `/api/${path}`,
        (route) => {
          const req = route.request()
          if (req.method() === 'GET') return route.fulfill({ json: path === 'share' ? { shares } : { links } })
          if (answer.next === 'abort') return route.abort('internetdisconnected')
          const { id, revokeId } = req.postDataJSON() as { id?: string; revokeId?: string }
          // 404 = someone else already withdrew it: it is gone from the next read too.
          if (answer.next === 200 || answer.next === 404) {
            links = links.filter((l) => l.id !== revokeId)
            shares = shares.filter((s) => s.id !== id)
          }
          return route.fulfill({ status: answer.next, json: answer.next === 200 ? { ok: true } : { error: 'panne' } })
        },
      )
    }
    await page.goto('/settings?tab=settings&focus=guestLinks')
    const list = page.locator('.operator__guest-links')
    const row = (label: string) => list.locator('li', { hasText: label })
    const button = (label: string) => row(label).getByRole('button', { name: 'Révoquer' })
    const failed = list.getByRole('alert').filter({ hasText: 'Pas enregistré — réessaie.' })
    const revoked = list.getByText('Lien révoqué')
    const confirm = () => page.locator('.confirm').getByRole('button', { name: 'Révoquer' }).click()
    await expect(button('Mamie')).toBeVisible({ timeout: 15_000 })
    await expect(button('Pâté chinois')).toBeVisible()
    return { answer, list, row, button, failed, revoked, confirm }
  }

  for (const [what, how] of [['a 500', 500], ['no network', 'abort']] as const) {
    test(`a guest link whose revoke meets ${what} says so, and the retry works`, async ({ page }) => {
      const s = await sharedOut(page, how)
      await s.button('Mamie').click()
      await expect(s.failed).toBeVisible()
      await expect(s.list.getByText('panne')).toHaveCount(0)
      await expect(s.revoked).toHaveCount(0)
      await expect(s.button('Mamie')).toBeEnabled()
      s.answer.next = 200
      await s.button('Mamie').click()
      await expect(s.revoked).toBeVisible()
      await expect(s.failed).toHaveCount(0)
      await expect(s.row('Mamie')).toHaveCount(0)
    })
  }

  test('« Lien révoqué » does not outlive a second revoke that failed', async ({ page }) => {
    const s = await sharedOut(page, 200)
    await s.button('Mamie').click()
    await expect(s.revoked).toBeVisible()
    await expect(s.row('Mamie')).toHaveCount(0)
    s.answer.next = 500
    await s.button('Voisine').click()
    await expect(s.failed).toBeVisible()
    await expect(s.revoked).toHaveCount(0)
    await expect(s.button('Voisine')).toBeEnabled()
  })

  test('a shared copy whose withdrawal fails says so, and its row stays', async ({ page }) => {
    const s = await sharedOut(page, 500)
    await s.button('Pâté chinois').click()
    await s.confirm()
    await expect(s.failed).toBeVisible()
    await expect(s.list.getByText('panne')).toHaveCount(0)
    await expect(s.button('Pâté chinois')).toBeEnabled()
  })

  test('a shared copy already gone (404) leaves the list without an error', async ({ page }) => {
    const s = await sharedOut(page, 404)
    await s.button('Pâté chinois').click()
    await s.confirm()
    await expect(s.row('Pâté chinois')).toHaveCount(0)
    await expect(s.button('Mamie')).toBeEnabled()
    await expect(s.failed).toHaveCount(0)
  })

  for (const width of [320, 390, 820]) {
    test(`the failed-revoke line fits at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      const s = await sharedOut(page, 500)
      await s.button('Mamie').click()
      await expect(s.failed).toBeVisible()
      const line = await boxOf(s.failed)
      const list = await boxOf(s.list)
      expect(line.x).toBeGreaterThanOrEqual(list.x - 1)
      expect(line.x + line.width).toBeLessThanOrEqual(Math.min(width, list.x + list.width + 1))
      // The box is as wide as its column whatever it holds: the words must fit inside it.
      expect(await s.failed.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    })
  }

  test('the sitter info block patches household with the typed fields', async ({ page }) => {
    // The block seeds itself from a mount fetch, so wait for that to land before
    // typing: the field must hold what we typed at the moment we save, not whatever
    // the seed put there. (The product no longer clobbers a keystroke either — see
    // `typed` in ShareInfoEditor — but a spec that types into a half-loaded form is
    // testing the race, not the write.)
    const seeded = page.waitForResponse((r) => r.url().includes('/api/household') && r.request().method() === 'GET')
    await page.goto('/settings?tab=settings&focus=guestLinks')
    await seeded
    const card = page.locator('.operator__section', { hasText: 'Infos à partager' })
    const wifi = card.getByLabel('Réseau Wi-Fi')
    await wifi.fill('Maison-5G')
    await expect(wifi).toHaveValue('Maison-5G')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
      card.getByRole('button', { name: 'Enregistrer' }).click(),
    ])
    expect(JSON.parse(req.postData() || '{}')).toMatchObject({ wifiSsid: 'Maison-5G' })
  })

  test('a keystroke typed while the sitter block is still loading survives the seed', async ({ page }) => {
    // The block starts EMPTY and fills itself from a mount fetch. Hold that fetch open,
    // type into the field the way a fast operator on a slow phone would, THEN let the
    // household answer: the seed must not overwrite what was typed — or the save would
    // PATCH the value the operator thought they had replaced. Found on CI 2026-09-08,
    // where the runner is slow enough to lose the race every time (green locally).
    let release = () => {}
    const held = new Promise<void>((r) => (release = r))
    await page.route('**/api/household**', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      await held
      return route.fallback()
    })
    await page.goto('/settings?tab=settings&focus=guestLinks')
    const wifi = page.locator('.operator__section', { hasText: 'Infos à partager' }).getByLabel('Réseau Wi-Fi')
    await wifi.fill('Maison-5G')
    release()
    await page.waitForResponse((r) => r.url().includes('/api/household') && r.request().method() === 'GET')
    await expect(wifi, 'the seed clobbered a keystroke').toHaveValue('Maison-5G')
  })

  // Four facts already stored. Saving one of them must never cost the other three
  // (2026-12-26): the block PATCHed all four, blank when the read had failed.
  const STORED = { wifiSsid: 'Tremblay', wifiPassword: 'bleuet-42', houseRules: 'Pas de souliers', binDay: 'Mardi' }
  // `gate` is awaited before each GET answers, and says whether it answers or fails.
  async function shareInfo(page: Page, opts: { gate?: () => Promise<boolean> | boolean; patchStatus?: number } = {}) {
    await page.route('**/api/household**', async (route) => {
      if (route.request().method() !== 'GET') {
        return opts.patchStatus
          ? route.fulfill({ status: opts.patchStatus, contentType: 'application/json', body: '{"error":"panne"}' })
          : route.fallback()
      }
      const up = opts.gate ? await opts.gate() : true
      return up
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...ROUTES.household, ...STORED }) })
        : route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"panne"}' })
    })
    await page.goto('/settings?tab=settings&focus=guestLinks')
    const card = page.locator('.operator__section', { hasText: 'Infos à partager' })
    const field = {
      wifi: card.getByLabel('Réseau Wi-Fi'),
      password: card.getByLabel('Mot de passe Wi-Fi'),
      bin: card.getByLabel('Jour des poubelles'),
      rules: card.getByLabel('Règles de la maison'),
    }
    const save = async () => {
      const [req] = await Promise.all([
        page.waitForRequest(isApi('PATCH', 'household'), { timeout: 20_000 }),
        card.getByRole('button', { name: 'Enregistrer' }).click(),
      ])
      return JSON.parse(req.postData() || '{}') as unknown
    }
    return { card, field, save }
  }

  test('editing one sitter fact patches that key alone', async ({ page }) => {
    const { card, field, save } = await shareInfo(page)
    await expect(field.password).toHaveValue(STORED.wifiPassword)
    await field.bin.fill('Jeudi')
    expect(await save()).toEqual({ binDay: 'Jeudi' })
    // The next save carries the next edit, not the one that already landed.
    await expect(card.getByRole('button', { name: 'Enregistré' })).toBeVisible()
    await field.rules.fill('Pas d’écran')
    expect(await save()).toEqual({ houseRules: 'Pas d’écran' })
  })

  test('typing before a slow sitter seed keeps the keystroke and still fills the other three', async ({ page }) => {
    let release = () => {}
    const held = new Promise<boolean>((r) => (release = () => r(true)))
    const { field, save } = await shareInfo(page, { gate: () => held })
    await field.wifi.fill('Maison-5G')
    release()
    await expect(field.password).toHaveValue(STORED.wifiPassword)
    await expect(field.bin).toHaveValue(STORED.binDay)
    await expect(field.rules).toHaveValue(STORED.houseRules)
    await expect(field.wifi).toHaveValue('Maison-5G')
    expect(await save()).toEqual({ wifiSsid: 'Maison-5G' })
  })

  test('a failed sitter read offers the retry, never four blank fields', async ({ page }) => {
    let up = false
    const { card, field } = await shareInfo(page, { gate: () => up })
    const retry = card.getByRole('button', { name: 'Réessayer' })
    await expect(retry).toBeVisible({ timeout: 20_000 })
    await expect(field.wifi).toHaveCount(0)
    up = true
    await retry.click()
    await expect(field.wifi).toHaveValue(STORED.wifiSsid)
    await expect(field.password).toHaveValue(STORED.wifiPassword)
    await expect(field.bin).toHaveValue(STORED.binDay)
    await expect(field.rules).toHaveValue(STORED.houseRules)
    await expect(retry).toHaveCount(0)
  })

  test('text typed before the sitter read fails stays on screen, beside the retry', async ({ page }) => {
    let release = () => {}
    const held = new Promise<boolean>((r) => (release = () => r(false)))
    const { card, field, save } = await shareInfo(page, { gate: () => held })
    await field.wifi.fill('Maison-5G')
    release()
    await expect(card.getByRole('button', { name: 'Réessayer' })).toBeVisible({ timeout: 20_000 })
    await expect(field.wifi).toHaveValue('Maison-5G')
    expect(await save()).toEqual({ wifiSsid: 'Maison-5G' })
  })

  test('a sitter fact emptied on purpose is sent as an empty string', async ({ page }) => {
    const { field, save } = await shareInfo(page)
    await expect(field.password).toHaveValue(STORED.wifiPassword)
    await field.password.fill('')
    expect(await save()).toEqual({ wifiPassword: '' })
  })

  test('a refused sitter save says so, keeps the text, and fits a 320px phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    const { card, field, save } = await shareInfo(page, { patchStatus: 500 })
    await expect(field.rules).toHaveValue(STORED.houseRules)
    await field.rules.fill('Pas de souliers, pas d’écran')
    await save()
    const error = card.getByRole('alert')
    await expect(error).toContainText('Pas enregistré')
    await expect(field.rules).toHaveValue('Pas de souliers, pas d’écran')
    const box = await boxOf(error)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await field.rules.press('End')
    await field.rules.pressSequentially('.')
    await expect(error).toHaveCount(0)
  })

  test('« Tester l’IA » probes the binding with a POST (never a queued write)', async ({ page }) => {
    await page.route('**/api/ai-test**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ checks: [] }) }),
    )
    await page.goto('/settings?tab=settings&focus=aiLog')
    await Promise.all([
      page.waitForRequest(isApi('POST', 'ai-test'), { timeout: 20_000 }),
      page.getByRole('button', { name: 'Tester l’IA' }).click(),
    ])
  })

  test('« Vider le journal » DELETEs the AI error log', async ({ page }) => {
    await page.route('**/api/ai-errors**', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ errors: [{ id: 'e1', feature: 'capture', message: 'boom', created_at: BASE }] }),
          })
        : route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }),
    )
    await page.goto('/settings?tab=settings&focus=aiLog')
    const card = page.locator('#op-aiLog')
    await expect(card.locator('.ai-log__row')).toHaveCount(1)
    await Promise.all([
      page.waitForRequest(isApi('DELETE', 'ai-errors'), { timeout: 20_000 }),
      card.getByRole('button', { name: 'Vider le journal' }).click(),
    ])
  })

  test('removing a household photo is held behind the undo, then DELETEs by id on teardown', async ({ page }) => {
    const deletes: string[] = []
    await page.route('**/api/photos**', (route) => {
      const m = route.request().method()
      if (m === 'GET')
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ photos: [{ id: 'p1', key: 'k1', created_at: BASE }] }),
        })
      deletes.push(route.request().postData() || '')
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    await page.goto('/settings?tab=settings&focus=photos')
    const card = page.locator('#op-photos')
    await expect(card.locator('.photo-grid__item')).toHaveCount(1)
    await card.getByRole('button', { name: 'Supprimer' }).first().click()
    await expect(page.locator('.undo-toast')).toBeVisible()
    expect(deletes).toEqual([])
    await Promise.all([page.waitForRequest(isApi('DELETE', 'photos'), { timeout: 20_000 }), flushHeldWrites(page)])
    expect(JSON.parse(deletes[0] || '{}')).toMatchObject({ id: 'p1' })
  })

  // The photo half of « THE LAST TWO » (the note is in journey-settings.spec.ts).

  /** The smallest real PNG: 1×1, so `resizeImage` has actual pixels to decode. */
  const PNG_1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )

  test('adding a photo uploads the blob to photos', async ({ page }) => {
    await page.goto('/settings?tab=settings&focus=photos')
    const card = page.locator('#op-photos')
    const [req] = await Promise.all([
      page.waitForRequest(isApi('POST', 'photos'), { timeout: 20_000 }),
      card.locator('input[type="file"]').setInputFiles({ name: 'frigo.png', mimeType: 'image/png', buffer: PNG_1x1 }),
    ])
    // The body is the resized image itself, not a JSON envelope — so the assertion is
    // that real bytes went up. An empty POST is exactly what a broken resize produces.
    expect((req.postDataBuffer() ?? Buffer.alloc(0)).byteLength, 'the upload sent no bytes').toBeGreaterThan(0)
  })
})


// ─────────────────────────── a list that did not load ───────────────────────────
test.describe('settings lists say when they did not load', () => {
  // Réglages flattened each read to `data?.x ?? []`, so a failed one read « Aucune tablette
  // jumelée. » and live guest links vanished with their « Révoquer » (2026-12-26).
  test.beforeEach(async ({ page }) => panelsReady(page))

  type Answer = 'fail' | 'hold' | object
  /** Answer GET /api/<path>; `set` changes what the next GET gets. Writes fall through. */
  async function stubGet(page: Page, path: string, first: Answer) {
    let answer = first
    await page.route(
      (url) => url.pathname === `/api/${path}`,
      (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        if (answer === 'hold') return // never answered: the read stays in flight
        return answer === 'fail' ? route.fulfill({ status: 500, json: { error: 'panne' } }) : route.fulfill({ json: answer })
      },
    )
    return { set: (next: Answer) => (answer = next) }
  }

  const LINK = { id: 'l1', kind: 'sitter', target_key: null, standing: 0, label: 'Mamie', created_at: BASE, expires_at: BASE + 86_400 }
  const SHARE = { id: 's1', kind: 'recipe', label: 'Pâté chinois', createdAt: BASE, expiresAt: null }

  // `stays` = the control that does not depend on the list, so it survives every state.
  const LISTS = [
    { path: 'pair/devices', focus: 'devices', tab: 'settings', rows: ROUTES['pair/devices'], none: { devices: [] }, row: 'Tablette cuisine', empty: 'Aucune tablette jumelée.', stays: null },
    { path: 'events', focus: 'events', tab: 'board', rows: ROUTES.events, none: { events: [] }, row: (ROUTES.events as { events: { title: string }[] }).events[0]!.title, empty: 'Aucun rendez-vous à venir.', stays: '.operator__add' },
    { path: 'routines', focus: 'routines', tab: 'maison', rows: ROUTES.routines, none: { routines: [] }, row: (ROUTES.routines as { routines: { name: string }[] }).routines[0]!.name, empty: 'Aucune routine encore', stays: '.operator__add' },
    { path: 'todo-templates', focus: 'todoTemplates', tab: 'maison', rows: ROUTES['todo-templates'], none: { templates: [] }, row: 'Avant de partir', empty: 'Aucune liste pour l’instant.', stays: 'form.edit-field' },
    { path: 'members', focus: 'members', tab: 'maison', rows: ROUTES.members, none: { members: [] }, row: 'Maman', empty: 'Bienvenue ! Trois petites étapes', stays: '.operator__pets-add' },
  ]

  for (const l of LISTS) {
    const open = async (page: Page) => {
      await page.goto(`/settings?tab=${l.tab}&focus=${l.focus}`)
      const card = page.locator(`#op-${l.focus}`)
      await expect(card.getByRole('heading', { level: 2 })).toBeVisible({ timeout: 15_000 })
      return card
    }

    test(`${l.path}: a failed read offers « Réessayer », never the empty line, and the retry brings the rows`, async ({ page }) => {
      const api = await stubGet(page, l.path, 'fail')
      const card = await open(page)
      const retry = card.getByRole('button', { name: 'Réessayer' })
      await expect(retry).toBeVisible({ timeout: 20_000 })
      await expect(card.getByText(l.empty)).toHaveCount(0)
      if (l.stays) await expect(card.locator(l.stays)).toBeVisible()
      api.set(l.rows as object)
      await retry.click()
      await expect(card.getByText(l.row).first()).toBeVisible()
      await expect(retry).toHaveCount(0)
    })

    test(`${l.path}: a read in flight shows the rows’ shape, an empty answer shows the empty line`, async ({ page }) => {
      const api = await stubGet(page, l.path, 'hold')
      const card = await open(page)
      // .first(): the members card also holds the pets list, which waits on its own read.
      await expect(card.locator('.skeleton').first()).toBeVisible()
      await expect(card.getByText(l.empty)).toHaveCount(0)
      if (l.stays) await expect(card.locator(l.stays)).toBeVisible()
      api.set(l.none)
      await page.reload()
      await expect(card.getByText(l.empty)).toBeVisible({ timeout: 15_000 })
      await expect(card.locator('.skeleton')).toHaveCount(0)
      await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
    })
  }

  test('one failed read leaves the section beside it alone', async ({ page }) => {
    await stubGet(page, 'routines', 'fail')
    await page.goto('/settings?tab=maison&focus=routines')
    await expect(page.locator('#op-routines').getByRole('button', { name: 'Réessayer' })).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('#op-todoTemplates').getByText('Avant de partir')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Réessayer' })).toHaveCount(1)
  })

  test('a failed refetch keeps the rows already on screen', async ({ page }) => {
    const api = await stubGet(page, 'pair/devices', ROUTES['pair/devices'] as object)
    await page.goto('/settings?tab=settings&focus=devices')
    const card = page.locator('#op-devices')
    await expect(card.getByText('Tablette cuisine')).toBeVisible({ timeout: 15_000 })
    api.set('fail')
    // The rename's own invalidate is the refetch; wait out its two retries (three 500s).
    let failures = 0
    const failed = page.waitForResponse(
      (r) => isApi('GET', 'pair/devices')(r.request()) && r.status() === 500 && ++failures === 3,
      { timeout: 20_000 },
    )
    await card.getByRole('button', { name: 'Renommer la tablette' }).click()
    await card.getByLabel('Nom de la tablette').fill('Tablette du salon')
    await card.getByLabel('Nom de la tablette').press('Enter')
    await failed
    await expect(card.getByText('Tablette du salon')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
  })

  const openShared = async (page: Page) => {
    await page.goto('/settings?tab=settings&focus=guestLinks')
    await expect(page.locator('#op-guestLinks')).toBeVisible({ timeout: 15_000 })
    return page.locator('.operator__guest-links')
  }

  test('guest links: a failed read keeps the heading and the copies, and one retry brings « Révoquer »', async ({ page }) => {
    const links = await stubGet(page, 'guest-links', 'fail')
    await stubGet(page, 'share', { shares: [SHARE] })
    const list = await openShared(page)
    const retry = list.getByRole('button', { name: 'Réessayer' })
    await expect(retry).toBeVisible({ timeout: 20_000 })
    await expect(list.getByRole('heading', { name: 'Ce que j’ai partagé' })).toBeVisible()
    await expect(list.getByText('Pâté chinois')).toBeVisible()
    expect(await list.locator('ul > :not(li)').count(), 'a <ul> holds only <li>').toBe(0)
    links.set({ links: [LINK] })
    await retry.click()
    // A copy's button reads « Révoquer » too: it is the live link's own that must be back.
    await expect(list.locator('li', { hasText: 'Mamie' }).getByRole('button', { name: 'Révoquer' })).toBeVisible()
    await expect(retry).toHaveCount(0)
  })

  test('guest links: two failed reads share one retry, which asks for both', async ({ page }) => {
    const links = await stubGet(page, 'guest-links', 'fail')
    const shares = await stubGet(page, 'share', 'fail')
    const list = await openShared(page)
    const retry = list.getByRole('button', { name: 'Réessayer' })
    await expect(retry).toHaveCount(1, { timeout: 20_000 })
    links.set({ links: [LINK] })
    shares.set({ shares: [SHARE] })
    await retry.click()
    await expect(list.getByText('Mamie')).toBeVisible()
    await expect(list.getByText('Pâté chinois')).toBeVisible()
  })

  test('guest links: nothing shared renders nothing', async ({ page }) => {
    await stubGet(page, 'guest-links', { links: [] })
    await stubGet(page, 'share', { shares: [] })
    const answered = Promise.all(
      ['guest-links', 'share'].map((p) => page.waitForResponse((r) => isApi('GET', p)(r.request()), { timeout: 20_000 })),
    )
    const list = await openShared(page)
    await answered
    await expect(list).toHaveCount(0)
  })

  test('the failed lists fit a 320px phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await stubGet(page, 'pair/devices', 'fail')
    await stubGet(page, 'guest-links', 'fail')
    await stubGet(page, 'share', { shares: [SHARE] })
    const list = await openShared(page)
    for (const card of [page.locator('#op-devices'), list]) {
      const retry = card.getByRole('button', { name: 'Réessayer' })
      await expect(retry).toBeVisible({ timeout: 20_000 })
      const box = await boxOf(card.locator('.load-error'))
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })

  // ── editors that save the WHOLE list ──
  // Each fell back to its built-in defaults when its read had not answered, stayed editable,
  // and the next edit saved defaults + that edit over what the household had (2026-12-27).
  const HOUSEHOLD = ROUTES.household as object
  const TAGS = ROUTES['recipe-tags'] as object
  const addWith = (label: string, value: string) => async (card: Locator) => {
    await card.getByLabel(label).fill(value)
    await card.getByLabel(label).press('Enter')
  }
  const names = (v: unknown) => (v as { name: string }[]).map((x) => x.name)
  // `mine` = in the saved body only if the household's own entries survived; `row` = what
  // the card shows of them; `first` = what a household that never saved this one sees.
  const EDITORS: {
    focus: string
    tab: string
    path: string
    own: object
    none: object
    row: (card: Locator) => Locator
    first: (card: Locator) => Locator
    edit: (card: Locator) => Promise<void>
    saved: (body: Record<string, unknown>) => unknown
    mine: unknown
    fresh: unknown
  }[] = [
    {
      focus: 'recipeTags',
      tab: 'kitchen',
      path: 'recipe-tags',
      own: { ...TAGS, presets: ['Boîte à lunch', 'BBQ'], used: [] },
      none: { ...TAGS, presets: [], used: [] },
      row: (c) => c.getByText('Boîte à lunch', { exact: true }),
      first: (c) => c.getByText('végé', { exact: true }),
      edit: addWith('Ajouter une pastille…', 'Du jeudi'),
      saved: (b) => b.presets,
      mine: ['Boîte à lunch', 'BBQ', 'Du jeudi'],
      fresh: ['rapide', 'végé', 'préféré', 'dessert', 'soupe', 'four', 'Du jeudi'],
    },
    {
      focus: 'recipePills',
      tab: 'kitchen',
      path: 'recipe-tags',
      own: { ...TAGS, pills: [{ k: 'fast' }, { id: 'c1', label: 'Du jeudi', rules: [{ field: 'favorite' }] }] },
      none: TAGS,
      row: (c) => c.getByText('Du jeudi', { exact: true }),
      first: (c) => c.locator('.pill-admin__row').nth(5),
      edit: (c) => c.getByRole('button', { name: 'Masquer' }).first().click(),
      saved: (b) => (b.setPills as { k?: string; id?: string; off?: boolean }[]).map((p) => (p.k ?? p.id) + (p.off ? ' off' : '')),
      mine: ['fast off', 'c1'],
      fresh: ['cookable off', 'useSoon', 'fast', 'neglected', 'favorites', 'recent'],
    },
    {
      focus: 'cars',
      tab: 'maison',
      path: 'household',
      own: { ...HOUSEHOLD, cars: [{ id: 'v1', name: 'Fourgonnette', color: '#5891AC' }] },
      none: HOUSEHOLD,
      row: (c) => c.locator('input[value="Fourgonnette"]'),
      first: (c) => c.locator('input[value="L’auto"]'),
      edit: addWith('Ajouter un véhicule…', 'Vélo cargo'),
      saved: (b) => names(b.cars),
      mine: ['Fourgonnette', 'Vélo cargo'],
      fresh: ['L’auto', 'Vélo cargo'],
    },
    {
      focus: 'reserveLocations',
      tab: 'kitchen',
      path: 'household',
      own: { ...HOUSEHOLD, reserveLocations: [{ id: 'r1', name: 'Chambre froide', color: '#5891AC' }] },
      none: HOUSEHOLD,
      row: (c) => c.locator('input[value="Chambre froide"]'),
      first: (c) => c.locator('input[value="Congélateur"]'),
      edit: addWith('Ajouter un emplacement…', 'Cave'),
      saved: (b) => names(b.reserveLocations),
      mine: ['Chambre froide', 'Cave'],
      fresh: ['Garde-manger', 'Congélateur', 'Cave'],
    },
    {
      focus: 'aisleOrder',
      tab: 'liste',
      path: 'household',
      own: { ...HOUSEHOLD, aisleOrder: [...AISLE_IDS].reverse() },
      none: HOUSEHOLD,
      row: (c) => c.locator('.aisle-order__row').first(),
      first: (c) => c.locator('.aisle-order__row').first(),
      edit: (c) => c.locator('[data-dnd-grip]').first().press('ArrowDown'),
      saved: (b) => b.aisleOrder,
      mine: swapFirst([...AISLE_IDS].reverse()),
      fresh: swapFirst(AISLE_IDS),
    },
    {
      focus: 'mealSlots',
      tab: 'kitchen',
      path: 'household',
      own: { ...HOUSEHOLD, mealHidden: ['snack'] },
      none: HOUSEHOLD,
      row: (c) => c.getByRole('button', { name: 'Masqué' }),
      first: (c) => c.getByRole('button', { name: 'Affiché' }).nth(4),
      edit: (c) => c.getByRole('button', { name: 'Affiché' }).first().click(),
      saved: (b) => b.mealHidden,
      mine: ['snack', 'breakfast'],
      fresh: ['breakfast'],
    },
    {
      focus: 'measureColors',
      tab: 'kitchen',
      path: 'household',
      own: { ...HOUSEHOLD, measureColors: { 'unit:cup': '#112233' } },
      none: HOUSEHOLD,
      row: (c) => c.locator('input[type="color"][value="#112233"]'),
      first: (c) => c.locator('input[type="color"]').first(),
      edit: async (c) => {
        const pick = c.getByLabel('c. à thé (autre quantité)')
        await pick.focus()
        // Not fill(): it fires `change` in the same tick as `input`, before React has painted
        // the pick, so the old colour comes back. A real picker fires it when it closes.
        await pick.evaluate((el: HTMLInputElement) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '#445566')
          el.dispatchEvent(new Event('input', { bubbles: true }))
        })
        await expect(pick).toHaveValue('#445566')
        await pick.blur()
      },
      saved: (b) => b.measureColors,
      mine: { 'unit:cup': '#112233', 'unit:tsp': '#445566' },
      fresh: { 'unit:tsp': '#445566' },
    },
  ]

  for (const e of EDITORS) {
    const open = async (page: Page) => {
      await page.goto(`/settings?tab=${e.tab}&focus=${e.focus}`)
      const card = page.locator(`#op-${e.focus}`)
      await expect(card.getByRole('heading', { level: 2 })).toBeVisible({ timeout: 15_000 })
      return card
    }
    /** Every control of the card but the heading's help, « Réessayer » and the measures' sample line. */
    const controls = (card: Locator) => card.locator(':is(input, select, form, button, [data-dnd-grip]):not(h2 *, .load-error *, .measure-colors__preview *)')
    const editAndRead = async (page: Page, card: Locator) => {
      const [req] = await Promise.all([page.waitForRequest(isApi('PATCH', e.path), { timeout: 20_000 }), e.edit(card)])
      return e.saved(JSON.parse(req.postData() || '{}') as Record<string, unknown>)
    }

    for (const width of [390, 820]) {
      test(`${e.focus} at ${width}px: a failed read can only be retried, and the next edit keeps the household’s own`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        const patches: string[] = []
        page.on('request', (r) => { if (isApi('PATCH', e.path)(r)) patches.push(r.postData() ?? '') })
        const api = await stubGet(page, e.path, 'fail')
        const card = await open(page)
        const retry = card.getByRole('button', { name: 'Réessayer' })
        await expect(retry).toBeVisible({ timeout: 20_000 })
        await expect(controls(card)).toHaveCount(0)
        const box = await boxOf(card.locator('.load-error'))
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        expect(patches).toEqual([])
        api.set(e.own)
        await retry.click()
        await expect(e.row(card)).toBeVisible()
        await expect(retry).toHaveCount(0)
        expect(await editAndRead(page, card)).toEqual(e.mine)
      })
    }

    test(`${e.focus}: no control while the read is in flight; nothing saved shows the defaults, editable`, async ({ page }) => {
      const api = await stubGet(page, e.path, 'hold')
      const card = await open(page)
      await expect(card.locator('.skeleton')).toBeVisible()
      await expect(controls(card)).toHaveCount(0)
      api.set(e.none)
      await page.reload()
      await expect(e.first(card)).toBeVisible({ timeout: 15_000 })
      expect(await editAndRead(page, card)).toEqual(e.fresh)
    })
  }

  test('recipeTags: a failed refetch keeps the household’s tags, still editable', async ({ page }) => {
    const tags = EDITORS[0]!
    const api = await stubGet(page, 'recipe-tags', tags.own)
    await page.goto('/settings?tab=kitchen&focus=recipeTags')
    const card = page.locator('#op-recipeTags')
    await expect(tags.row(card)).toBeVisible({ timeout: 15_000 })
    api.set('fail')
    // The edit's own invalidate is the refetch; wait out its two retries (three 500s).
    let failures = 0
    const failed = page.waitForResponse(
      (r) => isApi('GET', 'recipe-tags')(r.request()) && r.status() === 500 && ++failures === 3,
      { timeout: 20_000 },
    )
    await tags.edit(card)
    await failed
    await expect(tags.row(card)).toBeVisible()
    await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
    const [req] = await Promise.all([page.waitForRequest(isApi('PATCH', 'recipe-tags')), tags.edit(card)])
    expect(tags.saved(JSON.parse(req.postData() || '{}'))).toEqual(tags.mine)
  })

  // ── the history, the ghost list, the photos, the diary and « Qui a fait quoi » (2026-12-27) ──
  /** stubGet for one `?view=` of an endpoint: the bare path answers another shape. */
  async function stubView(page: Page, path: string, view: string | null, first: Answer) {
    const state = { answer: first, asked: 0 }
    await page.route(
      (url) => url.pathname === `/api/${path}` && url.searchParams.get('view') === view,
      (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        state.asked++
        if (state.answer === 'hold') return
        return state.answer === 'fail' ? route.fulfill({ status: 500, json: { error: 'panne' } }) : route.fulfill({ json: state.answer })
      },
    )
    return state
  }
  const HISTORY = { items: ['Beurre', 'Bananes'].map((text) => ({ key: text.toLowerCase(), text, count: 3, lastAt: BASE })) }
  const ghost = (label: string, cadenceDays: number) => ({ key: label.toLowerCase(), label, cadenceDays, source: 'manual', muted: false, standing: false, count: 3, lastAt: BASE })
  const LEDGER = { since: 0, ledger: [{ date: BASE - 86_400, choreId: 'c1', choreTitle: 'Vider le lave-vaisselle', choreColor: null, helpers: [{ memberId: 'm1', name: 'Maman', role: 'adult', avatarKind: null, avatarRef: null, colour: null }] }] }
  // Off the real clock: the diary keeps the last twelve months only, and BASE is older.
  const CARE = { entries: [{ id: 'cl1', carnetId: 'x1', at: Math.floor(Date.now() / 1000) - 3600, kind: 'service', title: 'Ramonage', note: null, costCents: null, businessId: null, mediaKeys: [] }] }

  const SECTIONS: { name: string; path: string; view: string | null; url: string; card: string; rows: object; none: object; row: (c: Locator) => Locator; empty: string; stays: string | null }[] = [
    { name: 'history', path: 'list', view: 'history', url: '/settings?tab=liste&focus=history', card: '#op-history', rows: HISTORY, none: { items: [] }, row: (c) => c.getByText('Bananes', { exact: true }), empty: 'Rien encore : l’historique', stays: null },
    { name: 'ghost', path: 'ghost', view: 'manage', url: '/settings?tab=liste&focus=ghost', card: '#op-ghost', rows: { items: [ghost('Café', 14)], candidates: [] }, none: { items: [], candidates: [] }, row: (c) => c.getByText('Café', { exact: true }), empty: 'Rien encore. Ajoute un item à suivre.', stays: 'form.operator__inline-form' },
    { name: 'photos', path: 'photos', view: null, url: '/settings?tab=settings&focus=photos', card: '#op-photos', rows: { photos: [{ id: 'p1', key: 'k1', saved_at: null }] }, none: { photos: [] }, row: (c) => c.locator('.photo-grid__item'), empty: 'Aucune photo pour le moment.', stays: 'label.btn' },
    { name: 'chore ledger', path: 'chores-ledger', view: null, url: '/board?view=taches&par=qui', card: '.tasks-view .operator__section', rows: LEDGER, none: { since: 0, ledger: [] }, row: (c) => c.getByText('Vider le lave-vaisselle'), empty: 'Rien de noté pour l’instant.', stays: null },
  ]

  for (const s of SECTIONS) {
    const open = async (page: Page) => {
      await page.goto(s.url)
      const card = page.locator(s.card)
      await expect(card.getByRole('heading', { level: 2 })).toBeVisible({ timeout: 15_000 })
      return card
    }

    for (const width of [320, 390, 820]) {
      test(`${s.name} at ${width}px: a failed read offers « Réessayer », never the empty line, and the retry brings the rows`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        const read = await stubView(page, s.path, s.view, 'fail')
        const card = await open(page)
        const retry = card.getByRole('button', { name: 'Réessayer' })
        await expect(retry).toBeVisible({ timeout: 20_000 })
        await expect(card.getByText(s.empty)).toHaveCount(0)
        if (s.stays) await expect(card.locator(s.stays)).toBeVisible()
        const box = await boxOf(card.locator('.load-error'))
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        read.answer = s.rows
        await retry.click()
        await expect(s.row(card)).toBeVisible()
        await expect(retry).toHaveCount(0)
      })
    }

    test(`${s.name}: a read in flight shows a skeleton that fits, an empty answer shows the empty line`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 900 })
      const read = await stubView(page, s.path, s.view, 'hold')
      const card = await open(page)
      await expect(card.locator('.skeleton')).toBeVisible()
      const block = await boxOf(card.locator('.skeleton__block').first())
      expect(block.x + block.width).toBeLessThanOrEqual(320)
      await expect(card.getByText(s.empty)).toHaveCount(0)
      if (s.stays) await expect(card.locator(s.stays)).toBeVisible()
      read.answer = s.none
      await page.reload()
      await expect(card.getByText(s.empty)).toBeVisible({ timeout: 15_000 })
      await expect(card.locator('.skeleton')).toHaveCount(0)
      await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
    })
  }

  test('history: a removed row stays gone through the undo window, « Annuler » brings it back, a failed reload keeps the rest', async ({ page }) => {
    const read = await stubView(page, 'list', 'history', HISTORY)
    await page.goto('/settings?tab=liste&focus=history')
    const card = page.locator('#op-history')
    const row = (name: string) => card.locator('.ghost-admin__row', { hasText: name })
    await row('Bananes').getByRole('button', { name: 'Retirer' }).click()
    await expect(row('Bananes')).toHaveCount(0)
    // A rename refetches while the delete is still held: the server still has the row.
    const before = read.asked
    await row('Beurre').getByRole('button', { name: 'Renommer' }).click()
    await card.locator('form.edit-field input').fill('Beurre salé')
    await card.locator('form.edit-field').getByRole('button', { name: 'Enregistrer' }).click()
    await expect.poll(() => read.asked).toBeGreaterThan(before)
    await expect(row('Beurre')).toBeVisible()
    await expect(row('Bananes')).toHaveCount(0)
    await page.locator('.undo-toast').getByRole('button', { name: 'Annuler' }).click()
    await expect(row('Bananes')).toBeVisible()

    // Removed for good this time, and every reload after it fails.
    await row('Bananes').getByRole('button', { name: 'Retirer' }).click()
    read.answer = 'fail'
    const failedFrom = read.asked
    await Promise.all([
      page.waitForRequest(isApi('DELETE', 'list'), { timeout: 20_000 }),
      page.evaluate(() => window.dispatchEvent(new Event('pagehide'))),
    ])
    await expect.poll(() => read.asked, { timeout: 15_000 }).toBeGreaterThanOrEqual(failedFrom + 3)
    await expect(row('Beurre')).toBeVisible()
    await expect(row('Bananes')).toHaveCount(0)
    await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
  })

  test('ghost: a failed reload after an edit keeps the rows, and a fresher cadence reaches its field', async ({ page }) => {
    const read = await stubView(page, 'ghost', 'manage', { items: [ghost('Café', 14)], candidates: [] })
    await page.goto('/settings?tab=liste&focus=ghost')
    const card = page.locator('#op-ghost')
    const add = async (name: string) => {
      await card.locator('form.operator__inline-form input').first().fill(name)
      await card.locator('form.operator__inline-form button[type="submit"]').click()
    }
    const days = card.locator('.ghost-admin__row', { hasText: 'Café' }).locator('input[type="number"]')
    await expect(days).toHaveValue('14', { timeout: 15_000 })
    read.answer = { items: [ghost('Café', 9)], candidates: [] }
    await add('Savon')
    await expect(days).toHaveValue('9')
    read.answer = 'fail'
    const from = read.asked
    await add('Thé')
    await expect.poll(() => read.asked, { timeout: 15_000 }).toBeGreaterThanOrEqual(from + 3)
    await expect(days).toBeVisible()
    await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
  })

  // The diary reads four sources: one line says something is missing, whichever it is.
  const DIARY = ['care-log', 'chores-ledger', 'drawings', 'trips'] as const
  const DIARY_EMPTY = 'L’année s’écrira ici'
  const openDiary = async (page: Page) => {
    await page.goto('/settings?tab=maison&focus=houseDiary')
    const card = page.locator('#op-houseDiary')
    await expect(card.getByRole('heading', { level: 2 })).toBeVisible({ timeout: 15_000 })
    return card
  }

  for (const width of [320, 390, 820]) {
    test(`diary at ${width}px: two failed sources share one retry, and the others keep their rows`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      const care = await stubView(page, 'care-log', null, 'fail')
      const trips = await stubView(page, 'trips', null, 'fail')
      const ledger = await stubView(page, 'chores-ledger', null, LEDGER)
      const card = await openDiary(page)
      const retry = card.getByRole('button', { name: 'Réessayer' })
      await expect(retry).toHaveCount(1, { timeout: 20_000 })
      await expect(card.getByText('Vider le lave-vaisselle')).toBeVisible()
      await expect(card.getByText(DIARY_EMPTY)).toHaveCount(0)
      const box = await boxOf(card.locator('.load-error'))
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      // Wait for the slower failure too, so the one tap asks for both.
      await expect.poll(() => care.asked, { timeout: 15_000 }).toBeGreaterThanOrEqual(3)
      const [tripsAsked, ledgerAsked] = [trips.asked, ledger.asked]
      care.answer = CARE
      trips.answer = { trips: [] }
      await expect(async () => {
        if (await retry.isVisible()) await retry.click()
        await expect(card.getByText('Ramonage')).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 15_000 })
      await expect(retry).toHaveCount(0)
      expect(trips.asked).toBeGreaterThan(tripsAsked)
      expect(ledger.asked, 'what loaded is not asked again').toBe(ledgerAsked)
    })
  }

  test('diary: nothing loaded offers the retry, not the empty line; four empty answers show it', async ({ page }) => {
    const reads = []
    for (const path of DIARY) reads.push(await stubView(page, path, null, 'fail'))
    const card = await openDiary(page)
    await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(1, { timeout: 20_000 })
    await expect(card.getByText(DIARY_EMPTY)).toHaveCount(0)
    for (const r of reads) r.answer = { entries: [], ledger: [], drawings: [], trips: [] }
    await page.reload()
    await expect(card.getByText(DIARY_EMPTY)).toBeVisible({ timeout: 15_000 })
    await expect(card.getByRole('button', { name: 'Réessayer' })).toHaveCount(0)
  })

  test('diary: a failed carnets or members read hides nothing', async ({ page }) => {
    await stubView(page, 'care-log', null, CARE)
    const carnets = await stubView(page, 'carnets', null, 'fail')
    const members = await stubView(page, 'members', null, 'fail')
    const card = await openDiary(page)
    await expect.poll(() => Math.min(carnets.asked, members.asked), { timeout: 15_000 }).toBeGreaterThanOrEqual(3)
    await expect(card.getByText('Ramonage')).toBeVisible()
    await expect(card.locator('.load-error, .skeleton')).toHaveCount(0)
  })

  test10('diary: a kiosk, which never asks for the trips, still reaches the empty line', async ({ page, app }) => {
    await page.addInitScript(() => localStorage.setItem('babillard-device-token', 'e2e-token'))
    await app.boot({ api: { signedIn: false, overrides: { drawings: { drawings: [] } } }, state: { surface: 'kiosk' } })
    await page.goto('/settings?tab=maison&focus=houseDiary')
    const card = page.locator('#op-houseDiary')
    await expect(card.getByText(DIARY_EMPTY)).toBeVisible({ timeout: 15_000 })
    await expect(card.locator('.load-error, .skeleton')).toHaveCount(0)
  })

  // The two viewers whose reads are DISABLED: a disabled query reads as loading for ever, so
  // the sections it feeds must not be there at all.
  for (const [who, key] of [['a paired kiosk', 'babillard-device-token'], ['a guest', 'babillard-guest-token']] as const) {
    test10(`${who} never meets an endless skeleton in a pill they can open`, async ({ page, app }) => {
      await page.addInitScript((k) => localStorage.setItem(k, 'e2e-token'), key)
      await app.boot({ api: { signedIn: false }, state: { surface: 'kiosk' } })
      for (const [tab, subs] of Object.entries(SETTINGS_TREE)) {
        for (const sub of Object.keys(subs)) {
          await page.goto(`/settings?tab=${tab}&lens=regler&sub=${sub}`)
          await expect(page.locator('.operator__panel h2, .operator__panel .guide').first()).toBeVisible({ timeout: 15_000 })
          await expect(page.locator('.operator__panel .skeleton'), `${tab} ▸ ${sub}`).toHaveCount(0)
          await expect(page.locator('#op-devices, #op-members, #op-guestLinks')).toHaveCount(0)
        }
      }
    })
  }
})


// ── folded from settings-advanced.spec.ts ──────────────────────────────────────────────
test7.describe('settings-advanced', () => {
  // Review #18 (2026-11-17; Marco, Geneviève, Thérèse): the page a parent opens to pair a
  // tablet read like a developer console (« Agent IA (MCP) », « jeton », « Diagnostic
  // clavier », « Tester l'IA »), « Kit de composants (dev) » sat under « Affichage », and
  // « Charger des exemples » sat on Découvrir beside « Déconnexion ». Marc: an « Avancé »
  // section, no feature flag. The tools are one pill away; the household pages are calm.

  test7('« Avancé » holds the dev tools; the household pages no longer show them', async ({ app, page }) => {
    await app.boot({ route: '/settings?tab=settings&lens=regler&sub=tablets', wait: '#op-devices' })
    for (const gone of ['#op-mcpAgent', '#op-kbDebug', '#op-aiLog']) await expect(page.locator(gone)).toHaveCount(0)

    await page.goto('/settings?tab=settings&lens=regler&sub=display')
    await expect(page.locator('#op-display')).toBeVisible()
    await expect(page.locator('#op-display .devkit__link')).toHaveCount(0)

    await page.goto('/settings')
    await expect(page.locator('.guide').first()).toBeVisible()
    await expect(page.locator('.guide__sample')).toHaveCount(0)

    await page.getByRole('tab', { name: /Système/ }).click()
    await page.getByRole('tab', { name: 'Avancé' }).click()
    for (const here of ['#op-mcpAgent', '#op-kbDebug', '#op-sample', '#op-devKit']) await expect(page.locator(here)).toBeVisible()
    await expect(page.locator('#op-devKit').getByRole('link')).toHaveAttribute('href', '/dev/kit')
  })

  test7('a link to a moved card still lands on it (?focus= derives the pill)', async ({ app, page }) => {
    await app.boot({ route: '/settings?focus=kbDebug', wait: '#op-kbDebug' })
    await expect(page.getByRole('tab', { name: 'Avancé' })).toHaveAttribute('aria-selected', 'true')
  })
})


// ── folded from settings-aliases.spec.ts ──────────────────────────────────────────────
test8.describe('settings-aliases', () => {
  // Regression net for the themed-Réglages restructure: EVERY pre-restructure
  // deep-link — the 9 old task tabs, the 12 previously-retired ids, the ?sub=
  // splits, ?card=/&point= guide links and ?theme= jump-grid links — must still
  // land on the right themed tab (LEGACY_TAB / cardHomeTab / THEME_ALIAS in
  // pages/Operator). If someone bookmarked a settings URL any time in the app's
  // life, it keeps working. Landing is asserted on the SELECTED TAB (the URL keeps
  // the raw legacy params — folding is in-memory, by design).

  const PHONE = { width: 390, height: 844 }

  const OPERATOR = { viewport: PHONE, state: { calm: true }, wait: '.operator__tabs' }

  const expectTab = (page: Page, id: string) =>
    expect(page.locator(`#op-tab-${id}`)).toHaveAttribute('aria-selected', 'true')

  // Every legacy ?tab= id → the themed tab that hosts it now.
  const TAB_CASES: [string, string][] = [
    // the 9 old task-oriented tabs
    ['guide', 'decouvrir'],
    ['household', 'maison'],
    ['devices', 'settings'],
    ['agenda', 'board'],
    ['recipes', 'kitchen'],
    ['shopping', 'liste'],
    ['display', 'settings'],
    ['ai', 'settings'],
    // the 12 previously-retired ids
    ['guest', 'settings'],
    ['auto', 'maison'],
    ['todos', 'maison'],
    ['meals', 'kitchen'],
    ['reserve', 'kitchen'],
    ['ghost', 'liste'],
    ['calm', 'settings'],
    ['photos', 'settings'],
    ['week', 'board'],
    ['ai-log', 'settings'],
    // 'cercle' and 'routines' briefly graduated to real themed tabs, then were
    // DEMOTED back to aliases by the nav restructure (merged into ONE Maison tab).
    ['cercle', 'maison'],
    ['routines', 'maison'],
  ]

  for (const [old, target] of TAB_CASES) {
    test8(`?tab=${old} lands on the ${target} tab`, async ({ page, app }) => {
      await app.boot({ ...OPERATOR, route: `/settings?tab=${old}` })
      await expectTab(page, target)
    })
  }

  // A landed sub is asserted by ANCHOR — the first section card of the target sub is
  // on screen (`id="op-<key>"`, from SETTINGS_TREE) — never by pill label, so the
  // next rename or reshuffle changes this file's data, not its assertions.
  const firstAnchor = (tab: keyof typeof SETTINGS_TREE, sub: string) =>
    `#op-${(SETTINGS_TREE[tab] as Record<string, readonly { key: string }[]>)[sub]![0]!.key}`
  const expectSub = (page: Page, tab: keyof typeof SETTINGS_TREE, sub: string) =>
    expect(page.locator(firstAnchor(tab, sub))).toBeVisible()

  // The three old tabs whose subs SPLIT across themes: the raw ?sub picks the host
  // (LEGACY_TAB.bySub) — walked from the data, so a re-pointed target updates this.
  for (const [oldTab, entry] of Object.entries(LEGACY_TAB)) {
    for (const [oldSub, target] of Object.entries(entry.bySub ?? {})) {
      test8(`?tab=${oldTab}&sub=${oldSub} lands on ${target.tab} ▸ ${target.sub}`, async ({ page, app }) => {
        await app.boot({ ...OPERATOR, route: `/settings?tab=${oldTab}&sub=${oldSub}` })
        await expectTab(page, target.tab)
        await expectSub(page, target.tab, target.sub)
      })
    }
  }

  // A retired ?sub reached through a retired TAB: the tab folds first (LEGACY_TAB),
  // then the sub (LEGACY_SUB) — ?tab=ai&sub=calm must end on Système ▸ Affichage & veille.
  test8('?tab=ai&sub=calm folds tab, then sub, onto Système ▸ « Affichage & veille »', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=ai&sub=calm' })
    await expectTab(page, 'settings')
    await expectSub(page, 'settings', 'display')
    await expect(page.locator('#op-calm')).toBeVisible()
  })

  // EVERY retired within-tab sub id (LEGACY_SUB — kitchen's 2026-07 colour subs and
  // the 2026-09 28 → 14 agglomeration) folds onto its host, walked from the data so
  // the next merge adds a line there and a case here for free. Nothing 404s.
  for (const [tab, folds] of Object.entries(LEGACY_SUB)) {
    for (const [oldSub, host] of Object.entries(folds ?? {})) {
      test8(`?tab=${tab}&sub=${oldSub} folds onto ${tab} ▸ ${host}`, async ({ page, app }) => {
        await app.boot({ ...OPERATOR, route: `/settings?tab=${tab}&sub=${oldSub}` })
        await expectTab(page, tab)
        await expectSub(page, tab as keyof typeof SETTINGS_TREE, host)
      })
    }
  }

  test8('?tab=recipes (legacy) lands on La cuisine ▸ Apparence', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=recipes' })
    await expectTab(page, 'kitchen')
    await expectSub(page, 'kitchen', 'apparence')
  })

  // ?focus= ALONE resolves the sub (subOfFocus): a link may name just the section and
  // survive the next pill reshuffle — the day a card moves, its old ?sub would have
  // pointed at the wrong pill while the section itself is still exactly findable.
  test8('?focus= without ?sub lands on the section, sub derived', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=settings&focus=calm' })
    await expectTab(page, 'settings')
    await expectSub(page, 'settings', 'display')
    await expect(page.locator('#op-calm')).toBeInViewport()
  })

  // ?card= guide links home onto the card's themed tab, Comprendre lens, and the
  // card opens highlighted (the param is consumed, pinning tab+lens in the URL).
  test8('?tab=guide&card=kitchen homes onto La cuisine in Comprendre', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=guide&card=kitchen' })
    await expect(page).toHaveURL(/tab=kitchen&lens=comprendre/)
    await expectTab(page, 'kitchen')
    await expect(page.locator('.guide__card.is-target')).toBeVisible()
  })

  test8('a retired settings card id (+point) still lands on the exact card', async ({ page, app }) => {
    // set-photos was folded into set-display (SETTINGS_CARD_ALIAS), whose home is
    // Système now — the alias chain must survive the restructure end-to-end.
    await app.boot({ ...OPERATOR, route: '/settings?tab=guide&card=set-photos&point=0' })
    await expect(page).toHaveURL(/tab=settings&lens=comprendre/)
    await expectTab(page, 'settings')
    await expect(page.locator('.guide__card.is-target')).toBeVisible()
  })

  // `ghost` became a GUIDE_CARD_ALIAS onto the liste card (guide merge 2026-08-27)
  // — the assertion is unchanged on purpose: the old bookmark must still land on
  // the liste tab with its host card highlighted.
  test8('a concept card homes onto its bucket (ghost → La liste)', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=guide&card=ghost' })
    await expect(page).toHaveURL(/tab=liste&lens=comprendre/)
    await expectTab(page, 'liste')
    await expect(page.locator('.guide__card.is-target')).toBeVisible()
  })

  // Old jump-grid ?theme= links resolve through THEME_ALIAS.
  test8('?theme=kitchen-shop opens La cuisine in Comprendre', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=guide&theme=kitchen-shop' })
    await expect(page).toHaveURL(/tab=kitchen&lens=comprendre/)
    await expectTab(page, 'kitchen')
  })

  // The 55→32 agglomeration: a card retired INTO another (cookmode → recipes,
  // GUIDE_CARD_ALIAS base 7) keeps its old deep-link working — ?card=cookmode&point=1
  // must land on the recipes card with alias-shifted point 8 opened + highlighted.
  test8('a merged concept card id (+point) still lands on its host card', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=guide&card=cookmode&point=1' })
    await expect(page).toHaveURL(/tab=kitchen&lens=comprendre/)
    await expectTab(page, 'kitchen')
    await expect(page.locator('.guide__card.is-target')).toBeVisible()
    await expect(page.locator('.guide__point.is-target')).toBeVisible()
  })

  // ?focus= — a guide « Régler » link names ONE section card inside a stacked sub
  // (kitchen ▸ Apparence stacks tags + pastilles + mesures): the anchored card is
  // on screen and the param is consumed (one replace write, no re-trigger on back).
  test8('?focus=measureColors lands inside kitchen ▸ Apparence on the exact card', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?tab=kitchen&sub=apparence&focus=measureColors' })
    await expectTab(page, 'kitchen')
    await expectSub(page, 'kitchen', 'apparence')
    await expect(page.locator('#op-measureColors')).toBeVisible()
    await expect(page).not.toHaveURL(/focus=/)
  })

  // ?focus= ALONE is a full address (2026-09-30): the section names its tab and pill. The
  // doors into Réglages from elsewhere (the board ＋ « Lien pour la gardienne », a contact's
  // « Lui demander de compléter ») first shipped with the tab spelled out because a bare
  // focus landed on Découvrir — and once the focus is consumed, the derived tab must stay
  // pinned in the URL or the page folds back.
  test8('?focus= alone lands on its section — tab and pill derived, and they stay', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?focus=guestLinks' })
    await expectTab(page, 'settings')
    await expect(page.locator('#op-guestLinks')).toBeVisible()
    await expect(page).toHaveURL(/tab=settings/)
    await expect(page).not.toHaveURL(/focus=/)
    await expect(page.locator('#op-guestLinks')).toBeVisible()
  })

  // …and the one guide-card link builder (settingsNav guideHref) is the card alone.
  test8('a bare ?card= link homes onto the card', async ({ page, app }) => {
    await app.boot({ ...OPERATOR, route: '/settings?card=kitchen' })
    await expectTab(page, 'kitchen')
    await expect(page.locator('.guide__card.is-target')).toBeVisible()
  })
})


// ── folded from settings-delete-undo.spec.ts ──────────────────────────────────────────────
test9.describe('settings-delete-undo', () => {
  // REVIEW-PASS: deleting an event or a chore in Réglages hid the row by mutating the
  // query cache (`useUndoableRemove` → `setQueryData`; that hook was FOLDED into
  // useDeferredRemoval and deleted on 2026-09-09 — UNIFY.md day 4 — so this paragraph is
  // history, not a live alternative). That was safe only while nothing
  // refills the key inside the undo window — and things do: a RealtimeHub `invalidate`
  // from another device refetches an ACTIVE query whether or not it polls, and simply
  // leaving the sub and coming back re-runs it. The server frame legitimately still
  // contains the row (the DELETE is held behind « Annuler »), so it came back, then
  // vanished again when the write finally ran.
  //
  // `useDeferredRemoval` holds the id in a MODULE-level pending set and filters the
  // RENDER, so no refetch — and no remount — can put it back. The set outliving the
  // component is the property under test here.

  const PHONE = { width: 390, height: 844 }

  test9('a deleted event stays gone across a remount, then « Annuler » restores it', async ({ page, app }) => {
    const deletes: string[] = []
    await app.boot({ viewport: PHONE })
    await page.route('**/api/events**', async (route) => {
      const m = route.request().method()
      if (m === 'GET') {
        // The server still has it — the DELETE is held behind the undo.
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ROUTES.events) })
      }
      deletes.push(m)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    })
    await page.goto('/settings?tab=board&lens=regler&sub=events')
    await page.locator('.operator').waitFor({ state: 'visible', timeout: 15_000 })

    const title = (ROUTES.events as { events: { title: string }[] }).events[0]!.title
    const row = () => page.locator('.operator__list li', { hasText: title })
    await expect(row()).toBeVisible()

    await row().getByRole('button', { name: 'Supprimer' }).click()
    await expect(row()).toHaveCount(0)
    await expect(page.locator('.undo-toast')).toBeVisible()

    // Leave the sub and come back — CLIENT-side (clicking the pills), not page.goto:
    // a full reload would wipe the module-level pending set along with everything else,
    // which tests the browser, not the helper. The list unmounts and its query re-runs
    // against a server frame that still contains the event.
    const pill = (name: string) => page.locator('.subtabs__opt', { hasText: name })
    await pill('Disposition du babillard').click()
    await expect(page.locator('.operator__list li', { hasText: title })).toHaveCount(0)
    await pill('Agenda & semaine').click()
    await expect(page.locator('.operator__list li').first()).toBeVisible()
    await expect(row(), 'a remount must not resurrect a row held behind the undo').toHaveCount(0)

    // Nothing has been sent yet — the whole point of a deferred delete.
    expect(deletes).toEqual([])

    await page.locator('.undo-toast__btn').first().click()
    await expect(row()).toBeVisible()
    expect(deletes, '« Annuler » must leave the server untouched').toEqual([])
  })
})


// ── folded from settings-sections.spec.ts ──────────────────────────────────────────────
test10.describe('settings-sections', () => {
  // Capture each Settings section (the CRUD strips behind the section nav) — they
  // only render one at a time, so the static sweep only ever shoots the first.
  // Phone format. Writes PNGs to e2e/screenshots for review.

  const PHONE = { width: 390, height: 844 }
  const SECTIONS = [
    // The themed tabs (one per hub section, canonical order) + Découvrir. « Le
    // cercle » and Routines merged into ONE Maison tab (the nav restructure); « Les
    // notes » split out into its own Comprendre-only tab.
    'decouvrir', 'board', 'kitchen', 'liste', 'notes', 'maison', 'settings',
    // Legacy ids, kept as alias regressions: each must still render a panel
    // (LEGACY_TAB folds them onto the themed tabs — see settings-aliases.spec).
    // 'cercle' and 'routines' themselves are now retired tab ids too, folding onto
    // 'maison'.
    'household', 'agenda', 'shopping', 'cercle', 'routines',
    'recipes', 'ghost', 'devices', 'photos', 'week', 'display', 'calm', 'ai',
  ]

  // Deep-link straight to each section via ?tab=<id> (these ids match the section
  // ids in Operator.tsx). Robust against tab insertion/reorder — clicking by index
  // silently captured the wrong panel once Guide became the first tab.

  SECTIONS.forEach((id) => {
    test10(`settings-${id}`, async ({ page, app }) => {
      await app.boot({ viewport: PHONE, state: { calm: true }, route: `/settings?tab=${id}`, wait: '.operator__tabs' })
      await fontsReady(page)
      await settled(page)
      // fullPage so the whole section shows — several run taller than the phone
      // viewport (shopping = postal + store filter, ghost = manage + candidates +
      // add-staple, household = member list + form) and were being cut off.
      await page.screenshot({ path: `e2e/screenshots/settings-${id}-phone.png`, fullPage: true })
    })
  })

  // C-15 — La cuisine's pill row is exactly THREE now (Apparence stacks the three
  // old colour subs under one pill); the pre-fold names must be gone. Scoped to
  // `.subtabs:not(.subtabs--mini)` since the Comprendre/Régler lens toggle is
  // ALSO a `.subtabs` (the `mini` variant) sitting right above the sub-section row.
  test10('kitchen pill row is Apparence · meal colours · reserve (three, not five)', async ({ page, app }) => {
    await app.boot({ viewport: PHONE, state: { calm: true }, route: `/settings?tab=${'kitchen'}`, wait: '.operator__tabs' })
    await fontsReady(page)
    const pills = page.locator('.subtabs:not(.subtabs--mini)').getByRole('tab')
    await expect(pills).toHaveCount(3)
    await expect(pills.nth(0)).toHaveText('Apparence')
    await expect(page.locator('.subtabs').getByRole('tab', { name: 'Étiquettes de recettes' })).toHaveCount(0)
    await expect(page.locator('.subtabs').getByRole('tab', { name: 'Pastilles de recettes' })).toHaveCount(0)
    await expect(page.locator('.subtabs').getByRole('tab', { name: 'Couleurs des mesures' })).toHaveCount(0)
  })
})


// ── folded from settings-tree.spec.ts ──────────────────────────────────────────────
test11.describe('settings-tree', () => {
  // THE RÉGLAGES TREE, walked in the browser. lib/settingsNav.ts is the one map of
  // what Réglages holds where (settingsNav.test.ts holds its shape); this proves the
  // map is TRUE of the page: for the operator, every pill in the tree renders, and
  // every section it lists mints its `id="op-<key>"` card — which is the anchor a
  // guide « Régler » link, a "?" hint or a spec lands on. A section added to the
  // tree with no node in Operator's map (or a node whose OperatorSection forgot its
  // helpKey/anchor) fails here, naming the key, instead of being a link that scrolls
  // to nothing. Data-driven on purpose: the next reshuffle edits the tree and this
  // file needs no change at all.

  const PHONE = { width: 390, height: 844 }

  const OPERATOR = { viewport: PHONE, state: { calm: true }, wait: '.operator__tabs' }

  type Tab = keyof typeof SETTINGS_TREE

  for (const tab of Object.keys(SETTINGS_TREE) as Tab[]) {
    const subs = SETTINGS_TREE[tab] as Record<string, readonly { key: string }[]>

    test11(`${tab}: the pill row is exactly the tree's pills, in order`, async ({ page, app }) => {
      await app.boot({ ...OPERATOR, route: `/settings?tab=${tab}&lens=regler` })
      const pills = page.locator('.operator__subs [role="tab"]')
      await expect(pills).toHaveCount(Object.keys(subs).length)
      // Every pill has a label (SUB_LABEL_KEY resolved through i18n) — never a bare id
      // or an empty button. The exact words live in i18n and are not asserted here.
      for (let i = 0; i < Object.keys(subs).length; i++) {
        const text = (await pills.nth(i).innerText()).trim()
        expect(text, `pill ${i} of ${tab} (${Object.keys(subs)[i]}, label key ${(SUB_LABEL_KEY[tab] as Record<string, string>)[Object.keys(subs)[i]!]})`).not.toBe('')
        expect(Object.keys(subs), `pill ${i} of ${tab} shows its id instead of a label`).not.toContain(text)
      }
    })

    for (const [sub, sections] of Object.entries(subs)) {
      test11(`${tab} ▸ ${sub}: every section in the tree renders its #op-<key> card`, async ({ page, app }) => {
        await app.boot({ ...OPERATOR, route: `/settings?tab=${tab}&lens=regler&sub=${sub}` })
        // The pill is selected…
        await expect(page.locator('.operator__subs [role="tab"][aria-selected="true"]')).toHaveCount(1)
        // …and its stack is the tree's, in the tree's order (DOM order of the anchors).
        const keys = sections.map((s) => s.key)
        for (const key of keys) {
          await expect(page.locator(`#op-${key}`), `${tab}/${sub} lists "${key}" but no card mints id="op-${key}"`).toHaveCount(1)
        }
        const order = await page.locator('[id^="op-"]').evaluateAll((els) => els.map((e) => e.id.slice(3)))
        expect(order.filter((k) => keys.includes(k)), `${tab}/${sub}: stack order differs from the tree`).toEqual(keys)
      })
    }
  }

  // ?focus= alone must reach a card in EVERY pill — the whole point of naming the
  // section: one representative per pill, the last one (the hardest to reach).
  for (const tab of Object.keys(SETTINGS_TREE) as Tab[]) {
    for (const [sub, sections] of Object.entries(SETTINGS_TREE[tab] as Record<string, readonly { key: string }[]>)) {
      const last = sections[sections.length - 1]!.key
      test11(`?tab=${tab}&focus=${last} lands on that card with no ?sub spelled (derives ${sub})`, async ({ page, app }) => {
        await app.boot({ ...OPERATOR, route: `/settings?tab=${tab}&focus=${last}` })
        await expect(page.locator(`#op-${last}`)).toBeInViewport()
        // The one-shot param is consumed (one replace write; back-nav doesn't re-scroll).
        await expect(page).not.toHaveURL(/focus=/)
      })
    }
  }
})


// ── folded from ai-toggle.spec.ts ──────────────────────────────────────────────
test.describe('ai-toggle', () => {
  // Verifies the household AI on/off switch end-to-end in the running app (#IA):
  // the Réglages header tag is a real toggle, flipping it PATCHes /api/household,
  // /api/health then reports AI as off, and the whole UI hides its AI affordances
  // (here: the search "Ask the AI" button). A stateful route models the backend so
  // the round-trip is real, not faked in the assertion.
  //
  // Layered AFTER mockApi so these two routes win for health/household; everything
  // else falls through to the shared mock.
  async function withAiState(page: Page) {
    const state = { aiEnabled: true }
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, app: 'Babillard', ai: state.aiEnabled, aiAvailable: true, invite: false, sessionSecret: true }),
      })
    })
    await page.route('**/api/household', async (route) => {
      if (route.request().method() === 'PATCH') {
        try {
          const b = JSON.parse(route.request().postData() || '{}')
          if ('aiEnabled' in b) state.aiEnabled = !!b.aiEnabled
        } catch {
          /* no body */
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name: 'Famille', postal: 'H2X 1Y4', includedStores: [], aiEnabled: state.aiEnabled }),
      })
    })
    return state
  }

  test('the IA section toggles AI on/off and the change persists', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await withAiState(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })

    // ?sub=ai selects the AI on/off sub-section within the « IA & système » tab (the
    // tab now shows one sub-section at a time behind a SubTabs row).
    await page.goto('/settings?tab=ai&sub=ai')
    // The IA settings section renders.
    await expect(page.getByRole('heading', { name: 'Intelligence artificielle' })).toBeVisible({ timeout: 15_000 })

    // The switch lives IN the IA section — it used to be mirrored as a tag on the
    // Réglages identity line, which was a second spelling of one control on the line
    // you read first (removed 2026-08-28, Marc's call). Starting "active".
    const tag = page.locator('.operator__section button[aria-pressed]').first()
    await expect(tag).toContainText('active')

    // Turn AI off — it PATCHes the household and the tag flips to "désactivée".
    await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/household') && r.method() === 'PATCH'),
      tag.click(),
    ])
    await expect(tag).toContainText('désactivée')

    // Turn it back on.
    await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/household') && r.method() === 'PATCH'),
      tag.click(),
    ])
    await expect(tag).toContainText('active')
  })

  test('disabling AI hides the search "Ask the AI" affordance', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await withAiState(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })

    // AI on: typing a query in global search shows the "Ask" button.
    await page.goto('/search')
    await page.locator('.search__input .searchfield__input').fill('souper')
    await expect(page.locator('.search__ask')).toBeVisible({ timeout: 15_000 })

    // Disable AI from settings.
    // ?sub=ai selects the AI on/off sub-section within the « IA & système » tab (the
    // tab now shows one sub-section at a time behind a SubTabs row).
    await page.goto('/settings?tab=ai&sub=ai')
    const tag = page.locator('.operator__section button[aria-pressed]').first()
    await expect(tag).toContainText('active')
    await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/household') && r.method() === 'PATCH'),
      tag.click(),
    ])
    await expect(tag).toContainText('désactivée')

    // Back in search, the Ask button is gone (AI affordances hidden); the local
    // fuzzy search still works (not AI).
    await page.goto('/search')
    await page.locator('.search__input .searchfield__input').fill('souper')
    await expect(page.locator('.search__ask')).toHaveCount(0)
  })

  // The snapshot in IndexedDB is up to 1.5 s behind the cache (lib/persist), so a reload
  // right after the toggle restores « AI on ». Here the old snapshot is certain, not a race:
  // it is on disk before the server's answer changes.
  async function bootWithSnapshot(page: Page, ai: boolean) {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    const state = await withAiState(page)
    state.aiEnabled = ai
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/search')
    await page.locator('.search__input .searchfield__input').fill('souper')
    await expect(page.locator('.search__ask')).toHaveCount(ai ? 1 : 0, { timeout: 15_000 })
    const savedAi = () =>
      page.evaluate(
        () =>
          new Promise<boolean | undefined>((resolve, reject) => {
            const open = indexedDB.open('babillard')
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const get = open.result.transaction('cache').objectStore('cache').get('rq')
              get.onerror = () => reject(get.error)
              get.onsuccess = () => {
                open.result.close()
                const queries: { queryHash: string; state: { data: { ai: boolean } } }[] = get.result?.state.queries ?? []
                resolve(queries.find((q) => q.queryHash === '["health"]')?.state.data.ai)
              }
            }
          }),
      )
    await expect.poll(savedAi, { timeout: 10_000 }).toBe(ai)
    return state
  }

  test('a snapshot from before AI was turned off paints, then gives way to the server', async ({ page }) => {
    const state = await bootWithSnapshot(page, true)
    state.aiEnabled = false
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/health', async (route) => {
      await held
      await route.fallback()
    })
    await page.goto('/search')
    await page.locator('.search__input .searchfield__input').fill('souper')
    // The restored value is on screen while the answer is on its way.
    await expect(page.locator('.search__ask')).toBeVisible({ timeout: 15_000 })
    release()
    await expect(page.locator('.search__ask')).toHaveCount(0)
  })

  test('with no network the restored AI state stays on screen', async ({ page }) => {
    // Off, because « on » is also what useAi says when it holds nothing.
    await bootWithSnapshot(page, false)
    let asked = 0
    await page.route('**/api/health', (route) => {
      asked++
      return route.abort('failed')
    })
    await page.goto('/search')
    await page.locator('.search__input .searchfield__input').fill('souper')
    // One try and two retries (lib/query): after the third the read has failed for good.
    await expect.poll(() => asked, { timeout: 15_000 }).toBe(3)
    await expect(page.locator('.search__ask')).toHaveCount(0)
  })
})


// ── folded from sound-toggle.spec.ts ──────────────────────────────────────────────
test13.describe('sound-toggle', () => {
  // « Le son » — the app's own silent switch (src/lib/sound.ts).
  //
  // Why it exists: a phone's ring/silent switch does NOT mute a web page. On iOS it
  // never touched Web Speech or a script-started <audio>, and Android is
  // inconsistent. So a parent on a quiet bus opened the app and it read a routine
  // card aloud anyway, with no way to stop it short of leaving.
  //
  // The load-bearing claim is that muting actually reaches `speechSynthesis` — not
  // that a button changes colour. Headless Chromium has no voices, so we install a
  // counting stub before the app boots and assert on CALLS.

  const spoke = (page: Page) => page.evaluate(() => (window as unknown as { __spoke: number }).__spoke)

  test13('cook mode: muting stops the app from speaking, and it comes back', async ({ page, app }) => {
    await app.boot({ route: '/kitchen/recipe/rc1/cook' })
    await expect(page.locator('.cook')).toBeVisible()

    const mute = page.locator('.cook__bar-tools .sound-toggle')
    await expect(mute).toBeVisible()
    await expect(mute).toHaveAttribute('aria-pressed', 'false') // sound ON by default

    // A tap-to-hear speaks while sound is on. The STEP text is the target rather than
    // an ingredient line: an ingredient renders colour-coded measure pills that own
    // their own tap (« hear this amount »), so a click at its centre may land on a
    // pill instead — a step is one plain read-aloud button.
    const step = page.locator('.cook__step-read').first()
    await step.click()
    await expect.poll(() => spoke(page)).toBeGreaterThan(0)

    // Mute, then tap again — nothing more is spoken.
    await mute.click()
    await expect(mute).toHaveAttribute('aria-pressed', 'true')
    await expect(mute).toHaveClass(/is-muted/)
    const before = await spoke(page)
    await step.click()
    // Proving a sentence was NOT spoken: no DOM signal marks a silence, so give it the time it would have taken.
    await page.waitForTimeout(300)
    expect(await spoke(page)).toBe(before)

    // Unmute and it speaks again — a switch, not a one-way door.
    await mute.click()
    await step.click()
    await expect.poll(() => spoke(page)).toBeGreaterThan(before)
  })

  test13('the choice is per-device and survives a reload', async ({ page, app }) => {
    await app.boot({ route: '/kitchen/recipe/rc1/cook' })
    await page.locator('.cook__bar-tools .sound-toggle').click()

    await page.reload()
    await expect(page.locator('.cook')).toBeVisible()
    // Silence has to outlive the tab: a parent who muted on the bus does not want it
    // back the moment the app reloads.
    await expect(page.locator('.cook__bar-tools .sound-toggle')).toHaveClass(/is-muted/)
    const before = await spoke(page)
    await page.locator('.cook__step-read').first().click()
    // Proving a sentence was NOT spoken: no DOM signal marks a silence, so give it the time it would have taken.
    await page.waitForTimeout(300)
    expect(await spoke(page)).toBe(before)
  })

  test13('Réglages ▸ Voix mirrors the same switch', async ({ page, app }) => {
    // The bar toggles are where you REACH for it; this is the calm door, and both
    // must be the same flag — two switches that disagree would be worse than one.
    await app.boot({ route: '/settings?tab=settings&sub=ai&focus=voice' })
    const inSettings = page.locator('.operator__section .sound-toggle')
    await expect(inSettings).toBeVisible()
    await inSettings.click()
    await expect(inSettings).toHaveClass(/is-muted/)

    await page.goto('/kitchen/recipe/rc1/cook')
    await expect(page.locator('.cook__bar-tools .sound-toggle')).toHaveClass(/is-muted/)
  })
})

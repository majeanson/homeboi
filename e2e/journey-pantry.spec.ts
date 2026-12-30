import { test, expect, type Page } from '@playwright/test'
import { test as test2, stubGet } from './fixtures'
import { boxOf, settled } from './measure'
import { mockApi, seedState } from './mocks'

// JOURNEY — THE PANTRY & À RÉGLER (review #43; was pantry-advanced.spec.ts + a-regler-snooze.spec.ts).
//
// The garde-manger + the meal pools wear the same two faces as « La liste » and
// « Les notes » (lib/surfaceMode, the shared ModeToggle):
//
//   SIMPLE (the default) — rows keep their DO actions only: the check (and the
//     réserve's 🛍 restock). No ✏️/🗑 furniture.
//   AVANCÉ — the ✏️ rename (and the low list's 🗑 discard-without-buying, the
//     pools' ✏️/🗑) come back on every row. The ⚙ IS the non-touch door to
//     managing — there is no gesture fallback here, so the toggle can't regress.
//
// Guards the generalized pattern: default face carries no furniture, the ⚙ brings
// it back, the two flags are independent, and each survives a reload.

test.describe('pantry-advanced', () => {
  async function openPantry(page: Page) {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/kitchen?tab=pantry')
    await page.locator('.kitchen__low li').first().waitFor()
  }

  test('garde-manger: AVANCÉ puts ✏️/🗑 back on the low list', async ({ page }) => {
    await openPantry(page)

    // Simple: the low rows are check + name only — no RowActions furniture.
    const lowRows = page.locator('.kitchen__low li')
    const rowCount = await lowRows.count()
    expect(rowCount).toBeGreaterThan(0)
    await expect(page.locator('.kitchen__low .row-actions')).toHaveCount(0)
    // …and the use-soon list likewise.
    await expect(page.locator('.kitchen__soon .row-actions')).toHaveCount(0)

    const toggle = page.locator('.mode-toggle')
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')

    // Every low row now carries the pair; a plain CLICK on ✏️ opens the inline rename.
    expect(await page.locator('.kitchen__low .row-actions').count()).toBe(rowCount)
    await page.locator('.kitchen__low .row-actions__btn').first().click()
    await expect(page.locator('.kitchen__low .checkrow__edit input, .kitchen__low .edit-field__input').first()).toBeVisible()
  })

  test('the garde-manger mode is device-local and survives a reload', async ({ page }) => {
    await openPantry(page)
    await page.locator('.mode-toggle').click()
    await expect(page.locator('.kitchen__low .row-actions').first()).toBeVisible()

    await page.reload()
    await page.locator('.kitchen__low li').first().waitFor()
    await expect(page.locator('.mode-toggle')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.kitchen__low .row-actions').first()).toBeVisible()
  })

  test('meal pools: their OWN flag folds the row furniture the same way', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/kitchen')
    await page.locator('.kitchen__idea-row').first().waitFor()

    // Simple: an idea row is its chip (tap = plan) — no ✏️/🗑.
    await expect(page.locator('.kitchen__idea-row .row-actions')).toHaveCount(0)

    // The pools' ⚙ is a separate flag from the garde-manger's. Both inline pools
    // (Idées + Restants) carry one — same flag, so clicking either flips both.
    const toggle = page.locator('.kitchen__ideas .mode-toggle').first()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.kitchen__idea-row .row-actions').first()).toBeVisible()

    // Flipping the pools did not flip the garde-manger.
    await page.goto('/kitchen?tab=pantry')
    await page.locator('.kitchen__low li').first().waitFor()
    await expect(page.locator('.mode-toggle')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.kitchen__low .row-actions')).toHaveCount(0)
  })
})

// ───────────── the garde-manger says when it did not load (2026-12-30) ─────────────
// Its three lists got `data?.rows ?? []`: with a read pending or refused, the tab said nothing
// was running low, nothing was to finish and the réserve was bare.
test2.describe('the garde-manger says when it did not load', () => {
  const at = 1_760_000_000
  const LISTS = [
    { path: 'use-soon', add: 'Ajouter un aliment à finir', heading: 'À utiliser bientôt', empty: 'Rien à finir pour l’instant.', row: 'Épinards', full: { soon: [{ id: 'u1', item: 'Épinards', marked_at: at }] }, none: { soon: [] } },
    { path: 'reserve', add: 'Ajouter à la réserve', heading: 'La réserve', empty: 'Rien dans la réserve.', row: 'Sauce à spag', full: { reserve: [{ id: 'r1', item: 'Sauce à spag', location_id: null, created_at: at }] }, none: { reserve: [] } },
    { path: 'pantry', add: 'Ajouter un aliment', heading: 'À racheter', empty: 'Rien ne manque pour l’instant.', row: 'Beurre', full: { low: [{ id: 'p1', item: 'Beurre', marked_at: at }] }, none: { low: [] } },
  ]
  type List = (typeof LISTS)[number]

  const section = (page: Page, l: List) => page.locator('.kitchen section').filter({ has: page.getByRole('heading', { name: l.heading, exact: true }) })
  const plus = (page: Page, l: List) => section(page, l).locator('.sec-label__actbtn')
  const retry = (page: Page, l: List) => section(page, l).getByRole('button', { name: 'Réessayer' })
  const row = (page: Page, l: List) => section(page, l).locator('.kitchen__pantry-row', { hasText: l.row })
  const noEmptyText = async (page: Page) => {
    for (const l of LISTS) await expect(page.getByText(l.empty)).toHaveCount(0)
  }
  const stubAll = async (page: Page, answer: (l: List) => Parameters<typeof stubGet>[2]) => {
    const reads = []
    for (const l of LISTS) reads.push(await stubGet(page, l.path, answer(l)))
    return reads
  }

  test2.beforeEach(async ({ app }) => app.boot())

  for (const l of LISTS) {
    test2(`${l.path} failing says so in its own section, and the retry brings the rows`, async ({ page }) => {
      const reads = await stubAll(page, (x) => (x === l ? 500 : x.full))
      await page.goto('/kitchen?tab=pantry')
      await expect(retry(page, l)).toBeVisible({ timeout: 20_000 })
      await noEmptyText(page)
      await expect(plus(page, l)).toBeVisible()
      for (const other of LISTS.filter((x) => x !== l)) await expect(row(page, other)).toBeVisible()
      await expect(page.locator('.load-error')).toHaveCount(1)

      reads[LISTS.indexOf(l)]!.answer = l.full
      await retry(page, l).click()
      await expect(row(page, l)).toBeVisible()
      await expect(page.locator('.load-error')).toHaveCount(0)
    })
  }

  for (const width of [320, 390, 820]) {
    test2(`at ${width}px: three failed reads fit`, async ({ page }) => {
      await page.setViewportSize({ width, height: 860 })
      await stubAll(page, () => 500)
      await page.goto('/kitchen?tab=pantry')
      for (const l of LISTS) await expect(retry(page, l)).toBeVisible({ timeout: 20_000 })
      await noEmptyText(page)
      for (const l of LISTS)
        for (const part of [section(page, l), section(page, l).locator('.load-error'), retry(page, l), plus(page, l)]) {
          const box = await boxOf(part)
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(width)
        }
    })
  }

  test2('reads in flight show the rows’ shape, true empty answers the empty texts', async ({ page }) => {
    const reads = await stubAll(page, () => 'hold')
    await page.goto('/kitchen?tab=pantry')
    for (const l of LISTS) {
      await expect(section(page, l).locator('.skeleton')).toBeVisible({ timeout: 15_000 })
      await expect(plus(page, l)).toBeVisible()
    }
    await noEmptyText(page)

    LISTS.forEach((l, i) => (reads[i]!.answer = l.none))
    await page.reload()
    for (const l of LISTS) await expect(section(page, l).getByText(l.empty)).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.skeleton, .load-error')).toHaveCount(0)
  })

  test2('a failed refetch keeps the rows', async ({ page }) => {
    const reads = await stubAll(page, (l) => l.full)
    await page.goto('/kitchen?tab=pantry')
    for (const l of LISTS) await expect(row(page, l)).toBeVisible({ timeout: 15_000 })
    for (const r of reads) r.answer = 500
    // Coming back to the tab refetches a live read; three refusals and it counts as failed.
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(() => Math.min(...reads.map((r) => r.failures)), { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
    await settled(page)
    for (const l of LISTS) await expect(row(page, l)).toBeVisible()
    await expect(page.locator('.load-error')).toHaveCount(0)
  })

  for (const l of LISTS) {
    test2(`${l.path}: an add over a failed read does not pass for the whole list`, async ({ page }) => {
      await stubAll(page, (x) => (x === l ? 500 : x.full))
      await page.goto('/kitchen?tab=pantry')
      await expect(retry(page, l)).toBeVisible({ timeout: 20_000 })
      await plus(page, l).click()
      const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/api/${l.path}`))
      await section(page, l).locator('.edit-field input.input').fill('Lait')
      await page.keyboard.press('Enter')
      await posted
      await expect(section(page, l).locator('.edit-field')).toHaveCount(0)
      await expect(retry(page, l)).toBeVisible({ timeout: 20_000 })
      await expect(section(page, l).locator('.kitchen__pantry-row')).toHaveCount(0)
      await noEmptyText(page)
    })
  }

  test2('a read-only guest is told too, with no add', async ({ page }) => {
    await page.route('**/api/guest/whoami**', (route) => route.fulfill({ json: { kind: 'showcase' } }))
    await page.addInitScript(() => localStorage.setItem('babillard-guest-token', 'e2e-guest-token'))
    await stubAll(page, () => 500)
    await page.goto('/kitchen?tab=pantry')
    for (const l of LISTS) {
      await expect(retry(page, l)).toBeVisible({ timeout: 20_000 })
      await expect(plus(page, l)).toHaveCount(0)
    }
    await noEmptyText(page)
  })

  test2('a signed-out device meets one pairing prompt, not a retry', async ({ page }) => {
    await stubAll(page, () => 401)
    await page.goto('/kitchen?tab=pantry')
    await expect(page.locator('.pairprompt')).toHaveCount(1, { timeout: 15_000 })
    await expect(page.locator('.load-error')).toHaveCount(0)
  })
})

// ── folded from a-regler-snooze.spec.ts ──────────────────────────────────────────────
test.describe('a-regler-snooze', () => {
  // « Plus tard » on an « À régler » signal (bmad/11 tier-2 #7, migration 0122).
  //
  // The friction scan is DERIVED, so an acknowledgement has nowhere to live on the
  // thing itself — hence a table keyed on the signal's own key, household-scoped so
  // the kitchen tablet stops nagging about what the phone just quieted.
  //
  // Without it an unresolvable friction re-nagged on every scan: a ride whose driver
  // genuinely isn't settled yet, a birthday you've decided not to buy for. The one
  // surface built to REDUCE mental load was spending it.
  const SIGNALS = {
    signals: [
      { kind: 'ride', key: 'ride:e1', label: 'Soccer de Léa', at: 1, href: '/event/e1' },
      { kind: 'birthday', key: 'bday:p1', label: 'Mamie', at: 2, href: '/maison?section=family' },
    ],
  }

  test('« Plus tard » quiets one friction, behind an undo', async ({ page }) => {
    await mockApi(page, { overrides: { 'a-regler': SIGNALS } })
    const posts: Record<string, unknown>[] = []
    await page.route('**/api/a-regler', async (route) => {
      if (route.request().method() === 'POST') {
        posts.push(route.request().postDataJSON())
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
      }
      return route.fallback()
    })
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/settings?tab=board&sub=events&focus=thisWeek')

    const rows = page.locator('.tweek__regler .a-regler__row')
    await expect(rows).toHaveCount(2)

    // The control is a SIBLING of the row's link, not nested inside it — a button in
    // a link is a nested interactive no screen reader or keyboard handles sanely.
    const first = rows.first()
    await expect(first.locator('.a-regler__row-link .a-regler__snooze')).toHaveCount(0)
    await first.locator('.a-regler__snooze').click()

    // Hidden at once (useDeferredRemoval), and the write is HELD behind the toast —
    // the scan is live-polled, so writing first would let a poll flash the row back.
    await expect(rows).toHaveCount(1)
    await expect(page.locator('.undo-toast')).toBeVisible()
    expect(posts).toHaveLength(0)

    // Undo puts it back and nothing was ever written.
    await page.locator('.undo-toast__btn').first().click()
    await expect(rows).toHaveCount(2)
    expect(posts).toHaveLength(0)
  })

  test('letting the undo lapse writes the snooze, keyed on the signal', async ({ page }) => {
    await mockApi(page, { overrides: { 'a-regler': SIGNALS } })
    const posts: Record<string, unknown>[] = []
    await page.route('**/api/a-regler', async (route) => {
      if (route.request().method() === 'POST') {
        posts.push(route.request().postDataJSON())
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
      }
      return route.fallback()
    })
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/settings?tab=board&sub=events&focus=thisWeek')

    await page.locator('.tweek__regler .a-regler__row').first().locator('.a-regler__snooze').click()
    // DEFAULT_UNDO_MS is 15 s; wait past it for the held write to fire.
    await expect.poll(() => posts.length, { timeout: 25_000 }).toBe(1)
    // Keyed on the signal's own stable key, so the snooze follows the friction rather
    // than its position in the list.
    expect(posts[0]).toMatchObject({ key: 'ride:e1' })
  })

  // — WAITING MAIL (2026-09-15). The boîte aux lettres and the intake forms both park a
  // row at `status='pending'`, and until now the ONLY place either ever appeared was a
  // card inside Réglages ▸ Système. Grandma could record a note for the kids and it sat
  // there until somebody thought to go looking — the one promise those features make,
  // resting on a habit nobody has.
  //
  // They are ordinary frictions now, which is the whole point: they render through the
  // same `frictionRow`, ride the same board card, and snooze through the same key. This
  // asserts the two things that could silently be wrong — the SENTENCE (no count, no
  // sender name: existence only, NFR-CALM-1) and the DESTINATION.
  const MAIL = {
    signals: [
      { kind: 'mail-postbox', key: 'mail:postbox', label: '', href: '/settings?tab=settings&lens=regler&sub=tablets&focus=guestLinks' },
      { kind: 'mail-intake', key: 'mail:intake', label: '', href: '/settings?tab=settings&lens=regler&sub=tablets&focus=guestLinks' },
    ],
  }

  test('waiting mail reads as a friction — no count, and it lands on the review card', async ({ page }) => {
    await mockApi(page, { overrides: { 'a-regler': MAIL } })
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/settings?tab=board&sub=events&focus=thisWeek')

    const rows = page.locator('.tweek__regler .a-regler__row')
    await expect(rows).toHaveCount(2)

    // The sentences, in full. A `label`-less signal composing to a stray « — » or an
    // « undefined » is exactly the kind of thing a kind-agnostic renderer lets through.
    await expect(rows.nth(0)).toContainText('Un message reçu attend d’être classé')
    await expect(rows.nth(1)).toContainText('Des infos reçues attendent d’être ajoutées')
    // No tally leaked into the line (the review card says how many, once you are there).
    await expect(rows.nth(0)).not.toContainText(/\d/)

    // …and the fix is one tap to the card that files it. `focus=` is what survives the
    // next Réglages reshuffle, so assert THAT rather than a sub position.
    const href = await rows.nth(0).locator('.a-regler__row-link').getAttribute('href')
    expect(href).toContain('focus=guestLinks')
  })

  test('waiting mail snoozes like any other friction', async ({ page }) => {
    await mockApi(page, { overrides: { 'a-regler': MAIL } })
    const posts: Record<string, unknown>[] = []
    await page.route('**/api/a-regler', async (route) => {
      if (route.request().method() === 'POST') {
        posts.push(route.request().postDataJSON())
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
      }
      return route.fallback()
    })
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/settings?tab=board&sub=events&focus=thisWeek')

    await page.locator('.tweek__regler .a-regler__row').first().locator('.a-regler__snooze').click()
    await expect.poll(() => posts.length, { timeout: 25_000 }).toBe(1)
    // The constant key is what makes this work: the signal is re-derived every scan, so
    // a key that moved with the mail would snooze one message and nag about the next.
    expect(posts[0]).toMatchObject({ key: 'mail:postbox' })
  })
})

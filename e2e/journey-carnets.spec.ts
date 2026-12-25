import { test, expect, type Page, type Request, type Route } from '@playwright/test'
import { mockApi, seedState, BASE } from './mocks'
import { expectLineFits320, PNG_FILE, stubUploads, uploadFailed } from './interact'

// JOURNEY — CARNETS (review #43; was carnet-scene.spec.ts + carnet-restore.spec.ts).
//
// Behavioural coverage for the carnet SCENE (/cercle/carnet/:id) — §8/theme-4. The
// scene is a 2-segment toggle (« À surveiller » = what's due; « Le carnet » = the
// identity + tree + service history). This drives: both segments render, the tree
// (Ses choses → tapping a child carnet navigates into it, surfacing the breadcrumb),
// the service history from care-log, and the confirm-then-DELETE removal. Stubs the
// carnets tree + care-log + home-pins (the shared mock returns {} for all three).

test.describe('carnet-scene', () => {
  const DAY = 86400
  const carnet = (over: Record<string, unknown>) => ({
    parentId: null,
    kind: 'home',
    mediaKey: null,
    color: '#88a36f',
    facts: null,
    installedAt: null,
    lifespanMonths: null,
    linkId: null,
    notes: null,
    sort: 0,
    ...over,
  })

  // A house with one child thing (the water heater) — exercises the tree + breadcrumb.
  const HOME = carnet({ id: 'ca1', kind: 'home', name: 'Notre maison', installedAt: BASE - 3650 * DAY, notes: 'Construite en 1996.' })
  const HEATER = carnet({ id: 'ca2', parentId: 'ca1', kind: 'appliance', name: 'Chauffe-eau', color: '#F2A03D', installedAt: BASE - 1000 * DAY, lifespanMonths: 144 })
  const ENTRIES = [
    { id: 'cl1', carnetId: 'ca1', at: BASE - 30 * DAY, kind: 'service', title: 'Ramonage cheminée', note: 'Fait par Roy Ramonage', costCents: 14000, businessId: null, mediaKeys: [] },
  ]

  async function stubCarnet(page: Page) {
    await page.route('**/api/carnets**', async (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'GET') {
        const body = url.searchParams.get('archived') === '1' ? { carnets: [] } : { carnets: [HOME, HEATER], soon: [] }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    })
    await page.route('**/api/care-log**', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ entries: ENTRIES }) })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    })
    await page.route('**/api/home-pins**', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pins: [] }) })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    })
  }

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
  })

  test('the carnet scene shows the hero + both segments', async ({ page }) => {
    await stubCarnet(page)
    await page.goto('/cercle/carnet/ca1')
    await expect(page.locator('.scene.carnet-scene')).toHaveAttribute('aria-label', 'Notre maison')
    await expect(page.locator('.carnet-hero__main h2', { hasText: 'Notre maison' })).toBeVisible()
    for (const label of ['À surveiller', 'Le carnet']) {
      await expect(page.locator('.subtabs__opt', { hasText: label })).toBeVisible()
    }
  })

  test('« Le carnet » shows identity, the child thing, and the service history', async ({ page }) => {
    await stubCarnet(page)
    await page.goto('/cercle/carnet/ca1')
    // Default segment is « Le carnet » (nothing due → soon empty).
    await expect(page.getByText('Identité')).toBeVisible()
    await expect(page.locator('.carnet-chose__name', { hasText: 'Chauffe-eau' })).toBeVisible()
    await expect(page.locator('.cercle-row__name', { hasText: 'Ramonage cheminée' })).toBeVisible()
  })

  test('tapping a child thing navigates into its carnet (breadcrumb appears)', async ({ page }) => {
    await stubCarnet(page)
    await page.goto('/cercle/carnet/ca1')
    await page.locator('.carnet-chose', { hasText: 'Chauffe-eau' }).click()
    await page.waitForURL(/\/cercle\/carnet\/ca2/)
    // A child sits inside a parent → the ancestor breadcrumb renders.
    await expect(page.locator('.carnet-crumbs')).toBeVisible()
    await expect(page.locator('.carnet-crumbs__here', { hasText: 'Chauffe-eau' })).toBeVisible()
  })

  test('« À surveiller » surfaces recent history entries', async ({ page }) => {
    await stubCarnet(page)
    await page.goto('/cercle/carnet/ca1')
    await page.locator('.subtabs__opt', { hasText: 'À surveiller' }).click()
    await expect(page.getByText('Dernières entrées')).toBeVisible()
    await expect(page.locator('.cercle-row__name', { hasText: 'Ramonage cheminée' })).toBeVisible()
  })

  test('deleting the carnet confirms then DELETEs', async ({ page }) => {
    await stubCarnet(page)
    await page.goto('/cercle/carnet/ca1')
    // The carnet's own edit/delete moved out of the Identité block (invisible from the
    // « Surveiller » tab) into the scene head's ⋯ overflow — one tab-independent door.
    await page.locator('.scene__head .action-menu__btn').click()
    await page.getByRole('menuitem', { name: 'Supprimer le carnet' }).click()
    // The heavy delete asks first (useConfirm, confirmLabel « Supprimer le carnet »).
    const isDelete = (r: Request) => r.method() === 'DELETE' && new URL(r.url()).pathname === '/api/carnets'
    await Promise.all([
      page.waitForRequest(isDelete, { timeout: 20_000 }),
      page.getByRole('button', { name: 'Supprimer le carnet' }).click(),
    ])
  })

  // ---- The write seams: care-log, « en cas de pépin » pins, attached docs ------
  //
  // Everything above reads. What follows drives the seams a silent break costs real
  // data on: the DEFERRED-REMOVAL undo (a row that resurrects mid-undo, or a DELETE
  // that fires despite « Annuler ») and the R2 doc strip (a blob that can't be opened).
  // Both were behaviourally uncovered — the scene's coverage stopped at render + the
  // carnet's own DELETE.

  const PIN = { id: 'hp1', carnetId: 'ca1', kind: 'water', label: 'Valve principale', detail: 'Sous-sol, derriere la trappe.', mediaKey: null, sort: 0 }

  // Same stub as above, but with the care-log / pin frames per test and a request log
  // so a test can assert a write did NOT happen (the interesting half of an undo).
  function stubWritable(page: Page, opts: { entries?: unknown[]; pins?: unknown[] } = {}) {
    const seen: { method: string; path: string }[] = []
    const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    const wire = async (route: Route, get: unknown) => {
      const m = route.request().method()
      const path = new URL(route.request().url()).pathname
      if (m === 'GET') return json(route, get)
      seen.push({ method: m, path })
      return json(route, { ok: true })
    }
    return {
      seen,
      install: async () => {
        await page.route('**/api/carnets**', async (route) => {
          const url = new URL(route.request().url())
          if (route.request().method() === 'GET') {
            return json(route, url.searchParams.get('archived') === '1' ? { carnets: [] } : { carnets: [HOME, HEATER], soon: [] })
          }
          seen.push({ method: route.request().method(), path: url.pathname })
          return json(route, { ok: true })
        })
        await page.route('**/api/care-log**', (route) => wire(route, { entries: opts.entries ?? ENTRIES }))
        await page.route('**/api/home-pins**', (route) => wire(route, { pins: opts.pins ?? [] }))
      },
    }
  }

  const logRow = (page: Page, title: string) => page.locator('.carnet-logrow', { hasText: title })
  const pinRow = (page: Page, label: string) => page.locator('.carnet-pinrow', { hasText: label })
  const careLogCalls = (seen: { method: string; path: string }[]) => seen.filter((r) => r.path === '/api/care-log')

  test('Annuler on a care-log delete puts the row back and never sends the DELETE', async ({ page }) => {
    // The undo seam. `removeLog` holds the write behind the toast (useDeferredRemoval),
    // so an undo must leave the server completely untouched — not delete-then-recreate.
    const api = stubWritable(page)
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    const row = logRow(page, 'Ramonage')
    await expect(row).toBeVisible()

    await row.getByRole('button', { name: 'Supprimer' }).click()
    await expect(row).toHaveCount(0) // hidden at once — no waiting on the server
    await expect(page.locator('.undo-toast')).toBeVisible()

    await page.locator('.undo-toast__btn').first().click()
    await expect(row).toBeVisible()
    // The whole point: the write never ran, so there is nothing to reconcile.
    expect(careLogCalls(api.seen)).toEqual([])
  })

  test('a refetch mid-undo cannot resurrect the deleted care-log row', async ({ page }) => {
    // The bug useDeferredRemoval exists to kill: the list is `live` (staleTime 0), so a
    // poll / realtime nudge lands while the DELETE is still held, and the row flashes
    // back from a server frame that legitimately still contains it. `visible()` filters
    // it out of the render, so no refetch can put it back. Driven here by the focus
    // refetch (`live.refetchOnWindowFocus`) rather than by waiting out the poll.
    const api = stubWritable(page)
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    const row = logRow(page, 'Ramonage')
    await expect(row).toBeVisible()

    await row.getByRole('button', { name: 'Supprimer' }).click()
    await expect(row).toHaveCount(0)

    // Force a real GET while the removal is still pending, and prove one arrived.
    const refetched = page.waitForRequest((r) => r.method() === 'GET' && new URL(r.url()).pathname === '/api/care-log')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await refetched

    // The server frame still lists the entry; the row must stay gone regardless.
    await expect(row).toHaveCount(0)
    await expect(page.locator('.undo-toast')).toBeVisible()
  })

  test('letting the undo expire sends the DELETE once', async ({ page }) => {
    // The other half: no Annuler → the held write commits. 15 s hold
    // (toast.tsx DEFAULT_UNDO_MS), which is why this one waits.
    const api = stubWritable(page)
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    await logRow(page, 'Ramonage').getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.locator('.undo-toast')).toBeVisible()

    // Poll the recorded calls rather than reading them once after waitForRequest:
    // that resolves when the request is ISSUED, which can beat the route handler that
    // records it. (Cost one red run — the DELETE had fired and the log was still empty.)
    await expect
      .poll(() => careLogCalls(api.seen).filter((r) => r.method === 'DELETE').length, { timeout: 30_000 })
      .toBe(1)
  })

  test('deleting a care-log entry does not hide a pin (separate removal scopes)', async ({ page }) => {
    // useDeferredRemoval buckets by the query key's RESOURCE HEAD, so care-log and
    // home-pins are independent. Ids are globally unique, but a shared bucket would
    // still be the wrong model — and this is the cheapest way to say so out loud.
    const api = stubWritable(page, { pins: [PIN] })
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    const pin = pinRow(page, 'Valve principale')
    await expect(pin).toBeVisible()

    await logRow(page, 'Ramonage').getByRole('button', { name: 'Supprimer' }).click()
    await expect(logRow(page, 'Ramonage')).toHaveCount(0)
    await expect(pin).toBeVisible()
  })

  test('Annuler on a pin delete puts it back and never sends the DELETE', async ({ page }) => {
    const api = stubWritable(page, { pins: [PIN] })
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    const pin = pinRow(page, 'Valve principale')
    await expect(pin).toBeVisible()

    await pin.getByRole('button', { name: 'Supprimer' }).click()
    await expect(pin).toHaveCount(0)
    await page.locator('.undo-toast__btn').first().click()
    await expect(pin).toBeVisible()
    expect(api.seen.filter((r) => r.path === '/api/home-pins')).toEqual([])
  })

  test('adding a care-log entry POSTs it', async ({ page }) => {
    const api = stubWritable(page)
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    // SectionAdd unfolds the form under Historique.
    await page.locator('.sec-label__actbtn[aria-label="Ajouter au carnet"]').click()
    await page.getByLabel('Titre').fill('Changement d anode')
    // A NEW entry's submit label is « Ajouter au carnet » too (FormFooter saveLabel) —
    // the same string as the toggle that opened the form, so scope to the form itself.
    await Promise.all([
      page.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/care-log'),
      page.locator('.operator__inline-form').getByRole('button', { name: 'Ajouter au carnet' }).click(),
    ])
  })

  test('editing a care-log entry seeds the form and PATCHes it', async ({ page }) => {
    const api = stubWritable(page)
    await api.install()
    await page.goto('/cercle/carnet/ca1')
    await logRow(page, 'Ramonage').getByRole('button', { name: 'Modifier' }).click()
    const title = page.getByLabel('Titre')
    await expect(title).toHaveValue('Ramonage cheminée') // seeded from the row, not blank
    await title.fill('Ramonage, 2e passe')
    await Promise.all([
      page.waitForRequest((r) => r.method() === 'PATCH' && new URL(r.url()).pathname === '/api/care-log'),
      page.getByRole('button', { name: 'Enregistrer' }).click(),
    ])
  })

  test('an attached PDF opens the read sheet; a photo stays an image', async ({ page }) => {
    // The R2 read seam (CarnetDocs). A key's `.pdf` suffix picks the tile: PDF → a
    // button that opens the inline <iframe> sheet, anything else → a zoomable <img>.
    // A break here is silent — the doc is still stored, just unreachable.
    const api = stubWritable(page, {
      entries: [{ ...ENTRIES[0], mediaKeys: ['care/fac1.pdf', 'care/photo1.jpg'] }],
    })
    await api.install()
    // The blobs never resolve in this harness; serve a real 1px GIF so the <img> does
    // not hit DocTile's onError path and flip itself into a PDF tile.
    await page.route('**/api/img/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') }),
    )
    await page.goto('/cercle/carnet/ca1')
    const docs = logRow(page, 'Ramonage').locator('.carnet-docs')
    await expect(docs.locator('.carnet-docs__pdf')).toHaveCount(1)
    await expect(docs.locator('img')).toHaveCount(1)

    await docs.locator('.carnet-docs__pdf').click()
    const frame = page.locator('.carnet-docsheet__frame')
    await expect(frame).toBeVisible()
    await expect(frame).toHaveAttribute('src', '/api/img/care/fac1.pdf')
  })

  // ---- A failed upload is said, and what did land is kept (2026-12-25) ----------
  //
  // Every photo/document field here swallowed its upload error: the picture just never
  // appeared. Only a 503 (no R2 on this install) may stay silent.

  test.describe('a failed photo or document upload', () => {
    const modal = (page: Page) => page.locator('.kit-modal')
    const input = (page: Page) => modal(page).locator('.business-form__photo input[type="file"]')
    const title = (page: Page) => modal(page).getByLabel('Titre')
    const name = (page: Page) => modal(page).getByLabel('Nom', { exact: true })
    // The row write, not the blob POST that shares its endpoint.
    const saved = (page: Page, method: string, path: string) =>
      page.waitForRequest(
        (r) =>
          r.method() === method &&
          new URL(r.url()).pathname === `/api/${path}` &&
          !!r.headers()['content-type']?.startsWith('application/json'),
      )

    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await stubWritable(page).install()
      await page.route('**/api/img/**', (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: PNG_FILE.buffer }),
      )
    })

    async function openPin(page: Page) {
      await page.goto('/cercle/carnet/ca1')
      await page.locator('.sec-label__actbtn[aria-label="Ajouter un repère"]').click()
      await modal(page).getByLabel('Quoi ?').fill('Valve principale')
    }
    async function openLog(page: Page) {
      await page.goto('/cercle/carnet/ca1')
      await page.locator('.sec-label__actbtn[aria-label="Ajouter au carnet"]').click()
      await title(page).fill('Ramonage 2026')
    }
    // PhotoField, through the carnet's own form.
    async function openCarnet(page: Page, mediaKey: string | null) {
      await page.route('**/api/carnets**', (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        const archived = new URL(route.request().url()).searchParams.get('archived') === '1'
        return route.fulfill({ json: archived ? { carnets: [] } : { carnets: [{ ...HOME, mediaKey }, HEATER], soon: [] } })
      })
      await page.goto('/cercle/carnet/ca1')
      await page.locator('.scene__head .action-menu__btn').click()
      await page.getByRole('menuitem', { name: 'Modifier le carnet' }).click()
      await name(page).fill('Le chalet')
    }

    test('a carnet photo: the old photo and the typed name stay, the same file retries', async ({ page }) => {
      await openCarnet(page, 'old.jpg')
      await stubUploads(page, 'carnets', (n) => (n === 1 ? 500 : 'new.jpg'))
      const img = modal(page).locator('.business-form__photo-img')
      await input(page).setInputFiles(PNG_FILE)
      await expect(uploadFailed(page)).toBeVisible()
      await expectLineFits320(page)
      await expect(img).toHaveAttribute('src', /old\.jpg/)
      await expect(name(page)).toHaveValue('Le chalet')
      // A browser fires no change for the SAME file while the input still holds it.
      // Playwright always fires one, so the emptied input is what has to be checked.
      await expect(input(page)).toHaveValue('')

      await input(page).setInputFiles(PNG_FILE)
      await expect(img).toHaveAttribute('src', /new\.jpg/)
      await expect(uploadFailed(page)).toHaveCount(0)
      const patch = saved(page, 'PATCH', 'carnets')
      await modal(page).getByRole('button', { name: 'Enregistrer' }).click()
      expect((await patch).postDataJSON()).toMatchObject({ name: 'Le chalet', mediaKey: 'new.jpg' })
    })

    test('a pin photo: a dropped connection is said, the same file retries', async ({ page }) => {
      await openPin(page)
      await stubUploads(page, 'home-pins', () => 'pin.jpg')
      let dropped = false
      await page.route('**/api/home-pins**', (route) => {
        if (dropped || route.request().method() !== 'POST') return route.fallback()
        dropped = true
        return route.abort('connectionreset')
      })
      await input(page).setInputFiles(PNG_FILE)
      await expect(uploadFailed(page)).toBeVisible()
      await expectLineFits320(page)
      await expect(modal(page).getByLabel('Quoi ?')).toHaveValue('Valve principale')
      await expect(input(page)).toHaveValue('')

      await input(page).setInputFiles(PNG_FILE)
      await expect(modal(page).locator('.business-form__photo-img')).toHaveAttribute('src', /pin\.jpg/)
      await expect(uploadFailed(page)).toHaveCount(0)
      const post = saved(page, 'POST', 'home-pins')
      await modal(page).getByRole('button', { name: 'Ajouter un repère' }).click()
      expect((await post).postDataJSON()).toMatchObject({ label: 'Valve principale', mediaKey: 'pin.jpg' })
    })

    test('three documents, the second fails: the other two are kept and saved', async ({ page }) => {
      await openLog(page)
      const uploads = await stubUploads(page, 'care-log', (n) => (n === 2 ? 500 : n === 3 ? 'care3.pdf' : `care${n}.jpg`))
      const pdf = { name: 'facture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 facture') }
      const second = { ...PNG_FILE, name: 'deux.png' }
      const docs = modal(page).locator('.carnet-docs__doc')
      await input(page).setInputFiles([PNG_FILE, second, pdf])
      await expect(uploadFailed(page)).toBeVisible()
      await expect(docs).toHaveCount(2)
      await expectLineFits320(page)
      await expect(title(page)).toHaveValue('Ramonage 2026')
      await expect(input(page)).toHaveValue('')
      // Images are re-encoded; a PDF goes up byte for byte.
      expect(uploads.map((u) => u.type)).toEqual(['image/jpeg', 'image/jpeg', 'application/pdf'])
      expect(uploads[2]?.body?.equals(pdf.buffer)).toBe(true)

      await input(page).setInputFiles(second)
      await expect(docs).toHaveCount(3)
      await expect(uploadFailed(page)).toHaveCount(0)
      const post = saved(page, 'POST', 'care-log')
      await modal(page).getByRole('button', { name: 'Ajouter au carnet' }).click()
      expect((await post).postDataJSON()).toMatchObject({
        title: 'Ramonage 2026',
        mediaKeys: ['care1.jpg', 'care3.pdf', 'care4.jpg'],
      })
    })

    test('an entry cannot be saved while its document is still going up', async ({ page }) => {
      await openLog(page)
      let land = (_key: string) => {}
      const uploads = await stubUploads(page, 'care-log', () => new Promise<string>((resolve) => (land = resolve)))
      const save = modal(page).getByRole('button', { name: 'Ajouter au carnet' })
      await expect(save).toBeEnabled()
      await input(page).setInputFiles(PNG_FILE)
      await expect.poll(() => uploads.length).toBe(1)
      await expect(save).toBeDisabled()
      land('late.jpg')
      await expect(save).toBeEnabled()
      await expect(modal(page).locator('.carnet-docs__doc')).toHaveCount(1)
    })

    for (const { what, path, open } of [
      { what: 'a carnet photo', path: 'carnets', open: (page: Page) => openCarnet(page, null) },
      { what: 'a pin photo', path: 'home-pins', open: openPin },
      { what: 'a document', path: 'care-log', open: openLog },
    ]) {
      test(`no photo storage (503) stays silent: ${what}`, async ({ page }) => {
        await open(page)
        const uploads = await stubUploads(page, path, () => 503)
        const add = modal(page).locator('.business-form__photo-add')
        const idle = (await add.innerText()).trim()
        await input(page).setInputFiles(PNG_FILE)
        await expect.poll(() => uploads.length).toBe(1)
        await expect(add).toHaveText(idle) // « Envoi… » is over
        await expect(page.getByRole('alert')).toHaveCount(0)
      })
    }
  })

  // ---- Entretien rows are editable from the scene (REVIEW-PASS « crn ») ---------
  //
  // A carnet-scoped upkeep row was read-only text while care-log and pins both carried
  // RowActions, so changing "filtre de la fournaise, tous les 3 mois" meant leaving the
  // carnet for Réglages ▸ Corvées. Same two doors as its siblings now, and edit opens
  // the ONE task form rather than a fourth copy of an upkeep form.

  const UPKEEP = {
    id: 'hp9',
    title: 'Filtre de la fournaise',
    kind: 'upkeep',
    carnet_id: 'ca1',
    at: BASE + 30 * DAY,
    nextAt: BASE + 30 * DAY,
    recur_json: null,
    recur_from: null,
    budget_cents: null,
    color: null,
    notes: null,
    done: 0,
    snoozedUntil: null,
  }

  // NOTE: this registers AFTER stubWritable's routes and Playwright matches the most
  // recently registered first, so this handler — not that one — sees every
  // /api/home-projects call. It therefore has to do the recording itself; the first
  // version didn't, which made the undo assertion below trivially true (an empty array
  // that proved nothing, over a DELETE that could have fired).
  async function stubUpkeep(page: Page, seen: { method: string; path: string }[]) {
    await page.route('**/api/home-projects**', async (route) => {
      const m = route.request().method()
      if (m === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: [UPKEEP] }) })
      }
      seen.push({ method: m, path: new URL(route.request().url()).pathname })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    })
  }

  const upkeepRow = (page: Page) => page.locator('.cercle-row', { hasText: 'Filtre de la fournaise' })

  test('an Entretien row can be edited without leaving the carnet', async ({ page }) => {
    const api = stubWritable(page)
    await api.install()
    await stubUpkeep(page, api.seen)
    await page.goto('/cercle/carnet/ca1')
    await expect(upkeepRow(page)).toBeVisible()

    await upkeepRow(page).getByRole('button', { name: 'Modifier' }).click()
    // The one task form, seeded — not a blank fourth upkeep form.
    const title = page.locator('.task-form').getByRole('combobox').first()
    await expect(title).toHaveValue('Filtre de la fournaise')
  })

  test('deleting an Entretien row defers behind « Annuler », like its siblings', async ({ page }) => {
    const api = stubWritable(page)
    await api.install()
    await stubUpkeep(page, api.seen)
    await page.goto('/cercle/carnet/ca1')
    await expect(upkeepRow(page)).toBeVisible()

    await upkeepRow(page).getByRole('button', { name: 'Supprimer' }).click()
    await expect(upkeepRow(page)).toHaveCount(0)
    await expect(page.locator('.undo-toast')).toBeVisible()

    await page.locator('.undo-toast__btn').first().click()
    await expect(upkeepRow(page)).toBeVisible()
    // ['home-projects'] is polled live, so the undo must leave the server untouched.
    expect(api.seen.filter((r) => r.path === '/api/home-projects')).toEqual([])
  })
})

// ── folded from carnet-restore.spec.ts ──────────────────────────────────────────────
test.describe('carnet-restore', () => {
  // Behavioural coverage for « Les carnets » — the reversible archive (§8/theme-4, the
  // last real e2e gap). A carnet's « supprimer » ARCHIVES (archived_at) rather than
  // hard-deleting, so the Carnets tab shows a collapsed "Carnets archivés" list whose
  // « Restaurer » PATCHes restore:true and clears archived_at on the subtree. The shared
  // mock returns {} for /api/carnets, which would render the empty state — so this stubs
  // the tree GET + its ?archived=1 variant, and asserts the restore write (every mock
  // write returns {ok:true}, so we assert the request, not a refetched outcome).

  const carnet = (over: Record<string, unknown>) => ({
    parentId: null,
    kind: 'home',
    mediaKey: null,
    color: '#88a36f',
    facts: null,
    installedAt: null,
    lifespanMonths: null,
    linkId: null,
    notes: null,
    sort: 0,
    ...over,
  })

  const HOME = carnet({ id: 'ca1', kind: 'home', name: 'Notre maison' })
  const ARCHIVED = carnet({ id: 'ca9', kind: 'auto', name: 'Ancienne Civic', color: '#5891AC' })

  // GET /api/carnets → the live tree; GET /api/carnets?archived=1 → the archived roots
  // (only fetched for an operator). Writes hand back {ok:true}.
  async function stubCarnets(page: Page) {
    await page.route('**/api/carnets**', async (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'GET') {
        const body =
          url.searchParams.get('archived') === '1'
            ? { carnets: [ARCHIVED] }
            : { carnets: [HOME], soon: [] }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    })
  }

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
  })

  test('the Carnets tab lists top-level carnets', async ({ page }) => {
    await stubCarnets(page)
    await page.goto('/maison?section=carnets')
    await expect(page.locator('.cercle-row__name', { hasText: 'Notre maison' })).toBeVisible()
  })

  test('restoring an archived carnet PATCHes restore:true', async ({ page }) => {
    await stubCarnets(page)
    await page.goto('/maison?section=carnets')
    // The reversible-archive list is collapsed by default (calm) — expand it first.
    await page.getByRole('button', { name: /Carnets archivés/ }).click()
    await expect(page.locator('.cercle-row__name', { hasText: 'Ancienne Civic' })).toBeVisible()
    // « Restaurer » sends a PATCH carrying restore:true — assert both.
    const isRestore = (r: Request) =>
      r.method() === 'PATCH' &&
      new URL(r.url()).pathname === '/api/carnets' &&
      (() => {
        try {
          return JSON.parse(r.postData() || '{}').restore === true
        } catch {
          return false
        }
      })()
    await Promise.all([
      page.waitForRequest(isRestore, { timeout: 20_000 }),
      page.getByRole('button', { name: 'Restaurer' }).click(),
    ])
  })
})

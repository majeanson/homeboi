import { test, expect, type Page } from '@playwright/test'
import { mockApi, seedState, BASE, BOARD } from './mocks'
import { boxOf, settled } from './measure'
import { test as test3, stubGet } from './fixtures'

// JOURNEY — DRAWINGS (review #43; was drawings.spec.ts + drawing-zoom.spec.ts + drawing-age.spec.ts).
//
// The drawing collection / gallery (#14). Smoke coverage so CI exercises the new
// surface: the kept drawings render, the ＋ opens the full draw pad, and the
// toddler lens shows the same wall (bigger tiles, no delete).

test.describe('drawings', () => {
  test('gallery renders the kept drawings and opens the draw pad', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })

    await page.goto('/drawings')
    await expect(page.getByRole('heading', { name: 'Mes dessins' })).toBeVisible({ timeout: 15_000 })
    // Two kept drawings from the fixture.
    await expect(page.locator('.drawgallery__item')).toHaveCount(2)

    // ＋ Dessiner opens the full pad (full-screen overlay with the tool bar).
    await page.getByRole('button', { name: 'Dessiner' }).click()
    await expect(page.locator('.drawpad')).toBeVisible()
    await expect(page.locator('.drawpad__canvas')).toBeVisible()
  })

  test('toddler gallery shows the wall without delete controls', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 1280 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'toddler', lang: 'fr', surface: 'kiosk' })

    await page.goto('/drawings')
    await expect(page.locator('.drawgallery__grid--kid')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.drawgallery__item')).toHaveCount(2)
    // Toddler lens never exposes destructive delete.
    await expect(page.locator('.drawgallery__del')).toHaveCount(0)
  })

  // A tile's overlay controls belong over the PICTURE, never over the credit line.
  //
  // `.drawgallery__item` is the positioned ancestor and it is taller than the drawing
  // (image, then « qui · quand »), so a `bottom`-anchored overlay lands on the credit
  // rather than on the picture. That is what shipped: the pin sat straight over the
  // author's face and the first letters of their name — visible in any screenshot of
  // the wall, and invisible to every assertion, because overlapping boxes still render
  // and still pass a visibility check (2026-09-10).
  //
  // Measured, not eyeballed: two boxes overlap or they do not.
  test('the pin never covers who drew it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    await page.goto('/drawings')
    await expect(page.locator('.drawgallery__item').first()).toBeVisible({ timeout: 15_000 })

    const hits = await page.locator('.drawgallery__item').evaluateAll((items) =>
      items
        .map((item) => {
          const box = (sel: string) => {
            const el = item.querySelector(sel)
            return el ? el.getBoundingClientRect() : null
          }
          const credit = box('.drawgallery__meta')
          const img = box('.drawgallery__open img') ?? box('.drawgallery__img')
          const overlaps = (a: DOMRect | null, b: DOMRect | null) =>
            !!a && !!b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
          return ['.drawgallery__pin', '.drawgallery__del']
            .map((sel) => {
              const c = box(sel)
              if (!c) return null
              if (overlaps(c, credit)) return `${sel} covers the credit line`
              // …and it must actually be ON the picture, not floating in the gap.
              if (!overlaps(c, img)) return `${sel} sits outside the drawing`
              return null
            })
            .filter(Boolean)
        })
        .flat(),
    )
    expect(hits, 'a tile overlay must sit on the drawing, never on « qui · quand »').toEqual([])
  })
})

// ── folded from drawing-zoom.spec.ts ──────────────────────────────────────────────
test.describe('drawing-zoom', () => {
  // Verifies the DrawPad zoom/pan + pen-takeover (#14) in the running app. Multi-touch
  // pinch can't be driven headlessly, but the wheel zoom exercises the same viewport,
  // and a simulated pen drag exercises the takeover that replaced signature_pad's own
  // input — including drawing WHILE zoomed and the export-flatten-to-1× fix.

  async function openPad(page: Page) {
    await page.goto('/drawings')
    await expect(page.getByRole('heading', { name: 'Mes dessins' })).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Dessiner' }).click()
    const canvas = page.locator('.drawpad__canvas')
    await expect(canvas).toBeVisible()
    return canvas
  }

  // Drag the pen across the canvas (default mode) — content is detected via the
  // committed PointGroup, so the gallery save isn't treated as empty.
  async function drawStroke(page: Page, box: { x: number; y: number; width: number; height: number }) {
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 10 })
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 10 })
    await page.mouse.up()
  }

  test('the wheel zooms the canvas; the zoom badge taps back to fit', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    const canvas = await openPad(page)
    const box = await boxOf(canvas)

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -600) // zoom in

    // The badge only renders once zoomed past 100%, so its presence proves the zoom.
    const badge = page.locator('.drawpad__zoom')
    await expect(badge).toBeVisible()
    await expect(badge).toContainText('%')

    await badge.click() // snap back to fit
    await expect(badge).toHaveCount(0)
  })

  test('a freehand stroke is detected and saved (pen takeover at 1×)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    const canvas = await openPad(page)
    const box = await boxOf(canvas)

    await drawStroke(page, box)

    // Save (Épingler) → the gallery POSTs the drawing. If the takeover left the pad
    // "empty", save() would cancel without a request.
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/drawings') && r.method() === 'POST', { timeout: 10_000 }),
      page.getByRole('button', { name: 'Épingler', exact: true }).click(),
    ])
    expect(req).toBeTruthy()
  })

  test('a stroke drawn WHILE zoomed in still saves', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 })
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
    const canvas = await openPad(page)
    const box = await boxOf(canvas)

    // Zoom in first…
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -600)
    await expect(page.locator('.drawpad__zoom')).toBeVisible()

    // …then draw at the zoom (coords map screen→content), and save (flattens to 1×).
    await drawStroke(page, box)
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/drawings') && r.method() === 'POST', { timeout: 10_000 }),
      page.getByRole('button', { name: 'Épingler', exact: true }).click(),
    ])
    expect(req).toBeTruthy()
  })

  // The pad drops its draft and the page closes it BEFORE the save is sent, so a failed save
  // used to be the end of the drawing, with nothing said (2026-12-24). The page now keeps
  // what did not land and offers it again.
  test.describe('a failure is said, and the drawing kept', () => {
    type Write = { method: string; body: { id?: string }; key: string | undefined }

    // 320 px is the narrowest phone. `fail` decides, per write to /api/drawings (1 = first),
    // whether the server refuses it.
    async function gallery(page: Page, fail: (n: number) => boolean): Promise<Write[]> {
      await page.setViewportSize({ width: 320, height: 640 })
      await mockApi(page)
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
      const writes: Write[] = []
      await page.route('**/api/drawings', async (route) => {
        const req = route.request()
        if (req.method() === 'GET') return route.fallback()
        writes.push({ method: req.method(), body: req.postDataJSON(), key: req.headers()['idempotency-key'] })
        if (fail(writes.length)) return route.fulfill({ status: 500, json: { error: 'panne' } })
        return route.fulfill({ json: { ok: true, id: 'dg_new' } })
      })
      return writes
    }

    const unsaved = (page: Page) => page.locator('.drawgallery').getByRole('alert')
    const retry = (page: Page) => page.getByRole('button', { name: 'Réessayer' })

    async function strokeAndSave(page: Page) {
      const canvas = page.locator('.drawpad__canvas')
      await expect(canvas).toBeVisible()
      await drawStroke(page, await boxOf(canvas))
      await page.getByRole('button', { name: 'Épingler', exact: true }).click()
      await expect(page.locator('.drawpad')).toHaveCount(0)
    }

    async function modify(page: Page, id: string) {
      await page.locator(`[data-item="${id}"] .drawgallery__open`).click()
      await page.locator('.draw-choice__opt').first().click()
      await strokeAndSave(page)
    }

    // Each box's own edge: a clipped row reads 0 on a scrollWidth check (CLAUDE.md).
    async function expectFits(page: Page) {
      for (const el of [unsaved(page), retry(page)]) {
        const box = await boxOf(el)
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    }

    test('the server refuses a new drawing: « Réessayer » sends it again', async ({ page }) => {
      const writes = await gallery(page, (n) => n === 1)
      await openPad(page)
      await strokeAndSave(page)

      await expect(unsaved(page)).toContainText('Pas enregistré')
      await expectFits(page)
      await retry(page).click()
      await expect(unsaved(page)).toHaveCount(0)
      await expect(retry(page)).toHaveCount(0)
      expect(writes.map((w) => w.method)).toEqual(['POST', 'POST'])
      // One key for both: if the first had landed and only its answer was lost, the server
      // answers the retry from its ledger instead of keeping the drawing twice.
      expect(writes[0]?.key).toBeTruthy()
      expect(writes[1]?.key).toBe(writes[0]?.key)
    })

    test('the upload drops: same line, same retry, and a double tap sends once', async ({ page }) => {
      const writes = await gallery(page, () => false)
      let uploads = 0
      await page.route('**/api/note-media', (route) => (++uploads === 1 ? route.abort('failed') : route.fallback()))
      await openPad(page)
      await strokeAndSave(page)

      await expect(unsaved(page)).toContainText('Pas enregistré')
      await expectFits(page)
      expect(writes).toHaveLength(0)
      await retry(page).dblclick()
      await expect(unsaved(page)).toHaveCount(0)
      expect(writes.map((w) => w.method)).toEqual(['POST'])
    })

    test('an edit that fails is retried on the same drawing', async ({ page }) => {
      const writes = await gallery(page, (n) => n === 1)
      await page.goto('/drawings')
      await modify(page, 'dg2')

      await expect(unsaved(page)).toContainText('Pas enregistré')
      await expectFits(page)
      await retry(page).click()
      await expect(unsaved(page)).toHaveCount(0)
      expect(writes.map((w) => [w.method, w.body.id])).toEqual([
        ['PATCH', 'dg2'],
        ['PATCH', 'dg2'],
      ])
    })

    test('a second failure does not push out the first', async ({ page }) => {
      const writes = await gallery(page, (n) => n <= 2)
      await openPad(page)
      await strokeAndSave(page)
      await expect(unsaved(page)).toBeVisible()
      await modify(page, 'dg2')
      await expect.poll(() => writes.length).toBe(2)

      await retry(page).click()
      await expect(unsaved(page)).toHaveCount(0)
      expect(writes.slice(2).map((w) => [w.method, w.body.id])).toEqual([
        ['POST', undefined],
        ['PATCH', 'dg2'],
      ])
    })

    test('a waiting edit never overwrites a newer one that landed', async ({ page }) => {
      const writes = await gallery(page, (n) => n === 1)
      await page.goto('/drawings')
      await modify(page, 'dg2')
      await expect(unsaved(page)).toBeVisible()
      await modify(page, 'dg2')
      await expect.poll(() => writes.length).toBe(2)

      await retry(page).click()
      await expect(unsaved(page)).toHaveCount(0)
      expect(writes.map((w) => [w.method, w.body.id])).toEqual([
        ['PATCH', 'dg2'],
        ['PATCH', 'dg2'],
        ['POST', undefined],
      ])
    })

    test('a dropped pin, a refused « Garder » and a refused delete each say so once', async ({ page }) => {
      await gallery(page, () => true)
      await page.route('**/api/notes', (route) =>
        route.request().method() === 'POST' ? route.abort('failed') : route.fallback(),
      )
      await page.goto('/drawings')
      const tile = page.locator('[data-item="dg2"]')
      const said = page.locator('.undo-toast').getByText('Pas enregistré — réessaie.')
      const dismiss = page.locator('.undo-toast__dismiss')

      await tile.locator('.drawgallery__pin').click()
      await expect(said).toHaveCount(1)
      await expect(tile.locator('.drawgallery__pin.is-done')).toHaveCount(0)
      await dismiss.click()

      await tile.locator('.drawgallery__keep').click()
      await expect(said).toHaveCount(1)
      await dismiss.click()

      await tile.locator('.drawgallery__del').click()
      await page.locator('.confirm .btn--danger').click()
      await expect(said).toHaveCount(1)
      // Three failures, three lines in the session log: none was reported twice.
      await page.locator('.undo-toast__more').click()
      await expect(said).toHaveCount(3)
    })
  })

  // The wall got `data?.drawings ?? []`: a read pending or refused said « Aucun dessin gardé »
  // over a child's whole collection (2026-12-30).
  test3.describe('the wall says when it did not load', () => {
    const EMPTY = 'Aucun dessin gardé'
    const FULL = { drawings: [{ id: 'dg1', member_id: null, media_key: 'nm_g1', scene_key: null, created_at: BASE, saved_at: null }], more: false }
    const retry = (page: Page) => page.getByRole('button', { name: 'Réessayer' })
    const tiles = (page: Page) => page.locator('.drawgallery__item')
    const add = (page: Page) => page.locator('.drawgallery__add')

    async function expectFits(page: Page, sel: string, width: number) {
      for (const el of await page.locator(sel).all()) {
        const box = await boxOf(el)
        expect(box.x, sel).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width, sel).toBeLessThanOrEqual(width)
      }
    }

    for (const audience of ['parent', 'toddler'] as const) {
      for (const width of [320, 390, 820]) {
        test3(`${audience}, ${width}px: a wait, then a retry that brings the wall`, async ({ page, app }) => {
          await app.boot({ viewport: { width, height: 860 }, state: { audience } })
          const read = await stubGet(page, 'drawings', 'hold')
          await page.goto('/drawings')
          await expect(page.locator('.skeleton__block').first()).toBeVisible({ timeout: 15_000 })
          await expect(page.getByText(EMPTY)).toHaveCount(0)
          await expectFits(page, '.drawgallery__add, .skeleton__block', width)

          read.answer = 500
          await page.reload()
          await expect(retry(page)).toBeVisible({ timeout: 20_000 })
          await expect(page.getByText(EMPTY)).toHaveCount(0)
          await expect(add(page)).toBeVisible()
          await expectFits(page, '.drawgallery__add, .load-error, .load-error > *', width)

          read.answer = FULL
          await retry(page).click()
          await expect(tiles(page)).toHaveCount(1)
          await expect(page.locator('.load-error')).toHaveCount(0)
        })
      }
    }

    test3('a true empty answer says so', async ({ page, app }) => {
      await app.boot()
      await stubGet(page, 'drawings', { drawings: [], more: false })
      await page.goto('/drawings')
      await expect(page.getByText(EMPTY)).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('.skeleton, .load-error')).toHaveCount(0)
    })

    test3('a drawing saved over a failed read does not pass for the whole collection', async ({ page, app }) => {
      await app.boot({ viewport: { width: 390, height: 844 } })
      const read = await stubGet(page, 'drawings', 500)
      const canvas = await openPad(page)
      await expect.poll(() => read.failures, { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
      const before = read.failures
      await drawStroke(page, await boxOf(canvas))
      await page.getByRole('button', { name: 'Épingler', exact: true }).click()
      await expect(page.locator('.drawpad')).toHaveCount(0)
      // The save asks for the wall again; that read fails too.
      await expect.poll(() => read.failures, { timeout: 20_000 }).toBeGreaterThanOrEqual(before + 3)
      await expect(retry(page)).toBeVisible()
      await expect(tiles(page)).toHaveCount(0)
      await expect(page.getByText(EMPTY)).toHaveCount(0)
    })

    test3('a failed refetch keeps the wall', async ({ page, app }) => {
      await app.boot()
      const read = await stubGet(page, 'drawings', FULL)
      await page.goto('/drawings')
      await expect(tiles(page)).toHaveCount(1, { timeout: 15_000 })
      read.answer = 500
      await page.locator('.drawgallery__keep').click()
      await expect.poll(() => read.failures, { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
      await settled(page)
      await expect(tiles(page)).toHaveCount(1)
      await expect(page.locator('.load-error')).toHaveCount(0)
    })
  })
})

// A copy reads the stored bytes back first. `/api/img/<key>` answers a missing blob with a
// JSON 404, and that body used to be uploaded as the picture or its scene (2026-12-25).
test.describe('a stored blob that is gone is never copied', () => {
  // Only the app's own fetch() of `gone` gets the 404: the thumbnails ask the same route as
  // images, and still load. At a drawing's size: the mock's own picture has none, and the
  // board card shrinks until its badges overlap.
  const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"/>'
  async function goneBlob(page: Page, gone: string) {
    const asked: string[] = []
    await page.route('**/api/img/**', (route) => {
      const req = route.request()
      if (req.resourceType() !== 'fetch') return route.fulfill({ contentType: 'image/svg+xml', body: PICTURE })
      const key = new URL(req.url()).pathname.split('/').pop() ?? ''
      asked.push(key)
      return key === gone ? route.fulfill({ status: 404, json: { error: 'Introuvable.' } }) : route.fallback()
    })
    const posts: { path: string; type: string; body: string | null }[] = []
    page.on('request', (req) => {
      const path = new URL(req.url()).pathname
      if (req.method() !== 'POST' || !/^\/api\/(note-media|notes|drawings)$/.test(path)) return
      posts.push({ path, type: req.headers()['content-type'] ?? '', body: req.postData() })
    })
    return { asked, posts }
  }

  async function phone(page: Page, board?: typeof BOARD) {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockApi(page, board ? { overrides: { board } } : {})
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', surface: 'mobile' })
  }

  const said = (page: Page) => page.locator('.undo-toast').getByText('Pas enregistré — réessaie.')

  test('the picture is gone: nothing is pinned, and it says so', async ({ page }) => {
    await phone(page)
    const { asked, posts } = await goneBlob(page, 'nm_g1')
    await page.goto('/drawings')
    const pin = page.locator('[data-item="dg1"] .drawgallery__pin')
    await pin.click()

    await expect(said(page)).toHaveCount(1)
    await expect(pin).not.toHaveClass(/is-done/)
    expect(asked).toEqual(['nm_g1'])
    expect(posts).toEqual([])
  })

  test('only the scene is gone: the picture is pinned without one', async ({ page }) => {
    await phone(page)
    const { asked, posts } = await goneBlob(page, 'ns_g1')
    await page.goto('/drawings')
    const pin = page.locator('[data-item="dg1"] .drawgallery__pin')
    await pin.click()

    await expect(pin).toHaveClass(/is-done/)
    expect(asked).toEqual(['nm_g1', 'ns_g1'])
    expect(posts.map((p) => p.path)).toEqual(['/api/note-media', '/api/notes'])
    expect(posts[0]?.type).toMatch(/^image\//)
    const note = JSON.parse(posts[1]?.body ?? '{}')
    expect(note.media_key).toBe('nm_e2e')
    expect(note).not.toHaveProperty('scene_key')
  })

  test('the board keeps nothing in « Mes dessins », and says so', async ({ page }) => {
    const note = { ...BOARD.notes[0]!, id: 'nd1', text: '', media_kind: 'drawing', media_key: 'nm_gone', scene_key: null }
    await phone(page, { ...BOARD, notes: [note] })
    const { asked, posts } = await goneBlob(page, 'nm_gone')
    await page.goto('/board')
    // The first keep badge copies into the gallery; the other is the « Souvenirs » pin.
    const keep = page.locator('[data-item="nd1"] .note-card__keep-badge:not(.note-card__shelf-badge)')
    await keep.click()

    await expect(said(page)).toHaveCount(1)
    await expect(keep).not.toHaveClass(/is-done/)
    expect(asked).toEqual(['nm_gone'])
    expect(posts).toEqual([])
  })
})


// ── folded from drawing-age.spec.ts ──────────────────────────────────────────────
test3.describe('drawing-age', () => {
  // Review #13 (2026-11-17), seen by two personas on a phone: beside a drawing on the
  // board, its age stood one word per line, « il / y / a / 65 / j ». The card is a flex
  // row and the stamp got a sliver of it; on a media card it now takes its own line.
  // Review #24 then took the stamp off drawings and photos altogether: a keepsake does not
  // « traîne depuis 65 jours ». A voice memo is still a media card with an age, so it
  // carries the layout guard.

  const DAY = 86_400

  const note = (id: string, media_kind: string, media_key: string) => ({
    ...BOARD.notes[0]!,
    id,
    text: '',
    media_kind,
    media_key,
    created_at: BASE - 65 * DAY,
  })

  test3('a drawing carries no age; a voice memo’s age reads on one line', async ({ app, page }) => {
    await app.boot({
      route: '/board',
      wait: '.hub',
      clock: 'BASE',
      viewport: { width: 390, height: 844 },
      api: { overrides: { board: { ...BOARD, notes: [note('nd1', 'drawing', 'nm_e2e'), note('na1', 'audio', 'nm_audio'), ...BOARD.notes] } } },
    })
    await expect(page.locator('[data-item="nd1"]')).toBeVisible()
    await expect(page.locator('[data-item="nd1"] .note-card__age')).toHaveCount(0)

    const age = page.locator('[data-item="na1"] .note-card__age')
    await expect(age).toContainText('il y a 65 j')
    expect((await boxOf(age)).height).toBeLessThan(20)
  })
})

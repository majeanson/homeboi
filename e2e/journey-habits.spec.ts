import { type Page, test as test2 } from '@playwright/test'
import { test, expect, stubGet, type App } from './fixtures'
import { mockApi, seedState, BASE, MMID, ROUTES } from './mocks'
import { settled } from './measure'

// JOURNEY — HABITS & THE DÉFI (review #43; was habits.spec.ts + defi.spec.ts).
//
test.describe('habits', () => {
  const DAY = 86400

  // « Mes habitudes » ▸ « Le point du jour » — the daily check-in scene. Locks the
  // four kind-specific tap behaviours (do / count / limit / avoid), the private-ish
  // face filter, and the calm tone (a limit gone over is noted, never scolded).
  //
  // The clock is frozen to the mock epoch so the fixture's `due_days` (local
  // midnights around MMID) read as "today" — otherwise nothing is due and the scene
  // is empty. Same frontend-only harness as the other specs: Vite + stubbed /api/**.

  async function checkin(page: Page) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.setFixedTime(new Date(BASE * 1000))
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
    await page.goto('/board/habitudes')
    await page.locator('.habitudes').waitFor({ state: 'visible', timeout: 15_000 })
  }

  const row = (page: Page, title: string) => page.locator('.habit-row', { hasText: title })

  test.describe('Le point du jour', () => {
    test('shows the household habits due today; a member’s stay private until their face is picked', async ({ page }) => {
      await checkin(page)
      // At rest (« Maisonnée ») only the household-wide habits show.
      await expect(row(page, 'Marcher dehors')).toBeVisible()
      await expect(row(page, 'Pas de chocolat')).toBeVisible()
      // Maman's habits are hers — never shown to whoever is standing at the tablet.
      await expect(row(page, 'Boire de l’eau')).toHaveCount(0)
      await expect(row(page, 'Cigarettes')).toHaveCount(0)

      // Picking her face reveals them (plus the household ones).
      await page.locator('.mswitch__opt', { hasText: 'Maman' }).click()
      await expect(row(page, 'Boire de l’eau')).toBeVisible()
      await expect(row(page, 'Marcher dehors')).toBeVisible()
    })

    test('a "do" habit settles in place on one tap — the row never moves under the finger', async ({ page }) => {
      await checkin(page)
      const walk = row(page, 'Marcher dehors')
      await walk.getByRole('button', { name: 'C’est fait' }).click()
      // It settles where it stands (quietly dimmed) rather than jumping into a fold.
      await expect(walk).toHaveClass(/habit-row--done/)
      await expect(walk).toBeVisible()
      // Re-tapping takes it back — the day is never locked.
      // ONE name either way (review #35) — « C’est fait — Marcher dehors », pressed when done.
      const done = walk.getByRole('button', { name: 'C’est fait — Marcher dehors', pressed: true })
      await expect(done).toHaveText(/Fait aujourd’hui/)
      await done.click()
      await expect(walk).not.toHaveClass(/habit-row--done/)
    })

    test('a "count" habit tallies toward its target and only settles when reached', async ({ page }) => {
      await checkin(page)
      await page.locator('.mswitch__opt', { hasText: 'Maman' }).click()
      const water = row(page, 'Boire de l’eau')
      const plus = water.getByRole('button', { name: 'Encore un' })
      await expect(water.locator('.habit-row__sub')).toHaveText('0 sur 8 verres')

      // Tallying is a REPEATED tap, so ＋1 must not move between taps (the corrector
      // is always rendered, merely disabled at zero — it never inserts itself before
      // the primary button and slides it out from under the finger).
      const before = await plus.boundingBox()
      await plus.click()
      await expect(water.locator('.habit-row__sub')).toHaveText('1 sur 8 verres')
      expect(await plus.boundingBox()).toEqual(before)

      // Still asking — a partial day is not settled.
      await expect(water).not.toHaveClass(/habit-row--settled/)
      await water.getByRole('button', { name: 'En retirer un' }).click()
      await expect(water.locator('.habit-row__sub')).toHaveText('0 sur 8 verres')
    })

    test('a "limit" habit can be confirmed as none, and going over is noted — never scolded', async ({ page }) => {
      await checkin(page)
      await page.locator('.mswitch__opt', { hasText: 'Maman' }).click()
      const smoke = row(page, 'Cigarettes')
      // A ceiling habit is asking even at zero — otherwise "none today" is
      // indistinguishable from "never opened the app".
      await expect(smoke.locator('.habit-row__sub')).toHaveText('0 de 5')
      await expect(smoke.getByRole('button', { name: 'Aucune aujourd’hui' })).toBeVisible()

      // Six taps takes it past the ceiling: the copy goes quiet, not red.
      for (let i = 0; i < 6; i++) await smoke.getByRole('button', { name: 'Encore un' }).click()
      await expect(smoke.locator('.habit-row__sub')).toHaveText('C’est noté.')
      await expect(smoke).toHaveClass(/habit-row--over/)
      // Over the ceiling still SETTLES the day (it's recorded), and never reads done.
      await expect(smoke).not.toHaveClass(/habit-row--done/)
    })

    test('an "avoid" habit offers « Tenu » and « Petit écart », neither styled as failure', async ({ page }) => {
      await checkin(page)
      const choc = row(page, 'Pas de chocolat')
      await choc.getByRole('button', { name: 'Petit écart' }).click()
      // The confirmation stays readable in place — the row doesn't vanish on a slip.
      await expect(choc.locator('.habit-row__sub')).toHaveText('Un petit écart — ça arrive.')
      await expect(choc).not.toHaveClass(/habit-row--done/)

      // Saying it was held afterwards is always allowed — the day is never locked.
      await choc.getByRole('button', { name: 'Tenu' }).click()
      await expect(choc).toHaveClass(/habit-row--done/)
    })

    // An intra-day rhythm (« aux 4 h ») asks for several moments, so a « Faire » habit
    // tallies instead of toggling: one tap must not settle a day that wanted four.
    test('an intra-day habit counts its moments — one tap does not settle the day', async ({ page }) => {
      await checkin(page)
      const move = row(page, 'Bouger un peu')
      await expect(move.locator('.habit-row__sub')).toHaveText('0 sur 4 fois')
      // No single « C'est fait » toggle — it borrows the counted ＋1/− pair.
      await expect(move.getByRole('button', { name: 'C’est fait' })).toHaveCount(0)

      const plus = move.getByRole('button', { name: 'Encore un' })
      for (let i = 0; i < 3; i++) await plus.click()
      await expect(move.locator('.habit-row__sub')).toHaveText('3 sur 4 fois')
      await expect(move).not.toHaveClass(/habit-row--done/)

      await plus.click()
      await expect(move.locator('.habit-row__sub')).toHaveText('4 sur 4 fois')
      await expect(move).toHaveClass(/habit-row--done/)
    })

    test('a week-quota habit says how many times are left, and its history opens', async ({ page }) => {
      await checkin(page)
      const bike = row(page, 'Sortie à vélo')
      await expect(bike.locator('.habit-row__sub')).toHaveText('Encore 2 fois cette semaine')
      await bike.getByRole('button', { name: 'C’est fait' }).click()
      // One of the two is in: the quota line counts down rather than congratulating.
      await expect(bike.locator('.habit-row__sub')).toHaveText('Encore une fois cette semaine')

      // Opening the row shows its own week — seven dots, one filled, no rank anywhere.
      await bike.locator('.habit-row__body').click()
      await expect(page.locator('.habit-history__dot')).toHaveCount(7)
      await expect(page.locator('.habit-history__dot.is-done')).toHaveCount(1)
      await expect(page.locator('.habit-history__line')).toContainText('1 jour cette semaine')
    })
  })

  test.describe('the habit form', () => {
    test('creates a habit: the cadence segment swaps the schedule for a weekly quota', async ({ page }) => {
      const posted: Record<string, unknown>[] = []
      await page.clock.setFixedTime(new Date(BASE * 1000))
      await mockApi(page)
      await page.route('**/api/habits', async (route) => {
        if (route.request().method() === 'POST') {
          posted.push(JSON.parse(route.request().postData() || '{}'))
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'new' }) })
        }
        return route.fallback()
      })
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
      await page.goto('/habitude/new')

      await page.getByLabel('L’habitude').fill('Sortie à vélo')
      // « Selon un horaire » is the default and shows the shared RecurPicker.
      await expect(page.locator('.recur')).toBeVisible()
      // No rule on a HABIT means every day — the picker must say so, not « Jamais »
      // under « Selon un horaire » (UX walk, 2026-10-01).
      await expect(page.locator('.recur select option:checked')).toHaveText('Chaque jour')
      // Switching to the weekly quota hides the schedule entirely (the two cadences
      // are different shapes — a quota has no rule to expand).
      await page.locator('.habit-form__seg', { hasText: 'X fois par semaine' }).click()
      await expect(page.locator('.recur')).toHaveCount(0)
      await page.getByLabel('Combien de fois').fill('3')

      await page.getByRole('button', { name: 'Ajouter l’habitude' }).click()
      await expect.poll(() => posted.length).toBe(1)
      expect(posted[0]).toMatchObject({ title: 'Sortie à vélo', cadence: 'week', weekTimes: 3, recur: null, kind: 'do' })
    })

    // The two intra-day rhythms. « Aux X heures » previews the exact moments it makes,
    // and those moments ARE the reminders — so the hand-typed list steps aside.
    test('creates an intra-day habit: the hours rhythm previews its moments and owns the reminders', async ({ page }) => {
      const posted: Record<string, unknown>[] = []
      await page.clock.setFixedTime(new Date(BASE * 1000))
      await mockApi(page)
      await page.route('**/api/habits', async (route) => {
        if (route.request().method() === 'POST') {
          posted.push(JSON.parse(route.request().postData() || '{}'))
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'new' }) })
        }
        return route.fallback()
      })
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
      await page.goto('/habitude/new')
      await page.getByLabel('L’habitude').fill('Bouger un peu')

      // « X fois par jour » — the daily twin of the weekly quota, with no schedule.
      await page.locator('.habit-form__seg', { hasText: 'X fois par jour' }).click()
      await expect(page.locator('.recur')).toHaveCount(0)
      await page.getByLabel('Combien de fois').fill('3')

      // « Aux X heures » — the window makes the moments, and the reminder list is gone.
      await page.locator('.habit-form__seg', { hasText: 'Aux X heures' }).click()
      await expect(page.getByRole('button', { name: 'Ajouter un rappel' })).toHaveCount(0)
      await expect(page.locator('.habit-form__window')).toBeVisible()
      await expect(page.locator('.habit-form__moments')).toContainText('4 moments : 08:00 · 12:00 · 16:00 · 20:00')
      // Halve the spacing and the preview doubles the moments, live.
      await page.getByLabel('Toutes les').fill('6')
      await expect(page.locator('.habit-form__moments')).toContainText('3 moments : 08:00 · 14:00 · 20:00')

      await page.getByRole('button', { name: 'Ajouter l’habitude' }).click()
      await expect.poll(() => posted.length).toBe(1)
      // Only the chosen rhythm's own shape is sent; the server NULLs the rest.
      expect(posted[0]).toMatchObject({
        title: 'Bouger un peu',
        cadence: 'hours',
        everyHours: 6,
        windowStart: 480,
        windowEnd: 1200,
        recur: null,
        weekTimes: null,
        dayTimes: null,
      })
    })

    // Three blocks of this form all speak about time. Each must say which question it
    // answers, and the schedule must visibly belong to the rhythm that opened it —
    // otherwise « À quel rythme ? », « Répéter » and « Rappels » read as rivals.
    test('rhythm, schedule and reminders each say what they are for', async ({ page }) => {
      await page.clock.setFixedTime(new Date(BASE * 1000))
      await mockApi(page)
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
      await page.goto('/habitude/new')

      const cadence = page.locator('.habit-form__cadence')
      await expect(cadence.locator('.habit-form__legend-sub')).toContainText('Quand l’habitude revient')
      // « Répéter » lives INSIDE the cadence block — it is the detail of « Selon un
      // horaire », not a separate setting competing with it.
      await expect(cadence.locator('.habit-form__cadence-body .recur')).toBeVisible()

      // The reminders block is OUTSIDE it, and says what a reminder is not.
      const reminders = page.locator('.reminders')
      await expect(cadence.locator('.reminders')).toHaveCount(0)
      await expect(reminders.locator('.reminders__sub')).toContainText('le rappel dit à quelle heure')

      // Each rhythm explains itself in one line as it is chosen.
      await page.locator('.habit-form__seg', { hasText: 'X fois par semaine' }).click()
      await expect(cadence.locator('.habit-form__hint')).toContainText('attend que la semaine soit remplie')
      await page.locator('.habit-form__seg', { hasText: 'X fois par jour' }).click()
      await expect(cadence.locator('.habit-form__hint')).toContainText('à l’intérieur de la journée')

      // An hours rhythm fills the reminders itself — the block keeps its heading and
      // says so, rather than vanishing and leaving the user wondering where it went.
      await page.locator('.habit-form__seg', { hasText: 'Aux X heures' }).click()
      await expect(reminders.locator('.reminders__label')).toBeVisible()
      await expect(reminders).toContainText('Les rappels suivent le rythme')
    })

    test('a counted habit asks for a target; an avoid habit does not', async ({ page }) => {
      await page.clock.setFixedTime(new Date(BASE * 1000))
      await mockApi(page)
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
      await page.goto('/habitude/new')

      await expect(page.locator('.habit-form__target')).toHaveCount(0)
      await page.locator('.habit-form__kind', { hasText: 'Compter' }).click()
      await expect(page.getByLabel('Objectif par jour')).toBeVisible()
      // A ceiling relabels the same field rather than adding a second one.
      await page.locator('.habit-form__kind', { hasText: 'Limiter' }).click()
      await expect(page.getByLabel('Maximum par jour')).toBeVisible()
      await page.locator('.habit-form__kind', { hasText: 'Éviter' }).click()
      await expect(page.locator('.habit-form__target')).toHaveCount(0)
    })

    test('reminder times add, sort and remove — and say they never reach a pocket', async ({ page }) => {
      await page.clock.setFixedTime(new Date(BASE * 1000))
      await mockApi(page)
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
      await page.goto('/habitude/new')

      await expect(page.locator('.reminders__hint')).toContainText('jamais dans ta poche')
      const add = page.getByRole('button', { name: 'Ajouter un rappel' })
      await add.click()
      // A reminder's time is a TimeField (hour + minute selects): read it back as « H:MM ».
      const at = (i: number) => page.locator('.reminders__time').nth(i).locator('select')
      const timeOf = async (i: number) => `${await at(i).nth(0).inputValue()}:${await at(i).nth(1).inputValue()}`
      await expect.poll(() => timeOf(0)).toBe('9:0')
      // Each next reminder lands an hour later, so repeated ＋ never collides.
      await add.click()
      await expect.poll(() => timeOf(1)).toBe('10:0')
      // An EARLIER hour re-sorts, matching what the server normalizes to.
      await at(1).nth(0).selectOption('7')
      await expect.poll(() => timeOf(0)).toBe('7:0')
      await at(0).nth(1).selectOption('30')
      await expect.poll(() => timeOf(0)).toBe('7:30')

      await page.getByRole('button', { name: 'Retirer ce rappel' }).first().click()
      await expect(page.locator('.reminders__time')).toHaveCount(1)
      await expect.poll(() => timeOf(0)).toBe('9:0')
    })
  })

  // The standing no-horizontal-overflow rule: every visible descendant must stay
  // inside the scene's right edge at phone width (the container clips, so a
  // scrollWidth check would read 0 — measure per child, like add-sheet-overflow).
  async function noOverflow(page: Page, sel: string) {
    const scene = page.locator(sel)
    const right = await scene.evaluate((el) => el.getBoundingClientRect().right)
    const overflowing = await scene.evaluate((el, edge) => {
      const bad: string[] = []
      for (const child of el.querySelectorAll('*')) {
        const r = child.getBoundingClientRect()
        if (r.width > 0 && r.right > edge + 1) bad.push(child.className?.toString() ?? child.tagName)
      }
      return bad
    }, right)
    expect(overflowing).toEqual([])
  }

  test.describe('the board card + the calendar', () => {
    async function board(page: Page, boardView?: 'month') {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.clock.setFixedTime(new Date(BASE * 1000))
      await mockApi(page)
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true, boardView })
      await page.goto('/board')
      await page.locator('.hub').waitFor({ state: 'visible', timeout: 15_000 })
    }

    // The board's face picker is the header chip → a face sheet (not an inline row).
    async function pickFace(page: Page, name: string) {
      await page.locator('.profile-chip').click()
      await expect(page.locator('.sheet.show')).toBeVisible()
      await page.locator('.profile-face', { hasText: name }).click()
      await expect(page.locator('.sheet.show')).toHaveCount(0)
    }

    test('the board card names the due habits with today’s reading, filtered by face', async ({ page }) => {
      await board(page)
      const card = page.locator('.habitudes-card')
      await expect(card).toBeVisible()
      await expect(card).toContainText('Marcher dehors')
      // At rest (« Maisonnée ») a member's own habits are not shown to whoever is
      // standing at the tablet — the face filter, not a blur.
      await expect(card).not.toContainText('Boire de l’eau')
      await expect(card).not.toContainText('Cigarettes')

      // Picking her face names her habits, each with the same quiet reading the
      // check-in row uses — the card answers, rather than only promising.
      await pickFace(page, 'Maman')
      const water = card.locator('.habitudes-card__row', { hasText: 'Boire de l’eau' })
      await expect(water.locator('.habitudes-card__sub')).toHaveText('0 sur 8 verres')
      await expect(card.locator('.habitudes-card__row', { hasText: 'Cigarettes' }).locator('.habitudes-card__sub')).toHaveText('0 de 5')
    })

    test('a habit is marked right on the card, and stays to be taken back', async ({ page }) => {
      // Marc, 2026-11-19: « edit them directly from the card and not go to point du jour
      // every time ». The card carries the check-in scene's own controls (HabitControls).
      await board(page)
      const card = page.locator('.habitudes-card')
      const walkItem = card.locator('.habitudes-card__item', { hasText: 'Marcher dehors' })
      const patch = page.waitForRequest((r) => r.method() === 'PATCH' && new URL(r.url()).pathname === '/api/habits')
      await walkItem.getByRole('button', { name: 'C’est fait — Marcher dehors' }).click()
      expect((await patch).postDataJSON()).toMatchObject({ mark: { value: 1 } })
      // Done, it STAYS on the card (pinned for the day), so the tap can be undone.
      const done = walkItem.getByRole('button', { name: 'C’est fait — Marcher dehors', pressed: true })
      await expect(done).toBeVisible()
      await done.click()
      await expect(walkItem.getByRole('button', { name: 'C’est fait — Marcher dehors', pressed: false })).toBeVisible()

      // A tally counts up in place: the reading follows the tap.
      await pickFace(page, 'Maman')
      const waterItem = card.locator('.habitudes-card__item', { hasText: 'Boire de l’eau' })
      await waterItem.getByRole('button', { name: 'Encore un — Boire de l’eau' }).click()
      await expect(waterItem.locator('.habitudes-card__sub')).toHaveText('1 sur 8 verres')
    })

    test('tapping a card row opens the habit peek — « Modifier » is the edit door', async ({ page }) => {
      // The accessible-edit ask (Marc, Aug 2026): a habit row on the board card opens
      // its own peek (today's reading + the week + the owner), whose « Modifier »
      // lands on the edit form — no more hunting the check-in scene's buried pencil.
      await board(page)
      const card = page.locator('.habitudes-card')
      await card.locator('.habitudes-card__row', { hasText: 'Marcher dehors' }).click()
      const sheet = page.locator('.detail-sheet')
      await expect(sheet).toBeVisible()
      await expect(sheet.locator('.detail-sheet__title')).toHaveText('Marcher dehors')
      await sheet.getByRole('button', { name: 'Modifier' }).click()
      // The edit form's title field ('exact' — the scene itself is labeled « Modifier l’habitude »).
      await expect(page.getByRole('textbox', { name: 'L’habitude', exact: true })).toBeVisible()
      expect(new URL(page.url()).pathname).toMatch(/^\/habitude\/.+\/edit$/)
    })

    test('the board ＋ « Mes habitudes » tile manages: new habit + edit-existing list', async ({ page }) => {
      // The routine-pick shape: « Nouvelle habitude » leads, and EVERY habit —
      // including one not due today — is one tap from its edit form.
      await board(page)
      await page.locator('.add-fab').click()
      await page.getByRole('dialog').getByRole('button', { name: 'Mes habitudes' }).click()
      const sheet = page.getByRole('dialog')
      await expect(sheet.getByRole('button', { name: 'Nouvelle habitude' })).toBeVisible()
      await expect(sheet.locator('.sheet__group-label')).toHaveText('Gérer mes habitudes')
      await sheet.locator('.act', { hasText: 'Marcher dehors' }).click()
      expect(new URL(page.url()).pathname).toMatch(/^\/habitude\/.+\/edit$/)
    })

    // The calendar RECORDS, it does not check in (Marc, Aug 2026). The day panel used to
    // mount full per-kind marking rows for today and any past day, which put « Encore un »
    // / « C'est fait » buttons under a date you were merely browsing and named every
    // unfinished intention on every square you tapped. Now it names only what the day
    // actually saw done — and never mounts a .habit-row at all.
    test('the day panel names only the habits the day actually SAW DONE', async ({ page }) => {
      await board(page, 'month')
      await page.locator('.monthv').waitFor({ state: 'visible', timeout: 15_000 })

      const panel = page.locator('.monthv__day')
      // Today's occurrence is done:false in the fixture — so today's panel says nothing
      // about it, and offers no marking control anywhere.
      await expect(panel).not.toContainText('Marcher dehors')
      await expect(panel.locator('.habit-row')).toHaveCount(0)
      await expect(panel.getByRole('button', { name: 'C’est fait' })).toHaveCount(0)

      // Yesterday's IS done — it is named, with the day-neutral « Fait » (never « Fait
      // aujourd'hui »: this row renders for a date weeks back).
      await yesterdayCell(page).click()
      const walk = panel.locator('.act', { hasText: 'Marcher dehors' })
      await expect(walk).toBeVisible()
      await expect(walk).toContainText('Fait')
      await expect(panel.locator('.habit-row')).toHaveCount(0)
    })

    test('the recorded habit is private-ish too, and taps through to « Le point du jour »', async ({ page }) => {
      await board(page, 'month')
      await page.locator('.monthv').waitFor({ state: 'visible', timeout: 15_000 })
      // Yesterday, where both the household habit and Maman's were done.
      await yesterdayCell(page).click()
      const panel = page.locator('.monthv__day')

      // Maman's done habit is hers — never shown to whoever is standing at the tablet.
      await expect(panel).not.toContainText('Boire de l’eau')
      await pickFace(page, 'Maman')
      await expect(panel).toContainText('Boire de l’eau')

      // The row is a door, not a control: it lands on the check-in scene, where a habit
      // is marked, backfilled and edited.
      await panel.locator('.act', { hasText: 'Marcher dehors' }).click()
      expect(new URL(page.url()).pathname).toBe('/board/habitudes')
    })

    test('the day ⋯ carries the way back to the habits themselves', async ({ page }) => {
      // Since the panel only RECORDS, the calendar needs an explicit door to where a
      // habit is reviewed and edited — one row in the day's ⋯, below the four adds.
      await board(page, 'month')
      await page.locator('.monthv').waitFor({ state: 'visible', timeout: 15_000 })
      await page.locator('.monthv__day-tools button[aria-haspopup]').click()
      await page.getByRole('menuitem', { name: 'Gérer mes habitudes' }).click()
      expect(new URL(page.url()).pathname).toBe('/board/habitudes')
    })
  })

  test.describe('backfill from the history dots — « j\'ai oublié hier »', () => {
    test('tapping a past dot never marks by itself; marking it there fills the dot in', async ({ page }) => {
      // Freeze to Monday 04:00 local (MMID+DAY) so « aujourd'hui » sits at index 1 of
      // the week strip (Sunday-start) and yesterday (MMID, a Sunday) is a real PAST
      // dot right before it — MMID itself (a Sunday) has no earlier dot in its own
      // week to backfill from.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.clock.setFixedTime(new Date((MMID + DAY + 4 * 3600) * 1000))
      await mockApi(page)
      await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
      await page.goto('/board/habitudes')
      await page.locator('.habitudes').waitFor({ state: 'visible', timeout: 15_000 })

      const walk = row(page, 'Marcher dehors')
      await walk.locator('.habit-row__body').click()
      const history = page.locator('.habit-history')
      await expect(history).toBeVisible()

      const yesterday = history.locator('.habit-history__dot.is-today').locator('xpath=preceding-sibling::li[1]')
      await expect(yesterday).toBeVisible()
      await yesterday.locator('.habit-history__dotbtn').click()

      // A tap only SELECTS the day and reveals its controls — it never marks by itself.
      const markday = history.locator('.habit-history__markday')
      await expect(markday).toBeVisible()
      await expect(yesterday).not.toHaveClass(/is-done/)

      await markday.getByRole('button', { name: 'C’est fait' }).click()
      await expect(yesterday).toHaveClass(/is-done/)

      // Tapping the selected dot again collapses the controls.
      await yesterday.locator('.habit-history__dotbtn').click()
      await expect(markday).toHaveCount(0)
    })
  })

  test.describe('« En pause »', () => {
    test('a paused habit is invisible on the scene until « En pause » is opened, and « Reprendre » restores it', async ({ page }) => {
      await checkin(page)

      // Archived — invisible everywhere else on the scene (never in the asking or
      // « Déjà réglé » lists).
      await expect(row(page, 'Méditer')).toHaveCount(0)

      const fold = page.locator('.habitudes__paused')
      await expect(fold).toContainText('En pause')
      await fold.locator('.disclosure__summary').click()
      await expect(fold).toContainText('Méditer')

      await fold.getByRole('button', { name: 'Reprendre' }).click()

      // Un-paused: back among the ordinary habits, and the fold empties out.
      await expect(row(page, 'Méditer')).toBeVisible()
      await expect(page.locator('.habitudes__paused')).toHaveCount(0)
    })
  })

  // « Le point du jour » opening BY ITSELF. There is no push and no cron: the open
  // screen notices the moment has come. Both behaviours are per-device opt-outs.
  test.describe('the check-in opens by itself', () => {
    // The fixture's habit hb1 carries a 09:00 reminder (minute 540). BASE is 04:00
    // local, so a fresh boot is before it — the reminder must stay silent until then.
    const at = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number)
      return new Date((MMID + h! * 3600 + m! * 60) * 1000)
    }

    const ARMED = { autoOpen: true, reminders: true, lastShownDay: 0, fired: { day: 0, minutes: [] } }

    // `habitCheckin: true` leaves the trigger armed (seedState answers it for the day
    // by default, so no OTHER spec is navigated off its page mid-test).
    async function openAt(app: App, when: Date, checkin: Record<string, unknown> = ARMED) {
      const { page } = app
      await page.clock.install({ time: when })
      await app.boot({ state: { calm: true, habitCheckin: true } })
      await page.addInitScript((c) => localStorage.setItem('babillard-habitudes-checkin', JSON.stringify(c)), checkin)
      // THIS DEVICE IS NOT NEW (2026-09-23). « Le point du jour » stands down for the
      // whole of a device's FIRST day — the first day belongs to the welcome — and a fresh
      // Playwright context is a brand-new device, so without this every test in this
      // describe would be about that rule instead of the one it names. The two that expect
      // the scene to OPEN would fail; worse, the two that expect it to stay shut would pass
      // for the wrong reason, which is the shape that hides a real regression later.
      await page.addInitScript(() => {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        localStorage.setItem('babillard-first-day', String(Math.floor(d.getTime() / 1000) - 7 * 86_400))
      })
      await page.goto('/board')
    }

    test('opens once on the first app open of a new local day, then not again', async ({ page, app }) => {
      await openAt(app, at('06:30'))
      // The morning open lands on the scene without any tap.
      await page.locator('.habitudes').waitFor({ state: 'visible', timeout: 15_000 })
      expect(new URL(page.url()).pathname).toBe('/board/habitudes')

      // Dismissing IS the answer for the day: going back to the board doesn't re-open it.
      await page.locator('.scene__head .btn').click()
      await page.locator('.hub').waitFor({ state: 'visible' })
      // Proving the scene did NOT open: nothing marks an absence, so give it the time it would have taken.
      await page.waitForTimeout(500)
      expect(new URL(page.url()).pathname).toBe('/board')
    })

    test('stays shut when the day was already answered on this device', async ({ page, app }) => {
      await openAt(app, at('06:30'), { autoOpen: true, reminders: false, lastShownDay: MMID, fired: { day: 0, minutes: [] } })
      await page.locator('.hub').waitFor({ state: 'visible', timeout: 15_000 })
      // Proving the scene did NOT open: nothing marks an absence, so give it the time it would have taken.
      await page.waitForTimeout(500)
      expect(new URL(page.url()).pathname).toBe('/board')
    })

    test('stays shut when the device opted out of the morning open', async ({ page, app }) => {
      await openAt(app, at('06:30'), { autoOpen: false, reminders: false, lastShownDay: 0, fired: { day: 0, minutes: [] } })
      await page.locator('.hub').waitFor({ state: 'visible', timeout: 15_000 })
      // Proving the scene did NOT open: nothing marks an absence, so give it the time it would have taken.
      await page.waitForTimeout(500)
      expect(new URL(page.url()).pathname).toBe('/board')
    })

    // The reminder path, with the morning open already answered so it can't be the
    // thing that fires. hb1's reminder is at 09:00; we boot at 08:55 and roll forward.
    test('a reminder time opens the scene from the board, once', async ({ page, app }) => {
      await openAt(app, at('08:55'), { autoOpen: false, reminders: true, lastShownDay: MMID, fired: { day: 0, minutes: [] } })
      await page.locator('.hub').waitFor({ state: 'visible', timeout: 15_000 })
      expect(new URL(page.url()).pathname).toBe('/board')

      // Cross 09:00 — the shared minute clock ticks and the scene opens itself.
      await page.clock.fastForward('06:00')
      await page.locator('.habitudes').waitFor({ state: 'visible', timeout: 15_000 })

      // Close it: the same reminder minute must not fire a second time today.
      await page.locator('.scene__head .btn').click()
      await page.locator('.hub').waitFor({ state: 'visible' })
      await page.clock.fastForward('05:00')
      // Proving the scene did NOT open: nothing marks an absence, so give it the time it would have taken.
      await page.waitForTimeout(500)
      expect(new URL(page.url()).pathname).toBe('/board')
    })

    test('a reminder never interrupts a form, and stays silent once opted out', async ({ page, app }) => {
      // On a scene (the habit form), a due reminder must not yank the page away.
      await openAt(app, at('08:55'), { autoOpen: false, reminders: true, lastShownDay: MMID, fired: { day: 0, minutes: [] } })
      await page.goto('/habitude/new')
      await page.locator('.habit-form__kinds').waitFor({ state: 'visible', timeout: 15_000 })
      await page.clock.fastForward('06:00')
      // Proving the scene did NOT open: nothing marks an absence, so give it the time it would have taken.
      await page.waitForTimeout(500)
      expect(new URL(page.url()).pathname).toBe('/habitude/new')
    })
  })

  test('the check-in scene never bleeds off a narrow phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await checkin(page)
    await page.locator('.mswitch__opt', { hasText: 'Maman' }).click()
    await noOverflow(page, '.habitudes')
  })

  test('the habit form never bleeds off a narrow phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await page.clock.setFixedTime(new Date(BASE * 1000))
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
    await page.goto('/habitude/new')
    // Open every conditional block: counted target fields + a reminder row.
    await page.locator('.habit-form__kind', { hasText: 'Compter' }).click()
    await page.getByRole('button', { name: 'Ajouter un rappel' }).click()
    await page.locator('.habit-form__seg', { hasText: 'X fois par semaine' }).click()
    await noOverflow(page, '.scene')
    // The four-segment cadence row and the hours window's two time fields both wrap
    // rather than bleed — they're the newest rows, and the likeliest to overflow.
    await page.locator('.habit-form__seg', { hasText: 'Aux X heures' }).click()
    await expect(page.locator('.habit-form__window')).toBeVisible()
    await noOverflow(page, '.scene')
  })

  // « Le point du jour » flattened its read to `data?.habits ?? []`: pending or refused, it
  // said « Aucune habitude… » with an add button, and offered a défi as if none was taken.
  test.describe('the check-in says when it did not load', () => {
    const EMPTY = 'Aucune habitude de la maisonnée'
    const SETTLED = 'Tout est réglé'
    const HABITS = ROUTES.habits as { habits: object[] }
    const retry = (page: Page) => page.getByRole('button', { name: 'Réessayer' })
    const open = async (page: Page) => {
      await page.goto('/board/habitudes')
      await page.locator('.habitudes').waitFor({ state: 'visible', timeout: 15_000 })
    }
    // The header, the faces and the add link never wait on the habits.
    const frameStays = async (page: Page) => {
      await expect(page.locator('.scene__head')).toBeVisible()
      await expect(page.locator('.mswitch__opt', { hasText: 'Maman' })).toBeVisible()
      await expect(page.locator('.habitudes__manage')).toBeVisible()
    }
    const noClaim = async (page: Page) => {
      await expect(page.getByText(EMPTY)).toHaveCount(0)
      await expect(page.getByText(SETTLED)).toHaveCount(0)
      await expect(page.locator('.defi-block')).toHaveCount(0)
    }
    // The défi is asked for on this device, so its « Pige un défi » could lie too.
    test.beforeEach(async ({ page, app }) => {
      await app.boot({ clock: 'BASE' })
      await page.addInitScript(() => localStorage.setItem('babillard-habitudes-checkin', JSON.stringify({ autoOpen: false, reminders: false, defi: true })))
    })

    for (const width of [320, 390, 820]) {
      test(`at ${width}px: a failed cold read offers « Réessayer », never an empty text, and the retry brings the rows`, async ({ page }) => {
        await page.setViewportSize({ width, height: 860 })
        const read = await stubGet(page, 'habits', 500)
        await open(page)
        await expect(retry(page)).toBeVisible({ timeout: 20_000 })
        await noClaim(page)
        await frameStays(page)
        await noOverflow(page, '.habitudes')

        read.answer = HABITS
        await retry(page).click()
        await expect(row(page, 'Marcher dehors')).toBeVisible()
        await expect(page.locator('.defi-block')).toBeVisible()
        await expect(retry(page)).toHaveCount(0)
        await noOverflow(page, '.habitudes')
      })
    }

    test('a read in flight shows the rows’ shape, a true empty answer the empty text', async ({ page }) => {
      const read = await stubGet(page, 'habits', 'hold')
      await open(page)
      await expect(page.locator('.habitudes .skeleton')).toBeVisible()
      await noClaim(page)
      await frameStays(page)

      read.answer = { ...HABITS, habits: [] }
      await page.reload()
      await expect(page.getByText(EMPTY)).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('.skeleton, .load-error')).toHaveCount(0)
    })

    test('a failed refetch keeps the rows', async ({ page }) => {
      const read = await stubGet(page, 'habits', HABITS)
      await open(page)
      await expect(row(page, 'Marcher dehors')).toBeVisible()
      read.answer = 500
      // Coming back to the tab refetches a live read; three refusals and it counts as failed.
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect.poll(() => read.failures, { timeout: 20_000 }).toBeGreaterThanOrEqual(3)
      await settled(page)
      await expect(row(page, 'Marcher dehors')).toBeVisible()
      await expect(page.locator('.load-error')).toHaveCount(0)
    })

    test('a signed-out device meets one pairing prompt, not a retry', async ({ page }) => {
      await stubGet(page, 'habits', 401)
      await page.goto('/board/habitudes')
      await expect(page.locator('.pairprompt')).toHaveCount(1, { timeout: 15_000 })
      await expect(page.locator('.load-error')).toHaveCount(0)
      await expect(page.getByText(EMPTY)).toHaveCount(0)
    })
  })

  // The cell before today's, in grid order. A bare `:has(+ …)` is not enough: since
  // review #33 each week is its own role=row, so a Sunday-today has no previous sibling.
  function yesterdayCell(page: import('@playwright/test').Page) {
    // Today mid-week: its row-sibling before it. Today on a Sunday: the last cell of the row above.
    return page.locator(
      '.monthv__cell:has(+ .monthv__cell.is-today), .monthv__row:has(+ .monthv__row > .monthv__cell.is-today:first-child) > .monthv__cell:last-child',
    )
  }
})

// ── folded from defi.spec.ts ──────────────────────────────────────────────
test2.describe('defi', () => {
  // « Le défi du jour » — the day-long family défi on the Habitudes card (migration
  // 0115). Locks the whole flow: draw a défi, re-roll up to three times (« la
  // troisième est la bonne »), commit it, then check it off per face (faces light
  // up, never a count). Same frontend-only harness as journey-habits.spec.ts: Vite + stubbed
  // /api/**, clock frozen to the mock epoch so the fixture's days read as "today".

  async function board(page: Page) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.setFixedTime(new Date(BASE * 1000))
    await mockApi(page)
    // The défi is opt-in since review #23: this spec is about the défi, so it opts in.
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true, defi: true })
    await page.goto('/board')
    await page.locator('.hub').waitFor({ state: 'visible', timeout: 15_000 })
  }

  // The board's face picker is the header chip → a face sheet (mirrors habits.spec).
  async function pickFace(page: Page, name: string) {
    await page.locator('.profile-chip').click()
    await expect(page.locator('.sheet.show')).toBeVisible()
    await page.locator('.profile-face', { hasText: name }).click()
    await expect(page.locator('.sheet.show')).toHaveCount(0)
  }

  test2.describe('Le défi du jour', () => {
    test2('draws a défi, re-rolls up to three times, then commits it', async ({ page }) => {
      await board(page)
      const card = page.locator('.habitudes-card')
      const defi = card.locator('.defi-block')
      await expect(defi).toBeVisible()

      // Nothing committed yet → the pige invitation.
      await defi.getByRole('button', { name: 'Pige un défi' }).click()
      // A candidate appears, with the re-roll offered.
      await expect(defi.locator('.defi-block__text')).not.toHaveText('')
      const again = defi.getByRole('button', { name: 'Pige encore' })
      await expect(again).toBeVisible()

      // Two re-rolls (three draws total). After the third, « Pige encore » retires and
      // the gentle « la troisième est la bonne » takes its place — you commit now.
      await again.click()
      await again.click()
      await expect(defi.getByRole('button', { name: 'Pige encore' })).toHaveCount(0)
      await expect(defi).toContainText('La troisième est la bonne')

      // Commit it — the drawn défi becomes today's, and the pige flow gives way to the
      // committed défi (its text survives the refetch the write triggers).
      const committed = await defi.locator('.defi-block__text').textContent()
      await defi.getByRole('button', { name: 'On l’essaie !' }).click()
      await expect(card.locator('.defi-block--live')).toBeVisible()
      await expect(defi.locator('.defi-block__text')).toHaveText(committed ?? '')
      // No pige button once committed — the day has its défi.
      await expect(defi.getByRole('button', { name: 'Pige un défi' })).toHaveCount(0)
    })

    test2('each face checks it off on its own — faces light up, never a count', async ({ page }) => {
      await board(page)
      const card = page.locator('.habitudes-card')
      const defi = card.locator('.defi-block')

      // Commit a défi first.
      await defi.getByRole('button', { name: 'Pige un défi' }).click()
      await defi.getByRole('button', { name: 'On l’essaie !' }).click()
      await expect(card.locator('.defi-block--live')).toBeVisible()

      // At « Maisonnée » (no face) there's no check-off — a mark is always someone's.
      await expect(defi.locator('.defi-block__mark')).toHaveCount(0)
      await expect(defi.locator('.defi-block__hint')).toBeVisible()

      // Maman picks her face and takes it on — her face lights up.
      await pickFace(page, 'Maman')
      const mark = defi.locator('.defi-block__mark')
      await expect(mark).toHaveText('Je l’ai tenu !')
      await mark.click()
      await expect(defi.locator('.defi-block__faces .avatar')).toHaveCount(1)
      // Her own control now offers to undo it — the day is never locked.
      await expect(mark).toHaveText('Finalement, non')

      // A second face takes it on too — two faces, still no number anywhere.
      await pickFace(page, 'Papa')
      await expect(defi.locator('.defi-block__mark')).toHaveText('Je l’ai tenu !')
      await defi.locator('.defi-block__mark').click()
      await expect(defi.locator('.defi-block__faces .avatar')).toHaveCount(2)
      await expect(defi.locator('.defi-block__foot')).not.toContainText('2')
    })

    test2('the défi also shows in « Le point du jour »', async ({ page }) => {
      await board(page)
      // Commit from the board, then open the scene: the same défi surface is there.
      const card = page.locator('.habitudes-card')
      const cardDefi = card.locator('.defi-block')
      await cardDefi.getByRole('button', { name: 'Pige un défi' }).click()
      await cardDefi.getByRole('button', { name: 'On l’essaie !' }).click()
      await expect(card.locator('.defi-block--live')).toBeVisible()

      await page.goto('/board/habitudes')
      await page.locator('.habitudes').waitFor({ state: 'visible', timeout: 15_000 })
      await expect(page.locator('.habitudes .defi-block--live')).toBeVisible()
    })

    test2('the board « ? » explains the défi in place and deep-links to its guide', async ({ page }) => {
      await page.addInitScript(() => {
        try {
          localStorage.setItem('babillard-tours-seen', JSON.stringify(['essentials']))
        } catch {
          /* noop */
        }
      })
      await board(page)
      // Arm the board's help mode (the round "?" toggle in the header).
      await page.locator('.help-toggle').first().click()
      // The défi kicker is now a help target; tapping it explains it in place.
      const title = page.locator('.help-title', { hasText: 'Le défi du jour' })
      await expect(title).toBeVisible()
      await title.click()
      const bubble = page.locator('.help-bubble').first()
      await expect(bubble).toBeVisible()
      // « Voir le guide » deep-links to the habits guide card (défi is its first point).
      // « Voir le guide » opens the card over the screen (review #20); its foot link deep-links as before.
      await bubble.locator('.help-bubble__guide').click()
      await page.locator('.guide-sheet .guide-sheet__more').click()
      await expect(page).toHaveURL(/card=habits/)
    })
  })

  // Review #23 (2026-11-17): a daily challenge on the family board is a nudge, so it is
  // asked for. Off by default; Réglages ▸ Affichage & veille turns it on for this device.
  test2('the défi is off until this device asks for it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.setFixedTime(new Date(BASE * 1000))
    await mockApi(page)
    await seedState(page, { theme: 'day', audience: 'parent', lang: 'fr', calm: true })
    await page.goto('/board')
    await page.locator('.habitudes-card').waitFor({ state: 'visible', timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Pige un défi' })).toHaveCount(0)

    await page.goto('/settings?focus=habits')
    const row = page.locator('#op-habits').locator('.settings-row, .operator__seg').filter({ hasText: 'Le défi du jour' })
    await row.getByRole('button').click()
    // In-app, not page.goto(): seedState's init script re-runs on a load and would reset it.
    await page.evaluate(() => {
      history.pushState({}, '', '/board')
      dispatchEvent(new PopStateEvent('popstate'))
    })
    await expect(page.locator('.habitudes-card').getByRole('button', { name: 'Pige un défi' })).toBeVisible()
  })
})

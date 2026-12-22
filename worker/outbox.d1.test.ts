import { describe, it, expect } from 'vitest'
import { env } from 'cloudflare:workers'
import { household, type Session } from '../functions/test/d1'

// THE OFFLINE PROMISE, AGAINST A REAL D1 (solidify 7.2, 2026-11-05). The outbox replays a
// queued write on reconnect, and a phone may send it twice when the first answer is lost.
// `idempotency.test.ts` checks that logic against a stub, so until this file nothing had
// proved the ledger, the unique key and authed() agree with each other on real tables.

const count = async (s: Session, text: string) =>
  (
    await env.DB.prepare('SELECT COUNT(*) AS n FROM list_items WHERE household_id = ? AND text = ?')
      .bind(s.householdId, text)
      .first<{ n: number }>()
  )?.n

const add = (s: Session, key: string, text: string) =>
  s.fetch('/api/list', { method: 'POST', body: { text }, headers: { 'Idempotency-Key': key } })

describe('a replayed write never double-applies', () => {
  it('the same key twice: one row, the same answer, marked as a replay', async () => {
    const s = await household('outbox-replay', undefined, { empty: true })
    const first = await add(s, 'k-1', 'Café')
    const replay = await add(s, 'k-1', 'Café')
    expect(first.status).toBe(replay.status)
    expect(await count(s, 'Café')).toBe(1)
    expect(replay.headers.get('X-Idempotent-Replay')).toBe('1')
    expect(first.headers.get('X-Idempotent-Replay')).toBeNull()
    expect(await replay.text()).toBe(await first.text())
  })

  it('a replay answers from the ledger even when its body changed', async () => {
    const s = await household('outbox-body', undefined, { empty: true })
    await add(s, 'k-2', 'Thé')
    await add(s, 'k-2', 'Autre chose')
    expect(await count(s, 'Thé')).toBe(1)
    expect(await count(s, 'Autre chose')).toBe(0)
  })

  it('two different keys are two writes', async () => {
    const s = await household('outbox-two', undefined, { empty: true })
    await s.fetch('/api/todos', { method: 'POST', body: { text: 'Un' }, headers: { 'Idempotency-Key': 'k-3' } })
    const second = await s.fetch('/api/todos', { method: 'POST', body: { text: 'Deux' }, headers: { 'Idempotency-Key': 'k-4' } })
    expect(second.headers.get('X-Idempotent-Replay')).toBeNull()
  })

  it('the ledger is per household: the same key elsewhere still writes', async () => {
    const a = await household('outbox-a', undefined, { empty: true })
    const b = await household('outbox-b', undefined, { empty: true })
    await add(a, 'k-shared', 'Sucre')
    const other = await add(b, 'k-shared', 'Sucre')
    expect(other.headers.get('X-Idempotent-Replay')).toBeNull()
    expect(await count(b, 'Sucre')).toBe(1)
  })

  it('a refused write stays retryable: only a success enters the ledger', async () => {
    const s = await household('outbox-refused', undefined, { empty: true })
    const refused = await s.fetch('/api/list', { method: 'POST', body: { text: '' }, headers: { 'Idempotency-Key': 'k-5' } })
    expect(refused.status).toBeGreaterThanOrEqual(400)
    const retried = await add(s, 'k-5', 'Farine')
    expect(retried.headers.get('X-Idempotent-Replay')).toBeNull()
    expect(await count(s, 'Farine')).toBe(1)
  })
})

// THE LEDGER ITSELF IS LOST: the row landed, the ledger write did not (it is swallowed, so a
// storage hiccup never fails the write), and the outbox replays under the same key. The create
// carries the row's own id (src/lib/rowId.ts), so the replay used to hit the primary key and
// answer 500 until the outbox gave up and reported a write that had landed as lost.
describe('a create that keeps the client’s row id is safe to repeat without the ledger', () => {
  const LINE = { name: 'a list line', path: '/api/list', table: 'list_items', body: { text: 'Beurre' } }
  const DEPARTURE = { name: 'a departure to-do', path: '/api/todos', table: 'todos', body: { title: 'Mitaines', departure: true, section: 'Avant de partir' } }
  const CREATES = [
    LINE,
    { name: 'a task', path: '/api/tasks', table: 'tasks', body: { title: 'Balayer' } },
    { name: 'a loose to-do', path: '/api/todos', table: 'tasks', body: { title: 'Appeler' } },
    DEPARTURE,
  ]
  type Create = { path: string; table: string; body: object }

  const send = (s: Session, c: Create, id: string, key: string) =>
    s.fetch(c.path, { method: 'POST', body: { ...c.body, id }, headers: { 'Idempotency-Key': key } })
  const rowsOf = async (s: Session, c: Create) =>
    (await env.DB.prepare(`SELECT * FROM ${c.table} WHERE household_id = ? ORDER BY id`).bind(s.householdId).all<{ id: string }>()).results
  const loseLedger = async (s: Session, key: string) => {
    const gone = await env.DB.prepare('DELETE FROM idempotency_keys WHERE household_id = ? AND key = ?').bind(s.householdId, key).run()
    expect(gone.meta.changes).toBe(1)
  }
  const idIn = async (r: Response) => ((await r.json()) as { id: string }).id

  it.each(CREATES)('$name: the replay is a success, the same id, one row', async (c) => {
    const s = await household('outbox-noledger', undefined, { empty: true })
    const id = crypto.randomUUID()
    expect((await send(s, c, id, 'k-lost')).status).toBe(200)
    await loseLedger(s, 'k-lost')

    const replay = await send(s, c, id, 'k-lost')
    expect(replay.status).toBe(200)
    expect(replay.headers.get('X-Idempotent-Replay')).toBeNull() // the handler really ran again
    expect(await idIn(replay)).toBe(id)
    expect((await rowsOf(s, c)).map((r) => r.id)).toEqual([id])
  })

  it.each(CREATES)('$name: an id another household holds is neither touched nor answered', async (c) => {
    const owner = await household('outbox-owner', undefined, { empty: true })
    const other = await household('outbox-other', undefined, { empty: true })
    const id = crypto.randomUUID()
    expect((await send(owner, c, id, 'k-own')).status).toBe(200)
    const before = await rowsOf(owner, c)

    const res = await send(other, c, id, 'k-other')
    expect(res.status).toBe(200)
    const answered = await idIn(res)
    expect(answered).not.toBe(id)
    expect((await rowsOf(other, c)).map((r) => r.id)).toEqual([answered])
    expect(await rowsOf(owner, c)).toEqual(before)
  })

  it('a departure to-do replayed after midnight lands on today under its own id', async () => {
    const s = await household('outbox-midnight', undefined, { empty: true })
    const id = crypto.randomUUID()
    await send(s, DEPARTURE, id, 'k-night')
    const [today] = await rowsOf(s, DEPARTURE)
    await env.DB.prepare('UPDATE todos SET day = day - 86400 WHERE id = ?').bind(id).run()
    await loseLedger(s, 'k-night')
    expect(await idIn(await send(s, DEPARTURE, id, 'k-night'))).toBe(id)
    expect(await rowsOf(s, DEPARTURE)).toMatchObject([{ id, day: (today as unknown as { day: number }).day }])
  })

  it('a replayed list line stays where the household moved it since', async () => {
    const s = await household('outbox-order', undefined, { empty: true })
    const id = crypto.randomUUID()
    await send(s, LINE, id, 'k-order')
    await add(s, 'k-order-2', 'Pain')
    // « Pas pressé » drops it to the bottom; the add's own re-sort would lift it back.
    await s.fetch('/api/list', { method: 'PATCH', body: { id, non_urgent: true } })
    await add(s, 'k-order-3', 'Riz')
    await s.fetch('/api/list', { method: 'PATCH', body: { reorder: [id, ...(await rowsOf(s, LINE)).map((r) => r.id).filter((x) => x !== id)] } })
    const before = await rowsOf(s, LINE)
    await loseLedger(s, 'k-order')
    expect((await send(s, LINE, id, 'k-order')).status).toBe(200)
    expect(await rowsOf(s, LINE)).toEqual(before)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { insertRow } from './clientRow'
import { issueSession } from './auth'
import type { Env } from './env'
import { onRequestPost as postList } from '../api/list'
import { onRequestPost as postTodo } from '../api/todos'

const MINE = '11111111-1111-4111-8111-111111111111'

// A tiny D1 stub in the style of idempotency.test.ts: it stores the rows an `INSERT INTO`
// creates by id (keeping the first, as ON CONFLICT DO NOTHING does), answers the ownership
// read, and throws on a statement matching `fail` while `fail` has throws left.
function memDb(fail?: { sql: RegExp; times: number; landed?: boolean }) {
  const rows = new Map<string, string>() // id → household
  const ran: string[] = []
  const run = (sql: string, args: unknown[]) => {
    ran.push(sql)
    const boom = fail && fail.times > 0 && fail.sql.test(sql)
    if (boom) fail.times--
    if (boom && !fail.landed) throw new Error('D1_ERROR: flaky')
    let changes = 0
    if (/^INSERT INTO/.test(sql)) {
      const at = (name: string) => /\(([^)]*)\)/.exec(sql)![1]!.split(', ').indexOf(name)
      const id = args[at('id')] as string
      if (!rows.has(id)) {
        rows.set(id, args[at('household_id')] as string)
        changes = 1
      }
    }
    if (boom) throw new Error('D1_ERROR: answer lost')
    return { meta: { changes }, results: [] }
  }
  const db = {
    prepare: (sql: string) => {
      const stmt = (args: unknown[]) => ({
        bind: (...next: unknown[]) => stmt(next),
        run: async () => run(sql, args),
        all: async () => run(sql, args),
        first: async () => {
          if (/^SELECT 1 FROM/.test(sql)) return rows.get(args[0] as string) === args[1] ? { 1: 1 } : null
          return { id: 'u1', household_id: 'hh1' } // the session's operator (authed)
        },
      })
      return stmt([])
    },
  } as unknown as D1Database
  return { db, rows, ran, inserts: () => ran.filter((s) => /^INSERT INTO/.test(s)).length }
}

const insertInto = (db: D1Database) => (id: string) =>
  db.prepare('INSERT INTO list_items (id, household_id) VALUES (?, ?) ON CONFLICT(id) DO NOTHING').bind(id, 'hh1').run()

afterEach(() => vi.restoreAllMocks())

describe('insertRow', () => {
  it('a thrown insert is tried once more, and lands', async () => {
    const m = memDb({ sql: /^INSERT/, times: 1 })
    expect(await insertRow(m.db, 'list_items', 'hh1', MINE, insertInto(m.db))).toEqual({ id: MINE, inserted: true })
    expect(m.inserts()).toBe(2)
  })

  it('an insert that landed but lost its answer keeps its id, with one row', async () => {
    const m = memDb({ sql: /^INSERT/, times: 1, landed: true })
    expect((await insertRow(m.db, 'list_items', 'hh1', MINE, insertInto(m.db))).id).toBe(MINE)
    expect([...m.rows]).toEqual([[MINE, 'hh1']])
  })

  it('a second failure goes through: two tries, never three', async () => {
    const m = memDb({ sql: /^INSERT/, times: 9 })
    await expect(insertRow(m.db, 'list_items', 'hh1', MINE, insertInto(m.db))).rejects.toThrow('flaky')
    expect(m.inserts()).toBe(2)
  })

  it('an id another household holds is left alone: the row gets a fresh one', async () => {
    const m = memDb()
    m.rows.set(MINE, 'hh2')
    const { id, inserted } = await insertRow(m.db, 'list_items', 'hh1', MINE, insertInto(m.db))
    expect(inserted).toBe(true)
    expect(id).not.toBe(MINE)
    expect(m.rows.get(MINE)).toBe('hh2')
    expect(m.rows.get(id)).toBe('hh1')
  })
})

// A minimal request: `Cookie` is a header the Request constructor drops (route.test.ts).
async function post(handler: typeof postList, db: D1Database, path: string, body: object) {
  const env = { DB: db, SESSION_SECRET: 'test-secret-test-secret-test-secret' } as Env
  const { session } = await issueSession(env, 'a@b.com')
  const headers: Record<string, string> = { Cookie: `bb_session=${session}` }
  const request = { method: 'POST', url: `https://x${path}`, headers: { get: (k: string) => headers[k] ?? null }, json: async () => body, text: async () => JSON.stringify(body) }
  return (handler as unknown as (c: unknown) => Promise<Response>)({ env, request })
}

describe('an add survives its secondary step', () => {
  it('POST /api/list answers ok when the re-sort fails, and logs it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const m = memDb({ sql: /^SELECT id, non_urgent FROM list_items/, times: 9 })
    const res = await post(postList, m.db, '/api/list', { id: MINE, text: 'Pain' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: MINE, text: 'Pain' })
    expect(m.rows.get(MINE)).toBe('hh1')
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('POST /api/todos answers ok when the sweep after a loose to-do fails, and logs it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const m = memDb({ sql: /^DELETE FROM todos/, times: 9 })
    const res = await post(postTodo, m.db, '/api/todos', { id: MINE, title: 'Appeler' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, id: MINE })
    expect(m.ran.some((s) => /^DELETE FROM todos/.test(s))).toBe(true)
    expect(log).toHaveBeenCalledTimes(1)
  })
})

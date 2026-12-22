import { newId } from './ids'

// THE create for a row whose id the CLIENT may have minted (`rowIdFrom`, review #39). The
// idempotency ledger is written after the handler and may be lost (_lib/idempotency), so the
// same create can arrive twice: it must answer the same success, not a primary-key 500 that
// the outbox retries until it reports a write that landed as lost.
//
// `insert` runs the INSERT under the id it is given, with `ON CONFLICT(id) DO NOTHING`, and
// returns that statement's result. Repeatable, so one thrown attempt is tried once more; a
// second failure goes through to authed().
//
// An id that is taken by anyone but this household is never answered (that would say it
// exists): the row is created under a fresh one.
export async function insertRow(
  db: D1Database,
  table: 'list_items' | 'tasks' | 'todos',
  householdId: string,
  id: string,
  insert: (id: string) => Promise<D1Result | undefined>,
): Promise<{ id: string; inserted: boolean }> {
  const landed = async (rowId: string) => {
    const res = await insert(rowId).catch(() => insert(rowId))
    return res?.meta.changes !== 0
  }
  if (await landed(id)) return { id, inserted: true }
  const own = await db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND household_id = ?`).bind(id, householdId).first()
  if (own) return { id, inserted: false }
  const fresh = newId()
  await landed(fresh)
  return { id: fresh, inserted: true }
}

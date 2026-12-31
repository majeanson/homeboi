import { describe, expect, it, vi } from 'vitest'
import { allReads } from './reads'

const read = (data: unknown, isError = false) => ({ data, isError, refetch: vi.fn() })

describe('allReads', () => {
  it('holds data only once every read does', () => {
    expect(allReads([read([]), read(null)]).data).toBe(true)
    expect(allReads([read([]), read(undefined)]).data).toBeUndefined()
  })

  it('waits while one is pending, even beside a failed one', () => {
    expect(allReads([read(undefined, true), read(undefined)]).isError).toBe(false)
    expect(allReads([read(undefined, true), read([])]).isError).toBe(true)
  })

  it('a failed refetch that kept its rows is not a failure', () => {
    expect(allReads([read([], true)])).toMatchObject({ data: true, isError: false })
  })

  it('asks again only for what failed', () => {
    const [ok, stale, failed] = [read([]), read([], true), read(undefined, true)]
    allReads([ok, stale, failed]).refetch()
    expect(ok.refetch).not.toHaveBeenCalled()
    expect(stale.refetch).not.toHaveBeenCalled()
    expect(failed.refetch).toHaveBeenCalledOnce()
  })
})

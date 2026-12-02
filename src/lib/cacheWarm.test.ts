import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetGoneImages, warmImageCache } from './cacheWarm'

describe('warmImageCache', () => {
  beforeEach(() => resetGoneImages())
  afterEach(() => vi.unstubAllGlobals())

  it('does not re-request an image that answered 404, and still ticks it as done', async () => {
    const fetchMock = vi.fn(async (u: string) => new Response(null, { status: u === '/dead' ? 404 : 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const ticks: number[] = []
    await warmImageCache(['/dead', '/ok'], 1, (n) => ticks.push(n))
    await warmImageCache(['/dead', '/ok'], 1, (n) => ticks.push(n))
    const calls = fetchMock.mock.calls.map((c) => c[0])
    expect(calls.filter((u) => u === '/dead')).toHaveLength(1)
    expect(calls.filter((u) => u === '/ok')).toHaveLength(2)
    expect(ticks).toEqual([1, 2, 1, 2])
  })

  it('retries an image after a 5xx or a network error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await warmImageCache(['/a'])
    await warmImageCache(['/a'])
    await warmImageCache(['/a'])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

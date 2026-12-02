import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onRequestGet } from './flyer-img'
import type { Env } from '../_lib/env'

const store = new Map<string, Response>()
const put = vi.fn(async (req: Request, res: Response) => void store.set(req.url, res))

async function get(u = 'https://f.wishabi.net/x.jpg') {
  const pending: Promise<unknown>[] = []
  const res = await (onRequestGet as unknown as (c: unknown) => Promise<Response>)({
    env: {} as Env,
    request: new Request(`https://app/api/flyer-img?u=${encodeURIComponent(u)}`),
    waitUntil: (p: Promise<unknown>) => void pending.push(p),
  })
  await Promise.all(pending)
  return res
}

describe('GET flyer-img — not-found caching', () => {
  beforeEach(() => {
    store.clear()
    put.mockClear()
    vi.stubGlobal('caches', {
      default: { match: async (r: Request) => store.get(r.url)?.clone(), put },
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([404, 410])('caches an upstream %i at the edge for 24 h, 1 h in the browser', async (status) => {
    const fetchMock = vi.fn(async () => new Response(null, { status }))
    vi.stubGlobal('fetch', fetchMock)
    const first = await get()
    expect(first.status).toBe(404)
    expect(first.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(put).toHaveBeenCalledTimes(1)
    expect(put.mock.calls[0]![1].headers.get('cache-control')).toBe('public, max-age=86400')
    await get()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never caches a 5xx, and retries it once', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await get()
    expect(res.status).toBe(404)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(put).not.toHaveBeenCalled()
  })

  it('never caches a network error', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('down')
    })
    vi.stubGlobal('fetch', fetchMock)
    const res = await get()
    expect(res.status).toBe(503)
    expect(put).not.toHaveBeenCalled()
  })
})

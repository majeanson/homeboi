import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { MediaUnavailableError, readStoredBlob, readStoredPicture, uploadMedia } from './uploadMedia'

// The one upload path (solidify 7.1). A 503 is the only failure that hides a control, so
// it must stay distinct from every other failure.
const api = vi.hoisted(() => vi.fn())
vi.mock('./api', async (real) => ({ ...(await real<typeof import('./api')>()), api }))

const send = (maxBytes?: number, bytes = 'x') =>
  uploadMedia('note-media', new Blob([bytes]), { resize: false, maxBytes }).then(
    (key) => ({ key }),
    (error: unknown) => ({ error }),
  )

describe('uploadMedia', () => {
  beforeEach(() => void api.mockReset())

  it('a 503 means R2 is off, so the caller can hide the control', async () => {
    api.mockImplementation(() => Promise.reject(new ApiError(503, 'off')))
    expect(await send()).toEqual({ error: expect.any(MediaUnavailableError) })
  })
  it('any other failure stays what it was', async () => {
    const boom = new ApiError(500, 'boom')
    api.mockImplementation(() => Promise.reject(boom))
    const got = (await send()) as { error: unknown }
    expect(got.error).toBe(boom)
  })
  it('a blob over the limit is refused before it costs a request', async () => {
    const got = (await send(2, 'xxxx')) as { error: unknown }
    expect(got.error).toBeInstanceOf(Error)
    expect(api).not.toHaveBeenCalled()
  })
  it('a success returns the stored key', async () => {
    api.mockResolvedValue({ key: 'k1' })
    expect(await send()).toEqual({ key: 'k1' })
  })
})

// Reading stored bytes back to copy them: an answer that is not the blob must reject, or
// the copy stores the error in its place (2026-12-25).
describe('reading a stored blob back', () => {
  const fetchMock = vi.fn()
  beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()))
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body: string, type: string, status = 200) =>
    fetchMock.mockResolvedValue(new Response(body, { status, headers: { 'content-type': type } }))

  it('gives the bytes of the key it was asked for', async () => {
    answer('png', 'image/png')
    const blob = await readStoredPicture('nm_1')
    expect(fetchMock).toHaveBeenCalledWith('/api/img/nm_1')
    expect(blob.type).toBe('image/png')
    expect(await blob.text()).toBe('png')
  })
  it('a JSON 404 rejects, for a picture and for a scene', async () => {
    answer('{"error":"Introuvable."}', 'application/json', 404)
    await expect(readStoredPicture('nm_1')).rejects.toThrow('404')
    await expect(readStoredBlob('ns_1')).rejects.toThrow('404')
  })
  it('a dropped connection rejects', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(readStoredBlob('nm_1')).rejects.toThrow(TypeError)
  })
  it('a 200 that is not a picture is refused as one; a scene may be JSON', async () => {
    answer('{}', 'application/json')
    await expect(readStoredPicture('nm_1')).rejects.toThrow('application/json')
    answer('{}', 'application/json')
    expect(await (await readStoredBlob('ns_1')).text()).toBe('{}')
  })
  it('a legacy blob the server serves untyped still reads as a picture', async () => {
    answer('old', 'application/octet-stream') // mediaHeaders, functions/_lib/r2.ts
    expect(await (await readStoredPicture('nm_old')).text()).toBe('old')
  })
})

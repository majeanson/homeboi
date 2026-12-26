import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useKeepPhotoInGalleryToast } from './photoGallery'

// « Ajouter aux photos » from a stored key: the memo composer reads null as « not kept » and
// puts its chip back, so a picture that is gone must resolve to null with nothing uploaded
// and no success toast (2026-12-25: the JSON 404 was uploaded as the photo).
const api = vi.hoisted(() => vi.fn())
const record = vi.hoisted(() => vi.fn())
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), api }))
// happy-dom never decodes an image, so the real resize would wait forever.
vi.mock('./image', async (original) => ({ ...(await original<typeof import('./image')>()), resizeImage: async (f: File) => f }))
vi.mock('./toast',async (original) => ({ ...(await original<typeof import('./toast')>()), useRecordUndo: () => record }))

const fetchMock = vi.fn()
beforeEach(() => {
  api.mockReset().mockResolvedValue({ id: 'ph1', key: 'ph_1' })
  record.mockReset()
  vi.stubGlobal('fetch', fetchMock.mockReset())
})
afterEach(() => vi.unstubAllGlobals())

const keep = (key: string) => {
  const qc = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
  return renderHook(() => useKeepPhotoInGalleryToast(), { wrapper }).result.current(key)
}

it('a stored photo that is gone is not kept', async () => {
  fetchMock.mockResolvedValue(Response.json({ error: 'Introuvable.' }, { status: 404 }))
  expect(await keep('nm_gone')).toBeNull()
  expect(api).not.toHaveBeenCalled()
  expect(record).not.toHaveBeenCalled()
})

it('a stored photo that reads back is kept, with its toast', async () => {
  fetchMock.mockResolvedValue(new Response('jpg', { headers: { 'content-type': 'image/jpeg' } }))
  expect(await keep('nm_1')).toBe('ph1')
  expect(api).toHaveBeenCalledExactlyOnceWith('photos', expect.objectContaining({ method: 'POST' }))
  expect(record).toHaveBeenCalledTimes(1)
})

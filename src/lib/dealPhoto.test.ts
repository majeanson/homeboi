import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CashierMode } from '../components/CashierMode'
import { DealCard } from '../components/DealCard'
import type { Deal } from './deals'

// A staged deal keeps its photo's URL as long as its line lives, and since 2026-12-15 some
// of Flipp's are signed links that die after about 8 days. The promise: a dead photo falls
// to the flyer cutout, then to no photo at all, and the card still reads as a deal.

const deal = (over: Partial<Deal> = {}): Deal => ({
  id: 101,
  flyerId: null,
  name: 'Lait 2% 4L',
  price: 4.99,
  wasPrice: null,
  unitPrice: null,
  unitLabel: null,
  unitKind: null,
  unitApprox: false,
  merchant: 'Super C',
  logo: null,
  premium: false,
  image: 'https://flipp.test/signed.jpg',
  cutout: 'https://flipp.test/cutout.jpg',
  validFrom: null,
  validTo: null,
  ...over,
})

const img = () => document.querySelector('img')
const src = () => img()?.getAttribute('src')

// Every try Img makes at one URL (the first + its three backoffs), each failing.
function die() {
  for (let i = 0; i < 4; i++) {
    fireEvent.error(img()!)
    if (i < 3) act(() => void vi.advanceTimersByTime(6000))
  }
}

const till = (d: Deal) =>
  createElement(
    QueryClientProvider,
    { client: new QueryClient() },
    createElement(CashierMode, { picks: [{ itemId: 'l1', itemText: 'Lait', deal: d }], onClose: () => {} }),
  )

type Surface = { name: string; ui: (d: Deal) => ReactElement; open: () => void; img: string; block: string; alt: string }
const SURFACES: Surface[] = [
  { name: 'the till tile', ui: till, open: () => {}, img: 'cashier__tile-img', block: '.cashier__tile-img', alt: '' },
  {
    name: 'the proof card',
    ui: till,
    open: () => fireEvent.click(document.querySelector('.cashier__tile')!),
    img: 'bigcard__img',
    block: '.bigcard__pic',
    alt: 'Lait 2% 4L',
  },
  { name: 'the deal card', ui: (d) => createElement(DealCard, { deal: d }), open: () => {}, img: 'deal__img', block: '.deal__img', alt: 'Lait 2% 4L' },
]

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  // The page forgets its dead URLs when the signal returns: every test starts clean.
  window.dispatchEvent(new Event('online'))
  vi.useRealTimers()
})

describe.each(SURFACES)('a deal photo on $name', (s) => {
  const show = (d: Deal) => {
    render(s.ui(d))
    s.open()
  }
  const readsAsADeal = () => {
    expect(screen.getByText('Lait 2% 4L')).toBeTruthy()
    expect(document.body.textContent).toMatch(/4,99/)
    expect(screen.getByText('Super C')).toBeTruthy()
  }

  it('leaves a live image alone', () => {
    show(deal())
    fireEvent.load(img()!)
    act(() => void vi.advanceTimersByTime(60_000))
    expect(src()).toBe('https://flipp.test/signed.jpg')
    expect(img()!.className).toBe(s.img)
    expect(img()!.getAttribute('alt')).toBe(s.alt)
    expect(img()!.dataset.loaded).toBe('1')
  })

  it('keeps asking for the image through a hiccup', () => {
    show(deal())
    fireEvent.error(img()!)
    act(() => void vi.advanceTimersByTime(600))
    expect(src()).toBe('https://flipp.test/signed.jpg')
    expect(img()!.dataset.loaded).toBe('0')
  })

  it('shows the cutout once the image is dead', () => {
    show(deal())
    die()
    expect(src()).toBe('https://flipp.test/cutout.jpg')
    expect(img()!.className).toBe(s.img)
    expect(img()!.getAttribute('alt')).toBe(s.alt)
    fireEvent.load(img()!)
    expect(img()!.dataset.loaded).toBe('1')
    readsAsADeal()
  })

  it('shows no photo and no empty block when both are dead', () => {
    show(deal())
    die()
    die()
    expect(img()).toBeNull()
    expect(document.querySelector(s.block)).toBeNull()
    readsAsADeal()
  })

  it.each([
    ['has no cutout (staged before it was kept)', undefined],
    ['repeats its image as the cutout', 'https://flipp.test/signed.jpg'],
  ])('goes straight to no photo when the deal %s', (_, cutout) => {
    const d = deal()
    if (cutout) d.cutout = cutout
    else delete d.cutout
    show(d)
    die()
    expect(img()).toBeNull()
    expect(document.querySelector(s.block)).toBeNull()
    readsAsADeal()
  })

  it('asks again when the device comes back online', () => {
    show(deal())
    die()
    die()
    act(() => void window.dispatchEvent(new Event('online')))
    expect(src()).toBe('https://flipp.test/signed.jpg')
  })
})

describe('another deal in the same place', () => {
  const next = deal({ id: 202, image: 'https://flipp.test/next.jpg', cutout: 'https://flipp.test/next-cutout.jpg' })
  const card = (d: Deal) => createElement(DealCard, { deal: d })

  it.each([1, 2])('starts from its own image after %i dead URLs', (dead) => {
    const { rerender } = render(card(deal()))
    for (let i = 0; i < dead; i++) die()
    rerender(card(next))
    expect(src()).toBe('https://flipp.test/next.jpg')
    die()
    expect(src()).toBe('https://flipp.test/next-cutout.jpg')
  })

  it('does not start over when a poll re-parses the same deal', () => {
    const { rerender } = render(card(deal()))
    die()
    rerender(card(deal()))
    expect(src()).toBe('https://flipp.test/cutout.jpg')
  })
})

// Before 2026-12-22 each new mount (the till opening again, the Liste coming back) re-asked
// every dead URL and held a blank space for ~9 s per URL before falling back.
describe('a photo that died stays dead for the page', () => {
  const card = (d: Deal) => createElement(DealCard, { deal: d })
  const offline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

  it('skips a dead image on the next mount', () => {
    render(card(deal()))
    die()
    cleanup()
    render(card(deal()))
    expect(src()).toBe('https://flipp.test/cutout.jpg')
  })

  it('shows no photo at once when both are known dead', () => {
    render(card(deal()))
    die()
    die()
    cleanup()
    render(card(deal()))
    expect(img()).toBeNull()
    act(() => void window.dispatchEvent(new Event('online')))
    expect(src()).toBe('https://flipp.test/signed.jpg') // and asks again once back online
  })

  it('does not remember a failure while offline', () => {
    const off = offline()
    render(card(deal()))
    die()
    expect(src()).toBe('https://flipp.test/cutout.jpg') // this mount still falls back
    cleanup()
    off.mockRestore()
    render(card(deal()))
    expect(src()).toBe('https://flipp.test/signed.jpg')
  })

  it('forgets them all when the device comes back online', () => {
    render(card(deal()))
    die()
    cleanup()
    act(() => void window.dispatchEvent(new Event('online')))
    render(card(deal()))
    expect(src()).toBe('https://flipp.test/signed.jpg')
  })

  it('remembers about 200 URLs, oldest out first', () => {
    const lone = (n: number) => deal({ id: n, image: `https://flipp.test/old-${n}.jpg`, cutout: null })
    for (let n = 0; n <= 200; n++) {
      render(card(lone(n)))
      die()
      cleanup()
    }
    render(card(lone(200)))
    expect(img()).toBeNull() // the newest is still known dead
    cleanup()
    render(card(lone(0)))
    expect(src()).toBe('https://flipp.test/old-0.jpg') // the oldest was let go
  })
})

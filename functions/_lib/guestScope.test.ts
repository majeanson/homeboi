import { describe, it, expect } from 'vitest'
import { guestKindAllows } from './guestScope'
import { normalizeGuestKind } from './auth'
import { GUEST_WRITE_PATHS } from '../../shared/guestWrites'

// The privacy boundary: a curated share link (sitter / welcome) may read ONLY its
// own curated endpoint + whoami + opaque-key images. A showcase link reads anything
// (it's the read-only Démo hub). worker/index.ts 403s anything this rejects.
describe('guestKindAllows', () => {
  const sensitive = ['board', 'cercle', 'list', 'household', 'members', 'meals', 'recipes', 'notes']
  const curatedOk = ['guest/window', 'guest/whoami', 'img/abc123', 'img']

  it('showcase reads the hub (incl. carnets/trips) but is denied the two sensitive carnet endpoints', () => {
    for (const p of [...sensitive, ...curatedOk, 'anything', 'carnets', 'trips']) {
      expect(guestKindAllows('showcase', p)).toBe(true)
    }
    // The house map (spare-key/alarm locations) + service-invoice amounts stay OUT of the Démo view.
    expect(guestKindAllows('showcase', 'home-pins')).toBe(false)
    expect(guestKindAllows('showcase', 'care-log')).toBe(false)
    // Same call for « Les virements » (0126): amounts sent to a shared account, with a
    // bank reference attached, are not Démo material.
    expect(guestKindAllows('showcase', 'transfers')).toBe(false)
    expect(guestKindAllows('showcase', 'transfer-plans')).toBe(false)
  })

  it('showcase is read-only: denied every guest write/mint path (default-deny for writes)', () => {
    for (const p of ['guest/start', 'guest/intake-submit', 'guest/intake-media', 'guest/postbox-submit', 'guest/postbox-media']) {
      expect(guestKindAllows('showcase', p)).toBe(false)
    }
    // …but still reaches its own read-side guest endpoints.
    expect(guestKindAllows('showcase', 'guest/whoami')).toBe(true)
    expect(guestKindAllows('showcase', 'guest/window')).toBe(true)
  })

  it('every guest kind may open a public /partage share (capability-by-id, read-only)', () => {
    for (const kind of ['showcase', 'sitter', 'welcome', 'family', 'postbox'] as const) {
      expect(guestKindAllows(kind, 'share-public')).toBe(true)
    }
  })

  for (const kind of ['sitter', 'welcome', 'family'] as const) {
    it(`${kind} reaches only its curated endpoint + whoami + img`, () => {
      for (const p of curatedOk) expect(guestKindAllows(kind, p)).toBe(true)
    })

    it(`${kind} is blocked from the full household`, () => {
      for (const p of sensitive) expect(guestKindAllows(kind, p)).toBe(false)
      // guest/start (minting more links) is operator-only and not allowlisted either.
      expect(guestKindAllows(kind, 'guest/start')).toBe(false)
    })
  }

  // 'postbox' (« La boîte aux lettres ») is the ONE writable link since 2026-09-29: its
  // greeting, whoami, images, and its two slots — a message OR its own details — each a
  // submit + a media stage. Nothing else.
  it('postbox reaches only whoami / window / its two submit+media pairs / img', () => {
    for (const p of [
      'guest/whoami',
      'guest/window',
      'guest/postbox-submit',
      'guest/postbox-media',
      'guest/intake-submit',
      'guest/intake-media',
      'img',
      'img/x',
    ]) {
      expect(guestKindAllows('postbox', p)).toBe(true)
    }
  })

  // The phone's read-only backstop (src/lib/api.ts) lets out this same set. Pinned here by
  // name: a fifth path opens a guest write on BOTH sides, so it has to be said twice.
  it('GUEST_WRITE_PATHS is those four writes, each open to postbox and to no other kind', () => {
    expect([...GUEST_WRITE_PATHS].sort()).toEqual([
      'guest/intake-media',
      'guest/intake-submit',
      'guest/postbox-media',
      'guest/postbox-submit',
    ])
    for (const p of GUEST_WRITE_PATHS) {
      expect(guestKindAllows('postbox', p), p).toBe(true)
      for (const kind of ['showcase', 'sitter', 'welcome', 'family'] as const) expect(guestKindAllows(kind, p), `${kind} ${p}`).toBe(false)
    }
  })

  it('postbox is blocked from the household AND from minting links', () => {
    for (const p of [...sensitive, 'guest/start']) {
      expect(guestKindAllows('postbox', p)).toBe(false)
    }
  })

  // A token still signed with the retired kind is the box — never the showcase.
  it("a retired 'intake' kind reads as the postbox, not as a read-everything showcase", () => {
    expect(normalizeGuestKind('intake')).toBe('postbox')
  })

})

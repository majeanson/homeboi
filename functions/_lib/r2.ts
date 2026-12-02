import { badRequest, tooManyRequests } from './json'
import type { Env } from './env'
import { charge } from './usage'
import { newId, nowSec } from './ids'
import { currentHousehold } from './tz'

/** What the R2 helpers need: the bucket (optional, like the binding) and the ledger. */
export type R2Env = { DB: D1Database; PHOTOS?: R2Bucket | undefined }

// WHO OWNS A BLOB (review 2026-11-17, P0 #4; migration 0158 `media_owners`). R2 keys are
// flat and public by design (`/api/img/<key>` — a key is shown to anyone who sees the
// picture), and a row's media key is whatever a request wrote into it. So a household
// could store a key it had SEEN — another family's child's photo, or a nightly backup's
// `backup/<hid>/…` — then delete its own row, and the cleanup freed the other family's
// blob. Every blob that enters R2 now records its household here (in `putR2Blob`, so an
// upload, a server fetch and a copy alike), and `deleteR2Blob` frees a blob only by
// removing THIS household's ledger row in the same breath. A key that is foreign, or
// unknown (a legacy blob the 0158 backfill could not see), is left in place: the failure
// is an orphan in R2, never someone else's loss.
async function recordOwner(env: Pick<Env, 'DB'>, key: string, householdId: string | undefined): Promise<void> {
  if (!householdId) return
  await env.DB.prepare('INSERT OR IGNORE INTO media_owners (media_key, household_id, created_at) VALUES (?, ?, ?)')
    .bind(key, householdId, nowSec())
    .run()
}

/** Does this household own this key? For a door that ACCEPTS a key into a row (the
 *  blob would otherwise be displayed — or transcribed, at the household's AI cost —
 *  on someone else's say-so). */
export async function ownsMedia(env: Pick<Env, 'DB'>, householdId: string, key: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT 1 AS ok FROM media_owners WHERE media_key = ? AND household_id = ?').bind(key, householdId).first()
  return row != null
}

// Shared R2 helpers. `deleteR2Blob` is the one "free the blob, best-effort" path
// every delete/cleanup handler needs: a cleared note's audio, a removed gallery
// photo, a pruned board photo, a deleted recipe's image. R2 may be UNSET (optional
// binding — see _lib/env.ts) and the delete may fail; neither must block the DB
// write, so this no-ops when the bucket/key is missing and swallows delete errors.
//
// It frees only a blob this household owns (see recordOwner above). The household is the
// request's (authed() put it in scope); outside a request — the sweep, « Repartir à
// neuf » — the caller names it, and with neither nothing is freed.
export async function deleteR2Blob(
  env: R2Env,
  key: string | null | undefined,
  householdId: string | undefined = currentHousehold()?.householdId,
): Promise<void> {
  if (!env.PHOTOS || !key || !householdId) return
  try {
    const released = await env.DB.prepare('DELETE FROM media_owners WHERE media_key = ? AND household_id = ?').bind(key, householdId).run()
    if ((released.meta?.changes ?? 0) === 0) return
  } catch {
    return // the ledger could not say: keep the blob
  }
  await env.PHOTOS.delete(key).catch(() => {
    /* leave the orphan blob rather than fail the DB write that frees it */
  })
}

// The one "validate the body + store it" path every media UPLOAD handler shared
// (note-media, routine-audio, recipe-image, recipe-step-image, photos, cercle
// photo, members/avatar, routine-card-photo): read the raw request body, reject an
// empty/oversize blob or the wrong content-type, then `put` it under an opaque
// `<prefix>_<id>` key with its contentType. Pairs with `deleteR2Blob`.
//
// The caller still owns the bits that genuinely vary per endpoint: the `env.PHOTOS`
// presence guard (each has its own 503 copy + degrade story) is checked BEFORE
// calling this (so `bucket` is definite), and the `{ key }`/`{ key, kind }` return
// shape stays at the call site. Everything else — prefix, size cap, the
// accept-predicate and its two error messages — comes in as options, with sane
// image defaults so an image-only handler is a one-liner.
//
// Returns the new `key` (+ the resolved `contentType`), or `{ error }` holding the
// ready-to-return 400 Response so the handler can `if ('error' in r) return r.error`.
export interface UploadR2Opts {
  /** The Worker env — the daily upload budget lives in D1 (migration 0137), and this
   *  is the only seam that can see a household's aggregate for the day. */
  env: Env
  /** Key prefix/folder convention, e.g. `rc` (recipe), `av` (avatar), `nm` (note). */
  prefix: string
  /** Reject `byteLength === 0 || > maxBytes`. */
  maxBytes: number
  /** Which content-types to accept. Default: `image/*` only. */
  accept?: (contentType: string) => boolean
  /** 400 message when `accept` rejects the type. Default: "Image requise." */
  typeError?: string
  /** 400 message when the body is empty or too large. Default: "Image vide ou trop grande." */
  sizeError?: string
  /**
   * Append a content-type extension to the opaque key (e.g. `cl_<id>.pdf`). Off by
   * default — most handlers store images and render them in a plain `<img>`, which
   * never needs the type. The carnet docs accept a PDF too, and the viewer must tell
   * a PDF from an image FROM THE KEY ALONE (it only has the stored key, not the file),
   * so it opts in to read the suffix and render an iframe instead of a broken `<img>`.
   * The `/api/img/<key>` route matches the whole key, so a suffix is transparent.
   */
  extFromType?: boolean
}

// THE ONE MEDIA TYPE ALLOWLIST (review 2026-11-17, P0 #1). `/api/img/<key>` serves a
// blob on the APP's own origin, so whatever content-type a blob carries is a type the
// browser renders AS the app: an `image/svg+xml` or `text/html` upload was stored XSS —
// a <script> that runs with the household's session cookie, reachable by anyone the
// key is shown to. Most upload doors passed `accept: () => true`, and the default
// predicate (`image/*`) let SVG through on its own. So the type is decided HERE, once,
// for every way a blob enters R2 (an upload, a server-side fetch, a copy) and again on
// the way out (`mediaHeaders`), which also defuses any blob stored before this rule.
//
// Raster images, recorded audio, a PDF (a carnet / trip document) and the JSON scene of
// an editable drawing. Nothing that can carry script when opened as a page.
const SAFE_MEDIA =
  /^(image\/(jpeg|png|webp|gif|avif|heic|heif)|audio\/(webm|ogg|mp4|mpeg|aac|wav|x-wav|wave|x-m4a|m4a|3gpp|flac)|application\/pdf|application\/json)$/

/** The normalised (lowercase, no parameters) media type when it is one we store and
 *  serve, else null. `audio/webm;codecs=opus` → `audio/webm`; `image/svg+xml` → null. */
export function safeMediaType(contentType: string | null | undefined): string | null {
  const t = ((contentType ?? '').split(';')[0] ?? '').trim().toLowerCase()
  return SAFE_MEDIA.test(t) ? t : null
}

/** The response headers for serving a stored (or proxied) blob on the app origin. A type
 *  off the allowlist is served as an opaque download. The CSP `sandbox` puts any page the
 *  bytes might still become into an opaque origin with scripts off; `nosniff` stops a
 *  browser from second-guessing the type. A PDF is the one exception to the sandbox:
 *  Chrome refuses to render a PDF in a sandboxed document, and its viewer does not run
 *  page script against our origin. */
export function mediaHeaders(storedType: string | null | undefined): Headers {
  const type = safeMediaType(storedType) ?? 'application/octet-stream'
  const h = new Headers()
  h.set('content-type', type)
  h.set('x-content-type-options', 'nosniff')
  if (type !== 'application/pdf') h.set('content-security-policy', "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'")
  if (!/^(image|audio)\/|^application\/pdf$/.test(type)) h.set('content-disposition', 'attachment')
  return h
}

// The file extension for a stored content-type, or '' for an unrecognised one — used
// to make a key self-describe (see `extFromType`). Only the PDF case actually drives
// behaviour today; the image cases keep a downloaded blob's name sensible.
export function extForContentType(contentType: string): string {
  const t = contentType.toLowerCase()
  if (t.startsWith('application/pdf')) return '.pdf'
  if (t.startsWith('image/jpeg')) return '.jpg'
  if (t.startsWith('image/png')) return '.png'
  if (t.startsWith('image/webp')) return '.webp'
  if (t.startsWith('image/gif')) return '.gif'
  return ''
}

export async function uploadR2Media(
  bucket: R2Bucket,
  request: Request,
  opts: UploadR2Opts,
): Promise<{ key: string; contentType: string } | { error: Response }> {
  const accept = opts.accept ?? ((t) => t.startsWith('image/'))
  const declared = request.headers.get('content-type') ?? ''
  // The door's own predicate narrows; the allowlist is the floor no door can lower.
  const contentType = safeMediaType(declared)
  if (!contentType || !accept(declared)) return { error: badRequest(opts.typeError ?? 'Image requise.') }
  const buf = await request.arrayBuffer()
  if (buf.byteLength === 0 || buf.byteLength > opts.maxBytes)
    return { error: badRequest(opts.sizeError ?? 'Image vide ou trop grande.') }
  // THE DAILY AGGREGATE (Wave 5, migration 0137). Every call site already passes a
  // per-REQUEST `maxBytes`, and no call site can see the one thing that matters for a
  // bill: how much this household has uploaded today. This is the only place that can,
  // which is why it is the only place that asks. Charged AFTER the per-request checks —
  // a rejected type or an oversized body never reached R2, so it never cost anything.
  const spend = await charge(opts.env, 'upload', buf.byteLength)
  if (!spend.allowed) {
    // An unconfirmed household hit a visitor's ceiling (0139): say what lifts it. The
    // pool (every stranger at once) is not theirs to fix — the plain sentence is true there.
    const confirm = spend.trust === 'unverified' && !spend.pool
    return {
      error: tooManyRequests(
        confirm
          ? 'Assez de téléversements pour aujourd’hui. Confirme ton courriel (Réglages) pour en faire davantage.'
          : 'Assez de téléversements pour aujourd’hui. Réessaie demain.',
      ),
    }
  }
  const ext = opts.extFromType ? extForContentType(contentType) : ''
  const key = await putR2Blob(opts.env, bucket, buf, contentType, opts.prefix, ext)
  return { key, contentType }
}

// Store bytes we ALREADY hold (not an incoming Request) under an opaque
// `<prefix>_<id>` key — e.g. a place photo the server fetched from Google's CDN for
// the « Le cercle » business import. Returns the new key, recorded as the household's
// (the request's, unless named — see deleteR2Blob for why this matters).
export async function putR2Blob(
  env: Pick<Env, 'DB'>,
  bucket: R2Bucket,
  buf: ArrayBuffer,
  contentType: string,
  prefix: string,
  ext = '',
  householdId: string | undefined = currentHousehold()?.householdId,
): Promise<string> {
  const key = `${prefix}_${newId()}${ext}`
  // Forced on store: a type off the allowlist (a server-fetched SVG, a copy of a blob
  // stored before the rule) goes in as an opaque download, never as a renderable page.
  // oxlint-disable-next-line babillard/metered-door -- the low-level writer beside the metered uploadR2Media, the file this rule protects
  await bucket.put(key, buf, { httpMetadata: { contentType: safeMediaType(contentType) ?? 'application/octet-stream' } })
  await recordOwner(env, key, householdId)
  return key
}

// Duplicate an existing R2 blob under a NEW opaque `<prefix>_<id>` key, preserving its
// content-type. Used to make a « Partager une famille » snapshot SELF-CONTAINED: a
// shared contact's photo is copied into a share-owned blob (prefix `fs`) so the share
// survives the source contact being deleted (which frees the original). Best-effort,
// mirroring `deleteR2Blob`: no-ops (returns null) when R2 is unset or the source object
// is missing, so the text-only share path still works. Pairs with `deleteR2Blob` on
// revoke/expire to free the copy.
export async function copyR2Blob(
  env: R2Env,
  srcKey: string | null | undefined,
  prefix: string,
): Promise<string | null> {
  const bucket = env.PHOTOS
  if (!bucket || !srcKey) return null
  const src = await bucket.get(srcKey).catch(() => null)
  if (!src) return null
  const buf = await src.arrayBuffer()
  const contentType = src.httpMetadata?.contentType ?? 'application/octet-stream'
  return putR2Blob(env, bucket, buf, contentType, prefix)
}

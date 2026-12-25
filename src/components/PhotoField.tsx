import { useT } from '../i18n'
import { imgUrl } from '../lib/image'
import { useMediaUpload } from '../lib/uploadMedia'
import { Icon, type IconName } from './Icon'
import { Img } from './Img'
import { StatusMessage } from './StatusMessage'

// THE optional-single-photo field — pick one image, see it, replace it by picking
// again. The shape three forms had each written out for themselves (`CarnetForm`'s
// thing photo, `BusinessForm`'s card photo, and now a trip's cover), byte-identical
// down to the `.business-form__photo` class names and differing only in the icon,
// the label and the endpoint. PARITY's ≥3-sites rule, met.
//
// It owns the whole upload leg: resize → POST the blob to `endpoint` → hand the
// caller back the opaque `{key}` (the P2-8 memo-media pattern). The host still owns
// the WRITE — it stores that key in its own `media_key`/`mediaKey` field when the
// form is saved — so a picked-then-cancelled photo never lands on a row.
//
// **Only R2-unset (a 503) degrades silently, on purpose.** We keep the placeholder
// and the form still saves, just without a photo. That is the house rule for every
// optional binding (`functions/_lib/env.ts`): a household with no R2 is not broken,
// it just has no pictures. Any OTHER failure (too big, over the daily budget, a 5xx,
// a dropped connection) says so under the field, and picking the file again retries.
export function PhotoField({
  value,
  onChange,
  endpoint,
  icon,
  addLabel,
  uploadingLabel,
  className,
}: {
  /** The stored R2 key, or null. */
  value: string | null
  /** Called with the new key once an upload succeeds. Never called on failure. */
  onChange: (key: string) => void
  /** The blob POST target — each entity uploads to its own endpoint. */
  endpoint: string
  /** The placeholder glyph (a camera, a storefront, a suitcase…). */
  icon: IconName
  /** The placeholder line, e.g. « Ajouter une photo ». */
  addLabel: string
  /** Shown in place of `addLabel` while the blob uploads. */
  uploadingLabel: string
  className?: string
}) {
  const t = useT()
  const { upload, busy: uploading, error } = useMediaUpload({ endpoint, resize: 1024 })
  const photo = value ? imgUrl(value) : null

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0]
    e.currentTarget.value = '' // so the SAME file fires a change again: that is the retry
    if (!file) return
    const key = await upload(file)
    if (key) onChange(key)
  }

  return (
    <>
      <label className={'business-form__photo' + (className ? ` ${className}` : '')}>
        {photo ? (
          <Img src={photo} alt="" className="business-form__photo-img" />
        ) : (
          <span className="business-form__photo-add">
            <Icon name={icon} size={20} /> {uploading ? uploadingLabel : addLabel}
          </span>
        )}
        <input type="file" accept="image/*" hidden onChange={(e) => void pick(e)} />
      </label>
      {/* Outside the label, or it would join the file input's name. */}
      {error && <StatusMessage tone="error">{t.memo.uploadFailed}</StatusMessage>}
    </>
  )
}

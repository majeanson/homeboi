import { Field } from '../Field'
import { useState } from 'react'
import { useT } from '../../i18n'
import { imgUrl } from '../../lib/image'
import { useMediaUpload } from '../../lib/uploadMedia'
import { useWrite } from '../../lib/write'
import { HOME_PINS_KEY } from '../../lib/queryKeys'
import { type HomePin, type HomePinKind, PIN_EMOJI } from '../../lib/carnets'
import { StatusMessage } from '../StatusMessage'
import { FormFooter } from '../FormFooter'
import { Icon } from '../Icon'
import { Img } from '../Img'

const PIN_KINDS: HomePinKind[] = ['where', 'howto', 'doc']

// Add / edit one « En cas de pépin » map entry on a home carnet: a location (where's
// the shutoff), a how-to (how the thermostat works), or a doc — with an optional
// photo. Calm reference, never a quantity. POST/PATCH via useWrite; the photo blob
// goes to /api/home-pins through useMediaUpload (returns a key). A failed upload is said;
// only a 503 (no R2) keeps the text pin in silence.
export function HomePinForm({
  carnetId,
  value,
  onSaved,
  onCancel,
}: {
  carnetId: string
  value?: HomePin | null
  onSaved: () => void
  onCancel?: () => void
}) {
  const t = useT()
  const write = useWrite()
  const c = t.carnets

  const [kind, setKind] = useState<HomePinKind>(value?.kind ?? 'where')
  const [label, setLabel] = useState(value?.label ?? '')
  const [detail, setDetail] = useState(value?.detail ?? '')
  const [mediaKey, setMediaKey] = useState<string | null>(value?.mediaKey ?? null)
  const { upload, busy: uploading, error: uploadFail } = useMediaUpload({ endpoint: 'home-pins', resize: 1200 })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0]
    e.currentTarget.value = '' // so the SAME file fires a change again: that is the retry
    if (!file) return
    const key = await upload(file)
    if (key) setMediaKey(key)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!label.trim() || busy || uploading) return
    const body = { carnetId, kind, label: label.trim(), detail: detail.trim() || null, mediaKey }
    setBusy(true)
    setErr(false)
    try {
      await write('home-pins', {
        method: value ? 'PATCH' : 'POST',
        body: value ? { id: value.id, ...body } : body,
        affectedKeys: [HOME_PINS_KEY],
      })
      onSaved()
    } catch {
      setErr(true)
    } finally {
      setBusy(false)
    }
  }

  const photo = mediaKey ? imgUrl(mediaKey) : null

  return (
    <form className="operator__inline-form" onSubmit={submit}>
      <Field inline className="mono" label={c.pinKind}>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as HomePinKind)} aria-label={c.pinKind}>
          {PIN_KINDS.map((k) => (
            <option key={k} value={k}>
              {PIN_EMOJI[k]} {c.pinKinds[k]}
            </option>
          ))}
        </select>
      </Field>

      <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={c.pinLabel} aria-label={c.pinLabel} />
      <textarea className="input" value={detail} onChange={(e) => setDetail(e.target.value)} rows={2} placeholder={c.pinDetail} aria-label={c.pinDetail} />

      <label className="business-form__photo">
        {photo ? (
          <Img src={photo} alt="" className="business-form__photo-img" />
        ) : (
          <span className="business-form__photo-add">
            <Icon name="camera-bold" size={20} /> {uploading ? c.uploading : c.addPhoto}
          </span>
        )}
        <input type="file" accept="image/*" hidden disabled={uploading} onChange={(e) => void pickPhoto(e)} />
      </label>
      {uploadFail && <StatusMessage tone="error">{t.memo.uploadFailed}</StatusMessage>}

      {err && <StatusMessage tone="error">{t.common.saveFailed}</StatusMessage>}
      <FormFooter saveLabel={value ? t.common.save : c.addPin} saveDisabled={!label.trim() || uploading} busy={busy} onCancel={onCancel} />
    </form>
  )
}

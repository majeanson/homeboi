import { Cluster } from '../Layout'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { type HelpMode } from '../../lib/helpMode'
import { OperatorSection } from './OperatorSection'
import { api } from '../../lib/api'
import { useConfirm } from '../../lib/confirm'
import { BOARD_KEY, MEMBERS_KEY } from '../../lib/queryKeys'
import { imgUrl } from '../../lib/image'
import { ZoomableImg } from '../ZoomableImg'
import { StatusMessage } from '../StatusMessage'
import { Icon } from '../Icon'

// Operator review of « La boîte aux lettres » messages (the 'postbox' share kind).
// Lives in Réglages ▸ Partage beside the intake review — the two "things people sent
// us" buckets: Infos (intake) and Messages (this). Calm: a passive "N messages reçus"
// count, never a push. Accepting one turns it into a board fridge note attributed to
// the sender (server-side, functions/api/postbox.ts); dismissing frees it. Hidden
// until a message arrives, so it never adds noise.

const POSTBOX_KEY = ['postbox'] as const

interface PendingMsg {
  id: string
  senderName: string
  text: string
  mediaKind: 'audio' | 'drawing' | 'image' | null
  mediaKey: string | null
  sceneKey: string | null
  createdAt: number
}

export function PostboxReview({ help }: { help?: HelpMode | undefined }) {
  const t = useT()
  const qc = useQueryClient()
  const confirm = useConfirm()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const { data } = useQuery({
    queryKey: POSTBOX_KEY,
    queryFn: () => api<{ messages: PendingMsg[] }>('postbox'),
  })
  const messages = data?.messages ?? []

  // The server tints an accepted note to a member when the sender's typed name matches
  // that member's name exactly (functions/api/postbox.ts). Mirror that match here so the
  // operator SEES which face a message will be attributed to — a sender can't silently
  // impersonate a member; the operator is shown "will be shown as X" before accepting.
  const { data: memData } = useQuery({
    queryKey: MEMBERS_KEY,
    queryFn: () => api<{ members: { id: string; display_name: string }[] }>('members'),
  })
  const matchFace = (senderName: string) => {
    const n = senderName.trim().toLowerCase()
    if (!n) return null
    return (memData?.members ?? []).find((m) => (m.display_name ?? '').trim().toLowerCase() === n) ?? null
  }

  async function review(m: PendingMsg, status: 'accepted' | 'dismissed') {
    if (busy) return
    if (status === 'dismissed') {
      const okay = await confirm({ message: t.postbox.dismissConfirm, confirmLabel: t.postbox.dismiss, tone: 'danger' })
      if (!okay) return
    }
    setBusy(m.id)
    setErr(null)
    try {
      await api('postbox', { method: 'PATCH', body: { id: m.id, status } })
      qc.invalidateQueries({ queryKey: POSTBOX_KEY })
      if (status === 'accepted') qc.invalidateQueries({ queryKey: BOARD_KEY })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (messages.length === 0) return null

  return (
    <OperatorSection
      title={`${t.postbox.reviewTitle} · ${t.postbox.reviewPending(messages.length)}`}
      help={help}
      helpKey="guest"
    >
      <p className="operator__hint mono">{t.postbox.reviewHint}</p>
      {err && <StatusMessage tone="error">{err}</StatusMessage>}

      <div className="postbox-review">
        {messages.map((m) => {
          const face = matchFace(m.senderName)
          const mediaKey = m.mediaKey
          return (
            <div key={m.id} className="postbox-review__row">
              <div className="postbox-review__body">
                <span className="postbox-review__from">{m.senderName || t.postbox.someone}</span>
                {face && (
                  <span className="postbox-review__tint mono">
                    <Icon name="warning-bold" size={13} /> {t.postbox.willTintAs(face.display_name)}
                  </span>
                )}
                {/* The message, by kind: a written word, a voice clip to play, or an image. */}
                {m.mediaKind === 'audio' && mediaKey ? (
                  <button
                    type="button"
                    className="note-card__mediabtn"
                    onClick={() => void new Audio(imgUrl(mediaKey)).play()}
                  >
                    <Icon name="play-bold" size={16} /> {t.postbox.voicePreview}
                  </button>
                ) : (m.mediaKind === 'drawing' || m.mediaKind === 'image') && m.mediaKey ? (
                  <ZoomableImg className="postbox-review__img" src={imgUrl(m.mediaKey)} alt={t.postbox.attachment} />
                ) : null}
                {m.text && <span className="postbox-review__text">{m.text}</span>}
              </div>
              <Cluster>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => void review(m, 'accepted')}
                  disabled={busy === m.id}
                >
                  <Icon name="check-bold" size={15} /> {t.postbox.accept}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void review(m, 'dismissed')}
                  disabled={busy === m.id}
                >
                  <Icon name="trash-bold" size={15} /> {t.postbox.dismiss}
                </button>
              </Cluster>
            </div>
          )
        })}
      </div>
    </OperatorSection>
  )
}

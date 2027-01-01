import { type ReactElement } from 'react'
import { useT } from '../i18n'
import { isStatus } from '../lib/api'
import { loadStateOf, type LoadStateQuery } from './Fallback'
import { Icon } from './Icon'

/* oxlint-disable babillard/status-role -- a terminal face (lead + door), not a status line */

// The terminal state for a guest scene whose share link 401/403'd — expired or
// revoked. Deliberately DISTINCT from EmptyState: a relative landing on a dead
// « Gardienne » / « Accueil » / « Fenêtre » link must see "ce lien ne fonctionne
// plus", not a blank "rien à afficher" that reads like an empty household. The guest
// pages reach it through `guestLoadStateOf` below.
export function GuestExpired() {
  const t = useT()
  return (
    <div className="guest-expired" role="status">
      <Icon name="link-bold" size={40} />
      <h3 className="guest-expired__title">{t.shareMode.expiredTitle}</h3>
      <p className="guest-expired__lead">{t.shareMode.expiredLead}</p>
    </div>
  )
}

// `loadStateOf` for a page a guest link opens (Handoff, Welcome, FamilyWindow, Postbox, IntakeForm):
// only the server's 401/403 means the link is dead. A dropped connection, a 429 or a 5xx
// used to say « demande un nouveau lien » too, to a sitter whose link still worked.
export function guestLoadStateOf(q: LoadStateQuery & { error: unknown }): ReactElement | null {
  const dead = isStatus(q.error, 401) || isStatus(q.error, 403)
  return q.data === undefined && dead ? <GuestExpired /> : loadStateOf(q)
}

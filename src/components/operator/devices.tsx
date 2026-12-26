import { useState } from 'react'
import { useT } from '../../i18n'
import { useOperatorT } from '../../i18n.operator'
import { api } from '../../lib/api'
import { useWrite, writeFailed } from '../../lib/write'
import { useDeferredRemoval } from '../../lib/useDeferredRemoval'
import { isGuest } from '../../lib/device'
import { DEVICES_KEY } from '../../lib/queryKeys'
import { InlineIcon } from '../Icon'
import { EditField } from '../EditField'
import { RowActions } from '../RowActions'
import { type HelpMode } from '../../lib/helpMode'
import { ListRow } from '../ListRow'
import { Cluster } from '../Layout'
import { EmptyState } from '../EmptyState'
import { loadStateOf } from '../Fallback'
import { StatusMessage } from '../StatusMessage'
import { OperatorSection } from './OperatorSection'
import { type Device, type ListQuery } from './types'

/* oxlint-disable jsx-a11y/no-autofocus -- revealed in place by the tap that asked to type: rename a device (the keyboard opens on a tap, never on its own) */

export function ClaimTablet({ onClaimed }: { onClaimed: () => void }) {
  const t = useT()
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const [ok, setOk] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Read-only guest: pairing a tablet is a write — hide the whole claim section.
  if (isGuest()) return null

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setErr(null)
    setOk(false)
    try {
      await api('pair/claim', { method: 'POST', body: { code: code.trim(), label: label.trim() || undefined } })
      setOk(true)
      setCode('')
      setLabel('')
      onClaimed()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <OperatorSection title={t.pair.claimTitle} hint={t.pair.claimLead} className="operator__claim" helpKey="claimTablet">
      <form className="operator__inline-form" onSubmit={submit}>
        <input
          className="input"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, ''))
            // Clear stale feedback as soon as a new code is typed — otherwise the
            // « pairé ✓ » success banner lingered until the next submit.
            if (ok) setOk(false)
            if (err) setErr(null)
          }}
          placeholder="000000"
          aria-label={t.pair.claimTitle}
        />
        <input
          className="input"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t.pair.label}
          aria-label={t.pair.label}
        />
        <button type="submit" className="btn btn--primary" disabled={code.length !== 6 || busy}>
          {t.pair.claimSubmit}
        </button>
      </form>
      {ok && <StatusMessage tone="success">{t.pair.claimOk}</StatusMessage>}
      {err && <StatusMessage tone="error">{err}</StatusMessage>}
    </OperatorSection>
  )
}

export function DevicesSection({ q, onChange, help }: { q: ListQuery<{ devices: Device[] }>; onChange: () => void; help?: HelpMode }) {
  const o18n = useOperatorT()
  const t = useT()
  const removal = useDeferredRemoval(DEVICES_KEY)
  // `visible` is the half that makes the deferred hook work: it drops the rows whose
  // removal is still settling, on every surface in this scope, until a FRESH frame
  // proves the write landed. Without it the row would sit there until the next fetch.
  const active = removal.visible((q.data?.devices ?? []).filter((d) => !d.revoked_at))
  const wait = loadStateOf(q, { shape: 'row', count: 2 })
  // A mis-tapped revoke forces someone to re-pair the wall tablet — defer it
  // behind the undo toast like the other destructive rows. (Revoke IS the
  // device's delete; the trash glyph reads the same as everywhere.)
  function revoke(d: Device) {
    // No .catch: the hook must SEE a rejection — a failed revoke has to un-hide the
    // row rather than leave the list claiming a device is gone when it isn't.
    removal.remove([d.id], t.undo.cleared(d.label), async () => {
      await api('pair/devices', { method: 'POST', body: { revokeId: d.id } })
      onChange()
    })
  }
  return (
    <OperatorSection title={o18n.devices} help={help} helpKey="devices">
      {wait ? (
        wait
      ) : active.length === 0 ? (
        <EmptyState>{o18n.noDevices}</EmptyState>
      ) : (
        <ul className="operator__list">
          {active.map((d) => (
            <DeviceRow key={d.id} device={d} onChange={onChange} onRevoke={() => revoke(d)} />
          ))}
        </ul>
      )}
    </OperatorSection>
  )
}

// One device row: the label, with the uniform edit (rename) / delete (revoke)
// pair. Editing swaps the label for an inline input — the rename is the device's
// only mutable field, so a full form would be overkill.
function DeviceRow({ device, onChange, onRevoke }: { device: Device; onChange: () => void; onRevoke: () => void }) {
  const o18n = useOperatorT()
  const t = useT()
  const write = useWrite()
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(device.label)
  const [busy, setBusy] = useState(false)

  async function save() {
    const next = label.trim()
    if (!next || busy) return
    setBusy(true)
    setEditing(false)
    // Through useWrite: optimistic rename now (guest-safe, auto-revert on a server
    // reject), offline-queued instead of lost when offline, then the invalidate
    // reconciles. (The old path called api() directly, skipping the outbox.)
    await write('pair/devices', {
      method: 'PATCH',
      body: { id: device.id, label: next },
      affectedKeys: [DEVICES_KEY],
      optimistic: (qc) =>
        qc.setQueryData<{ devices: Device[] }>(DEVICES_KEY, (data) =>
          data ? { devices: data.devices.map((x) => (x.id === device.id ? { ...x, label: next } : x)) } : data,
        ),
    }).catch(writeFailed)
    onChange()
    setBusy(false)
  }

  if (editing)
    return (
      <li>
        <EditField
          value={label}
          onChange={setLabel}
          onSubmit={() => save()}
          submitLabel={t.common.save}
          busy={busy}
          clearable={false}
          onCancel={() => {
            setLabel(device.label)
            setEditing(false)
          }}
          ariaLabel={t.pair.label}
          autoFocus
        />
      </li>
    )

  // The glyph says WHAT this row is: an agent token is not a tablet, and a list where
  // both wear the same phone icon is a list nobody dares revoke from. (A 'display' TV
  // keeps the device glyph — the icon registry has no television, and adding one to
  // pipIcons for this row would be scope this change has not earned.)
  const icon = device.kind === 'agent' ? 'sparkle-bold' : 'device-mobile-bold'

  return (
    <li>
      <ListRow
        leading={<InlineIcon name={icon} />}
        title={device.label}
        actions={
          <RowActions
            onEdit={() => setEditing(true)}
            onDelete={onRevoke}
            editLabel={o18n.renameDevice}
            deleteLabel={o18n.revoke}
          />
        }
      />
    </li>
  )
}

// « La maison, adressable » — mint the READ-ONLY credential the MCP server wants
// (functions/api/mcp.ts). One button, one token shown once, and the exact command to
// paste; the row it creates lands in DevicesSection above and is revoked from there.
//
// Why the command and not just the token: the token alone is a riddle — the reader
// still has to know the transport, the URL and the header name. The line below is the
// whole answer, and it is the only place in the app that knows the client's syntax.
export function AgentSection({ onChange, help }: { onChange: () => void; help?: HelpMode }) {
  const o18n = useOperatorT()
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // Minting is a write: a read-only link guest never sees this door.
  if (isGuest()) return null

  const command = token
    ? `claude mcp add --transport http babillard ${window.location.origin}/api/mcp --header "X-Device-Token: ${token}"`
    : null

  async function mint() {
    if (busy) return
    setBusy(true)
    setErr(null)
    setCopied(false)
    try {
      const res = await api<{ token: string }>('pair/devices', {
        method: 'POST',
        body: { mintAgent: true, label: o18n.agentLabel },
      })
      setToken(res.token)
      onChange()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!command) return
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
    } catch {
      // Clipboard denied (an insecure origin, a locked-down tablet) — the command is
      // on screen and selectable, so this is a convenience that failed, not the door.
      setErr(null)
    }
  }

  return (
    <OperatorSection title={o18n.agentTitle} hint={o18n.agentLead} helpKey="mcpAgent" help={help}>
      {!token ? (
        <button type="button" className="btn btn--primary" onClick={mint} disabled={busy}>
          {o18n.agentMint}
        </button>
      ) : (
        <>
          <pre className="operator__token">{command}</pre>
          <Cluster>
            <button type="button" className="btn" onClick={copy}>
              {copied ? o18n.agentCopied : o18n.agentCopy}
            </button>
          </Cluster>
          <StatusMessage tone="info">{o18n.agentOnce}</StatusMessage>
        </>
      )}
      {err && <StatusMessage tone="error">{err}</StatusMessage>}
    </OperatorSection>
  )
}

import { IconButton } from '../IconButton'
import { Field } from '../Field'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useT } from '../../i18n'
import { useOperatorT } from '../../i18n.operator'
import { settingsHref } from '../../lib/settingsNav'
import { api } from '../../lib/api'
import { useWrite, writeFailed } from '../../lib/write'
import { useConfirm } from '../../lib/confirm'
import { useOpenPersonSheet } from '../../lib/personSheet'
import { HOUSEHOLD_KEY, CERCLE_KEY, MEMBERS_KEY, BOARD_KEY, ROUTINES_KEY } from '../../lib/queryKeys'
import { isGuest } from '../../lib/device'
import { type HelpMode } from '../../lib/helpMode'
import { colourFor } from '../../lib/things'
import { petOwners, isHouseholdPet, personKey, type Pet, type ContactLink } from '../../lib/cercle'
import { nextFreeColour } from '../../lib/colors'
import { AVATAR_MAX } from '../../lib/image'
import { uploadMedia } from '../../lib/uploadMedia'
import { Avatar } from '../Avatar'
import { ColorPicker } from '../ColorPicker'
import { Chip, ChipGroup } from '../Chip'
import { COMPANIONS, COMPANION_EMOJI } from '../../lib/companions'
import { EditField } from '../EditField'
import { StatusMessage } from '../StatusMessage'
import { loadStateOf } from '../Fallback'
import { Icon } from '../Icon'
import { RowActions } from '../RowActions'
import { OperatorSection } from './OperatorSection'
import { type ListQuery, type Member } from './types'

/* oxlint-disable jsx-a11y/no-autofocus -- revealed in place by the tap that asked to type (the keyboard opens on a tap, never on its own) */

export function MembersSection({ q, onChange, help }: { q: ListQuery<{ members: Member[] }>; onChange: () => void; help?: HelpMode }) {
  const members = q.data?.members ?? []
  const wait = loadStateOf(q, { shape: 'row', count: 2 })
  const o18n = useOperatorT()
  const t = useT()
  const confirm = useConfirm()
  const [name, setName] = useState('')
  const [isChild, setIsChild] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)
  // Default each new person to the next UNUSED palette colour (nextFreeColour also
  // keeps the Maisonnée fallback inks off the table), so a household fills out
  // colour-distinct without anyone having to think about it. With the compact rows
  // the title tint is the one "who" signal, so distinct actually matters now.
  //
  // DERIVED, not seeded: `members` arrives from Réglages' own fetch, so it is [] on
  // the first render — a `useState(() => nextFreeColour(members…))` seed computed
  // itself against nobody and never recomputed, handing the first add a colour
  // someone already wore (the picker then drew that dot both selected AND taken).
  // `pick` is only the operator's EXPLICIT choice; null follows the live suggestion.
  // `used` carries the colours added this session until the refetch lands, so two
  // quick adds in a row don't both get the same one.
  const [pick, setPick] = useState<string | null>(null)
  const [used, setUsed] = useState<string[]>([])
  const color = pick ?? nextFreeColour([...members.map((m) => m.colour), ...used])
  const write = useWrite()

  async function add() {
    if (!name.trim() || busy) return
    setBusy(true)
    setErr(false)
    try {
      await write('members', {
        method: 'POST',
        body: { name: name.trim(), isChild, color },
        // CERCLE_KEY: a member is also a person in Le cercle (unifyCircle enriches
      // them; a delete mutates contact_links) — refresh the circle so a rename/
      // recolour/delete doesn't leave a stale name/colour or a dangling edge.
      affectedKeys: [MEMBERS_KEY, BOARD_KEY, CERCLE_KEY],
      })
      setName('')
      setIsChild(false)
      setPick(null)
      setUsed((u) => [...u, color])
    } catch {
      // Keep the typed name — a double-Enter or flaky wifi shouldn't eat it (and
      // must not create the member twice) — but SURFACE the failure instead of
      // swallowing it, so the operator knows the member wasn't added.
      setErr(true)
    } finally {
      setBusy(false)
    }
    onChange()
  }
  // Deleting a member cascades (their routines go; events/chores detach) — a
  // HEAVY delete, so it asks first via the in-app confirm dialog rather than the
  // forgiving undo toast the lighter rows use.
  async function remove(m: Member) {
    const okay = await confirm({
      message: o18n.deleteMemberConfirm(m.display_name),
      confirmLabel: o18n.deleteMember,
      tone: 'danger',
    })
    if (!okay) return
    await write('members', {
      method: 'DELETE',
      body: { id: m.id },
      affectedKeys: [MEMBERS_KEY, BOARD_KEY, CERCLE_KEY],
    }).catch(writeFailed)
    onChange()
  }

  return (
    <OperatorSection title={o18n.members} help={help} helpKey="members">
      {/* The household's own name (set at signup) — renamable here. Operator-only. */}
      {!isGuest() && <HouseholdNameField />}
      {!isGuest() && <HouseholdTzField />}

      {/* A brand-new household (fresh signup) lands here with nobody in it yet —
          three calm steps instead of a bare empty list. Disappears with the
          first member; never comes back. Only once the read has ANSWERED « nobody ». */}
      {wait}
      {!wait && members.length === 0 && (
        <div className="welcome-steps">
          <p className="welcome-steps__title">{o18n.welcomeTitle}</p>
          <ol className="welcome-steps__list">
            <li>{o18n.welcomeStep1}</li>
            <li>
              {o18n.welcomeStep2}{' '}
              <Link to={settingsHref({ tab: 'settings', focus: 'claimTablet' })} className="mono">
                {o18n.devices}
              </Link>
            </li>
            <li>
              {o18n.welcomeStep3}{' '}
              <Link to="/board" className="mono">
                {o18n.welcomeBoard}
              </Link>
            </li>
          </ol>
        </div>
      )}
      <ul className="member-cards">
        {members.map((m) => (
          <MemberCard
            key={m.id}
            member={m}
            takenColours={members.filter((x) => x.id !== m.id).map((x) => x.colour)}
            onChange={onChange}
            onRemove={() => remove(m)}
          />
        ))}
      </ul>
      {/* Adding a member is operator-only — EditField hides itself for a guest. It waits for
          the list: the colour it suggests, and sends, is the first one nobody wears yet. */}
      {!wait && (
        <EditField
          value={name}
          onChange={setName}
          onSubmit={() => add()}
          submitLabel={o18n.addMember}
          busy={busy}
          placeholder={o18n.name}
          ariaLabel={o18n.name}
          secondaryActions={
            <>
              <label className="operator__check mono">
                <input type="checkbox" checked={isChild} onChange={(e) => setIsChild(e.target.checked)} />
                {o18n.isChild}
              </label>
              <ColorPicker
                value={color}
                onChange={setPick}
                label={o18n.colorLabel}
                taken={members.map((m) => m.colour)}
                takenLabel={o18n.colourTaken}
              />
            </>
          }
        />
      )}
      {err && <StatusMessage tone="error">{t.common.saveFailed}</StatusMessage>}

      {/* The household's own animals — a calm list mirroring the member cards. Add /
          edit opens the full pet scene in Le cercle; what makes a pet "ours" is having
          a member owner (or no owner), exactly the Maisonnée-card rule. Operator-only. */}
      {!isGuest() && <HouseholdPets />}
    </OperatorSection>
  )
}

// Réglages ▸ La maisonnée → « Animaux de la maisonnée ». Lists the pets that belong
// to the household (a member owns them, or they have no owner yet) and lets you add /
// edit / remove them. The rich form lives in Le cercle (full-screen scene), so this
// just navigates there — one source of truth for the pet record.
function HouseholdPets() {
  const t = useT()
  const nav = useNavigate()
  const confirm = useConfirm()
  const write = useWrite()
  const p = t.cercle.pet
  const cercleQ = useQuery({
    queryKey: CERCLE_KEY,
    queryFn: () => api<{ members: { id: string }[]; links: ContactLink[]; pets: Pet[] }>('cercle'),
  })
  const { data } = cercleQ
  const wait = loadStateOf(cercleQ, { shape: 'row', count: 1 })
  const owners = useMemo(() => petOwners(data?.links ?? []), [data])
  const memberKeys = useMemo(() => new Set((data?.members ?? []).map((m) => personKey('member', m.id))), [data])
  const mine = useMemo(
    () => (data?.pets ?? []).filter((pet) => isHouseholdPet(personKey('pet', pet.id), owners, memberKeys)),
    [data, owners, memberKeys],
  )

  async function remove(pet: Pet) {
    if (!(await confirm({ title: p.delete, message: p.deleteConfirm(pet.name), tone: 'danger' }))) return
    await write('pets', { method: 'DELETE', body: { id: pet.id }, affectedKeys: [CERCLE_KEY] }).catch(writeFailed)
  }

  return (
    <div className="operator__pets">
      <h3 className="operator__field-label">{p.householdTitle}</h3>
      {wait ? (
        wait
      ) : mine.length === 0 ? (
        <p className="operator__field-hint mono">{p.none}</p>
      ) : (
        <ul className="member-cards">
          {mine.map((pet) => (
            <li key={pet.id} className="member-card surface">
              <Avatar kind={pet.photoKey ? 'photo' : null} photo={pet.photoKey} colour={colourFor('pet', pet.colour)} name={pet.name} size={64} />
              <span className="member-card__name">{pet.name}</span>
              {pet.species ? <span className="tag mono">{pet.species}</span> : null}
              <div className="member-card__actions">
                <RowActions
                  onEdit={() => nav(`/cercle/pet/${pet.id}`)}
                  onDelete={() => remove(pet)}
                  editLabel={p.edit}
                  deleteLabel={p.delete}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn--ghost operator__pets-add" onClick={() => nav('/cercle/pet/new')}>
        <Icon name="plus-bold" size={16} /> {p.add}
      </button>
      <p className="operator__field-hint mono">{p.householdHint}</p>
    </div>
  )
}

// The household's TIME ZONE (migration 0135) — where its day starts. Every dated thing
// is bucketed at local midnight in this zone, on the server and on every device, so it
// is a household fact and not a device preference: a phone in another zone still reads
// the household's day. A short list of the Canadian zones first (this app's households),
// then whatever else Intl knows, so nobody has to type « America/Argentina/Ushuaia ».
function HouseholdTzField() {
  const o18n = useOperatorT()
  const qc = useQueryClient()
  const write = useWrite()
  const { data } = useQuery({ queryKey: HOUSEHOLD_KEY, queryFn: () => api<{ tz?: string }>('household') })
  const current = data?.tz ?? 'America/Toronto'
  const zones = useMemo(() => {
    const canada = [
      'America/St_Johns',
      'America/Halifax',
      'America/Toronto',
      'America/Winnipeg',
      'America/Regina',
      'America/Edmonton',
      'America/Vancouver',
    ]
    const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
    return [...canada, ...all.filter((z) => !canada.includes(z))]
  }, [])
  // The stored zone may not be in the list (an older pick, a zone Intl dropped) — keep
  // it selectable rather than silently showing someone else's.
  const options = zones.includes(current) ? zones : [current, ...zones]

  async function save(tz: string) {
    if (tz === current) return
    await write('household', { method: 'PATCH', body: { tz }, affectedKeys: [HOUSEHOLD_KEY] }).catch(writeFailed)
    qc.invalidateQueries({ queryKey: HOUSEHOLD_KEY })
  }

  return (
    <Field label={o18n.householdTz}>
      <select className="input" value={current} onChange={(e) => void save(e.target.value)} aria-label={o18n.householdTz}>
        {options.map((z) => (
          <option key={z} value={z}>
            {z.replace(/_/g, ' ')}
          </option>
        ))}
      </select>
      <span className="operator__field-hint mono">{o18n.householdTzHint}</span>
    </Field>
  )
}

// Rename the household ("Famille Jeanson", "La maisonnée"…) — the name set at
// signup, editable here and persisted on /api/household. Saves on blur / Enter when
// it actually changed; a blank is ignored server-side (the column is NOT NULL).
function HouseholdNameField() {
  const o18n = useOperatorT()
  const qc = useQueryClient()
  const write = useWrite()
  const { data } = useQuery({ queryKey: HOUSEHOLD_KEY, queryFn: () => api<{ name: string }>('household') })
  const [name, setName] = useState('')
  const [saved, setSaved] = useState('')
  // Seed once the GET lands; keep tracking the server value so it isn't clobbered.
  useEffect(() => {
    if (data?.name != null) {
      setName(data.name)
      setSaved(data.name)
    }
  }, [data?.name])

  async function save() {
    const v = name.trim()
    if (!v || v === saved) return
    setSaved(v)
    await write('household', { method: 'PATCH', body: { name: v }, affectedKeys: [HOUSEHOLD_KEY] }).catch(writeFailed)
    qc.invalidateQueries({ queryKey: HOUSEHOLD_KEY })
  }

  return (
    <Field className="operator__household-name" label={o18n.householdName}>
      <input
        className="input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        maxLength={60}
        placeholder={o18n.householdName}
        aria-label={o18n.householdName}
      />
      <span className="operator__field-hint mono">{o18n.householdNameHint}</span>
    </Field>
  )
}

// One person card. ✏️ flips it to an inline editor — and on purpose it stays LEAN:
// just the Maisonnée identity the board/routines/chores need (name, face, child,
// colour). The exhaustive "everything about this human" (coordonnées, anniversaire,
// genre, notes, liens familiaux, groupes…) lives in « Le cercle » on a linked
// contact, reached via "Fiche complète" → useOpenPersonSheet (find-or-create).
function MemberCard({
  member,
  takenColours,
  onChange,
  onRemove,
}: {
  member: Member
  /** The OTHER members' colours — marks their dots in the picker so this person
   *  isn't recoloured into someone else's tint (the title tint is the "who" now). */
  takenColours: string[]
  onChange: () => void
  onRemove: () => void
}) {
  const o18n = useOperatorT()
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(member.display_name)
  const [isChild, setIsChild] = useState(!!member.is_child)
  const [color, setColor] = useState(member.colour)
  // The member's routine companion (Phase B) — a calm creature that keeps them
  // company in the player; '' = none. Picked here, alongside colour/child.
  const [companion, setCompanion] = useState<string>(member.companion ?? '')
  const [busy, setBusy] = useState(false)
  const write = useWrite()
  const openSheet = useOpenPersonSheet()

  async function setPhoto(file: File) {
    // The shared media path (resize → POST → {key}, 503 → MediaUnavailableError).
    await uploadMedia(`members/avatar?id=${member.id}`, file, { resize: AVATAR_MAX }).catch(writeFailed)
    onChange()
  }
  async function clearPhoto() {
    await write('members', {
      method: 'PATCH',
      body: { id: member.id, clearPhoto: true },
      // CERCLE_KEY: a member is also a person in Le cercle (unifyCircle enriches
      // them; a delete mutates contact_links) — refresh the circle so a rename/
      // recolour/delete doesn't leave a stale name/colour or a dangling edge.
      affectedKeys: [MEMBERS_KEY, BOARD_KEY, CERCLE_KEY],
    }).catch(writeFailed)
    onChange()
  }
  async function save() {
    if (!name.trim() || busy) return
    setBusy(true)
    await write('members', {
      method: 'PATCH',
      // companion: '' clears it server-side (companionOrNull → NULL).
      body: { id: member.id, name: name.trim(), isChild, colour: color, companion },
      // CERCLE_KEY: a member is also a person in Le cercle (unifyCircle enriches
      // them; a delete mutates contact_links) — refresh the circle so a rename/
      // recolour/delete doesn't leave a stale name/colour or a dangling edge.
      // ROUTINES_KEY: the companion shows on the routine player, keyed off the member.
      affectedKeys: [MEMBERS_KEY, BOARD_KEY, CERCLE_KEY, ROUTINES_KEY],
    }).catch(writeFailed)
    setBusy(false)
    setEditing(false)
    onChange()
  }

  if (editing)
    return (
      <li className="member-card member-card--editing surface">
        <EditField
          value={name}
          onChange={setName}
          onSubmit={() => save()}
          submitLabel={t.common.save}
          busy={busy}
          ariaLabel={o18n.name}
          autoFocus
          onCancel={() => {
            setName(member.display_name)
            setIsChild(!!member.is_child)
            setColor(member.colour)
            setCompanion(member.companion ?? '')
            setEditing(false)
          }}
          leading={
            /* The photo lives WITH the other member fields now — set/replace +
               remove here, so the card itself keeps just the uniform ✏️/🗑️ pair. */
            <div className="member-edit__photo">
              <Avatar kind={member.avatar_kind} photo={member.avatar_ref} colour={color} name={name || member.display_name} size={48} />
              <label className="row-actions__btn operator__photo" title={o18n.photo}>
                <Icon name="camera-bold" size={18} />
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  aria-label={o18n.photo}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) setPhoto(f)
                    e.target.value = ''
                  }}
                />
              </label>
              {member.avatar_kind === 'photo' && (
                <IconButton icon="x-bold" label={o18n.removePhoto} variant="bare" size="sm" iconSize={18} onClick={clearPhoto} />
              )}
            </div>
          }
          secondaryActions={
            <>
              <label className="operator__check mono">
                <input type="checkbox" checked={isChild} onChange={(e) => setIsChild(e.target.checked)} />
                {o18n.isChild}
              </label>
              <ColorPicker
                value={color}
                onChange={setColor}
                label={o18n.colorLabel}
                taken={takenColours}
                takenLabel={o18n.colourTaken}
              />
            </>
          }
        />
        {/* The routine companion (Phase B) — a calm creature that keeps this person
            company in the routine player. Tap the chosen one again to clear it. Its
            pose follows the time of day, never their progress. */}
        <div className="member-edit__companion">
          <ChipGroup label={o18n.companion}>
            {COMPANIONS.map((c) => (
              <Chip
                key={c}
                selected={companion === c}
                onClick={() => setCompanion((prev) => (prev === c ? '' : c))}
                ariaLabel={t.companions[c]}
                title={t.companions[c]}
              >
                <span aria-hidden="true">{COMPANION_EMOJI[c]}</span>
              </Chip>
            ))}
          </ChipGroup>
        </div>
        {/* Everything else about this person — coordonnées, anniversaire, genre,
            notes, liens familiaux — lives in « Le cercle ». One tap finds (or, the
            first time, creates) their linked contact sheet and opens it. */}
        <button type="button" className="btn btn--ghost member-card__detail" onClick={() => openSheet({ id: member.id, name: member.display_name })}>
          <Icon name="users-three-bold" size={16} /> {o18n.detailInCercle}
        </button>
        <p className="member-card__detail-hint mono">{o18n.detailInCercleHint}</p>
      </li>
    )

  return (
    <li className="member-card surface">
      <Avatar kind={member.avatar_kind} photo={member.avatar_ref} colour={member.colour} name={member.display_name} size={64} />
      <span className="member-card__name">{member.display_name}</span>
      {member.is_child ? <span className="tag mono">{o18n.isChild}</span> : null}
      {/* Just the uniform ✏️/🗑️ pair, like every other row — edit opens the inline
          editor (name, child, colour, AND the photo). Two square buttons fit one
          row, so the cards stay even/square on a phone. */}
      <div className="member-card__actions">
        <RowActions
          onEdit={() => setEditing(true)}
          onDelete={onRemove}
          editLabel={o18n.editMember}
          deleteLabel={o18n.deleteMember}
        />
      </div>
    </li>
  )
}

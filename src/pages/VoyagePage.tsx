import { Field } from '../components/Field'
// B-11 (bmad/10) — voyage.css moved out of the eager shell (position-immaterial
// scene classes); load it whenever this page renders instead.
import '../styles/voyage.css'
import { facesFromMembers } from '../lib/faces'
import { useMemo, useState } from 'react'
import { Navigate, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, isUnauthorized } from '../lib/api'
import { useWrite } from '../lib/write'
import { useT, useLang } from '../i18n'
import { live } from '../lib/query'
import { isGuest, needsOperator } from '../lib/device'
import { useSceneClose, useEscapeKey } from '../lib/sceneNav'
import { todayLocalDay } from '../lib/localDay'
import { useTabParam } from '../lib/tabParam'
import { MEMBERS_KEY, TRIPS_KEY, BOARD_KEY, MONTH_KEY, SHARED_TRIPS_KEY } from '../lib/queryKeys'
import { useConfirm } from '../lib/confirm'
import type { Member } from '../lib/members'
import { loadStateOf, PairPrompt } from '../components/Fallback'
import { EmptyState } from '../components/EmptyState'
import { SceneHead } from '../components/SceneHead'
import { PhotoField } from '../components/PhotoField'
import { ActionMenu } from '../components/ActionMenu'
import { SubTabs } from '../components/SubTabs'
import { Chip, ChipGroup } from '../components/Chip'
import { Icon } from '../components/Icon'
import type { MemberFace } from '../components/MemberSwitcher'
import { DetailProvider } from '../components/detail/DetailProvider'
import { useTrips, useTripNotes, useTripPacking, tripDateLabel, VOYAGE_ICON, type Trip } from '../components/voyage/voyage'
import { VoyageAlbum } from '../components/voyage/VoyageAlbum'
import { VoyageInfos } from '../components/voyage/VoyageInfos'
import { VoyageItinerary } from '../components/voyage/VoyageItinerary'
import { PackingList } from '../components/voyage/PackingList'
import { VoyageDocuments } from '../components/voyage/VoyageDocuments'

// « Voyage » — the trip notebook (Carnet de voyage) as a full-screen scene. New trip
// (/voyage/new) → a create form; an existing trip (/voyage/:id) → four sub-tabs
// (Itinéraire · Infos · Bagages · Documents), or its edit form. Standalone (outside
// HubLayout), wrapped in its own DetailProvider like DayPlanPage. Operator-only data;
// a guest never reaches the trip endpoints (they 403), so an unauthorized read just
// shows the pair/sign-in prompt.
export function VoyagePage() {
  return (
    <DetailProvider>
      <VoyageInner />
    </DetailProvider>
  )
}

const VUES = ['itineraire', 'infos', 'bagages', 'documents'] as const

// `<input type="date">` ⇄ local-midnight unix seconds, the same browser-local
// convention EventForm uses (single-TZ household → matches the server's day buckets).
const secToDateInput = (sec: number | null): string => {
  if (sec == null) return ''
  const d = new Date(sec * 1000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dateInputToSec = (ymd: string): number | null =>
  ymd ? Math.floor(new Date(`${ymd}T00:00`).getTime() / 1000) : null

function VoyageInner() {
  const t = useT()
  const { lang } = useLang()
  const nav = useNavigate()
  const write = useWrite()
  const confirm = useConfirm()
  const close = useSceneClose('/board')
  useEscapeKey(close)
  const { id } = useParams()
  // The /voyage/new route is STATIC (no :id segment), so useParams().id is undefined
  // there — `!id` is what marks "create". (`=== 'new'` is kept defensively in case the
  // URL is ever reached via the :id route.)
  const isNew = !id || id === 'new'
  const [editing, setEditing] = useState(false)
  // B-12 (bmad/09): a FINISHED trip opens as its ALBUM (read-only keepsake), the
  // editor one SceneHead toggle away. An explicit ?vue=/?jour= deep link (a
  // calendar day tap) still lands in the editor view it names.
  const [params] = useSearchParams()
  const [showEditor, setShowEditor] = useState(() => params.has('vue') || params.has('jour'))

  const tripsQ = useTrips()
  const trip = useMemo(() => tripsQ.data?.trips.find((x) => x.id === id), [tripsQ.data, id])

  // Household roster → faces for the member picker, per-member packing, and the
  // "kids/parents stuff" note scoping. Raw snake_case rows (never remap — members.ts).
  const membersQ = useQuery({ queryKey: MEMBERS_KEY, queryFn: () => api<{ members: Member[] }>('members'), ...live })
  const allFaces: MemberFace[] = useMemo(
    () =>
      facesFromMembers(membersQ.data?.members ?? []),
    [membersQ.data],
  )

  const [vue, setVue] = useTabParam('vue', 'itineraire', VUES)
  const notesQ = useTripNotes(isNew ? undefined : id)
  const packingQ = useTripPacking(isNew ? undefined : id)

  if (isUnauthorized(tripsQ.error)) return <PairPrompt />
  // Every /api/trips method is operator-only: a kiosk or a guest has nothing to do here
  // but meet a 403 behind each button — back to the board instead.
  if (needsOperator()) return <Navigate to="/board" replace />
  if (isNew) return <VoyageForm faces={allFaces} onClose={close} />

  if (!trip) {
    return (
      <div className="scene" aria-label={t.voyage.title}>
        <SceneHead title={t.voyage.title} card="voyage" onClose={close} closeLabel={t.common.close} />
        <div className="scene__body">
          {loadStateOf(tripsQ) ?? <EmptyState tone="calm">{t.voyage.notFound}</EmptyState>}
        </div>
      </div>
    )
  }

  if (editing) return <VoyageForm faces={allFaces} trip={trip} onClose={() => setEditing(false)} />

  // Faces restricted to who's on the trip (fall back to the whole roster if none set).
  const tripFaces = trip.members.length ? allFaces.filter((f) => trip.members.includes(f.id)) : allFaces
  const notes = notesQ.data?.notes ?? []
  const packing = packingQ.data?.items ?? []
  // Each tab waits for its own read only: failed notes leave the bags alone, and back.
  const notesWait = loadStateOf(notesQ, { shape: 'row', count: 3 })
  // A personal bag sits under a face, so its rows need the roster too.
  const packingWait =
    loadStateOf(packingQ, { shape: 'row', count: 3 }) ??
    (packing.some((i) => i.member_id != null && i.packed_at == null) ? loadStateOf(membersQ, { shape: 'row', count: 1 }) : null)

  // Finished = the (inclusive) last day is before today, by the local-midnight day
  // convention every trip date uses. No stored flag — derived, like everything year-scale.
  const finished = trip.end_at != null && trip.end_at < todayLocalDay()
  const album = finished && !showEditor

  // « Partager en direct » — promote this private trip into the cross-household shared
  // store (« Voyage partagé »). A MOVE, not a copy: the private trip soft-deletes and
  // its blobs re-key to the share, so the confirm copy spells out that it's not undoable
  // (it stays on the calendar — /api/month reads shared trips too). Neutral tone: a
  // deliberate choice, not a delete. → the new shared scene.
  // An arrow, not a hoisted declaration, so it reads `trip` as narrowed by the guard above.
  const shareLive = async () => {
    if (!(await confirm({ message: t.sharedVoyage.promoteConfirm, tone: 'default', confirmLabel: t.sharedVoyage.promote })))
      return
    try {
      const res = await write<{ id?: string }>('shared-trip', {
        method: 'POST',
        body: { fromTripId: trip.id },
        affectedKeys: [TRIPS_KEY, SHARED_TRIPS_KEY, BOARD_KEY, MONTH_KEY],
      })
      const newId = res && !res.queued ? res.data?.id : undefined
      if (newId) nav(`/voyage/partage/${newId}`)
    } catch {
      /* server rejected — invalidate already refetched; the trip stays private */
    }
  }

  return (
    <div className="scene" aria-label={trip.title}>
      <SceneHead
        title={
          <>
            <Icon name={VOYAGE_ICON} size={20} style={{ display: 'inline-block', verticalAlign: '-0.2em' }} /> {trip.title}
          </>
        }
        subtitle={[trip.destination, tripDateLabel(trip, lang)].filter(Boolean).join(' · ') || undefined}
        card="voyage"
        onClose={close}
        closeLabel={t.common.close}
        action={
          <>
            {/* Album ⇄ editor, the recipe « Original » toggle pattern — only a
                finished trip earns it (an upcoming trip is just the editor). */}
            {finished && (
              <button
                type="button"
                className="btn btn--ghost mono"
                onClick={() => setShowEditor((v) => !v)}
                aria-pressed={!album}
              >
                <Icon name={album ? 'pencil-simple-bold' : 'book-open-bold'} size={15} />{' '}
                {album ? t.common.edit : t.voyage.albumBack}
              </button>
            )}
            {/* The trip's two manage actions used to sit in a footer under the tabs,
                where they competed with the itinerary for the screen. Same fold as the
                recipe view: they ride the head ⋯, the body gets the whole scene.
                (« Partager en direct » keeps its own confirm — it's a one-way MOVE.) */}
            <ActionMenu
              items={
                album || isGuest()
                  ? []
                  : [
                      { icon: 'pencil-simple-bold', label: t.voyage.editTrip, onSelect: () => setEditing(true) },
                      { icon: 'users-three-bold', label: t.sharedVoyage.shareLive, onSelect: () => void shareLive() },
                    ]
              }
            />
          </>
        }
      />
      <div className="scene__body">
        {album ? (
          <VoyageAlbum trip={trip} notes={notes} members={membersQ.data?.members ?? []} wait={notesWait} />
        ) : (
          <>
            <SubTabs
              ariaLabel={t.voyage.sections}
              value={vue}
              onSelect={setVue}
              options={[
                { key: 'itineraire', label: t.voyage.tabItinerary, icon: 'calendar-dots-bold' },
                { key: 'infos', label: t.voyage.tabInfos, icon: 'push-pin-bold' },
                { key: 'bagages', label: t.voyage.tabPacking, icon: 'shopping-bag-bold' },
                { key: 'documents', label: t.voyage.tabDocuments, icon: 'file-text-bold' },
              ]}
            />
            {vue === 'itineraire' && <VoyageItinerary trip={trip} notes={notes} faces={tripFaces} wait={notesWait} />}
            {vue === 'infos' && <VoyageInfos trip={trip} notes={notes} faces={tripFaces} wait={notesWait} />}
            {vue === 'bagages' && <PackingList trip={trip} items={packing} faces={tripFaces} household={membersQ.data && allFaces} wait={packingWait} />}
            {vue === 'documents' && <VoyageDocuments trip={trip} notes={notes} wait={notesWait} />}
          </>
        )}
      </div>
    </div>
  )
}

// The create (no trip) / edit (trip given) form: name, destination, date range, who's
// going. POST → replace history with the new trip's scene; PATCH → back to the tabs.
function VoyageForm({ trip, faces, onClose }: { trip?: Trip; faces: MemberFace[]; onClose: () => void }) {
  const t = useT()
  const nav = useNavigate()
  const write = useWrite()
  const confirm = useConfirm()
  useEscapeKey(onClose)
  const editing = !!trip
  const [title, setTitle] = useState(trip?.title ?? '')
  const [destination, setDestination] = useState(trip?.destination ?? '')
  const [start, setStart] = useState(secToDateInput(trip?.start_at ?? null))
  const [end, setEnd] = useState(secToDateInput(trip?.end_at ?? null))
  const [members, setMembers] = useState<string[]>(trip?.members ?? [])
  // The trip COVER. `trips.media_key` has been read and PATCH-accepted since the
  // feature shipped — with correct old-blob cleanup server-side — but nothing could
  // ever SET it and nothing showed it: a write-only dead branch (REVIEW-PASS « voy »).
  // It is a real field now: picked here, shown as the board row's thumbnail. The blob
  // rides `trip-doc-media` (the trip's own upload endpoint); the server stamps
  // `media_kind: 'image'` itself, so the kind/key invariant can't be half-written.
  const [cover, setCover] = useState<string | null>(trip?.media_key ?? null)
  const [busy, setBusy] = useState(false)

  const toggleMember = (mid: string) =>
    setMembers((prev) => (prev.includes(mid) ? prev.filter((x) => x !== mid) : [...prev, mid]))

  async function save() {
    const value = title.trim()
    if (!value || busy) return
    setBusy(true)
    const body = {
      title: value,
      destination: destination.trim() || null,
      startAt: dateInputToSec(start),
      endAt: dateInputToSec(end),
      members,
      // Only sent when there IS one — the PATCH branch is "set/replace", it has no
      // clear, so sending null would be a no-op that reads like a delete.
      ...(cover ? { media_key: cover } : {}),
    }
    try {
      // MONTH too: /api/month draws each trip as a calendar band (title, colour,
      // span) — a TRIPS-only invalidate left the old band there until poll.
      if (trip) {
        await write('trips', { method: 'PATCH', body: { id: trip.id, ...body }, affectedKeys: [TRIPS_KEY, MONTH_KEY] })
        onClose()
      } else {
        const res = await write<{ id?: string }>('trips', { method: 'POST', body, affectedKeys: [TRIPS_KEY, MONTH_KEY] })
        const newId = res && !res.queued ? res.data?.id : undefined
        if (newId) nav(`/voyage/${newId}`, { replace: true })
        else onClose() // offline: queued; it appears on replay
      }
    } catch {
      setBusy(false)
    }
  }

  // Delete the whole trip (cascades its notes/itinerary/packing + frees the cover
  // blob server-side). A HEAVY, unrecoverable delete → confirm, not the undo toast.
  async function del() {
    if (!trip || busy) return
    if (!(await confirm({ message: t.voyage.deleteTripConfirm, tone: 'danger', confirmLabel: t.common.delete }))) return
    setBusy(true)
    try {
      await write('trips', { method: 'DELETE', body: { id: trip.id }, affectedKeys: [TRIPS_KEY, BOARD_KEY, MONTH_KEY] })
      nav('/board')
    } catch {
      setBusy(false)
    }
  }

  return (
    <div className="scene" aria-label={editing ? t.voyage.editTrip : t.voyage.newTrip}>
      <SceneHead title={editing ? t.voyage.editTrip : t.voyage.newTrip} card="voyage" onClose={onClose} closeLabel={t.common.close} />
      <div className="scene__body voyage-form">
        <Field className="mono" label={t.voyage.tripName}>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t.voyage.tripNamePlaceholder}
          aria-label={t.voyage.tripName}
        /></Field>
        <Field className="mono" label={t.voyage.destination}>
        <input
          className="input"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder={t.voyage.destinationPlaceholder}
          aria-label={t.voyage.destination}
        /></Field>
        <div className="voyage-form__dates">
          <span className="voyage-form__date">
            <Field className="mono" label={t.voyage.startDate}>
            <input className="input" type="date" value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} /></Field>
          </span>
          <span className="voyage-form__date">
            <Field className="mono" label={t.voyage.endDate}>
            <input className="input" type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} /></Field>
          </span>
        </div>
        <Field as="div" className="mono" label={t.voyage.cover}>
        <PhotoField
          value={cover}
          onChange={setCover}
          endpoint="trip-doc-media"
          icon="camera-bold"
          addLabel={t.voyage.addCover}
          uploadingLabel={t.voyage.coverUploading}
        /></Field>
        {faces.length > 0 && (
          <>
            <Field as="div" className="mono" label={t.voyage.whoGoing}>
            <ChipGroup>
              {faces.map((f) => (
                <Chip key={f.id} selected={members.includes(f.id)} onClick={() => toggleMember(f.id)}>
                  {f.name}
                </Chip>
              ))}
            </ChipGroup></Field>
          </>
        )}
        <button type="button" className="btn btn--primary voyage-form__submit" onClick={() => void save()} disabled={busy || !title.trim()}>
          <Icon name={editing ? 'check-bold' : 'plus-bold'} size={18} /> {editing ? t.common.save : t.voyage.createTrip}
        </button>
        {editing && (
          <button type="button" className="btn btn--ghost voyage-form__delete" onClick={() => void del()} disabled={busy}>
            <Icon name="trash-bold" size={16} /> {t.voyage.deleteTrip}
          </button>
        )}
        {!editing && <p className="voyage-form__hint mono">{t.voyage.createHint}</p>}
      </div>
    </div>
  )
}

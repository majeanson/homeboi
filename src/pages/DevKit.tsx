import { Segmented } from '../components/Segmented'
import { SettingsRow } from '../components/operator/SettingsRow'
import { Field } from '../components/Field'
import { TimeField } from '../components/TimeField'
import { IconButton } from '../components/IconButton'
// B-11 (bmad/10) — cercle.css moved out of the eager shell (position-immaterial
// .cercle-*/.cf-* classes); load it whenever this page renders instead.
import '../styles/cercle.css'
// voyage.css — DevKit renders TripNoteCard/SharedPackingList/VoyageShareModal specimens.
import '../styles/voyage.css'
// devkit.css — the gallery's own scaffolding chrome (never leaked into the app).
import '../styles/devkit.css'
import { Suspense, lazy, useState, useEffect, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { loadFixtureRoutes, installFixtureFetch } from '../lib/devFixtures'
import { DayNote } from '../components/board/DayNote'
import { ActivityBring } from '../components/board/ActivityBring'
import { DepartureCard } from '../components/board/DepartureCard'
import { ARegler } from '../components/board/ARegler'
import { type Member as BoardMember } from '../lib/members'
import { SimpleBoard } from '../components/board/SimpleBoard'
import { ToddlerBoard } from '../components/board/ToddlerBoard'
import { MonthView } from '../components/board/MonthView'
import { YearView } from '../components/board/YearView'
import { RoutinesTab } from '../components/maison/RoutinesTab'
import { NotesKidView } from '../components/cercle/NotesKidView'
import { SampleBanner } from '../components/SampleBanner'
import { WelcomeCard } from '../components/WelcomeCard'
import { DidYouKnowCard, WhatsNewLine } from '../components/operator/discover'
import { useBoardData } from '../lib/queryHooks'
import { useBoardModel } from '../lib/boardModel'
import { useMealPrefs } from '../lib/mealPrefs'
import { useHelpMode } from '../lib/helpMode'
import { ROUTINES_HELP } from '../lib/routinesHelp'
import { Link } from 'react-router-dom'
import { useLang, useT } from '../i18n'
import { useSurface, type Surface } from '../lib/surface'
import { useAudience, type Audience } from '../lib/audience'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { PALETTE } from '../lib/colors'
import { PIP_ICONS, type IconName } from '../lib/pipIcons'
import { Icon, InlineIcon } from '../components/Icon'
import { EditField } from '../components/EditField'
import { useMemoAttach } from '../components/MemoAttach'
import { EntityCombobox, type ComboOption } from '../components/EntityCombobox'
import { SearchField } from '../components/SearchField'
import { CopyButton } from '../components/CopyButton'
import { ModeToggle } from '../components/ModeToggle'
import { AislePicker } from '../components/AislePicker'
import { ContactFields, EMPTY_CONTACT_CORE, type ContactCoreValue } from '../components/cercle/ContactFields'
import { RowActions } from '../components/RowActions'
import { Reorder } from '../components/Reorder'
import { ActionMenu } from '../components/ActionMenu'
import { DragPill } from '../components/DragPill'
import { usePointerDnd, DragGhost } from '../lib/dnd'
import { BoardLayoutSection } from '../components/operator/boardLayout'
import { WidgetGrid } from '../components/board/WidgetGrid'
import { CardSlot } from '../components/board/CardSlot'
import { CardLensProvider } from '../components/board/CardLens'
import { cardSize, useBoardCards, type BoardCardId } from '../lib/boardCards'
import { CheckRow } from '../components/CheckRow'
import { ColorPicker } from '../components/ColorPicker'
import { MemberSwitcher } from '../components/MemberSwitcher'
import { MemberPicker } from '../components/MemberPicker'
import { FormFooter } from '../components/FormFooter'
import { EmojiPicker, EmojiField } from '../components/EmojiPicker'
import { LookPicker, type LookValue } from '../components/LookPicker'
import { EffortDots, EffortField, EffortMark } from '../components/EffortDots'
import { TaskForm } from '../components/forms/TaskForm'
import { FaceSelect } from '../components/FaceSelect'
import { FaceSheet } from '../components/FaceSheet'
import { GroupForm } from '../components/cercle/GroupForm'
import { FamilyShareModal } from '../components/cercle/FamilyShareModal'
import { ShareModal } from '../components/ShareModal'
import { BusinessForm } from '../components/cercle/BusinessForm'
import { PetForm } from '../components/cercle/PetForm'
import { ConnectPeople } from '../components/cercle/ConnectPeople'
import { CercleNotes } from '../components/cercle/CercleNotes'
import { NoteEditor } from '../components/cercle/NoteEditor'
import { NoteQuickAdd } from '../components/cercle/NoteQuickAdd'
import { SectionAdd, useSectionAdd } from '../components/SectionAdd'
import { MotComposer } from '../components/mots/MotComposer'
import { ScheduleFields, todayDateStr } from '../components/mots/ScheduleFields'
import { CompleteFamilies } from '../components/cercle/CompleteFamilies'
import { TripNoteCard } from '../components/voyage/TripNoteCard'
import { SharedPackingList } from '../components/voyage/SharedPackingList'
import { VoyageShareModal } from '../components/voyage/VoyageShareModal'
import type { SharedTrip, SharedPackingItem } from '../components/voyage/voyage'
import { CercleConstellation } from '../components/cercle/CercleConstellation'
import { JoindreRail } from '../components/cercle/JoindreRail'
import type { JoindreCandidate } from '../lib/joindre'
import { personKey } from '../lib/cercle'
import { SeekGame } from '../components/jouer/SeekGame'
import { buildSeekDecks } from '../lib/playContent'
import { ReviewChecklist } from '../components/ReviewChecklist'
import { AskDialog } from '../components/AskDialog'
import type { ContactGroup, Member, Person, PersonKind, World } from '../lib/cercle'
import { VoiceButton, VoiceStatus } from '../components/VoiceButton'
import { SoundToggle } from '../components/SoundToggle'
import { useVoiceInput } from '../lib/useVoiceInput'
import { Avatar } from '../components/Avatar'
import { AvatarStack } from '../components/AvatarStack'
import { Act, Section as BoardSection } from '../components/board/Act'
import { BoardCard } from '../components/board/BoardCard'
import { MealPool } from '../components/kitchen/MealPool'
import { Fil } from '../components/board/Fil'
import { TodoSection } from '../components/todos/TodoSection'
import { FormDelete } from '../components/FormDelete'

import { RecurPicker, type RecurValue } from '../components/RecurPicker'
import { LeadPicker } from '../components/LeadPicker'
import { BigTiles, Sayable } from '../components/BigTiles'
import { ToddlerCollections } from '../components/kitchen/ToddlerCollections'
import { type WeekDay } from '../components/kitchen/types'
import { type Recipe } from '../lib/recipes'
import { todayLocalDay, addLocalDays } from '../lib/localDay'
import { EmptyState } from '../components/EmptyState'
import { Skeleton } from '../components/Skeleton'
import { contrast, verdict } from '../lib/contrastAudit'
import { GuestExpired } from '../components/GuestExpired'
import { StatusMessage } from '../components/StatusMessage'
import { LoadError } from '../components/LoadError'
import { Chip, ChipGroup } from '../components/Chip'
import { renderRich } from '../lib/richText'
import { QrCode } from '../components/QrCode'
import { Disclosure } from '../components/Disclosure'
import { Toggle } from '../components/Toggle'
import { FeatureMap } from '../components/FeatureMap'
import { SubTabs } from '../components/SubTabs'
import { Cluster, Rail } from '../components/Layout'
import { SectionHeader } from '../components/SectionHeader'
import { RoutineRing } from '../components/RoutineRing'
import { Companion } from '../components/Companion'
import { COMPANIONS } from '../lib/companions'
import { SectionAvatar } from '../components/SectionAvatar'
import { HubHead } from '../components/HubHead'
import { SceneHead } from '../components/SceneHead'
import { ListRow } from '../components/ListRow'
import { Modal } from '../components/Modal'
import { useConfirm } from '../lib/confirm'
import { DrawEditChoice, type DrawEditMode } from '../components/DrawEditChoice'
import { RecipeReadReview } from '../components/RecipeReadReview'
import { BookmarkletHowTo } from '../components/BookmarkletHowTo'
import { RecentsPanel } from '../components/RecentsPanel'
import { TimerRail } from '../components/cook/TimerRail'
import { Sheet } from '../components/Sheet'
import { RecipeIngredientPick } from '../components/RecipeIngredientPick'
import { PhotoField } from '../components/PhotoField'
import { EmptyFridgeDialog } from '../components/kitchen/EmptyFridgeDialog'
import { IdeasDrawer, type IdeasChip } from '../components/kitchen/IdeasDrawer'
import { MealIdeas } from '../components/kitchen/MealIdeas'
import { useAiWake } from '../components/kitchen/useAiWake'
import { OperatorSection } from '../components/operator/OperatorSection'
import { HouseholdListSection } from '../components/operator/HouseholdListSection'
import { DealCard } from '../components/DealCard'
import { IngredientLine } from '../components/IngredientLine'
import { MeasureScoops } from '../components/MeasureScoops'
import { findMeasures } from '../lib/measure'
import { Img } from '../components/Img'
import { ZoomableImg } from '../components/ZoomableImg'
import { WonderBand } from '../components/board/ApodFrame'
import { SkyTonight } from '../components/board/SkyTonight'
import { PanZoom } from '../components/PanZoom'
import { EntityDetailSheet } from '../components/detail/EntityDetailSheet'
import { type DetailModel } from '../lib/detail'
import { PhotoMosaic } from '../components/PhotoMosaic'
import { SharePreviewBar } from '../components/SharePreviewBar'
import { CardDeckEditor } from '../components/CardDeckEditor'
import { type DeckCard } from '../lib/routineTemplates'
import { HelpBubble } from '../components/HelpBubble'
import { OfflineBanner } from '../components/OfflineBanner'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { HeartButton } from '../components/HeartButton'
import { Loading, LoadState, PairPrompt } from '../components/Fallback'
import { TopBar } from '../components/TopBar'
import { SwipeDeletePane } from '../components/SwipeDeletePane'
import { HelpDot } from '../components/HelpDot'
import { SectionIntro } from '../components/SectionIntro'
import { DocUploadButton } from '../components/DocUploadButton'
import { FormScene } from '../components/FormScene'
import { DrawPad } from '../components/DrawPad'
import { CarnetDocs } from '../components/cercle/CarnetDocs'
import { MealPlanPicker } from '../components/kitchen/MealPlanPicker'
import { type MealSlot } from '../lib/mealSlots'
import { useWeekLabeled } from '../components/kitchen/week'

/* oxlint-disable jsx-a11y/no-autofocus -- the gallery specimen of SectionAdd, it behaves as its callers do (the keyboard opens on a tap, never on its own) */

// A tiny inline placeholder image for the image-bearing specimens (DealCard,
// ZoomableImg) — no network asset needed in the gallery.
const sampleImg =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="#e9ddc7"/><text x="80" y="66" font-family="sans-serif" font-size="15" text-anchor="middle" fill="#6b5b3e">exemple</text></svg>',
  )

// ─────────────────────────────────────────────────────────────────────────────
// /dev/kit — the component catalogue. A dev-only, unlinked page that renders the
// shared primitives live, INSIDE the real app shell, so each gets the actual
// providers (no Storybook, no mocked context). Built to keep open ALONGSIDE a
// chat: every entry is COLLAPSED by default (names + file paths visible at a
// glance), SEARCHABLE by name/path, and expands to a live specimen across the four
// presentation axes (theme/surface/audience/locale toolbar). See COMPONENTS.md.
//
// The axis toolbar flips the REAL global contexts (persisted) — set, look, reset.
// ─────────────────────────────────────────────────────────────────────────────

type Entry = {
  cat: string
  name: string
  file: string
  kw?: string // extra search keywords
  render: () => ReactNode
}

// A stand-in "recipe card" photo for the RecipeReadReview specimen — an inline SVG
// data URL so the gallery needs no asset/network.
const SAMPLE_RECIPE_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="400"><rect width="320" height="400" fill="#f4ecdc"/><text x="24" y="56" font-family="Georgia" font-size="26" fill="#5b4a36">Biscuits à l'avoine</text><text x="24" y="110" font-family="Georgia" font-size="18" fill="#7a6a52">3/4 tasse de farine</text><text x="24" y="140" font-family="Georgia" font-size="18" fill="#7a6a52">1 c. à thé de cannelle</text><text x="24" y="170" font-family="Georgia" font-size="18" fill="#7a6a52">2 œufs</text><text x="24" y="230" font-family="Georgia" font-size="18" fill="#7a6a52">Cuire 12 minutes.</text></svg>`,
  )

// Two stand-in people for the ConnectPeople specimen.
const DEMO_PEOPLE: Person[] = [
  { kind: 'contact', id: 'a', key: 'contact:a', name: 'Aliss Descôteaux', firstName: 'Aliss', lastName: 'Descôteaux', avatarKind: null, avatarRef: null, colour: '#C45E86', birthday: null, isChild: false, email: null, phone: null, gender: 'f' },
  { kind: 'contact', id: 'b', key: 'contact:b', name: 'Félix Descôteaux', firstName: 'Félix', lastName: 'Descôteaux', avatarKind: null, avatarRef: null, colour: '#C45E86', birthday: null, isChild: false, email: null, phone: null, gender: 'm' },
]

// A family-kind group over the two demo people, for the CompleteFamilies specimen —
// with no links between them the engine proposes one generic « membre de la famille » tie.
const DEMO_FAMILY_GROUP: ContactGroup = {
  id: 'g-demo',
  name: 'Famille Descôteaux',
  kind: 'family',
  colour: null,
  memberKeys: new Set(['contact:a', 'contact:b']),
}

// Self-contained ReviewChecklist specimen: a button opens the approve-then-apply list.
function ReviewDemo() {
  const [open, setOpen] = useState(false)
  const items = ['Ajouter Aliss', 'Ajouter Félix', 'Préciser : Aliss · Sœur de Félix']
  return (
    <>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>
        Ouvrir la liste de révision
      </button>
      <ReviewChecklist
        open={open}
        onClose={() => setOpen(false)}
        title="Réviser les changements"
        items={items}
        renderItem={(s) => <span className="review__name">{s}</span>}
        onApply={() => setOpen(false)}
        applyAllLabel={(n) => `Tout appliquer (${n})`}
        applySelectedLabel={(n) => `Appliquer (${n})`}
      />
    </>
  )
}

// A tiny stand-in "world" for the CercleConstellation specimen: a Maisonnée at the
// centre, an extended family and a friends group orbiting, bridged by the people who
// tie them together.
const dwPerson = (kind: PersonKind, id: string, name: string, colour: string): Person => ({
  kind, id, key: personKey(kind, id), name, firstName: name, lastName: '', avatarKind: null, avatarRef: null, colour, birthday: null, isChild: false, email: null, phone: null, gender: null,
})
const DEMO_WORLD_PEOPLE: Person[] = [
  dwPerson('member', 'm1', 'Maman', '#2A8F85'),
  dwPerson('member', 'm2', 'Léa', '#2A8F85'),
  dwPerson('contact', 'a', 'Mamie', '#C45E86'),
  dwPerson('contact', 'b', 'Papi', '#C45E86'),
  dwPerson('contact', 'f', 'Fred', '#6B8A52'),
  dwPerson('contact', 'n', 'Nora', '#6B8A52'),
]
const DEMO_WORLD_BYKEY = new Map(DEMO_WORLD_PEOPLE.map((p) => [p.key, p]))
const DEMO_WORLD: World = {
  islands: [
    { id: 'household', name: 'Maisonnée', kind: 'household', groupKind: null, colour: '#2A8F85', memberKeys: [personKey('member', 'm1'), personKey('member', 'm2')] },
    { id: 'auto:roy', name: 'Famille Roy', kind: 'family', groupKind: null, colour: null, memberKeys: [personKey('contact', 'a'), personKey('contact', 'b')] },
    { id: 'group:amis', name: 'Amis', kind: 'group', groupKind: 'friends', colour: null, memberKeys: [personKey('contact', 'f'), personKey('contact', 'n')] },
  ],
  bridges: [
    { aId: 'household', bId: 'auto:roy', viaKeys: [personKey('member', 'm1')] },
    { aId: 'household', bId: 'group:amis', viaKeys: [personKey('member', 'm2')] },
  ],
}

// « Joindre » (A-6) specimen: a small mixed eligible set — a household member, an
// urgence-tagged contact, an email-only contact, plus a business (fed separately).
const DEMO_JOINDRE_PEOPLE: JoindreCandidate[] = [
  { key: 'member:m1', kind: 'member', name: 'Maman', firstName: 'Maman', phone: '514-555-0101', email: null, avatarKind: 'color', avatarRef: null, colour: '#B06A93' },
  { key: 'contact:c1', kind: 'contact', name: 'Mamie', firstName: 'Mamie', phone: '450-555-0201', email: null, avatarKind: null, avatarRef: null, colour: '#C45E86', tags: ['urgence'] },
  { key: 'contact:c2', kind: 'contact', name: 'Sophie', firstName: 'Sophie', phone: null, email: 'sophie@exemple.ca', avatarKind: null, avatarRef: null, colour: '#C45E86' },
]
const DEMO_JOINDRE_BUSINESSES = [
  { id: 'b1', name: 'Vétérinaire Nord', phone: '514-555-0301', email: null, colour: null },
]

// SectionAdd: a section header whose add box waits behind the ＋. The specimen is
// the whole pattern — header row, toggle, the field that appears focused and folds
// away once something is written.
function SectionAddDemo() {
  const add = useSectionAdd()
  const [v, setV] = useState('')
  return (
    <div>
      <div className="kitchen__head">
        <h2>À racheter</h2>
        <SectionAdd open={add.open} onToggle={add.toggle} label="Ajouter un aliment" readOnly={false} />
      </div>
      {add.open && (
        <EditField
          value={v}
          onChange={setV}
          onSubmit={() => {
            setV('')
            add.close()
          }}
          autoFocus={add.autoFocus}
          submitLabel="Ajouter"
          placeholder="Ajouter un aliment"
          ariaLabel="Ajouter un aliment"
          readOnly={false}
        />
      )}
      <p className="mono" style={{ color: 'var(--ink-soft)', marginTop: '0.5rem' }}>
        Beurre · Café · Papier
      </p>
    </div>
  )
}

// Stand-in household members for the CercleNotes specimen (the face row).
const DEMO_MEMBERS: Member[] = [
  { id: 'm1', displayName: 'Camille', avatarKind: 'color', avatarRef: '#C45E86', colour: '#C45E86', isChild: false, email: null, phone: null, birthday: null, notes: null, gender: 'f' },
  { id: 'm2', displayName: 'Léa', avatarKind: 'color', avatarRef: '#6C8EBF', colour: '#6C8EBF', isChild: true, email: null, phone: null, birthday: null, notes: null, gender: 'f' },
]

// The board's own member shape — snake_case, straight off `/api/members`, which is a
// documented standing rule (never remapped to camelCase; the raw row IS the contract).
// So it cannot reuse DEMO_MEMBERS above, which is the camelCase cercle person. Two
// shapes, deliberately, per `lib/faces`'s note on the three member shapes in play.
const DEMO_BOARD_MEMBERS: BoardMember[] = [
  { id: 'm1', display_name: 'Camille', colour: '#C45E86', is_child: 0 },
  { id: 'm2', display_name: 'Léa', colour: '#6C8EBF', is_child: 1 },
]

// « Voyage partagé » stand-ins — one shared trip with two member households, and a
// packing list mixing this household's bags (editable) with another's (read-only).
const DEMO_MY_HOUSEHOLD = 'hh-me'
const DEMO_SHARED_TRIP: SharedTrip = {
  id: 'st-demo',
  owner_household_id: DEMO_MY_HOUSEHOLD,
  title: 'Chalet au lac',
  destination: 'Mont-Tremblant',
  start_at: null,
  end_at: null,
  media_kind: null,
  media_key: null,
  colour: '#88a36f',
  notes: null,
  invite_nonce: 'demo',
  position: 0,
  created_at: 0,
  updated_at: null,
  members: [
    { household_id: DEMO_MY_HOUSEHOLD, label: 'Chez nous', colour: '#88a36f', role: 'owner' },
    { household_id: 'hh-other', label: 'Chez Papi', colour: '#C45E86', role: 'member' },
  ],
  myRole: 'owner',
}
const DEMO_SHARED_PACKING: SharedPackingItem[] = [
  { id: 'p1', shared_trip_id: 'st-demo', household_id: DEMO_MY_HOUSEHOLD, bag_label: null, text: 'Crème solaire', packed_at: null, position: 0, created_at: 0 },
  { id: 'p2', shared_trip_id: 'st-demo', household_id: DEMO_MY_HOUSEHOLD, bag_label: 'Léa', text: 'Toutou', packed_at: null, position: 1, created_at: 0 },
  { id: 'p3', shared_trip_id: 'st-demo', household_id: 'hh-other', bag_label: null, text: 'Jeux de société', packed_at: null, position: 0, created_at: 0 },
]

// One labelled specimen inside an entry.
function Demo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="devkit__demo">
      <div className="devkit__demo-label mono">{label}</div>
      <div className="devkit__demo-body">{children}</div>
    </div>
  )
}

// « Contraste » — every ink × every ground in the CURRENT theme, measured live
// (bmad/12 #8). Reads the real computed values off the document, so it audits
// whatever theme the DevKit chrome is showing rather than a hard-coded table:
// flip the gallery to night and the numbers follow.
//
// Why it exists: twice a contrast failure shipped and was found by eye weeks
// later — the twilight tier at 2.4:1, and --ink-faint at 2.65:1 on the night
// marigold wash. Both were TEXT below even the 3:1 non-text floor. Eyes adapt to
// a palette; ratios don't. A unit test (lib/contrastAudit.test.ts) pins the night
// values so a regression fails the build; this panel is how you SEE it.
const CONTRAST_INKS = ['--ink', '--ink-soft', '--ink-faint'] as const
const CONTRAST_GROUNDS = [
  '--paper',
  '--paper-deep',
  '--card',
  '--marigold-wash',
  '--terracotta-wash',
  '--sage-wash',
  '--sky-wash',
  '--berry-wash',
  '--teal-wash',
] as const

// A computed CSS colour → `#rrggbb`. Browsers hand back `rgb(r, g, b)`; anything
// else (a colour we can't parse) returns null so the cell reads « — » instead of
// inventing a number.
function readColour(styles: CSSStyleDeclaration, token: string): string | null {
  const raw = styles.getPropertyValue(token).trim()
  const m = /^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)/.exec(raw)
  if (!m) return null
  const hex = [1, 2, 3].map((i) => Math.round(Number(m[i])).toString(16).padStart(2, '0')).join('')
  return '#' + hex
}

function ContrastPanel() {
  const styles = getComputedStyle(document.documentElement)
  const inks = CONTRAST_INKS.map((t) => [t, readColour(styles, t)] as const)
  const grounds = CONTRAST_GROUNDS.map((t) => [t, readColour(styles, t)] as const)
  return (
    <Demo label="chaque encre × chaque fond, dans le thème affiché — 4.5 = texte, 3 = gros texte / non-texte">
      <div style={{ overflowX: 'auto' }}>
        <table className="mono" style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '4px 10px 4px 0' }}>fond</th>
              {inks.map(([t]) => (
                <th key={t} style={{ textAlign: 'left', padding: '4px 10px' }}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grounds.map(([gt, gv]) => (
              <tr key={gt}>
                <td style={{ padding: '4px 10px 4px 0', color: 'var(--ink-soft)' }}>{gt}</td>
                {inks.map(([it, iv]) => {
                  if (!gv || !iv) return <td key={it} style={{ padding: '4px 10px' }}>—</td>
                  const r = contrast(iv, gv)
                  const v = verdict(r)
                  return (
                    <td
                      key={it}
                      style={{
                        padding: '4px 10px',
                        background: gv,
                        color: iv,
                        fontWeight: v === 'FAIL' ? 700 : 400,
                      }}
                      title={`${it} on ${gt}`}
                    >
                      {r.toFixed(2)} {v === 'AA' ? '' : v === 'lg' ? '· gros' : '· ÉCHEC'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Demo>
  )
}

// Self-contained Toggle specimen (the calm on/off pill needs its own on/off state).
function ToggleSpec() {
  const [on, setOn] = useState(true)
  return (
    <Toggle
      on={on}
      icon={on ? 'sun-horizon-bold' : 'sun-bold'}
      label={on ? 'Activé' : 'Désactivé'}
      onClick={() => setOn((v) => !v)}
    />
  )
}

// The entity-detail peek opens as a bottom sheet, so its specimen is a button
// that toggles it (a sample model — no hearts, so it needs no network).
function DetailSheetDemo() {
  const [open, setOpen] = useState(false)
  const model: DetailModel = {
    kind: 'event',
    title: 'Rendez-vous dentiste',
    icon: 'calendar-blank-bold',
    accent: '#7BB0C9',
    when: 'mar. 18 juin · 14 h 00',
    who: { role: 'Tour de', name: 'Camille', colour: '#88A36F' },
    blocks: [
      { kind: 'chips', label: 'Équipe', chips: ['Camille', 'Marc'] },
      // A LABELLED text block — the shape a voice mot's machine transcript wears, so
      // nobody reads it as what the sender typed (PLAN-mots A5).
      { kind: 'text', label: 'Ce qui a été dit', text: 'Apporte le carnet de rendez-vous.' },
    ],
    actions: [{ key: 'day', label: 'Voir la journée', icon: 'calendar-blank-bold', primary: true, run: () => {} }],
  }
  return (
    <>
      <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}>
        <Icon name="magnifying-glass-bold" size={18} /> Ouvrir le détail
      </button>
      <EntityDetailSheet model={open ? model : null} onClose={() => setOpen(false)} />
    </>
  )
}

// « Vide-frigo » (#5) opens a two-step sheet that talks to the AI, so its specimen is
// a button. With no live API here it lands on the calm error state — the chrome (idea
// chips, recipe cards, the back/keep/cook actions) is what the gallery shows.
function FridgeSheetDemo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}>
        <Icon name="cooking-pot-bold" size={18} /> Ouvrir Vide-frigo
      </button>
      <EmptyFridgeDialog
        open={open}
        onClose={() => setOpen(false)}
        soonItems={['épinards', 'crème', 'champignons']}
        reserveItems={['pâte feuilletée']}
      />
    </>
  )
}

// « Un seul tiroir d'idées-repas » (C-14) — the ONE IdeasDrawer, a small fixture per
// source so every tab has something to show (⭐/🧊/🤖/👧 read empty with no live API
// — the chrome is what the gallery shows, same rule as EmptyFridgeDialog). In the app
// it's the body of the /kitchen/idees scene, which owns the ?tab= source; here a
// plain useState stands in (DevKit's own URL params are its search + category).
const IDEAS_DEMO_RECIPE: Recipe = {
  id: 'r1',
  title: 'Spaghetti maison',
  ingredients: [],
  steps: [],
  servings: null,
  notes: null,
  source: null,
  image: null,
  tags: [],
  updatedAt: 0,
}
const IDEAS_DEMO_IDEAS = [{ id: 'i1', title: 'Tacos', recipe_id: null, suggested_by: null, created_at: 0 }]
const IDEAS_DEMO_READ = { data: true, isError: false, refetch: () => {} }
const ideasDemoWeek = (now: number) => Array.from({ length: 5 }, (_, i) => ({ date: addLocalDays(now, i), label: `Jour ${i + 1}` }))

// The kept pool on its own — what the kitchen week grid renders inline, heading and
// all. The drawer below shows the same component under its first source chip.
function MealIdeasDemo() {
  const week = ideasDemoWeek(todayLocalDay())
  return (
    <MealIdeas ideas={IDEAS_DEMO_IDEAS} recipes={[IDEAS_DEMO_RECIPE]} week={week} lowItems={[]} listItems={[]} profileId={null} />
  )
}

function IdeasDrawerDemo() {
  const [chip, setChip] = useState<IdeasChip>('ideas')
  const ai = useAiWake()
  const week = ideasDemoWeek(todayLocalDay())
  return (
    <div className="ideas-drawer">
      <IdeasDrawer
        chip={chip}
        onChip={setChip}
        ideas={IDEAS_DEMO_IDEAS}
        leftovers={[{ id: 'l1', title: 'Pâté chinois', created_at: 0 }]}
        recentMeals={[]}
        recipes={[IDEAS_DEMO_RECIPE]}
        reads={{ ideas: IDEAS_DEMO_READ, leftovers: IDEAS_DEMO_READ, recipes: IDEAS_DEMO_READ, soon: IDEAS_DEMO_READ }}
        lowItems={[]}
        listItems={[]}
        soonItems={['épinards']}
        week={week}
        profileId={null}
        ai={ai}
        aiEnabled={true}
        onOpenFridge={() => {}}
      />
    </div>
  )
}

// The full-screen rich note editor (#richnotes), reused for new + modify. Opens over
// the page; auto-saves on close. Seeded here with a sample Markdown body so the toolbar
// and « Aperçu » preview are explorable.
// The « Plus tard » schedule picker (calm presets + native date/time), shared by the mot
// composer and the sender-outbox reschedule sheet. Controlled → a tiny state host here.
function ScheduleFieldsDemo() {
  const [date, setDate] = useState(todayDateStr)
  const [time, setTime] = useState('19:00')
  return <ScheduleFields date={date} time={time} onDate={setDate} onTime={setTime} />
}

function NoteEditorDemo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}>
        <Icon name="file-text-bold" size={18} /> Ouvrir l’éditeur de note
      </button>
      <NoteEditor
        open={open}
        note={{
          id: 'demo',
          member_id: null,
          author_member_id: null,
          title: 'Liste de mémé',
          text: '**Gras**, *italique*, ~~barré~~\n\n## Épicerie\n- lait\n- [ ] œufs\n- [x] beurre\n\n> à rapporter demain',
          media_kind: null,
          media_key: null,
          scene_key: null,
          position: 0,
          created_at: 0,
          updated_at: null,
        }}
        scope="family"
        memberId={null}
        faces={[]}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

// A collapsed-by-default catalogue entry: name + file path always visible; the
// live specimen unfolds on click (or auto-opens while searching).
function EntryCard({ entry, open }: { entry: Entry; open: boolean }) {
  return (
    <details className="kit-entry" open={open}>
      <summary className="kit-entry__sum">
        <Icon name="caret-down-bold" size={14} />
        <span className="kit-entry__name">{entry.name}</span>
        <code className="kit-entry__file mono">{entry.file}</code>
      </summary>
      <div className="kit-entry__body devkit__demos">{entry.render()}</div>
    </details>
  )
}

function AxisToggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { v: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="devkit__axis">
      <span className="devkit__axis-label mono">{label}</span>
      <Segmented size="sm" ariaLabel={label} value={value} onChange={onChange} options={options.map((o) => ({ key: o.v, label: o.label }))} />
    </div>
  )
}

// A VALUE picker (radiogroup), not tabs: SubTabs switches panels. Arrow keys move + select.
function SegmentedDemo() {
  const [v, setV] = useState<'a' | 'b' | 'c'>('a')
  const opts = [
    { key: 'a' as const, icon: 'sun-bold' as const, label: 'Jour' },
    { key: 'b' as const, icon: 'moon-stars-bold' as const, label: 'Nuit' },
    { key: 'c' as const, icon: 'sparkle-bold' as const, label: 'Auto' },
  ]
  return (
    <>
      <Demo label="labelled">
        <Segmented ariaLabel="Thème" value={v} onChange={setV} options={opts} />
      </Demo>
      <Demo label="size='sm', icon-only: ariaLabel names each option">
        <Segmented size="sm" ariaLabel="Thème" value={v} onChange={setV} options={opts.map((o) => ({ key: o.key, icon: o.icon, ariaLabel: o.label }))} />
      </Demo>
      <Demo label="collapse: on a phone only the selected option keeps its word">
        <Segmented collapse ariaLabel="Thème" value={v} onChange={setV} options={opts.map((o) => ({ ...o, ariaLabel: o.label }))} />
      </Demo>
    </>
  )
}

// THE time-of-day control (review #11): two selects, 24-hour in both languages.
function TimeFieldDemo() {
  const [v, setV] = useState('08:00')
  const [opt, setOpt] = useState('')
  return (
    <>
      <Demo label={`TimeField — never AM/PM, whatever the browser's locale (value: « ${v} »)`}>
        <Field inline as="div" label="De">
          <TimeField value={v} onChange={setV} label="De" />
        </Field>
      </Demo>
      <Demo label={`noneLabel — optional: that entry (the caller’s words) clears it and hides the minutes (value: « ${opt} »)`}>
        <Field inline as="div" label="Heure">
          <TimeField noneLabel="Toute la journée" value={opt} onChange={setOpt} label="Heure" />
        </Field>
      </Demo>
    </>
  )
}

// The effort of a task (0149): the picker IS a Segmented; tap the same dot again to clear.
function EffortDemo() {
  const [v, setV] = useState<number | null>(3)
  return (
    <>
      <Demo label="EffortDots — tap to set, tap the same dot to clear (Delete too); arrows move">
        <EffortDots value={v} onChange={setV} />
      </Demo>
      <Demo label="EffortField — the form's fold: one tap away, says the level while closed">
        <EffortField value={v} onChange={setV} />
      </Demo>
      <Demo label="EffortMark — read-only on a row, nothing at all when not said">
        <span>
          Gouttières <EffortMark value={v} />
        </span>
      </Demo>
    </>
  )
}

// HelpBubble owns no visibility — the consumer does — so the specimen tracks `open`
// and offers a button to bring it back after the ✕ (it has onClose but no internal
// show/hide). Shown with a `card` so the "→ Voir le guide" deep-link renders.
function HelpBubbleDemo() {
  const [open, setOpen] = useState(true)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', alignItems: 'flex-start' }}>
      {open ? (
        <HelpBubble
          title="Capture rapide"
          body="Tape ou dicte une note — l'IA la range au bon endroit."
          card="capture"
          onClose={() => setOpen(false)}
        />
      ) : (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>
          Revoir la bulle
        </button>
      )}
    </div>
  )
}

// A component that throws on render, to show the ErrorBoundary fallback. Armed by a
// button so the throw is contained; « Réinitialiser » bumps a key to remount a clean
// boundary. (Don't click the fallback's own Recharger/Aller au babillard — those act
// on the whole gallery. In Vite dev the error overlay also pops; dismiss it, the
// boundary fallback is underneath.)
// FormScene + DrawPad are FULL-SCREEN. A specimen can't sit inline in the gallery
// list, so both open on a tap and hand back a close that returns here — FormScene's
// `fallback` is '/dev/kit' on purpose (it closes by NAVIGATING, so any other value
// would eject you from the gallery), and it self-bounces for a guest or a signed-out
// dev, which renders as "nothing happens" rather than a broken page.
function FormSceneDemo() {
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>
        Ouvrir une scène de formulaire
      </button>
    )
  return (
    <FormScene title="Exemple de scène" icon="pencil-simple-bold" fallback="/dev/kit" card="board">
      {(members, close) => (
        <>
          <p className="mono" style={{ color: 'var(--ink-soft)' }}>
            La coquille fournit le SceneHead (avec son « ? » depuis `card`), la sortie par Échap,
            le renvoi d'un invité en lecture seule, et la liste des membres — ici {members.length}.
            Le formulaire lui-même est l'enfant, en render-prop, pour brancher son onSaved.
          </p>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              setOpen(false)
              close()
            }}
          >
            Fermer
          </button>
        </>
      )}
    </FormScene>
  )
}

function DrawPadDemo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>
        Ouvrir le pad à dessin
      </button>
      <DrawPad
        open={open}
        onCancel={() => setOpen(false)}
        // Rien n'est écrit depuis la galerie : on referme, sans poster le PNG.
        onSave={() => setOpen(false)}
      />
    </>
  )
}

// The board's two whole-lens components (SimpleBoard, ToddlerBoard) and DayHeroes take
// a BoardData + the ONE BoardModel. Rather than hand-build a model — which would be a
// second implementation of the thing lib/boardModel exists to centralise, and would rot
// the moment a field is added — the specimen calls the REAL hooks. With « Données :
// Exemple » on they read the fixtures; off, they read the household. Either way the
// derivation is the app's own.
function useBoardSpecimen() {
  const { lang } = useLang()
  const { data } = useBoardData()
  const mealPrefs = useMealPrefs()
  const model = useBoardModel({
    data,
    lang,
    profileId: null,
    fetesOn: true,
    binAnnounceOn: true,
    mealPrefs,
    hasWeather: false,
    hasTomorrowWx: false,
    openTodosCount: 0,
    tomorrowTodoCount: 0,
  })
  return { data, model }
}

function SimpleBoardDemo() {
  const { data, model } = useBoardSpecimen()
  return (
    <Demo label="La lentille SIMPLE — la face post-lecteur (« grand-maman ») du même babillard, sur les mêmes données : plus grand, moins de choses, aucune commande d'édition. Elle ne re-dérive rien : le modèle du babillard (lib/boardModel) lui donne prochain-truc, souper et journée déjà résolus.">
      <BoardLensNote />
      <div className="devkit__lens">
        <SimpleBoard data={data} model={model} greet="Bonjour" />
      </div>
    </Demo>
  )
}

function ToddlerBoardDemo() {
  const { data, model } = useBoardSpecimen()
  return (
    <Demo label="La lentille BAMBIN, extraite de Board.tsx sans changer un comportement (C-12). Un pré-lecteur y voit des images et s'y fait lire la journée ; il n'y a AUCUNE sortie en app depuis un kiosque verrouillé (?kid=1), ce qui est voulu. Bascule l'axe Audience ci-dessus pour comparer les deux faces des mêmes données.">
      <BoardLensNote />
      <div className="devkit__lens">
        <ToddlerBoard data={data} model={model} greet="Allô" weather={null} openTodos={[]} />
      </div>
    </Demo>
  )
}

function MonthViewDemo() {
  const t = useT()
  const { lang } = useLang()
  const { data } = useBoardSpecimen()
  return (
    <Demo label="« Mois » — la grille du mois et son panneau de journée. Elle va chercher son propre mois (MONTH_KEY, sans sondage : d'où la porte « Réessayer » de LoadError, la seule qu'elle ait). Elle a longtemps été importée STATIQUEMENT par le babillard derrière un sélecteur qu'il n'ouvre pas ; la rendre paresseuse avec « Année » a fait fondre le chunk d'entrée de 430 à 340 Ko.">
      <BoardLensNote />
      <div className="devkit__lens">
        <MonthView members={data?.members ?? []} lang={lang} t={t} todayDay={todayLocalDay()} />
      </div>
    </Demo>
  )
}

function YearViewDemo() {
  const t = useT()
  const { lang } = useLang()
  return (
    <Demo label="« L'année » — douze mini-mois. Toucher un mois ouvre « Mois » sur SA première journée (jamais un décalage : le mois affiché se dérive de la journée choisie, et un décalage pourrait le contredire).">
      <BoardLensNote />
      <div className="devkit__lens">
        <YearView lang={lang} t={t} todayDay={todayLocalDay()} onOpenMonth={() => {}} />
      </div>
    </Demo>
  )
}

function RoutinesTabDemo() {
  const t = useT()
  const help = useHelpMode(ROUTINES_HELP, (k) => (k === 'card' ? t.nav.routines : k))
  return (
    <Demo label="L'aperçu des routines dans Maison : les cartes groupées par moment de la journée, le moment COURANT remonté en tête — le même classement (todRank) que le sélecteur bambin et l'écran de veille, pour que les trois surfaces ne se contredisent jamais. Un indice, pas une barrière : un moment vide ne s'affiche pas, rien ne se cache.">
      <BoardLensNote />
      <div className="devkit__lens">
        <RoutinesTab help={help} />
      </div>
    </Demo>
  )
}

// A board lens with nothing behind it renders an empty shell, and that reads as a broken
// specimen rather than an honest empty state — so say which switch fills it.
function BoardLensNote() {
  return (
    <p className="mono" style={{ color: 'var(--ink-soft)', margin: '0 0 .5rem' }}>
      Vide ? C’est que la maisonnée n’a rien aujourd’hui — bascule « Données : Exemple »
      dans la barre du haut.
    </p>
  )
}

// The shared « pick a face » sheet. Opens on a tap like it does in the app, and the
// third face carries a presence dot so the calm boolean accent is visible here.
function FaceSheetDemo() {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<string | null>(null)
  // The SAME stand-ins the MemberSwitcher / FaceSelect / MemberPicker specimens use,
  // plus a presence dot on the child face so the calm boolean accent
  // (« un mot t'attend ») is visible here without inventing a second fixture.
  const faces = DEMO_MEMBERS.map((m) => ({ id: m.id, name: m.displayName, colour: m.colour, dot: m.isChild }))
  const picked = faces.find((f) => f.id === value)
  return (
    <>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>
        Ouvrir la feuille des visages
      </button>
      <p className="mono" style={{ color: 'var(--ink-soft)', margin: '.5rem 0 0' }}>
        {picked ? `visage : ${picked.name}` : 'visage : Maisonnée (tout le monde)'}
      </p>
      <FaceSheet
        open={open}
        onClose={() => setOpen(false)}
        faces={faces}
        value={value}
        onChange={setValue}
        allLabel="Toute la maisonnée"
        ariaLabel="Qui es-tu ?"
      />
    </>
  )
}

// « Mettre sur un jour » : a slot, then a day. Both halves are controlled, so the
// specimen owns the state and shows the pick coming back out.
function MealPlanPickerDemo() {
  const { lang } = useLang()
  const [slot, setSlot] = useState<MealSlot>('supper')
  const [picked, setPicked] = useState<number | null>(null)
  // The REAL window builder every planning surface uses — not a hand-rolled seven days.
  // It steps by local calendar days, which is the whole reason it exists (a fixed 86 400
  // lands a DST day at 23:00/01:00 and the picked date then matches nothing).
  const week = useWeekLabeled(todayLocalDay(), 7, lang)
  return (
    <>
      <Demo label="Le picker « place ceci sur la semaine », partagé par le « Planifier » de la fiche recette et le « Mettre sur un jour » du bassin d'idées — mêmes libellés, même vocabulaire de créneaux que la feuille Gérer, qui est le format de référence.">
        <MealPlanPicker slot={slot} onSlot={setSlot} week={week} onPickDay={setPicked} />
        <p className="mono" style={{ color: 'var(--ink-soft)', margin: '.5rem 0 0' }}>
          créneau : {slot}
          {picked ? ` · jour choisi : ${week.find((w) => w.date === picked)?.label ?? picked}` : ' · aucun jour choisi'}
        </p>
      </Demo>
      <Demo label="`band` : le même picker en surface encastrée, la variante utilisée dans le pied du modal recette (l'autre, en ligne, convient sous une puce dans la liste d'idées).">
        <MealPlanPicker slot={slot} onSlot={setSlot} week={week} onPickDay={setPicked} band />
      </Demo>
    </>
  )
}

function Boom(): ReactNode {
  throw new Error('Démo : un composant a planté.')
}
function BoundaryDemo() {
  const [armed, setArmed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  if (!armed) {
    return (
      <button type="button" className="btn btn--danger btn--sm" onClick={() => setArmed(true)}>
        Déclencher l'erreur
      </button>
    )
  }
  return (
    <div style={{ maxHeight: 360, overflow: 'auto' }}>
      <ErrorBoundary key={attempt}>
        <Boom />
      </ErrorBoundary>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        style={{ marginTop: '0.6rem' }}
        onClick={() => {
          setArmed(false)
          setAttempt((a) => a + 1)
        }}
      >
        Réinitialiser
      </button>
    </div>
  )
}

// « Données : Réelles | Exemple ». While on, every /api/* GET answers from the e2e
// fixtures and writes go nowhere — so a card that fetches its OWN data (the departure
// card, « À régler », the month grid) can finally be looked at in the gallery. Both
// edges invalidate every query, so flipping the switch re-reads through the new source
// instead of leaving whatever was cached on screen (which would silently show the real
// household under a toolbar claiming « Exemple », the worst of both).
function useFixtures(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false)
  const qc = useQueryClient()
  useEffect(() => {
    if (!on) return
    let restore: (() => void) | null = null
    let cancelled = false
    void loadFixtureRoutes().then((routes) => {
      // null = a production build, where the fixtures are compiled out entirely.
      if (cancelled || !routes) return
      restore = installFixtureFetch(routes)
      void qc.invalidateQueries()
    })
    return () => {
      cancelled = true
      restore?.()
      void qc.invalidateQueries()
    }
  }, [on, qc])
  return [on, setOn]
}

const TaskListSpecimen = lazy(() => import('../components/tasks/TaskSpecimens').then((m) => ({ default: m.TaskListSpecimen })))
const SubjectTasksSpecimen = lazy(() => import('../components/tasks/TaskSpecimens').then((m) => ({ default: m.SubjectTasksSpecimen })))
const SubjectPickerSpecimen = lazy(() => import('../components/tasks/TaskSpecimens').then((m) => ({ default: m.SubjectPickerSpecimen })))
const RotationFieldSpecimen = lazy(() => import('../components/tasks/TaskSpecimens').then((m) => ({ default: m.RotationFieldSpecimen })))

export function DevKit() {
  const t = useT()
  const { lang, setLang } = useLang()
  const { surface, setSurface } = useSurface()
  const { audience, setAudience, locked } = useAudience()
  const [theme, setThemeMirror] = useState<Theme>(() => getTheme())
  const [query, setQuery] = useState('')
  const [fixtures, setFixtures] = useFixtures()

  // Live state for the interactive specimens.
  const [text1, setText1] = useState('')
  const [text2, setText2] = useState('Macaroni chinois')
  const [text3, setText3] = useState('')
  const [demoAdvanced, setDemoAdvanced] = useState(false)
  const [search1, setSearch1] = useState('')
  const [search2, setSearch2] = useState('')
  const [comboVal, setComboVal] = useState('')
  const [cfDemo, setCfDemo] = useState<ContactCoreValue>(EMPTY_CONTACT_CORE)
  const [tagDemo, setTagDemo] = useState('')
  const [color, setColor] = useState<string>(PALETTE[0] ?? '')
  const [cards, setCards] = useState(['toilette', 'rince', 'pyjama'])
  const [recur, setRecur] = useState<RecurValue | null>({ freq: 'weekly', interval: 1, weekdays: [3] })
  const [lead, setLead] = useState<number | null>(10800)
  const [chipOn, setChipOn] = useState<string[]>(['préféré'])
  const [chipExpanded, setChipExpanded] = useState(false)
  const [subtab, setSubtab] = useState<'meals' | 'pantry' | 'recipes'>('meals')
  const [miniTab, setMiniTab] = useState<'aa' | 'coll'>('aa')
  const [face, setFace] = useState<string | null>(null)
  const [picks, setPicks] = useState<string[]>([])
  const [emoji, setEmoji] = useState('⭐')
  const [look, setLook] = useState<LookValue>({ icon: null, colour: null })
  const [subjectLook, setSubjectLook] = useState<LookValue>({ icon: '🏡', colour: PALETTE[3] ?? null })
  const [tags, setTags] = useState(['rapide', 'végé'])
  const [modalOpen, setModalOpen] = useState(false)
  const confirmDialog = useConfirm()
  const [confirmSaid, setConfirmSaid] = useState('')
  const [familyShareOpen, setFamilyShareOpen] = useState(false)
  const [voyageShareOpen, setVoyageShareOpen] = useState(false)
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [drawChoiceOpen, setDrawChoiceOpen] = useState(false)
  const [readReviewOpen, setReadReviewOpen] = useState(false)
  // The same photo specimen as the LAST-RESORT read: the AI quota spent, the phone's
  // engine read the card poorly, kept anyway and said loudly (report.weakRead).
  const [readReviewWeak, setReadReviewWeak] = useState(false)
  // The same panel with a PAGE-TEXT source (a link the AI organised) + « Guider l'IA ».
  const [readReviewTextOpen, setReadReviewTextOpen] = useState(false)
  const [drawChoiceMode, setDrawChoiceMode] = useState<DrawEditMode | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [askSheetOpen, setAskSheetOpen] = useState(false)
  const voice = useVoiceInput(setText3, { continuous: true, split: true })
  // « Joindre » specimen — the hook must run at component top level (rules of hooks);
  // its `attachButton` / `panel` are plain nodes the entry below renders.
  const [memoText, setMemoText] = useState('')
  const memoDemo = useMemoAttach({ drawDraftId: 'devkit' })
  const [dragPills, setDragPills] = useState(['Rapide', 'Végé', 'Souper', 'Dessert'])
  // Live state for the ActionMenu's stateful (radio / checkbox) rows, so the ✓
  // column can be seen moving in the gallery rather than described.
  const [menuByAisle, setMenuByAisle] = useState(false)
  const [menuTags, setMenuTags] = useState(false)
  // CardDeckEditor specimen: a 3-card deck + parallel clip/photo arrays (#17 A/C),
  // kept length-locked to the deck by the editor itself (alignSide).
  const [deck, setDeck] = useState<DeckCard[]>([
    { icon: '🪥', label: 'Brosser les dents', seconds: 120 },
    { icon: '👕', label: "S'habiller" },
    { icon: '🛏️', label: 'Au lit' },
  ])
  function moveDragPill(from: number, to: number) {
    if (from < 0 || to < 0 || from >= dragPills.length || to >= dragPills.length) return
    setDragPills((ps) => {
      const next = [...ps]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
  }
  const dragPillDnd = usePointerDnd({
    onDrop: (from, to) => moveDragPill(Number(from), Number(to)),
    canDrop: (from, to) => from !== to,
  })
  const icons = Object.keys(PIP_ICONS) as IconName[]
  // The WidgetGrid specimen renders THIS device's real card sizes, so the gallery shows
  // whatever the wall is actually set to (lib/boardCards).
  const devPrefs = useBoardCards()

  const toggleChip = (k: string) => setChipOn((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))

  // The catalogue. Order within a category is the reading order.
  const entries: Entry[] = [
    {
      cat: 'Affichage',
      name: 'BoardLayoutSection',
      file: 'components/operator/boardLayout.tsx',
      kw: 'board cards show hide reorder disposition babillard layout per-device',
      render: () => <BoardLayoutSection />,
    },
    {
      cat: 'Fondations',
      name: 'WidgetGrid · CardSlot',
      file: 'components/board/WidgetGrid.tsx, components/board/CardSlot.tsx',
      kw: 'board grid masonry widget span row size colonnes babillard disposition carte slot',
      render: () => (
        <>
          <Demo label="the board's layout engine — CSS Grid over an 8px row ruler, spans measured per card">
            {/* Sizes come from THIS device's real prefs (lib/boardCards), so the demo shows
                whatever the wall is actually set to. `editing` is off: no writes from here. */}
            <WidgetGrid zone="grid" maxCols={3}>
              {(['today', 'upcoming', 'autoCard'] as BoardCardId[]).map((id) => (
                <CardSlot key={id} id={id} zone="grid">
                  <div className="bento">
                    <b>{id}</b>
                    <p className="mono" style={{ color: 'var(--ink-soft)', margin: '.4rem 0 0' }}>
                      span {String(cardSize(devPrefs, id))}
                    </p>
                  </div>
                </CardSlot>
              ))}
            </WidgetGrid>
          </Demo>
          <Demo label="why the span formula has a gap term">
            <p className="mono" style={{ color: 'var(--ink-soft)', margin: 0 }}>
              A card spanning N rows also covers the N−1 gaps between them, so span ={' '}
              ceil((h + gap) / (row + gap)). Drop the gap term and tall cards clip their last line.
              The edit chrome (⠿ grip, ✕, size chip) only appears when a WidgetGrid is `editing` —
              hold a card on /board to see it.
            </p>
          </Demo>
        </>
      ),
    },
    // ── Inputs ──────────────────────────────────────────────────────────
    {
      cat: 'Saisie',
      name: 'Segmented',
      file: 'components/Segmented.tsx',
      kw: 'segmented radiogroup radio choix valeur mode bascule picker',
      render: () => <SegmentedDemo />,
    },
    {
      cat: 'Saisie',
      name: 'Field',
      file: 'components/Field.tsx',
      kw: 'field champ label étiquette libellé hint indice error erreur inline formulaire form',
      render: () => (
        <>
          <Demo label="THE labelled field (2026-11-05, solidify 3.1): label above a native control (as='label', tapping the words focuses it); hint under it; error as a StatusMessage line. Six hand-rolled shapes folded onto it (cf__field, li-edit__field, operator__field, voyage-form__label, recur__row, field).">
            <Field label="Nom" hint="Comme on l’appelle à la maison.">
              <input className="input" placeholder="Camille" />
            </Field>
            <Field label="Courriel" error="Ce courriel n’a pas l’air complet.">
              <input className="input" defaultValue="marc@" />
            </Field>
          </Demo>
          <Demo label="inline — label beside the control (the old recur__row): the label keeps its width, the control flexes; a date input keeps its intrinsic minimum (misc.css).">
            <Field inline className="mono" label="Rappel">
              <select className="input">
                <option>Au moment même</option>
                <option>1 semaine avant</option>
              </select>
            </Field>
          </Demo>
          <Demo label="as='div' — a COMPOSED control (buttons inside): a <label> around it would nest interactives; the words name the control through htmlFor.">
            <Field as="div" label="Picto" inline>
              <ChipGroup>
                <Chip selected>🍎</Chip>
                <Chip>🥕</Chip>
              </ChipGroup>
            </Field>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'TimeField',
      file: 'components/TimeField.tsx',
      kw: 'time heure horaire minutes 24 h am pm select champ',
      render: () => <TimeFieldDemo />,
    },
    {
      cat: 'Saisie',
      name: 'EditField',
      file: 'components/EditField.tsx',
      kw: 'input add edit voice mic champ ajouter',
      render: () => (
        <>
          {/* A labeled submit makes the row a COMPOSER: under 30rem of container the
              box takes the whole line and the button drops beneath it (fields.css,
              « A labeled CTA never squeezes the text »). Narrow the window to see it. */}
          <Demo label="add (labeled submit → its own line under 30rem)">
            <EditField
              value={text1}
              onChange={setText1}
              onSubmit={() => setText1('')}
              submitLabel={t.common.add}
              submitLeadingIcon="plus-bold"
              submitVariant="primary"
              placeholder="Ajouter un article…"
            />
          </Demo>
          <Demo label="rename (icon submit + cancel)">
            <EditField
              value={text2}
              onChange={setText2}
              onSubmit={() => {}}
              onCancel={() => setText2('Macaroni chinois')}
              clearable={false}
              ariaLabel={t.common.edit}
            />
          </Demo>
          <Demo label="voice (continuous mic in the box)">
            <EditField
              value={text3}
              onChange={setText3}
              onSubmit={() => setText3('')}
              submitLabel={t.common.add}
              voice={voice}
              placeholder={voice.listening ? t.capture.listening : 'Parler ou écrire…'}
            />
          </Demo>
          <Demo label="leadingIcon (a quiet glyph inside the box)">
            <EditField
              value={text1}
              onChange={setText1}
              onSubmit={() => setText1('')}
              submitLabel={t.common.add}
              submitLeadingIcon="plus-bold"
              submitVariant="primary"
              leadingIcon="carrot-bold"
              placeholder="Il en manque…"
            />
          </Demo>
          <Demo label="trailing (a small action beside the submit — Liste's flyer magnifier)">
            <EditField
              value={text1}
              onChange={setText1}
              onSubmit={() => setText1('')}
              submitLabel={t.common.add}
              submitLeadingIcon="plus-bold"
              submitVariant="primary"
              placeholder="Ajouter un article…"
              trailing={
                <button type="button" className="edit-field__icon-btn" aria-label={t.shop.browse} title={t.shop.browse}>
                  <Icon name="magnifying-glass-bold" size={17} />
                </button>
              }
            />
          </Demo>
          <Demo label="limit (soft cap — type past 40 to see the warning; the submit waits)">
            <EditField
              value={text3}
              onChange={setText3}
              onSubmit={() => setText3('')}
              submitLabel={t.common.add}
              submitLeadingIcon="plus-bold"
              submitVariant="primary"
              limit={40}
              placeholder="Écris une longue phrase…"
            />
          </Demo>
          <Demo label="row editor (leading + reorder + delete)">
            {cards.map((c, i) => (
              <EditField
                key={i}
                value={c}
                onChange={(v) => setCards((cs) => cs.map((x, idx) => (idx === i ? v : x)))}
                clearable={false}
                leading={<span className="dnd-grip mono" style={{ padding: '0 4px' }}>⠿</span>}
                reorder={{
                  onUp: () => setCards((cs) => swap(cs, i, i - 1)),
                  onDown: () => setCards((cs) => swap(cs, i, i + 1)),
                  upDisabled: i === 0,
                  downDisabled: i === cards.length - 1,
                }}
                onDelete={() => setCards((cs) => cs.filter((_, idx) => idx !== i))}
              />
            ))}
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'useMemoAttach',
      file: 'components/MemoAttach.tsx',
      kw: 'memo attach joindre trombone paperclip vocal audio dessin drawing photo pièce jointe',
      render: () => (
        <>
          <Demo label="« Joindre » — the 📎 inside the box; chips unfold below, one memo per note">
            <EditField
              value={memoText}
              onChange={setMemoText}
              onSubmit={() => {
                setMemoText('')
                memoDemo.reset()
              }}
              submitLabel={t.common.add}
              submitLeadingIcon="plus-bold"
              submitVariant="primary"
              placeholder="Écris une note…"
              busy={memoDemo.busy}
              allowEmpty={!!memoDemo.draft}
              boxActions={memoDemo.attachButton}
            >
              {memoDemo.panel}
            </EditField>
          </Demo>
          <p className="mono" style={{ opacity: 0.7 }}>
            The audio clip wears <code>waveform-bold</code>, never the field's dictation mic — recording a memo and
            speaking your text are different acts. Text + attachment go in ONE write (<code>memo.body</code> spreads
            into the host's POST); R2 unbound hides the 📎 and the text-only path still works.
          </p>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'AislePicker',
      file: 'components/AislePicker.tsx',
      kw: 'aisle allée grocery list sort override select épicerie magasin classer',
      render: () => (
        <>
          <Demo label="set a grocery item's store aisle (override, keyed by item name)">
            <AislePicker text="Lait 2%" />
          </Demo>
          <Demo label="compact — icon-only face (quick-add row); tap the pip for the full list">
            <AislePicker text="Pain tranché" compact className="qa__aisle" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'ModeToggle',
      file: 'components/ModeToggle.tsx',
      kw: 'mode simple avancé advanced toggle engrenage gear réglage face liste notes',
      render: () => (
        <>
          <Demo label="SIMPLE — the default face; the name says where the next tap goes">
            <ModeToggle
              advanced={false}
              onToggle={() => setDemoAdvanced(!demoAdvanced)}
              toSimple="Mode simple"
              toAdvanced="Mode avancé — modifier et supprimer sur chaque ligne"
            />
          </Demo>
          <Demo label="AVANCÉ, tinted per section — Notes teal, La liste marigold">
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
              <ModeToggle advanced onToggle={() => {}} toSimple="Mode simple" toAdvanced="Mode avancé" tint="var(--teal-deep)" />
              <ModeToggle advanced onToggle={() => {}} toSimple="Mode simple" toAdvanced="Mode avancé" tint="var(--marigold-deep)" />
            </div>
          </Demo>
          <Demo label="live — tap it">
            <ModeToggle
              advanced={demoAdvanced}
              onToggle={() => setDemoAdvanced(!demoAdvanced)}
              toSimple="Revenir au mode simple"
              toAdvanced="Passer au mode avancé"
              tint="var(--marigold-deep)"
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'SearchField',
      file: 'components/SearchField.tsx',
      kw: 'search chercher recherche loupe magnifier filtre filter query collapsible',
      render: () => (
        <>
          <Demo label="always open (the notes board — search IS the page's other job)">
            <SearchField value={search1} onChange={setSearch1} placeholder="Chercher une note…" ariaLabel="Chercher une note" />
          </Demo>
          <Demo label="size='sm' (inside a picker) · onSubmit (Enter asks — the keyboard says « rechercher »). 2026-11-05: the five raw search inputs (emoji picker, guide, circulaires, ajout rapide, recherche) folded onto these; `babillard/search-input` (lint) refuses a new raw type='search'.">
            <SearchField size="sm" value={search1} onChange={setSearch1} onSubmit={() => {}} placeholder="Chercher un emoji…" ariaLabel="Chercher un emoji" />
          </Demo>
          <Demo label="collapsible — a loupe until tapped, then the field takes the row (the recipe book)">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <SearchField
                collapsible
                value={search2}
                onChange={setSearch2}
                placeholder="Chercher une recette…"
                ariaLabel="Chercher une recette"
              />
              <SubTabs
                size="mini"
                options={[
                  { key: 'aa', label: 'Aa' },
                  { key: 'coll', label: '', icon: 'stack-bold', ariaLabel: 'Collections' },
                ]}
                value={miniTab}
                onSelect={setMiniTab}
                ariaLabel="Démo affichage"
              />
            </div>
          </Demo>
          <p className="mono devkit__hint">
            Collapsible collapses again only when it loses focus EMPTY — a live query always keeps the
            field (and the reason the list below is narrowed) on screen. Escape clears + closes. The
            collapsed face is a real button, so it's tab + Enter reachable, never tap-only.
          </p>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'CopyButton',
      file: 'components/CopyButton.tsx',
      kw: 'copy copier copie clipboard presse-papiers coller paste partager lien message virement',
      render: () => (
        <>
          <Demo label="the default — the confirmation STAYS, because you left the page to paste">
            <CopyButton text="Hypotheque 13 27 aout renflou 2000" label="Copier le message" copiedLabel="Copié !" />
          </Demo>
          <Demo label="ghost + an idle glyph, for a link beside other controls">
            <CopyButton
              text="https://babillard.example/partage/abc123"
              label="Copier le lien"
              copiedLabel="Copié !"
              icon="link-bold"
              variant="ghost"
            />
          </Demo>
          <p className="mono devkit__hint">
            No timer: the word stays until the TEXT changes. A toast fires while the bank app (or
            flipp.com) covers this page and is gone before you look back — the reason CashierMode
            already kept its own word under the button. If the clipboard is missing or refuses (iOS
            outside a gesture, an insecure origin), the text appears in a read-only field that selects
            itself on focus, so the copy is still possible by hand.
          </p>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'EntityCombobox',
      file: 'components/EntityCombobox.tsx',
      kw: 'combobox select searchable pick free text recette reste choisir liste déroulante search',
      render: () => {
        // The unified "search + pick an existing thing + free-text" field. One box
        // filters a grouped dropdown (recipes / leftovers…); pick a row to link it,
        // or just type and submit. Replaces the old "type here OR toggle a list" split.
        const opts: ComboOption<string>[] = [
          {
            id: 'r1',
            label: 'Macaroni chinois',
            data: 'r1',
            group: 'Recettes',
            icon: 'book-open-bold',
            iconColor: 'var(--berry-deep)',
            keywords: ['pâtes', 'boeuf'],
            badge: <span className="combobox__badge is-ready mono">Prêt</span>,
            // iconTo: the picto is a pointer shortcut to the thing (hidden from Tab + AT)
            iconTo: '/kitchen',
            iconToLabel: 'Ouvrir la recette',
          },
          {
            id: 'r2',
            label: 'Pâté chinois',
            data: 'r2',
            group: 'Recettes',
            icon: 'book-open-bold',
            iconColor: 'var(--berry-deep)',
            badge: <span className="combobox__badge mono">il manque 2</span>,
          },
          {
            id: 'l1',
            label: 'Reste de spaghetti',
            data: 'l1',
            group: 'Restants',
            icon: 'arrow-counter-clockwise-bold',
            iconColor: 'var(--terracotta-deep)',
          },
          // `hint` — a faint second line naming what the option CONTAINS, for options
          // that expand into several things when picked (a todo template instantiates
          // a whole checklist). Clamped to two lines; the badge holds the true total.
          {
            id: 't1',
            label: 'Avant de partir',
            data: 't1',
            group: 'Modèles :',
            icon: 'check-square-bold',
            hint: 'Clés · Portefeuille · Bouteille d’eau · Manteau · +2',
            badge: <span className="combobox__badge mono">6</span>,
          },
        ]
        // typeaheadOnly: suggestions appear ONLY while typing a match (no caret,
        // no open-on-focus) — for fields whose values already show elsewhere
        // (the recipe-tag chips), as a "did you mean this existing one?" guard.
        const tagOpts: ComboOption<string>[] = ['végé', 'rapide', 'réconfort', 'sans gluten'].map((tg) => ({
          id: tg,
          label: tg,
          data: tg,
        }))
        return (
          <>
            <Demo label="search + pick + free-text (grouped recipes / leftovers)">
              <EntityCombobox
                value={comboVal}
                onChange={setComboVal}
                options={opts}
                onSelect={(o) => setComboVal(o.label)}
                onSubmit={() => setComboVal('')}
                submitLabel={t.kitchen.setMeal}
                placeholder={t.kitchen.plan}
                noMatchLabel={t.combo.noMatch}
              />
            </Demo>
            <Demo label="typeaheadOnly (tag entry — suggests only while typing, e.g. « vé »)">
              <EntityCombobox
                value={tagDemo}
                onChange={setTagDemo}
                options={tagOpts}
                onSelect={(o) => setTagDemo(o.label)}
                onSubmit={() => setTagDemo('')}
                submitIcon="plus-bold"
                placeholder={t.recipes.tagAdd}
                ariaLabel={t.recipes.tagAdd}
                typeaheadOnly
              />
            </Demo>
          </>
        )
      },
    },
    {
      cat: 'Saisie',
      name: 'ContactFields',
      file: 'components/cercle/ContactFields.tsx',
      kw: 'cercle person contact form fields name birthday gender address intake fiche identité champs',
      render: () => (
        // The shared identity field cluster (name parts, birthday, gender, optional
        // phone/email/address). Used by the cercle ContactForm AND the relative-facing
        // intake form (/intake) so both show the exact same fields.
        <>
          <Demo label="full (self card — names, birthday, gender, contact, address)">
            <div className="cf">
              <ContactFields value={cfDemo} onChange={(p) => setCfDemo((c) => ({ ...c, ...p }))} />
            </div>
          </Demo>
          <Demo label="compact (a household member — names, birthday, gender only)">
            <div className="cf">
              <ContactFields
                value={cfDemo}
                onChange={(p) => setCfDemo((c) => ({ ...c, ...p }))}
                showContact={false}
                showAddress={false}
              />
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'ColorPicker',
      file: 'components/ColorPicker.tsx',
      kw: 'couleur swatch pastille taken déjà utilisée distinct membre',
      render: () => (
        <>
          <Demo label="palette dots">
            <ColorPicker value={color} onChange={setColor} label="Couleur" />
          </Demo>
          <Demo label="taken — colours worn by another member (plus the Maisonnée inks) show a hollow ring">
            <ColorPicker
              value={color}
              onChange={setColor}
              label="Couleur"
              taken={PALETTE.filter((_, i) => i === 1 || i === 3)}
              takenLabel="déjà utilisée"
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'MemberSwitcher',
      file: 'components/MemberSwitcher.tsx',
      kw: 'membre face visage maisonnée household pick profile switcher aujourd’hui board notes cercle',
      render: () => (
        // The shared "pick-a-face" row from the board's "Aujourd'hui" header, now
        // controlled + identity-agnostic — also the « Le cercle » Notes "whose notes"
        // picker. Map any member shape to {id,name,colour,photoUrl} at the call site.
        <Demo label="Maisonnée + member faces — re-tap the active face to clear">
          <MemberSwitcher
            faces={DEMO_MEMBERS.map((m) => ({ id: m.id, name: m.displayName, colour: m.colour }))}
            value={face}
            onChange={setFace}
            allLabel="Maisonnée"
            ariaLabel="Choisir une personne"
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'MemberPicker',
      file: 'components/MemberPicker.tsx',
      kw: 'membre face multi rotation corvée passagers owners routine pick multiple ordinal turn order',
      render: () => (
        // The MULTI-select sibling of MemberSwitcher — tap several faces (chore rotation,
        // event passengers, a pet's owners). `ordinals` shows the 1-based turn order.
        <Demo label="Multi-pick faces — ordinals show the rotation turn order">
          <MemberPicker
            faces={DEMO_MEMBERS.map((m) => ({ id: m.id, name: m.displayName, colour: m.colour }))}
            values={picks}
            onToggle={(id) => setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
            ariaLabel="Choisir des personnes"
            ordinals
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'FormFooter',
      file: 'components/FormFooter.tsx',
      kw: 'form footer save cancel delete enregistrer annuler supprimer commit bar edit form',
      render: () => (
        // The shared commit bar for every edit form: Save (primary) + Cancel, with an
        // optional destructive Delete separated to the left. saveType='button' here (no <form>).
        <Demo label="Save + Cancel + a separated Delete">
          <FormFooter
            saveLabel="Enregistrer"
            saveType="button"
            onSave={() => {}}
            onCancel={() => {}}
            onDelete={() => {}}
            deleteLabel="Supprimer"
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'EmojiPicker',
      file: 'components/EmojiPicker.tsx',
      kw: 'emoji picto glyph pick palette routine carnet card icon tap grid search recherche champ field',
      render: () => (
        // The shared tap-to-pick emoji control — a routine card, a carnet, anything.
        // Controlled: value highlighted, onSelect returns the glyph. Search filters by
        // keyword (« eau », « outil »). EmojiField is the compact tap-to-open trigger.
        <>
          <Demo label="EmojiField — tap the glyph to open the searchable picker (big surface)">
            <EmojiField value={emoji} onSelect={setEmoji} ariaLabel="Choisir un emoji" fallback="📦" />
          </Demo>
          <Demo label="EmojiPicker inline — search + broad shared set, scrollable">
            <EmojiPicker value={emoji} onSelect={setEmoji} ariaLabel="Choisir un emoji" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'LookPicker',
      file: 'components/LookPicker.tsx',
      kw: 'allure look icône icon couleur colour tâche sujet carnet animal hériter inherit suggestion',
      render: () => (
        // THE look control of every task and subject form (0148). A task inherits (« Comme le
        // sujet » leads the colour row); a subject is the source, with its kind's glyph.
        <>
          <Demo label="a task: inherits its subject until it picks, and suggests from the title">
            <LookPicker value={look} onChange={setLook} suggest="🍂" inherit={{ label: 'Comme le sujet', icon: '🏠', colour: PALETTE[3] ?? null }} defaultOpen />
          </Demo>
          <Demo label="a subject (a carnet, a pet): a real colour, the kind glyph when no icon">
            <LookPicker value={subjectLook} onChange={setSubjectLook} fallbackIcon="📦" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'EffortDots',
      file: 'components/EffortDots.tsx',
      kw: 'effort points dots tâche task trouver quoi faire finder simple gros radiogroup EffortField EffortMark',
      render: () => <EffortDemo />,
    },
    {
      cat: 'Saisie',
      name: 'TaskForm',
      file: 'components/forms/TaskForm.tsx',
      kw: 'tâche task formulaire form unique one titre title quand qui sur quoi effort allure notes budget récurrence rotation todo corvée entretien projet',
      render: () => (
        // THE ONE TASK FORM (phase 4): a title, then every layer folded one tap away. Its save
        // routes by the layers filled (lib/taskTarget) — it writes for real, like every form here.
        <Demo label="a new task: one field; Quand ? · Qui ? · Sur quoi ? · Allure · Effort · Notes, each one tap away">
          <TaskForm onSaved={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'FaceSelect',
      file: 'components/FaceSelect.tsx',
      kw: 'membre face visage maisonnée household pick profile chip collapsed sheet tap aujourd’hui board cercle notes mobile',
      render: () => (
        // The COLLAPSED sibling of MemberSwitcher: a chip that opens a face-pick sheet
        // on tap — the board's "Aujourd'hui" mobile pattern, controlled. Use the row on
        // a kiosk, this chip on mobile (Le cercle does exactly that). Same value/onChange.
        <Demo label="Collapsed pick-a-face chip — tap to open the faces sheet">
          <FaceSelect
            faces={DEMO_MEMBERS.map((m) => ({ id: m.id, name: m.displayName, colour: m.colour }))}
            value={face}
            onChange={setFace}
            allLabel="Maisonnée"
            ariaLabel="Choisir une personne"
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'GroupForm',
      file: 'components/cercle/GroupForm.tsx',
      kw: 'cercle groupe nom type couleur créer modifier group name kind colour',
      render: () => (
        // The name + kind + colour editor for a « Le cercle » named group — shared by
        // the create flow and the inline edit on a group header.
        <Demo label="name + kind + colour — create / edit a Cercle group">
          <GroupForm submitLabel={t.cercle.addGroup} onSubmit={() => {}} onCancel={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'ShareModal',
      file: 'components/ShareModal.tsx',
      kw: 'partager share link lien qr copy revoke snapshot recipe recette generic sheet',
      render: () => (
        // The generic share sheet: Modal + copy-flip + « Partager via… » + QR. onCreate
        // mints the link (here a stub); the family/voyage/recipe sheets wrap it. Below
        // the link block, children hold a roster or a revoke ledger.
        <Demo label="generic share sheet — mint a link, copy, QR (onCreate is a stub here)">
          <button className="btn" onClick={() => setShareModalOpen(true)}>
            {t.shareLink.action}
          </button>
          <ShareModal
            open={shareModalOpen}
            onClose={() => setShareModalOpen(false)}
            title={`${t.shareLink.action} · Macaroni chinois`}
            intro={t.shareLink.recipeIntro}
            linkHint={t.shareLink.linkHint}
            onCreate={async () => ({ url: `${location.origin}/partage/DEMOshareId` })}
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'FamilyShareModal',
      file: 'components/cercle/FamilyShareModal.tsx',
      kw: 'cercle famille partager lien qr share family link revoke import household',
      render: () => (
        // « Partager une famille » — mint a share link (+ QR) to hand a family to a
        // friend on their own account, and revoke active shares. The recipient merges
        // it via /cercle/import (FamilyImportPage). Reuses QrCode + Modal.
        <Demo label="share a family to another account — link + QR + revoke list">
          <button className="btn" onClick={() => setFamilyShareOpen(true)}>
            {t.familyShare.shareFamily}
          </button>
          <FamilyShareModal
            open={familyShareOpen}
            onClose={() => setFamilyShareOpen(false)}
            family={{
              label: 'Famille Tremblay',
              payload: {
                self: { firstName: 'Marc', lastName: 'Tremblay', nickname: '', birthday: null, gender: 'm', email: '', phone: '', address: null, notes: '', photoKey: null },
                household: [{ firstName: 'Léa', lastName: 'Tremblay', nickname: '', birthday: null, gender: 'f', email: '', phone: '', address: null, notes: '', photoKey: null }],
                links: [{ aIndex: 0, bIndex: 1, type: 'spouse' }],
                pets: [],
              },
            }}
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'BusinessForm',
      file: 'components/cercle/BusinessForm.tsx',
      kw: 'cercle business commerce service vendeur vét plombier hôpital carte nom catégorie',
      render: () => (
        // « Le cercle » → Business: add / edit one service card (vet, plumber…) —
        // a simpler ContactForm (no relations/vCard/member link). Isolated from people.
        <Demo label="name + category + reach + notes + card photo — a Business card">
          <BusinessForm onSaved={() => {}} onCancel={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'ConnectPeople',
      file: 'components/cercle/ConnectPeople.tsx',
      kw: 'cercle relier famille lien connect families junction relationship closure',
      render: () => (
        // Connect two people (hence two families) at ONE junction: "X est [lien] de Y".
        // The relationship closure (lib/cercle closedLinks) propagates the rest.
        <Demo label='"X est [lien] de Y" — one link connects two families'>
          <ConnectPeople people={DEMO_PEOPLE} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'PetForm',
      file: 'components/cercle/PetForm.tsx',
      kw: 'cercle animal pet chien chat vétérinaire micropuce gamelle poids gardienne species breed vet weight sitter',
      render: () => (
        // « Le cercle » → Pets: add / edit one animal (PersonKind 'pet') — name, species,
        // breed, birthday, microchip, feeding, sitter notes, a weight log + a VET picked
        // from the Businesses. Mirrors BusinessForm; writes /api/pets, refreshes the cercle.
        <Demo label="name + species + care fields + weight log + vet — a Pet card">
          <PetForm onSaved={() => {}} onCancel={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'CompleteFamilies',
      file: 'components/cercle/CompleteFamilies.tsx',
      kw: 'cercle compléter familles famille groupe lien relative relier checklist approbation completion',
      render: () => (
        // « Le cercle » → Famille: one button that makes a famille-kind group 100%
        // related — precise rung from the link hierarchy where known, a generic kin tie
        // otherwise — behind the shared ReviewChecklist (same flow as the .vcf import).
        <Demo label="Smart-complete a family group, with review-then-apply">
          <CompleteFamilies people={DEMO_PEOPLE} storedLinks={[]} groups={[DEMO_FAMILY_GROUP]} />
        </Demo>
      ),
    },
    {
      cat: 'Voyage',
      name: 'TripNoteCard',
      file: 'components/voyage/TripNoteCard.tsx',
      kw: 'voyage trip note itinéraire info catégorie média carnet de voyage card',
      render: () => (
        // One « Voyage » info/itinerary entry — category glyph + label + text (+ media:
        // a voice memo plays inline, a drawing/photo zooms). Same render across Infos and
        // Itinéraire. `onSave` adds an inline ✏️ edit (PATCH text); `onDelete` a 🗑️.
        <Demo label="a trip note (category + label + text), member-scoped, edit + delete">
          <TripNoteCard
            note={{
              id: 'demo',
              trip_id: 'demo',
              category: 'hotel',
              label: 'Hôtel Le Bonne Entente',
              text: 'Réservation #4471 — arrivée après 15 h, stationnement inclus.',
              media_kind: null,
              media_key: null,
              scene_key: null,
              member_id: null,
              date: null,
              position: 0,
              created_at: 0,
              updated_at: null,
            }}
            who="Les enfants"
            onSave={() => {}}
            onDelete={() => {}}
          />
        </Demo>
      ),
    },
    {
      cat: 'Voyage',
      name: 'SharedPackingList',
      file: 'components/voyage/SharedPackingList.tsx',
      kw: 'voyage partagé shared trip packing bagages valise household maisonnée read-only bag',
      render: () => (
        // « Voyage partagé » → Bagages — per-HOUSEHOLD bags (not per member). This
        // household's section is editable (add / check / rename+move); other households
        // show read-only. Reuses CheckRow + EditField + Avatar + useDeferredRemoval.
        <Demo label="per-household bags — own editable, others read-only">
          <SharedPackingList trip={DEMO_SHARED_TRIP} items={DEMO_SHARED_PACKING} myHouseholdId={DEMO_MY_HOUSEHOLD} />
        </Demo>
      ),
    },
    {
      cat: 'Voyage',
      name: 'VoyageShareModal',
      file: 'components/voyage/VoyageShareModal.tsx',
      kw: 'voyage partagé shared trip invite link qr member household owner reset lien',
      render: () => (
        // « Voyage partagé » → the share sheet — mint an invite link (+ QR), list member
        // households + roles, owner « Réinitialiser le lien ». Leave/dissolve live in the
        // SharedVoyagePage foot, NOT here (the way out never hides behind « Inviter »).
        // Mirrors FamilyShareModal; reuses Modal + QrCode + Avatar + useConfirm.
        <Demo label="invite a household — link + QR + roster">
          <button className="btn" onClick={() => setVoyageShareOpen(true)}>
            {t.sharedVoyage.invite}
          </button>
          <VoyageShareModal
            open={voyageShareOpen}
            onClose={() => setVoyageShareOpen(false)}
            trip={DEMO_SHARED_TRIP}
            myHouseholdId={DEMO_MY_HOUSEHOLD}
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'ReviewChecklist',
      file: 'components/ReviewChecklist.tsx',
      kw: 'review checklist approbation tick select all apply batch vcf import compléter familles modal',
      render: () => (
        // The shared "propose a batch of writes → tick which to keep → apply all or the
        // selection" Modal. Behind the .vcf contact import AND « Compléter les familles ».
        <Demo label="Approve-then-apply a batch of proposed changes">
          <ReviewDemo />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'CercleNotes',
      file: 'components/cercle/CercleNotes.tsx',
      kw: 'cercle famille notes recommandations iOS quick note moi maisonnée self family scope media',
      render: () => (
        // « Les notes »: iOS-Notes-style quick notes scoped to a member ("Moi") or the
        // whole Maisonnée. Reads the live family-notes query (empty here) + the face
        // control to scope by. ONE face (2026-09-04): a "..." on every row, a tap
        // opens the note straight in NoteEditor, and the ＋ FAB (elsewhere in the app)
        // opens a blank one the same way.
        <Demo label="Quick notes scoped to Moi / Maisonnée — tap a row to open it">
          <CercleNotes members={DEMO_MEMBERS} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'SectionAdd',
      file: 'components/SectionAdd.tsx',
      kw: 'section add plus toggle composer header ajouter ＋ open close garde-manger notes todo carte',
      render: () => <SectionAddDemo />,
    },
    {
      cat: 'Saisie',
      name: 'NoteQuickAdd',
      file: 'components/cercle/NoteQuickAdd.tsx',
      kw: 'note rapide quick add composer family notes famille board card plus header memo attach voice drawing photo scope face',
      render: () => (
        // THE one-line family-notes composer (EditField + the 📎 memo attachment), shared by
        // « Les notes » and the board card's header ＋. The scope follows the face passed in:
        // a member id → a personal note, null → a Maisonnée one.
        <>
          <Demo label="Quick « note rapide » composer (one write: text + memo) — the ＋ FAB's long-press sheet">
            <NoteQuickAdd memberId={null} className="card" />
          </Demo>
          {/* LEAN — the board's « Notes (cercle) » card composer: text alone, Enter
              writes it. The mic + 📎 didn't vanish, they live in the ＋ FAB's
              long-press sheet composer (the un-leaned one above). */}
          <Demo label="lean — text only, Enter commits (board card composer)">
            <NoteQuickAdd memberId={null} lean className="card" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'NoteEditor',
      file: 'components/cercle/NoteEditor.tsx',
      kw: 'note editor rich text markdown bold italic strike heading bullet numbered checklist quote full screen cercle famille attachment tiptap prosemirror',
      render: () => (
        // Full-screen iOS-Notes-style editor (#richnotes): Markdown body (bold/italic/
        // strike, headings, bullets/numbered/checklists, quote) + one photo/drawing
        // attachment. No title field — the first line IS the title. Reused for new +
        // modify; auto-saves on close.
        <Demo label="Full-screen rich note editor (Markdown + attachment)">
          <NoteEditorDemo />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'MotComposer',
      file: 'components/mots/MotComposer.tsx',
      kw: 'mot laisse un mot message answering machine fridge member to member recipient voice drawing photo text mots inbox board card face dot',
      render: () => (
        // « Mot » composer (board ＋ « Mot » panel): pick a recipient face (or the whole
        // Maisonnée), then type or record a voice/drawing/photo memo. Since 0142 it lands on
        // the fridge card, shown to its face, with a per-face presence dot while it waits.
        <Demo label="Leave-a-note composer (recipient + text/voice/draw/photo)">
          <MotComposer onDone={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'ScheduleFields',
      file: 'components/mots/ScheduleFields.tsx',
      kw: 'mot plus tard later schedule surface_at date time preset ce soir demain matin week-end reschedule reminder me le rappeler',
      render: () => (
        // The « Plus tard » schedule picker: calm one-tap presets over the native date/time
        // inputs. Shared by MotComposer (« Plus tard ») + the outbox reschedule sheet.
        <Demo label="Schedule presets + date/time (« Plus tard »)">
          <ScheduleFieldsDemo />
        </Demo>
      ),
    },
    {
      cat: 'Cercle',
      name: 'CercleConstellation',
      file: 'components/cercle/CercleConstellation.tsx',
      kw: 'cercle monde world overview islands families groups bridges narrated raconte map constellation vue ensemble big picture toddler',
      render: () => (
        // « Notre monde » — the big-picture overview map: each cluster a coloured
        // island, faces inside, bridges between, all tappable + read aloud, with a
        // « Raconte-moi » guided tour. Rendered here at a fixed height.
        <Demo label="Overview map — islands, faces, bridges, narrated tour">
          <div style={{ height: '60vh' }}>
            <CercleConstellation world={DEMO_WORLD} byKey={DEMO_WORLD_BYKEY} />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Cercle',
      name: 'JoindreRail',
      file: 'components/cercle/JoindreRail.tsx',
      kw: 'cercle joindre reach out phone book quick dial tel mailto call appeler rail frequents urgence mobile',
      render: () => (
        // « Joindre » (A-6) — the quick-dial rail atop Le cercle on mobile: only
        // renders when `useSurface()` is 'mobile' (flip the toolbar surface toggle
        // above to 'mobile' to see it) and hides for a guest / under 2 eligible.
        <Demo label="Quick-dial rail atop Le cercle (mobile surface only)">
          <JoindreRail people={DEMO_JOINDRE_PEOPLE} businesses={DEMO_JOINDRE_BUSINESSES} />
        </Demo>
      ),
    },
    {
      cat: 'Toddler',
      name: 'SeekGame',
      file: 'components/jouer/SeekGame.tsx',
      kw: 'jouer play cherche trouve find-it toddler hear-first game educational decks animals colours food weather faces calm',
      render: () => (
        // « Cherche et trouve » — the hear-first find-it toy (part of the « Jouer »
        // play space). Pick a deck, then "Trouve X !"; right tile → "Bravo !" + a new
        // prompt, anything else just reads its name. No score, no fail (NFR-CALM).
        <Demo label="Find-it toy — pick a deck, then « Trouve X ! »">
          <SeekGame
            decks={buildSeekDecks([], 'fr', { faces: 'Visages', animals: 'Animaux', colors: 'Couleurs', foods: 'Aliments', weather: 'Météo', mix: 'Mélange' })}
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'RecurPicker',
      file: 'components/RecurPicker.tsx',
      kw: 'récurrence freq weekly recurrence',
      render: () => (
        <Demo label="recurrence rule">
          <RecurPicker value={recur} onChange={setRecur} />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'LeadPicker',
      file: 'components/LeadPicker.tsx',
      kw: 'rappel bientôt reminder lead afficher dès soon',
      render: () => (
        <Demo label="reminder lead ('Bientôt')">
          <LeadPicker value={lead} onChange={setLead} />
        </Demo>
      ),
    },

    // ── Foundations ────────────────────────────────────────────────────
    {
      cat: 'Fondations',
      name: 'Contraste (WCAG)',
      file: 'lib/contrastAudit.ts',
      kw: 'contrast contraste wcag aa lisibilite accessibilite nuit night ratio',
      render: () => <ContrastPanel />,
    },
    {
      cat: 'Fondations',
      name: 'Élévation (--shadow-*)',
      file: 'styles/core.css',
      kw: 'shadow ombre elevation depth flottant float relief profondeur',
      render: () => (
        <>
          {/* TWO families, and picking the wrong one is the mistake this page exists
              to prevent. Ask: does the thing SIT on the page, or float ABOVE it? */}
          <Demo label="posé sur la page — ombres chaudes, décalées (le look maison)">
            <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap', padding: '0.5rem 0 1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-sm)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-sm</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-md)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-md</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-lg)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-lg</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-press)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-press</span>
            </div>
            </div>
          </Demo>
          <Demo label="flottant au-dessus — ombres neutres (bulle, fantôme de glisser, coachmark)">
            <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap', padding: '0.5rem 0 1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-float)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-float</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-float-md)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-float-md</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
              <div style={{ width: 84, height: 56, borderRadius: 14, background: 'var(--card)', boxShadow: 'var(--shadow-float-lg)' }} />
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>--shadow-float-lg</span>
            </div>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Boutons (.btn)',
      file: 'styles/core.css',
      kw: 'button primary ghost danger sm',
      render: () => (
        <>
          <Demo label=".btn / --primary / --ghost">
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button className="btn">Défaut</button>
              <button className="btn btn--primary">
                <Icon name="plus-bold" size={18} /> Ajouter
              </button>
              <button className="btn btn--ghost mono">Fantôme</button>
            </div>
          </Demo>
          <Demo label="--sm / --danger / :disabled">
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button className="btn btn--sm">Petit</button>
              <button className="btn btn--danger">
                <InlineIcon name="trash-bold" /> Supprimer
              </button>
              <button className="btn btn--primary" disabled>
                Inerte
              </button>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Cluster · Rail',
      file: 'components/Layout.tsx',
      kw: 'cluster rail row rangée flex wrap scroll overflow débordement boutons layout disposition molette souris hscroll',
      render: () => (
        <>
          <Demo label="Cluster — wrap-safe button row (drops to a second line, never off the right)">
            <Cluster>
              {['Défaut', 'Petit', 'Fantôme', 'Encore'].map((k) => (
                <button key={k} className="btn btn--sm">
                  {k}
                </button>
              ))}
            </Cluster>
          </Demo>
          <Demo label="Cluster fill — buttons grow to share the row, then WRAP (the todo scope row)">
            <Cluster fill>
              <button className="btn btn--primary btn--sm">En tout temps</button>
              <button className="btn btn--sm">Aujourd’hui</button>
              <button className="btn btn--sm">Une date</button>
            </Cluster>
          </Demo>
          <Demo label="Cluster between — pushed to the ends">
            <Cluster justify="between">
              <span className="mono">Titre</span>
              <button className="btn btn--sm">Action</button>
            </Cluster>
          </Demo>
          {/* Rail rides useHScroll (lib/hscroll): its scrollbar is hidden, so without the
              wheel mapping a mouse could never reach whatever sits past the right edge.
              Narrow the window (or scroll the row with a wheel) to see it. */}
          <Demo label="Rail — one line that SCROLLS sideways on overflow (never squishes). Roule la molette dessus : elle défile de côté.">
            <Rail>
              {['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'].map((k) => (
                <button key={k} className="btn btn--sm" style={{ whiteSpace: 'nowrap' }}>
                  {k}
                </button>
              ))}
            </Rail>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Clavier (keyboard fit)',
      file: 'styles/core.css (« Keyboard fit ») + lib/viewportVars.ts',
      kw: 'clavier keyboard osk caché hidden derrière behind caret curseur vvt vvh kb slack scene scène fixe fixed viewport suivi follow pin',
      render: () => (
        <>
          <Demo label="Le contrat — toute surface plein-écran où l’on tape">
            <ul className="lead" style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.35rem' }}>
              <li>
                Être une <code>.scene</code> (FormScene / SceneHead) — sinon poser <code>.vv-fit</code> sur la coquille fixe et{' '}
                <code>.vv-slack</code> sur son défileur.
              </li>
              <li>
                La coquille garde <code>inset: 0</code> ; le contenu rentre dans la bande visible via <code>--vvt</code>/<code>--kb</code>{' '}
                (padding). <code>height: var(--vvh)</code> sous <code>.kb-open</code> est BANNI — la page derrière apparaît dans la bande du
                clavier (keyboard-fit.test.ts le refuse au build).
              </li>
              <li>
                Le défileur reçoit 120px de marge de fin sous <code>.kb-open</code> — sans elle, un curseur sur la DERNIÈRE ligne n’a
                physiquement aucune place pour monter au-dessus du clavier.
              </li>
              <li>Le suivi du curseur (pin à l’ouverture + follow à la frappe) est global — lib/viewportVars, rien à câbler par champ.</li>
              <li>Diagnostic sur appareil : Réglages ▸ Système ▸ Appareils & accès — « Activer le diagnostic clavier » (ou ?kbdebug=1).</li>
            </ul>
          </Demo>
          <Demo label="Simuler le clavier (5 s) — pose .kb-open + --kb: 336px sur toute l’app">
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => {
                const r = document.documentElement
                r.classList.add('kb-open')
                r.style.setProperty('--kb', '336px')
                setTimeout(() => {
                  r.classList.remove('kb-open')
                  r.style.removeProperty('--kb')
                }, 5000)
              }}
            >
              Simuler .kb-open
            </button>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'GlossaryTermMark',
      file: 'components/GlossaryTerm.tsx',
      kw: 'glossaire lexique mot terme définition souligné pointillé comprendre réglages vocabulaire',
      render: () => (
        <>
          <Demo label="a word that explains itself — tap it and the definition pops where it stands">
            <p style={{ margin: 0, maxWidth: '38rem' }}>
              {renderRich(
                'Le babillard montre l’agenda du jour, les listes et les [[mot:corvee|corvées]] de la maisonnée.',
              )}
            </p>
          </Demo>
          {/* The rule that keeps it cheap. Written here rather than only in the source,
              because the gallery is where the next session meets the component. */}
          <Demo label="RÉGLAGES / COMPRENDRE ONLY — never a hub surface">
            <p className="mono" style={{ margin: 0, fontSize: 12, maxWidth: '38rem' }}>
              Reading the manual is a ONE-OFF, so the mark costs a daily user nothing. The same dotted
              underline on the board would tax every glance forever for a definition someone stopped
              needing months ago. `e2e/journey-discovery.spec.ts` fails if a mark reaches a hub tab.
              <br />
              Write it as a token — <code>[[mot:id|label]]</code> — never as markup: the id must name a
              live term in <code>lib/glossary.ts</code>, and <code>glossary.test.ts</code> fails the
              build if it does not, or if the label disagrees with the term’s own word.
            </p>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Chip · ChipGroup',
      file: 'components/Chip.tsx',
      kw: 'chip tag pill pastille filtre toggle action lien étiquette déplier',
      render: () => (
        <>
          <Demo label="toggle chips — `selected` is what makes it a toggle (aria-pressed)">
            <ChipGroup label="Filtres">
              {['déjeuner', 'préféré', 'rapide'].map((k) => (
                <Chip key={k} selected={chipOn.includes(k)} onClick={() => toggleChip(k)}>
                  {k}
                </Chip>
              ))}
            </ChipGroup>
          </Demo>
          {/* The four other shapes. They exist because everything that was not a
              toggle used to hand-roll a bare .chip button around the
              primitive — and the action chips that DID go through it announced
              "not pressed" for ever (2026-09-08 audit; guarded by
              the lint rule `babillard/no-chip-class`). */}
          <Demo label="action · link · static · expander — no aria-pressed on any of them">
            <ChipGroup>
              <Chip onClick={() => setChipExpanded((v) => !v)} icon="plus-bold">
                action (remplit un champ)
              </Chip>
              <Chip to="/dev/kit" icon="paint-brush-bold">
                lien
              </Chip>
              <Chip>étiquette</Chip>
              <Chip disabled>étiquette inerte (lecture seule)</Chip>
              <Chip expanded={chipExpanded} onClick={() => setChipExpanded((v) => !v)}>
                déplie un panneau
              </Chip>
            </ChipGroup>
          </Demo>
          <Demo label="removable tag pills">
            <ChipGroup>
              {tags.map((tg) => (
                <Chip key={tg} selected onRemove={() => setTags((s) => s.filter((x) => x !== tg))} removeLabel={`retirer ${tg}`}>
                  {tg}
                </Chip>
              ))}
            </ChipGroup>
          </Demo>
          <Demo label="static label">
            <Chip icon="check-bold">terminé</Chip>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Disclosure',
      file: 'components/Disclosure.tsx',
      kw: 'disclosure expand toggle collapse repli accordéon suggestions modèles caret',
      render: () => (
        <>
          <Demo label="collapsed-by-default — tucks a chip group away">
            <Disclosure label="Listes prêtes" count={3}>
              <ChipGroup>
                {['Avant de partir', 'Chez grand-papa', 'Sac de piscine'].map((k) => (
                  <Chip key={k} icon="plus-bold">
                    {k}
                  </Chip>
                ))}
              </ChipGroup>
            </Disclosure>
          </Demo>
          <Demo label="note — a folded group that holds answers says which (the recipe form’s « Détails »)">
            <Disclosure label="Détails" note="4 portions · 20 + 50 min · 2 étiquettes">
              <p className="mono">Portions, temps, notes, étiquettes…</p>
            </Disclosure>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Toggle',
      file: 'components/Toggle.tsx',
      kw: 'toggle switch on off pill bouton bascule activé désactivé aria-pressed réglages affichage',
      render: () => (
        <Demo label="the calm on/off pill — filled when on, aria-pressed reflects state (ambient + display settings)">
          <ToggleSpec />
        </Demo>
      ),
    },
    {
      cat: 'Fondations',
      name: 'FeatureMap',
      file: 'components/FeatureMap.tsx',
      kw: 'feature map carte concepts thèmes guide découvrir overview tout ce que ça fait',
      render: () => (
        <Demo label="themed jump-grid — “everything the app does”, one shared taxonomy (Guide + Board + here)">
          <FeatureMap onSelect={(k) => alert(`theme: ${k}`)} label="Tout ce que Babillard fait" />
        </Demo>
      ),
    },
    {
      cat: 'Fondations',
      name: 'SubTabs',
      file: 'components/SubTabs.tsx',
      kw: 'subtabs sous-onglets segmented control onglets section switch repas garde-manger recettes liste liens arbre',
      render: () => (
        <>
          <Demo label="in-page section switch (La cuisine, Le cercle) — icon optional">
            <SubTabs
              options={[
                { key: 'meals', label: 'Repas', icon: 'fork-knife-bold' },
                { key: 'pantry', label: 'Garde-manger', icon: 'carrot-bold' },
                { key: 'recipes', label: 'Recettes', icon: 'book-open-bold' },
              ]}
              value={subtab}
              onSelect={setSubtab}
              ariaLabel="Démo sous-onglets"
            />
          </Demo>
          <Demo label="text-only">
            <SubTabs
              options={[
                { key: 'meals', label: 'Repas' },
                { key: 'pantry', label: 'Garde-manger' },
                { key: 'recipes', label: 'Recettes' },
              ]}
              value={subtab}
              onSelect={setSubtab}
              ariaLabel="Démo sous-onglets texte"
            />
          </Demo>
          <Demo label="mini variant + an icon-only segment (the recipe book's Aa · Collections toggle)">
            <SubTabs
              size="mini"
              options={[
                { key: 'aa', label: 'Aa' },
                // A segment with no text label MUST carry ariaLabel — it's the
                // tab's only accessible name (and its tooltip).
                { key: 'coll', label: '', icon: 'stack-bold', ariaLabel: 'Collections' },
              ]}
              value={miniTab}
              onSelect={setMiniTab}
              ariaLabel="Démo sous-onglets mini"
            />
          </Demo>
          <Demo label="tint — active pill wears a section colour (themed Réglages tabs)">
            <SubTabs
              tint="var(--terracotta-deep)"
              options={[
                { key: 'meals', label: 'Repas', icon: 'fork-knife-bold' },
                { key: 'pantry', label: 'Garde-manger', icon: 'carrot-bold' },
                { key: 'recipes', label: 'Recettes', icon: 'book-open-bold' },
              ]}
              value={subtab}
              onSelect={setSubtab}
              ariaLabel="Démo sous-onglets teintés"
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Fondations',
      name: 'Icon · InlineIcon',
      file: 'components/Icon.tsx',
      kw: 'icône phosphor glyph svg',
      render: () => (
        <div className="devkit__icons" style={{ gridColumn: '1 / -1' }}>
          {icons.map((name) => (
            <div key={name} className="devkit__icon" title={name}>
              <Icon name={name} size={24} />
              <span className="devkit__icon-name mono">{name}</span>
            </div>
          ))}
        </div>
      ),
    },

    // ── Actions & rows ─────────────────────────────────────────────────
    {
      cat: 'Rangées & actions',
      name: 'IconButton',
      file: 'components/IconButton.tsx',
      kw: 'icon button bouton icône fermer ✕ close plus minus back retour aria-label ghost bare solid',
      render: () => (
        <>
          <Demo label="THE icon-only button (2026-11-05, solidify 2.5): `label` is required — it IS the accessible name and the hover title, so a glyph can never ship nameless again (icon-button-rule.test.ts). ghost · solid · bare, md (44px) · sm (38px), tone='danger', pressed (a toggle).">
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <IconButton icon="x-bold" label="Fermer" />
              <IconButton icon="plus-bold" label="Ajouter" variant="solid" />
              <IconButton icon="x-bold" label="Fermer (bare — inside a card's own frame)" variant="bare" />
              <IconButton icon="minus-bold" label="Moins" size="sm" />
              <IconButton icon="trash-bold" label="Supprimer" tone="danger" />
              <IconButton icon="microphone-bold" label="Micro (pressé)" pressed />
              <IconButton icon="arrow-left-bold" label="Retour" disabled />
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'RowActions',
      file: 'components/RowActions.tsx',
      kw: 'edit delete ✏️ 🗑️ modifier supprimer',
      render: () => (
        <Demo label="✏️ / 🗑️ pair">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>Yogourt grec</span>
            <RowActions onEdit={() => {}} onDelete={() => {}} />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'Reorder',
      file: 'components/Reorder.tsx',
      kw: 'reorder move up down ↑ ↓ monter descendre ordre flèches clavier non-tactile mirror',
      render: () => (
        <Demo label="↑ / ↓ pair — the non-touch mirror of drag-to-reorder">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>Boîte à lunch</span>
            <Reorder onUp={() => {}} onDown={() => {}} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>Première rangée (↑ désactivé)</span>
            <Reorder onUp={() => {}} onDown={() => {}} upDisabled />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'ActionMenu',
      file: 'components/ActionMenu.tsx',
      kw: 'overflow menu ⋯ dots trois points actions secondaires header entête dropdown déroulant choix coché radio bascule',
      render: () => (
        <>
          <Demo label="header ⋯ overflow — a scene's secondary actions fold into one dropdown (danger + separated rows)">
            <div style={{ display: 'flex', justifyContent: 'flex-end', minHeight: '14rem' }}>
              <ActionMenu
                items={[
                  { icon: 'shopping-bag-bold', label: 'Ajouter à la liste', onSelect: () => {} },
                  { icon: 'arrow-up-right-bold', label: 'Partager', onSelect: () => {} },
                  { icon: 'pencil-simple-bold', label: 'Modifier', onSelect: () => {}, separated: true },
                  { icon: 'trash-bold', label: 'Supprimer', tone: 'danger', onSelect: () => {} },
                ]}
              />
            </div>
          </Demo>
          <Demo label="labelled trigger + STATEFUL rows — a view choice (radio) and a toggle (checkbox) fold behind one ordinary button, like La liste's « Allées »">
            <div style={{ minHeight: '14rem' }}>
              <ActionMenu
                triggerLabel="Allées"
                triggerIcon="storefront-bold"
                triggerClassName="btn btn--primary btn--sm"
                label="Trier la liste"
                items={[
                  {
                    icon: 'scroll-bold',
                    label: 'Mon ordre',
                    radio: true,
                    checked: !menuByAisle,
                    onSelect: () => setMenuByAisle(false),
                  },
                  {
                    icon: 'storefront-bold',
                    label: 'Par allée',
                    radio: true,
                    checked: menuByAisle,
                    onSelect: () => setMenuByAisle(true),
                  },
                  {
                    icon: 'tag-bold',
                    label: "Afficher l'allée de chaque article",
                    checked: menuTags,
                    separated: true,
                    onSelect: () => setMenuTags((v) => !v),
                  },
                ]}
              />
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'DragPill',
      file: 'components/DragPill.tsx',
      kw: 'drag reorder grip ⠿ glisser réordonner pill tag pointer dnd',
      // The specimen mirrors the LIVE call site (Réglages ▸ Recettes ▸ Apparence,
      // operator/recipesTags.tsx): an as="li" row wrapping the grip and a Chip name.
      // It used to demo as="span" pills wearing `chip tag-admin__pill` /
      // `tag-admin__pill-grip` — classes deleted from recipe-tags.css back in
      // 04068e9, so the gallery was showing a variant the app no longer has (found
      // by the 2026-09-08 DevKit ↔ code audit).
      render: () => (
        <Demo label="drag the ⠿ grip to reorder, or Tab to it + ↑/↓ (rows via as='li', as Réglages ▸ La cuisine ▸ Apparence does)">
          <ul className="operator__list tag-admin__list">
            {dragPills.map((p, i) => (
              <DragPill
                key={p}
                as="li"
                dnd={dragPillDnd}
                index={i}
                label={p}
                className="tag-admin__row-wrap"
                gripClassName="tag-admin__grip"
                onMove={(dir) => moveDragPill(i, dir === 'up' ? i - 1 : i + 1)}
              >
                <div className="tag-admin__row">
                  <Chip className="tag-admin__name">{p}</Chip>
                </div>
              </DragPill>
            ))}
          </ul>
          <DragGhost ghost={dragPillDnd.ghost} />
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'CheckRow',
      file: 'components/CheckRow.tsx',
      kw: 'check liste cocher pantry réserve',
      render: () => (
        <Demo label="check · rename · delete · extra action (→ liste)">
          <ul className="kitchen__pantry" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            <CheckRow item="Lait" note="bientôt fini" onCheck={() => {}} checkLabel="Cocher" onRename={() => {}} onDelete={() => {}} />
            <CheckRow
              item="Sauce tomate (congélo)"
              onCheck={() => {}}
              checkLabel="Utilisé"
              onRename={() => {}}
              onExtra={() => {}}
              extraIcon="shopping-bag-bold"
              extraLabel="Ajouter à la liste"
            />
          </ul>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'ListRow',
      file: 'components/ListRow.tsx',
      kw: 'row rangée liste générique',
      render: () => (
        <>
          <Demo label="static (leading + sub + actions)">
            <ListRow
              leading={<Avatar name="Camille" colour={PALETTE[2]} size={32} />}
              title="Camille"
              subtitle="parent · couleur sauge"
              actions={<RowActions onEdit={() => {}} onDelete={() => {}} />}
            />
          </Demo>
          <Demo label="nav row (whole row taps)">
            <ListRow leading={<Icon name="book-open-bold" size={20} />} title="Ouvrir la recette" subtitle="Macaroni chinois" onActivate={() => {}} />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'Act · Section',
      file: 'components/board/Act.tsx',
      kw: 'activity card babillard event chore meal row compact halve half-width tap-to-expand mini cardmini',
      render: () => (
        <>
          <Demo label="check rows in a Section">
            <BoardSection label="Aujourd’hui" count={2}>
              <Act cat="event" title="Rendez-vous dentiste" when="14:00" who="Camille" onCheck={() => {}} />
              <Act cat="chore" title="Sortir les poubelles" who="Marc" done onCheck={() => {}} />
            </BoardSection>
          </Demo>
          <Demo label="nav row + badge">
            <Act cat="meal" title="Macaroni chinois" when="Souper" onActivate={() => {}} badge={<Chip>Restants</Chip>} />
          </Demo>
          <Demo label="the row's OWN note (a rendez-vous', migration 0121) — a second sub-line, clamped to two">
            <Act
              cat="event"
              title="Rendez-vous dentiste"
              when="14:00"
              who="Camille"
              note="apporter la carte d’assurance maladie · 3e étage, bureau 12 · demander pour le renouvellement de l’ordonnance"
              onActivate={() => {}}
            />
          </Demo>
          <Demo label="reminder window open ('Bientôt')">
            <Act cat="event" title="Rendez-vous dentiste" when="jeu. 14:00" who="Camille" soon />
          </Demo>
          <Demo label="tap-to-peek: whole row (onOpen) + split (onOpen + check)">
            <Act cat="event" title="Rendez-vous dentiste" when="14:00" who="Camille" onOpen={() => {}} />
            <Act cat="chore" title="Sortir les poubelles" who="Marc" onCheck={() => {}} onOpen={() => {}} />
          </Demo>
          {/* The compact lens (a card halved below ~220px, lib/widgetGrid.isCompact).
              `CardLensProvider` stands in for the real CardSlot measurement so the gallery
              can show it at any width; the `.wg-slot` wrapper is what the mini's CSS is
              scoped under (and where `--wg-tint` rides in), so the tiles here look exactly
              as they do on the board. See COMPONENTS.md · CardMini (BoardCard.tsx).
              Three faces, in order of how much the tile manages to say: it NAMES its rows
              (up to WG_MINI_MAX_ITEMS full ones, wrapping onto up to two lines rather than
              ellipsizing mid-word — the rest fold into a trailing "+N de plus" row), and
              shows its tint + a dashed edge when the card is empty. All one shelf tall. */}
          <Demo label="compact lens — names its rows (+N de plus past the cap), and says « Rien » when empty">
            <div style={{ display: 'flex', gap: '0.75rem', maxWidth: '480px', flexWrap: 'wrap' }}>
              <div className="wg-slot" style={{ width: '140px', ['--wg-tint' as string]: 'var(--sage)' }}>
                <CardLensProvider value={{ compact: true, expanded: false, expand: () => {}, collapse: () => {} }}>
                  <BoardSection
                    label="À finir"
                    icon="arrow-counter-clockwise-bold"
                    tint="var(--sage)"
                    compactItems={['Pâté chinois', 'Soupe aux pois']}
                    compactHint="2"
                  >
                    <Act cat="meal" title="placeholder" />
                  </BoardSection>
                </CardLensProvider>
              </div>
              <div className="wg-slot" style={{ width: '140px', ['--wg-tint' as string]: 'var(--marigold)' }}>
                <CardLensProvider value={{ compact: true, expanded: false, expand: () => {}, collapse: () => {} }}>
                  {/* Too many to name honestly on their own → the first WG_MINI_MAX_ITEMS
                      full rows, then a trailing "+N de plus" row (never a mid-word cut). */}
                  <BoardSection
                    label="Le fil du jour"
                    icon="clock-bold"
                    tint="var(--marigold)"
                    compactItems={['Réveil de Léa', 'Rendez-vous chez le dentiste', 'Devoirs', 'Souper', 'Bain', 'Dodo']}
                  >
                    <Act cat="event" title="placeholder" />
                  </BoardSection>
                </CardLensProvider>
              </div>
              <div className="wg-slot" style={{ width: '140px', ['--wg-tint' as string]: 'var(--sky)' }}>
                <CardLensProvider value={{ compact: true, expanded: false, expand: () => {}, collapse: () => {} }}>
                  {/* What `CardSlot` draws for an `always` card that returned null: the card's
                      own colour (from `--wg-tint`), a dashed edge, one quiet word. */}
                  <BoardCard className="bento wg-slot__placeholder" label="À venir" icon="calendar-blank-bold" compactHint="Rien">
                    <span />
                  </BoardCard>
                </CardLensProvider>
              </div>
            </div>
          </Demo>
          {/* The way BACK: `expanded: true` is what a real tap-to-expand grows the card
              into — SecLabel (BoardCard.tsx) reads it and grows the ⌃ reduce chip, and
              the header itself becomes tappable too. Both call `lens.collapse()`. */}
          <Demo label="expanded (grown in place) — the header's ⌃ reduce chip">
            <div style={{ maxWidth: '280px' }}>
              <CardLensProvider value={{ compact: true, expanded: true, expand: () => {}, collapse: () => {} }}>
                <BoardSection label="Aujourd’hui" icon="sun-bold" compactHint="Spaghetti">
                  <Act cat="meal" title="Préparer le repas · Spaghetti maison" when="Souper" onActivate={() => {}} />
                </BoardSection>
              </CardLensProvider>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'BoardCard · SecLabel',
      file: 'components/board/BoardCard.tsx',
      kw: 'board card sec-label header shell auto carnets season standalone band glance compact halve half-width tap-to-expand mini cardmini',
      // The shared standalone board-card shell (auto/carnets/season). Same `.sec-label`
      // header as Section, different wrapper (a navigating Link or a plain div). The
      // emoji disc shows the iconNode path (the « Cette saison » card uses it).
      render: () => (
        <>
          <Demo label="Phosphor icon + plain div shell">
            <BoardCard className="carnets-card" icon="book-open-bold" label="Les carnets">
              <ul className="carnets-card__list">
                <li className="carnets-card__row"><span className="carnets-card__name">Toiture</span><span className="carnets-card__when mono">2031</span></li>
              </ul>
            </BoardCard>
          </Demo>
          <Demo label="emoji disc (iconNode) + count">
            <BoardCard className="carnets-card" iconNode="🍂" label="Cet automne" count={2}>
              <ul className="carnets-card__list">
                <li className="carnets-card__row"><span className="carnets-card__name">Nettoyer les gouttières</span></li>
              </ul>
            </BoardCard>
          </Demo>
          {/* Same compact lens as Section (see Act · Section above) — BoardCard swaps its
              `to`-navigating `<Link>` for a real `<button>` outright (never nested inside
              the anchor) so the whole tile is one tap target. `CardLensProvider` stands in
              for the real CardSlot measurement. See COMPONENTS.md · CardLens/CardMini. */}
          <Demo label="compact — a count hint, then expanded (grown, the reduce chip)">
            <div style={{ display: 'flex', gap: '0.75rem', maxWidth: '420px', flexWrap: 'wrap' }}>
              <div style={{ width: '140px' }}>
                <CardLensProvider value={{ compact: true, expanded: false, expand: () => {}, collapse: () => {} }}>
                  <BoardCard className="carnets-card" icon="book-open-bold" label="Les carnets" compactHint="2">
                    <ul className="carnets-card__list">
                      <li className="carnets-card__row"><span className="carnets-card__name">Toiture</span></li>
                    </ul>
                  </BoardCard>
                </CardLensProvider>
              </div>
              <div style={{ width: '280px' }}>
                <CardLensProvider value={{ compact: true, expanded: true, expand: () => {}, collapse: () => {} }}>
                  <BoardCard className="carnets-card" icon="book-open-bold" label="Les carnets" compactHint="2">
                    <ul className="carnets-card__list">
                      <li className="carnets-card__row"><span className="carnets-card__name">Toiture</span><span className="carnets-card__when mono">2031</span></li>
                    </ul>
                  </BoardCard>
                </CardLensProvider>
              </div>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'Fil (le fil du jour)',
      file: 'components/board/Fil.tsx',
      kw: 'fil jour timeline ribbon day shape maintenant now board babillard',
      // The day-ribbon: today's timed events as a shape (soft time axis + « maintenant »
      // marker), rows reuse `Act`. Pure layout in lib/dayRibbon. Sample times are anchored
      // around a fixed "now" so the marker lands mid-list.
      render: () => {
        const base = Math.floor(Date.UTC(2026, 5, 24, 0, 0, 0) / 1000)
        const at = (h: number) => base + h * 3600
        const row = (cat: 'event' | 'work' | 'chore', title: string, when: string) => (
          <Act cat={cat} title={title} when={when} onOpen={() => {}} />
        )
        return (
          <Demo label="day-ribbon: events + a work window on the axis, chores pooled">
            <BoardSection label="Le fil du jour" icon="clock-bold" tint="var(--sky)">
              <Fil
                timed={[
                  { id: '1', start_at: at(8), node: row('event', 'Garderie', '8:00') },
                  { id: 'w', start_at: at(9), until: at(17), node: row('work', 'Au travail', '9:00–17:00') },
                  { id: '2', start_at: at(14), node: row('event', 'Rendez-vous dentiste', '14:00') },
                  { id: '3', start_at: at(18), node: row('event', 'Soccer', '18:00') },
                ]}
                untimed={[
                  { id: 'c1', node: row('chore', 'Sortir les poubelles', '') },
                  { id: 'e4', node: row('event', 'Congé férié', 'Toute la journée') },
                ]}
                anytimeLabel="À tout moment"
                nowLabel="Maintenant"
                freeLabel="Libre"
                lang="fr"
              />
            </BoardSection>
          </Demo>
        )
      },
    },
    {
      cat: 'Rangées & actions',
      name: 'MealPool (idées / restants)',
      file: 'components/kitchen/MealPool.tsx',
      kw: 'meal pool ideas leftovers restants idées plan picker kitchen list pooled candidate',
      // The shared "pool of meal candidates you plan onto a day" — « Idées de repas »
      // and « Restants » are thin wrappers over it. Add via combobox, live-poll-safe
      // deferred delete + undo, inline rename, tap-to-reveal the plan picker. Stub data.
      render: () => (
        <Demo label="a pooled candidate list (shared by Idées + Restants)">
          <MealPool
            items={[{ id: 'i1', title: 'Tacos' }, { id: 'i2', title: 'Spaghetti' }]}
            queryKey={['devkit-pool']}
            collectionKey="items"
            endpoint="meal-ideas"
            options={[]}
            buildAddBody={(title) => ({ title })}
            onPlan={() => {}}
            renderLead={() => null}
            week={[{ date: 0, label: 'Lun' }, { date: 1, label: 'Mar' }]}
            helpKey="ideas"
            labels={{
              heading: 'Idées de repas',
              addAria: 'Ajouter une idée',
              addPlaceholder: 'Ajouter une idée',
              empty: 'Aucune idée',
              removeLabel: 'Retirer',
              removedUndo: (t) => `${t} retiré`,
            }}
          />
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'EntityDetailSheet',
      file: 'components/detail/EntityDetailSheet.tsx',
      kw: 'detail peek info entity sheet aperçu détail picture date board recipe routine',
      // The generalized "tap an item → picture, date, relevant text + smart actions"
      // peek. Opened from any board/kitchen row via useEntityDetail (DetailProvider);
      // built per-kind by components/detail/adapters. See lib/detail.ts.
      render: () => (
        <Demo label="open the peek (sample event model)">
          <DetailSheetDemo />
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'FormDelete',
      file: 'components/FormDelete.tsx',
      kw: 'supprimer delete danger formulaire edit',
      render: () => (
        <Demo label="under an edit form">
          <FormDelete label="Supprimer la tâche" onDelete={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'TaskList',
      file: 'components/tasks/TaskList.tsx',
      kw: 'tâche task row case cocher rotation sujet subject un jour',
      render: () => (
        <Demo label="due · whose turn · ticked">
          <Suspense fallback={null}>
            <TaskListSpecimen />
          </Suspense>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'SubjectTasks',
      file: 'components/tasks/SubjectTasks.tsx',
      kw: 'tâche sujet carnet personne animal historique',
      render: () => (
        <Demo label="a subject's section (live read)">
          <Suspense fallback={null}>
            <SubjectTasksSpecimen />
          </Suspense>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'SubjectPicker',
      file: 'components/tasks/SubjectPicker.tsx',
      kw: 'sur quoi sujet carnet personne animal projet voyage select',
      render: () => (
        <Demo label="« Sur quoi ? »">
          <Suspense fallback={null}>
            <SubjectPickerSpecimen />
          </Suspense>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'RotationField',
      file: 'components/tasks/RotationField.tsx',
      kw: 'rotation tour chacun qui visage tâche récurrente',
      render: () => (
        <Demo label="a recurring task, two faces taking turns">
          <Suspense fallback={null}>
            <RotationFieldSpecimen />
          </Suspense>
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'TodoSection',
      file: 'components/todos/TodoSection.tsx',
      kw: 'todo à compléter checklist check-off départ modèle template global journée',
      // Self-fetches the real ['todos'] cache (live inside the app shell), so this
      // specimen shows the actual global glance: check-in-place, add bar, template
      // chips, "Effacer cochées". The board uses bento; the day page passes false.
      render: () => (
        <Demo label="board glance (global + today)">
          <TodoSection title="Tâches" members={[{ id: 'm1', display_name: 'Camille', colour: PALETTE[2] }]} />
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'DealCard',
      file: 'components/DealCard.tsx',
      kw: 'flyer deal circulaire rabais price card aubaine',
      render: () => {
        const deal = {
          id: 1,
          flyerId: 1,
          name: 'Fraises 1 lb',
          price: 2.99,
          wasPrice: 4.49,
          unitPrice: 2.99,
          unitLabel: '/ lb',
          unitKind: 'mass' as const,
          unitApprox: false,
          merchant: 'IGA',
          logo: null,
          premium: false,
          image: sampleImg,
          validFrom: null,
          validTo: null,
        }
        return (
          <Demo label="flyer deal — best price, add-to-list + view-flyer actions">
            <DealCard deal={deal} isBest onAddToList={() => {}} onViewFlyer={() => {}} />
          </Demo>
        )
      },
    },

    // ── Display ────────────────────────────────────────────────────────
    {
      cat: 'Affichage',
      name: 'SectionHeader',
      file: 'components/SectionHeader.tsx',
      kw: 'header titre entête section',
      render: () => (
        <>
          <Demo label="emoji + subtitle + action">
            <SectionHeader emoji="🍳" title="Déjeuner" subtitle="Matin" action={<IconButton icon="plus-bold" label="Ajouter" variant="solid" size="sm" iconSize={16} />} />
          </Demo>
          <Demo label="icon + title">
            <SectionHeader icon="carrot-bold" iconColor="var(--marigold-deep)" title="Garde-manger" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'RoutineRing',
      file: 'components/RoutineRing.tsx',
      kw: 'routine progress ring anneau progrès jour calm calme',
      render: () => (
        <>
          <Demo label="untouched · partway · done (today's steps — no number, no streak)">
            <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center' }}>
              <span style={{ '--tint': 'var(--berry-deep)' } as React.CSSProperties}>
                <RoutineRing done={0} total={5} tint="var(--berry-deep)" label="Où on est rendu" />
              </span>
              <span style={{ '--tint': 'var(--marigold-deep)' } as React.CSSProperties}>
                <RoutineRing done={2} total={5} tint="var(--marigold-deep)" label="Où on est rendu" />
              </span>
              <span style={{ '--tint': 'var(--sage)' } as React.CSSProperties}>
                <RoutineRing done={5} total={5} tint="var(--sage)" label="Terminé aujourd'hui" />
              </span>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'Companion',
      file: 'components/Companion.tsx',
      kw: 'compagnon mascotte routine créature animal calme companion mascot',
      render: () => (
        <>
          <Demo label="the calm creatures a member can pick (pose follows the daypart, never progress)">
            <div style={{ display: 'flex', gap: '0.9rem', alignItems: 'center', flexWrap: 'wrap' }}>
              {COMPANIONS.map((c) => (
                <Companion key={c} companion={c} size={40} />
              ))}
            </div>
          </Demo>
          <Demo label="awake (day) vs dozing (night) — forced by the `at` timestamp">
            <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
              <Companion companion="fox" size={44} at={new Date('2024-01-01T10:00:00').getTime()} />
              <Companion companion="fox" size={44} at={new Date('2024-01-01T23:00:00').getTime()} />
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'SceneHead',
      file: 'components/SceneHead.tsx',
      kw: 'scene entête header titre title close fermer aide help plein écran',
      render: () => (
        <>
          <Demo label="title + subtitle + help ? + close (the ? shows for a parent in tutorial mode)">
            <SceneHead
              title="Preuve de prix"
              subtitle="beurre d'arachide Kraft 1 kg"
              card="deals"
              onClose={() => {}}
            />
          </Demo>
          <Demo label="title + leading glyph, no help">
            <SceneHead title="Nouvel événement" icon="calendar-dots-bold" onClose={() => {}} />
          </Demo>
          <Demo label="`backTo` — a ← on the left instead of the ✕ (a scene that reads as a page you arrived at)">
            <SceneHead title="Le voyage à Québec" subtitle="12 → 15 juillet" backTo="/dev/kit" />
          </Demo>
          <Demo label="no exit at all — a public page reached by a link (the family window, the handoff)">
            <SceneHead title="La fenêtre de la famille" icon="users-three-bold" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'HubHead',
      file: 'components/HubHead.tsx',
      kw: 'header entête hub onglet tab titre title section avatar',
      render: () => (
        <>
          <Demo label="title + subtitle + section disc (the four hub tabs share this)">
            <HubHead
              title="Bon matin, Marc"
              subtitle="mardi 17 juin"
              icon="sun-bold"
              iconColor="var(--marigold-deep)"
              background="var(--marigold-wash)"
              card="board"
            />
          </Demo>
          <Demo label="title only">
            <HubHead
              title="La cuisine"
              icon="carrot-bold"
              iconColor="var(--terracotta-deep)"
              background="var(--terracotta-wash)"
              card="kitchen"
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'SectionAvatar',
      file: 'components/SectionAvatar.tsx',
      kw: 'avatar section entête header icône aide help disc pastille',
      render: () => (
        <>
          <Demo label="section disc — help link in tutorial mode (the corner ? shows only for a parent with tutorial on)">
            <SectionAvatar
              icon="carrot-bold"
              iconColor="var(--terracotta-deep)"
              background="var(--terracotta-wash)"
              card="kitchen"
            />
          </Demo>
          <Demo label="another section's tint">
            <SectionAvatar
              icon="sun-bold"
              iconColor="var(--marigold-deep)"
              background="var(--marigold-wash)"
              card="board"
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'Avatar',
      file: 'components/Avatar.tsx',
      kw: 'avatar membre personne initiale photo famille couleur groupe',
      render: () => (
        <>
          <Demo label="coloured initial disc">
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <Avatar name="Camille" colour={PALETTE[2]} />
              <Avatar name="Marc" colour={PALETTE[4]} />
              <Avatar name="Léo" colour={PALETTE[0]} size={56} />
            </div>
          </Demo>
          {/* Le cercle passes a family/group's colour as `colour` so photo-less
              members read as one block (the family colour tints their initials). */}
          <Demo label="family colour — photo-less members share the group's colour">
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <Avatar name="Aliss" colour="#2A8F85" />
              <Avatar name="Félix" colour="#2A8F85" />
              <Avatar name="Rose" colour="#2A8F85" />
            </div>
          </Demo>
          <Demo label="2026-11-05 — photoUrl (a URL already built) · className (the host's size/overlap class) · decorative (the name is written beside it: an empty alt, hidden from the a11y tree) · shape='square'. The eight hand-rolled discs (member switcher, face sheet, recipe hearts, kiosk chip, L'auto, kid routines) ride these; avatar-rule.test.ts refuses a new one.">
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <Avatar name="Marc" colour={PALETTE[4]} size={18} decorative />
              <Avatar name="Camille" colour={PALETTE[2]} size={32} decorative />
              <Avatar name="Léo" colour={PALETTE[0]} size={44} shape="square" />
              <Avatar name="Photo" photoUrl="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44'%3E%3Crect width='44' height='44' fill='%23C2563A'/%3E%3C/svg%3E" size={44} />
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'AvatarStack',
      file: 'components/AvatarStack.tsx',
      kw: 'avatar stack faces pile passagers qui event rendez-vous people group overlap',
      render: () => (
        // A compact overlapping row of faces — an event's « Qui » (the people a
        // rendez-vous concerns) or a ride's passengers. Calm: faces only, never a
        // "+N" count. Used by the detail peek + the board Act rows.
        <>
          <Demo label="several people share one thing">
            <AvatarStack
              faces={[
                { name: 'Camille', colour: PALETTE[2] },
                { name: 'Léo', colour: PALETTE[0] },
                { name: 'Rose', colour: PALETTE[4] },
              ]}
              size={26}
            />
          </Demo>
          <Demo label="one face (a solo rendez-vous)">
            <AvatarStack faces={[{ name: 'Marc', colour: PALETTE[4] }]} size={26} />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'BigTiles · Sayable',
      file: 'components/BigTiles.tsx',
      kw: 'toddler bambin tuile big tiles speak',
      render: () => (
        <>
          <Demo label="BigTiles (flip Audience axis)">
            <BigTiles
              tiles={[
                { key: 'a', icon: '🛁', label: 'Le bain', sub: 'Soir', onTap: () => {} },
                { key: 'b', icon: '🦷', label: 'Brosser', sub: 'Matin', onTap: () => {} },
                { key: 'c', icon: '👕', label: 'S’habiller', done: true, onTap: () => {} },
              ]}
              empty="Rien pour l’instant."
            />
          </Demo>
          <Demo label="Sayable (tap to hear)">
            <Sayable text="Bonjour Camille" className="devkit__sayable" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'ToddlerCollections',
      file: 'components/kitchen/ToddlerCollections.tsx',
      kw: 'toddler bambin collections étiquettes tags recettes hear-first cuisine #11',
      render: () => {
        // A tiny fixture: three tagged recipes + an empty week so the 3-stage
        // hear-first picker (collection → recipe → day) renders end to end.
        const mk = (id: string, title: string, tags: string[]): Recipe => ({
          id,
          title,
          ingredients: [],
          steps: [],
          servings: null,
          notes: null,
          source: null,
          image: null,
          tags,
          updatedAt: 0,
        })
        const recipes: Recipe[] = [
          mk('r1', 'Soupe poulet', ['Soupes']),
          mk('r2', 'Soupe tomate', ['Soupes']),
          mk('r3', 'Biscuits', ['Desserts']),
        ]
        const now = todayLocalDay()
        const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => ({ date: addLocalDays(now, i), meal: undefined }))
        return (
          <Demo label="3-stage hear-first picker (flip Audience → Bambin; tap a tile twice to commit)">
            <ToddlerCollections recipes={recipes} week={week} onSuggest={() => {}} onClose={() => {}} />
          </Demo>
        )
      },
    },
    {
      cat: 'Affichage',
      name: 'IngredientLine',
      file: 'components/IngredientLine.tsx',
      kw: 'recette ingrédient mesure pills cuillère tasse measure tap-to-hear scoops',
      render: () => (
        <>
          <Demo label="measure pills (sm — parent recipe sheet; tap a pill to hear it)">
            <IngredientLine line="2 cuillères à soupe de beurre fondu" />
          </Demo>
          <Demo label="lg + narrated (Cook mode — bigger pills, no 🔊 glyph)">
            <IngredientLine line="3/4 tasse de farine" size="lg" narrated />
          </Demo>
          <Demo label="scoops (Cook mode — fill circles after the pill: count = whole scoops)">
            <IngredientLine line="2 cuillères à soupe de beurre fondu" size="lg" narrated scoops />
          </Demo>
          <Demo label="no measurement → plain text (additive, never a rewrite)">
            <IngredientLine line="une pincée de sel" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'MeasureScoops',
      file: 'components/MeasureScoops.tsx',
      kw: 'mesure scoop ronds cercles cuillère tasse spoon circles fill toddler couleurs measurePrefs',
      render: () => (
        <>
          <Demo label="whole scoops — one circle each, in the BASE tool's colour (« remplis cette cuillère N fois »)">
            <span style={{ fontSize: '1.3rem' }}>
              {findMeasures('2 c. à soupe').map((m, i) => (
                <MeasureScoops key={i} measure={m} size="lg" />
              ))}
              {findMeasures('2 c. à thé').map((m, i) => (
                <MeasureScoops key={`t${i}`} measure={m} size="lg" />
              ))}
            </span>
          </Demo>
          <Demo label="fraction — a part-filled circle (½ tsp, ¼ tsp)">
            <span style={{ fontSize: '1.3rem' }}>
              {findMeasures('1/2 c. à thé').map((m, i) => (
                <MeasureScoops key={i} measure={m} size="lg" />
              ))}
              {findMeasures('1/4 c. à thé').map((m, i) => (
                <MeasureScoops key={`b${i}`} measure={m} size="lg" />
              ))}
            </span>
          </Demo>
          <Demo label="mixed — whole circles + the fraction (1 ½ tasse) · colours from Réglages ▸ La cuisine ▸ Apparence">
            <span style={{ fontSize: '1.3rem' }}>
              {findMeasures('1 1/2 tasse').map((m, i) => (
                <MeasureScoops key={i} measure={m} size="lg" />
              ))}
            </span>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'Img',
      file: 'components/Img.tsx',
      kw: 'image img photo retry chargement placeholder data-loaded',
      render: () => (
        <Demo label="THE image element: retries a failed load (600 ms · 2.5 s · 6 s, then once per reconnection / foregrounding); data-loaded 0→1 (or x once spent) for a shape-reserving placeholder. The second one never loads.">
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <Img src={sampleImg} alt="exemple" className="recipe-thumb" />
            <Img src="/api/img/devkit-never-exists" alt="introuvable" className="recipe-thumb" style={{ width: 160, height: 120, background: 'rgba(0,0,0,0.05)' }} />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'ZoomableImg',
      file: 'components/ZoomableImg.tsx',
      kw: 'image photo zoom lightbox tap agrandir',
      render: () => (
        <Demo label="tap to lightbox (Esc / tap to close)">
          <ZoomableImg src={sampleImg} alt="exemple" className="recipe-thumb" />
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'WonderBand',
      file: 'components/board/ApodFrame.tsx',
      kw: 'apod epic mars wonder nasa photo du jour picture of the day band babillard image écouter lire shuffle terre robot',
      render: () => (
        <Demo label="« Photo du jour » — shuffles Wikipédia / APOD / EPIC / Mars; tap image to zoom, 🔊 to hear (in the text's language), ⟳ for another source">
          <WonderBand
            wonder={{
              source: 'wiki',
              title: 'Un groupe de gazelles dorcas au crépuscule, au Maroc.',
              explanation: '',
              lang: 'fr',
              imgUrl: sampleImg,
              copyright: 'Wikimedia Commons / exemple',
            }}
            onShuffle={() => {}}
          />
          <WonderBand
            wonder={{
              source: 'apod',
              title: 'The Lagoon Nebula',
              explanation:
                'A vast cloud of gas and dust some 5,000 light-years away where new stars are born. Its pink hues come from hydrogen lit by the young stars at its heart.',
              lang: 'en',
              imgUrl: sampleImg,
              copyright: 'NASA / example',
            }}
            onShuffle={() => {}}
          />
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'SkyTonight',
      file: 'components/board/SkyTonight.tsx',
      kw: 'lune moon phase ciel soir nuit dehors aujourd’hui pleine lune croissant quartier astronomie écouter',
      render: () => (
        <Demo label="« Ce soir dans le ciel » — la phase de la lune, calculée localement (aucun réseau). Vit dans « Dehors aujourd'hui » (touche la carte météo du babillard). Parent : une ligne calme. Bambin : une grande tuile qui parle quand on la touche.">
          <SkyTonight />
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'PanZoom',
      file: 'components/PanZoom.tsx',
      kw: 'pan zoom pinch drag graph svg arbre tree agrandir déplacer molette',
      render: () => (
        <Demo label="pinch / drag / wheel / +− to pan + zoom (fits at rest)">
          <PanZoom className="devkit-panzoom" ariaLabel="exemple">
            <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid meet" style={{ display: 'block', width: '100%', height: '100%' }}>
              <rect x={1} y={1} width={318} height={198} fill="none" stroke="var(--line)" strokeWidth={2} rx={10} />
              <circle cx={160} cy={100} r={56} fill="var(--berry-wash)" stroke="var(--berry)" strokeWidth={3} />
              <text x={160} y={106} textAnchor="middle" fontSize={22} fill="var(--ink)">Zoom moi</text>
            </svg>
          </PanZoom>
        </Demo>
      ),
    },

    // ── Feedback ───────────────────────────────────────────────────────
    {
      cat: 'Feedback',
      name: 'Skeleton',
      file: 'components/Skeleton.tsx',
      kw: 'skeleton loading chargement attente placeholder ghost squelette',
      render: () => (
        <>
          <Demo label="row — a stacked list (La liste, Les notes)">
            <Skeleton count={3} />
          </Demo>
          <Demo label="card — a grid of tiles (the board, the kitchen week, the recipe book)">
            <Skeleton variant="card" count={2} />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Feedback',
      name: 'EmptyState',
      file: 'components/EmptyState.tsx',
      kw: 'empty vide rien liste',
      render: () => (
        <>
          <Demo label="plain">
            <EmptyState>Liste vide. Rien à acheter.</EmptyState>
          </Demo>
          <Demo label="calm">
            <EmptyState tone="calm">Rien de prévu ce soir — et c’est correct.</EmptyState>
          </Demo>
          <Demo label="guide">
            <EmptyState guide={{ card: 'routines' }}>Aucune routine pour l’instant.</EmptyState>
          </Demo>
          <Demo label="size=cell — the terse « rien ici » inside a field, a picker, a review list: no section padding, never the guide link (2026-11-05: eleven hand-rolled *__empty cells folded onto it; empty-rule.test.ts refuses a new one)">
            <EmptyState size="cell" guide={{ card: 'routines' }}>Aucun résultat.</EmptyState>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Feedback',
      name: 'GuestExpired',
      file: 'components/GuestExpired.tsx',
      kw: 'guest expired revoked link share handoff welcome family expiré lien',
      render: () => (
        <Demo label="expired / revoked guest link">
          <GuestExpired />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'StatusMessage',
      file: 'components/StatusMessage.tsx',
      kw: 'status error success info erreur message',
      render: () => (
        <>
          <Demo label="error / success / info">
            <div>
              <StatusMessage tone="error">Pas enregistré — réessaie.</StatusMessage>
              <StatusMessage tone="success">Code postal enregistré.</StatusMessage>
              <StatusMessage tone="info">Ajouté à la liste.</StatusMessage>
            </div>
          </Demo>
          <Demo label="icon={null} · live={false} (read, not announced — a count beside a list) · as='span' (2026-11-05: nine hand-rolled role=status lines folded onto it; `babillard/status-role` (lint) refuses a new raw role=status|alert)">
            <div>
              <StatusMessage icon={null} live={false}>12 résultats</StatusMessage>
              <p className="mono">En ligne : <StatusMessage as="span" tone="success" live={false}>synchronisé</StatusMessage></p>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Feedback',
      name: 'LoadError',
      file: 'components/LoadError.tsx',
      kw: 'load error retry réessayer chargement réseau network failed fetch',
      render: () => (
        <Demo label="a data-less read that ERRORED — never an eternal « Chargement… »">
          <LoadError onRetry={() => {}} />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'QrCode',
      file: 'components/QrCode.tsx',
      kw: 'qr code scan link share guest partage lien porte door',
      render: () => (
        <Demo label="a scannable share link (white tile, scans on any theme)">
          <QrCode value="https://babillard.example/welcome?guest=demo-token" />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'TimerRail',
      file: 'components/cook/TimerRail.tsx',
      kw: 'timer minuterie countdown cook rail clock cuisine',
      render: () => (
        <Demo label="cook timers — running · paused · done (tap a clock to pause/restart, ✕ to dismiss)">
          <TimerRail
            timers={[
              { id: 1, label: 'Pâtes · 10 min', total: 600, remaining: 372, running: true },
              { id: 2, label: 'Sauce · 5 min', total: 300, remaining: 145, running: false },
              { id: 3, label: 'Œufs · 8 min', total: 480, remaining: 0, running: false },
            ]}
            onToggle={() => {}}
            onRemove={() => {}}
          />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'SoundToggle',
      file: 'components/SoundToggle.tsx',
      kw: 'son sound mute silencieux muet voix haut-parleur speaker silence',
      render: () => (
        <Demo label="the app's own silent switch — a phone's ring/silent switch doesn't reach a web page">
          <SoundToggle />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'VoiceButton · VoiceStatus',
      file: 'components/VoiceButton.tsx',
      kw: 'voice mic micro parler speech',
      render: () => (
        <Demo label="mic + status line">
          <div>
            <VoiceButton voice={voice} label={t.capture.voice} />
            <VoiceStatus voice={voice} />
          </div>
        </Demo>
      ),
    },

    // ── Overlays / chrome ──────────────────────────────────────────────
    {
      cat: 'Overlays & chrome',
      name: 'RecentsPanel',
      file: 'components/RecentsPanel.tsx',
      kw: 'récents undo historique session log annuler',
      render: () => (
        <Demo label="session log (#38) — what just happened, with a late undo">
          <RecentsPanel />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'useConfirm',
      file: 'lib/confirm.tsx',
      kw: 'confirm dialogue supprimer mot de passe password sudo danger',
      render: () => (
        <Demo label="the ONE confirm dialog — a heavy delete (danger), and the password shape the irreversible doors use (lib/confirm.tsx `input`; the endpoint verifies through _lib/sudo.ts)">
          <Cluster>
            <button
              className="btn btn--danger"
              onClick={() =>
                void confirmDialog({ message: 'Supprimer cette recette ? Ses photos d’étapes partent avec elle.', tone: 'danger' }).then((ok) =>
                  setConfirmSaid(ok ? 'confirmé' : 'annulé'),
                )
              }
            >
              Supprimer (danger)
            </button>
            <button
              className="btn"
              onClick={() =>
                void confirmDialog({
                  message: 'Déconnecter tous les autres appareils ? Chacun devra se reconnecter avec le mot de passe.',
                  confirmLabel: 'Déconnecter',
                  tone: 'default',
                  input: { kind: 'password', label: 'Ton mot de passe' },
                }).then((pw) => setConfirmSaid(pw === null ? 'annulé' : `tapé ${pw.length} caractères`))
              }
            >
              Avec mot de passe
            </button>
            {confirmSaid && <span className="mono">{confirmSaid}</span>}
          </Cluster>
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'Modal',
      file: 'components/Modal.tsx',
      kw: 'modal dialog overlay dialogue',
      render: () => (
        <Demo label="centred dialog (Esc / backdrop / ✕ / the phone's back button) — `title` is its accessible name, `footer` the ONE button row">
          <div>
            <button className="btn" onClick={() => setModalOpen(true)}>
              Ouvrir le modal
            </button>
            <Modal
              open={modalOpen}
              onClose={() => setModalOpen(false)}
              title="Un dialogue partagé"
              size="sm"
              footer={
                <>
                  <button className="btn btn--ghost" onClick={() => setModalOpen(false)}>
                    Annuler
                  </button>
                  <button className="btn btn--primary" onClick={() => setModalOpen(false)}>
                    Compris
                  </button>
                </>
              }
            >
              <p>Esc, le fond, le ✕ ou le bouton retour du téléphone ferment. Scroll-lock + focus-trap via useModal. `size`: sm · md · full.</p>
            </Modal>
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'AskDialog',
      file: 'components/AskDialog.tsx',
      kw: 'ask demande maison voice mic question ia ai speak parler micro E-22',
      render: () => (
        <Demo label="« Demande à la maison » (E-22) — mic tap-to-talk over /api/ask (needs the live API + AI binding)">
          <div>
            <button className="btn" onClick={() => setAskSheetOpen(true)}>
              Ouvrir la demande
            </button>
            {askSheetOpen && <AskDialog onClose={() => setAskSheetOpen(false)} />}
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'EmptyFridgeDialog',
      file: 'components/kitchen/EmptyFridgeDialog.tsx',
      kw: 'vide-frigo empty fridge anti-gaspillage use up spoil recette idées ai pré-filtre pick souper restes use-soon réserve',
      render: () => (
        <Demo label="« Vide-frigo » (#5) — AI ideas from what's about to spoil → pick a few → full recipes (needs the live API)">
          <FridgeSheetDemo />
        </Demo>
      ),
    },
    {
      cat: 'Sections & pages',
      name: 'MealIdeas',
      file: 'components/kitchen/MealIdeas.tsx',
      kw: 'idées repas pool garder recette planifier meal ideas kept pool plan a day mealpool',
      render: () => (
        <Demo label="the kept « Idées de repas » pool — rendered inline under the kitchen week grid AND as the drawer's first source">
          <MealIdeasDemo />
        </Demo>
      ),
    },
    {
      cat: 'Sections & pages',
      name: 'IdeasDrawer',
      file: 'components/kitchen/IdeasDrawer.tsx',
      kw: 'idées repas tiroir drawer favoris à écouler ia proposé par idea pool leftovers restants favorites ai kid suggest c-14 scene subtabs',
      render: () => (
        <Demo label="the ONE meal-idea drawer, body of the /kitchen/idees scene — Idées / ⭐ Favoris / 🧊 À écouler / 🤖 IA / 👧 Proposé par">
          <IdeasDrawerDemo />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'DrawEditChoice',
      file: 'components/DrawEditChoice.tsx',
      kw: 'drawing dessin calquer copie modifier choice filigrane',
      render: () => (
        <Demo label="how to continue a kept drawing (modify / copy / trace)">
          <div>
            <button className="btn" onClick={() => setDrawChoiceOpen(true)}>
              Ouvrir le choix
            </button>
            {drawChoiceMode && <span className="mono" style={{ marginLeft: '0.6rem' }}>→ {drawChoiceMode}</span>}
            <DrawEditChoice
              open={drawChoiceOpen}
              onCancel={() => setDrawChoiceOpen(false)}
              onSelect={(m) => {
                setDrawChoiceMode(m)
                setDrawChoiceOpen(false)
              }}
            />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'BookmarkletHowTo',
      file: 'components/BookmarkletHowTo.tsx',
      kw: 'bookmarklet signet envoyer babillard recette site bloqué blocked import how-to étapes safari chrome',
      render: () => (
        <>
          <Demo label="full — the Réglages card body (intro + copy + steps worded for THIS device)">
            <BookmarkletHowTo />
          </Demo>
          <Demo label="compact — under a « ce site bloque l'importation » message in the recipe form (no intro)">
            <BookmarkletHowTo compact />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'RecipeReadReview',
      file: 'components/RecipeReadReview.tsx',
      kw: 'recipe photo ocr verify review confirm fraction measure source card lecture vérifier lien page texte guider ia',
      render: () => (
        <Demo label="verify a read recipe against its source — a photo, or the page text an AI organised (+ « Guider l'IA »)">
          <div>
            <button className="btn" onClick={() => setReadReviewOpen(true)}>
              Ouvrir la vérification
            </button>{' '}
            <button className="btn btn--ghost" onClick={() => setReadReviewTextOpen(true)}>
              Source : page web
            </button>{' '}
            <button
              className="btn btn--ghost"
              onClick={() => {
                setReadReviewWeak(true)
                setReadReviewOpen(true)
              }}
            >
              Lecture de secours
            </button>
            {readReviewTextOpen && (
              <RecipeReadReview
                photoUrls={[]}
                sourceText={
                  'Pouding chômeur\n\nIngrédients\n500 ml de cassonade\n500 ml d’eau\n250 ml de farine\n\nPréparation\nPréchauffer le four à 180 °C.\nPorter la cassonade et l’eau à ébullition.\nVerser sur la pâte et cuire 40 minutes.\n\nVous aimerez aussi'
                }
                draft={{
                  title: 'Pouding chômeur',
                  ingredients: ['500 ml de cassonade', '500 ml d’eau', '250 ml de farine'],
                  steps: [
                    'Préchauffer le four à 180 °C.',
                    'Porter la cassonade et l’eau à ébullition.',
                    'Verser sur la pâte et cuire 45 minutes.',
                  ],
                }}
                lowConfidenceWords={[]}
                report={{
                  reader: 'page',
                  readerModel: null,
                  confidence: null,
                  pages: 1,
                  columnized: false,
                  structuring: 'ai',
                  structuringModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast · sélection',
                  repairs: [],
                  audit: [{ kind: 'step-count', line: '2/3' }],
                  shakyCount: 0,
                  readerAttempts: [],
                  structuringAttempts: [],
                  photoWarnings: [],
                }}
                onRetry={() => setReadReviewTextOpen(false)}
                onConfirm={() => setReadReviewTextOpen(false)}
                onCancel={() => setReadReviewTextOpen(false)}
              />
            )}
            {readReviewOpen && (
              <RecipeReadReview
                // Two pages of the same card: shows the per-photo chips (« Photo 1 », « Photo 2 »).
                photoUrls={[SAMPLE_RECIPE_PHOTO, SAMPLE_RECIPE_PHOTO]}
                draft={{
                  title: 'Biscuits à l’avoine',
                  // One specimen line per flag reason (risky-only flagging): a
                  // conversion MISMATCH (80 ml ≠ ½ tasse), an unparseable NUMBER
                  // beside its unit ("A de tasse"), a SHAKY word ("cannelle"), an
                  // AUDIT finding (the method's « 125 ml de lait », in no ingredient —
                  // see report.audit below) — plus calm lines: a clean fraction
                  // ("3/4 tasse") no longer flags.
                  ingredients: [
                    '3/4 tasse de farine',
                    '80 ml (1/2 tasse) de sucre',
                    '125 ml (A de c. à thé) de sel',
                    '1 c. à thé de cannelle',
                    '1/3 tasse de cassonade',
                    // A LONG line on purpose — the rows are memo boxes that wrap,
                    // never one-line inputs that truncate (the e2e measures this one).
                    '225 g (1/2 lb) de ramens secs ou 3 paquets de ramens secs de 85 g chacun (sans les sachets d’assaisonnement)',
                    '2 œufs',
                  ],
                  steps: ['Préchauffer le four à 180 °C.', 'Ajouter 125 ml de lait, mélanger et cuire 12 minutes.'],
                  servings: 24,
                  servingsUnit: 'biscuits',
                  times: { prep: 15, cook: 12, total: null },
                }}
                lowConfidenceWords={['cannelle']}
                report={{
                  reader: 'device',
                  readerModel: 'Tesseract',
                  confidence: 87,
                  pages: 2,
                  columnized: true,
                  structuring: 'ai',
                  structuringModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast · sélection',
                  repairs: [
                    { before: '60 ml (Ÿ de tasse) de beurre', after: '60 ml (1/4 de tasse) de beurre' },
                  ],
                  audit: [{ kind: 'missing-ingredient', line: '125 ml de lait' }],
                  shakyCount: 1,
                  // The machine's confession lines (2026-10-30): a fallback reader answered
                  // because the first hit the day's budget, the photo was blurred.
                  readerAttempts: [{ model: '@cf/mistralai/mistral-small-3.1-24b-instruct', reason: readReviewWeak ? 'quota' : 'budget' }],
                  structuringAttempts: [],
                  photoWarnings: [{ page: 0, kind: 'blur' }],
                  ...(readReviewWeak && { confidence: 31, weakRead: true }),
                }}
                onConfirm={() => {
                  setReadReviewOpen(false)
                  setReadReviewWeak(false)
                }}
                onCancel={() => {
                  setReadReviewOpen(false)
                  setReadReviewWeak(false)
                }}
              />
            )}
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'Sheet',
      file: 'components/Sheet.tsx',
      kw: 'sheet bottom drawer swipe grab tiroir',
      render: () => (
        <Demo label="bottom sheet (scrim / swipe-down / ✕ / the phone's back button) — `title` is its heading AND its accessible name">
          <div>
            <button className="btn" onClick={() => setSheetOpen(true)}>
              Ouvrir la feuille
            </button>
            <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Une feuille partagée">
              <p>Glisse la poignée vers le bas, tape le fond, Esc, le ✕ ou le bouton retour ferment. Scroll-lock + focus-trap + swipe via useModal/useSwipeToDismiss.</p>
              <button className="btn btn--primary btn--block" onClick={() => setSheetOpen(false)}>
                Compris
              </button>
            </Sheet>
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'PhotoField',
      file: 'components/PhotoField.tsx',
      kw: 'photo image upload r2 cover couverture carnet commerce voyage téléverser',
      render: () => (
        <Demo label="THE optional single photo — pick, see, replace. The host owns the row write; R2-unset degrades silently to the placeholder.">
          <PhotoField
            value={null}
            onChange={() => {}}
            endpoint="carnets"
            icon="camera-bold"
            addLabel="Ajouter une photo"
            uploadingLabel="Téléversement…"
          />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'RecipeIngredientPick',
      file: 'components/RecipeIngredientPick.tsx',
      kw: 'recipe ingredients grocery list checklist tick ingrédients épicerie cocher quels',
      render: () => (
        <Demo label="« quels ingrédients ? » — the shared body; the HOST owns the commit and its undo tier">
          <RecipeIngredientPick
            lines={['500 g de bœuf haché', '1 oignon', '## Sauce', '2 gousses d’ail', '800 ml de tomates', 'Parmesan']}
            onCancel={() => {}}
            onConfirm={() => {}}
          />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'SettingsRow',
      file: 'components/operator/SettingsRow.tsx',
      kw: 'réglages setting row rangée réglage label hint toggle operator__seg',
      render: () => (
        <>
          <Demo label="THE Réglages setting row (2026-11-05, solidify 3.2): label left, control right, an optional hint line under. 42 hand-spelled .operator__seg rows in 13 files folded onto it by a transformer; the classes are unchanged (no visual change) and OWNED here (`babillard/class-owner` (lint)).">
            <div className="surface operator__section">
              <SettingsRow label="Écran de veille" hint="Après 10 min sans toucher la tablette.">
                <Toggle on icon="image-square-bold" label="Activé" onClick={() => {}} />
              </SettingsRow>
              <SettingsRow as="label" label="Langue">
                <select className="input">
                  <option>Français</option>
                  <option>English</option>
                </select>
              </SettingsRow>
            </div>
          </Demo>
        </>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'OperatorSection',
      file: 'components/operator/OperatorSection.tsx',
      kw: 'réglages section panneau surface operator',
      render: () => (
        <Demo label="Réglages panel shell">
          <OperatorSection title="Magasinage" hint="Le code postal, utilisé par les rabais." action={<IconButton icon="plus-bold" label="Ajouter" variant="solid" size="sm" iconSize={16} />}>
            <p className="mono" style={{ color: 'var(--ink-faint)' }}>…contenu du panneau…</p>
          </OperatorSection>
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'HouseholdListSection',
      file: 'components/operator/HouseholdListSection.tsx',
      kw: 'household list setting cars reserve réglages colored items add rename recolor undo l auto réserve',
      // The shared Réglages section for a "household list setting" (a coloured list of
      // {id,name,colour} in one households.* JSON column). « L'auto » + « Réserve » are
      // thin wrappers over it. Stub `field` (won't match a real column → seed fallback).
      render: () => (
        <Demo label="a coloured household list setting (cars / reserve share this)">
          <HouseholdListSection
            field="devkitList"
            seed={() => [
              { id: 'a', name: 'Garde-manger', color: PALETTE[0] ?? '' },
              { id: 'b', name: 'Congélateur', color: PALETTE[2] ?? '' },
            ]}
            labels={{ title: 'Liste (démo)', name: 'Nom', add: 'Ajouter un emplacement…', empty: 'Vide' }}
          />
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'PhotoMosaic',
      file: 'components/PhotoMosaic.tsx',
      kw: 'screensaver mosaïque photos dessins veille ambient mur souvenirs',
      render: () => (
        <Demo label="Mosaïque de veille — photos de famille + dessins gardés, une tuile se fond ~toutes les 4,5 s. Vide si aucune photo/dessin (ou R2 off).">
          <div style={{ position: 'relative', height: '60vh' }}>
            <PhotoMosaic />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'HeartButton',
      file: 'components/HeartButton.tsx',
      kw: 'favoris coeur cœur aimer recette loves visages',
      render: () => (
        <Demo label="« Favoris » ❤ d'une recette (#21) — montre QUELS visages l'aiment (jamais un compte). Le bouton n'apparaît qu'avec un visage choisi ; en « Maisonnée » c'est en lecture seule. (Démo : id factice.)">
          <HeartButton recipeId="devkit-demo-recipe" />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'CardDeckEditor',
      file: 'components/CardDeckEditor.tsx',
      kw: 'routine deck cartes images emoji minuterie voix photo glisser',
      render: () => (
        <Demo label="Éditeur du jeu de cartes-images d'une routine — emoji + mot par carte, glisser le grip ⠿ / ↑↓ pour réordonner, ⏱ minuterie, 🎙️ clip de voix (#17 A), 📷 photo (#17 C).">
          <CardDeckEditor
            cards={deck}
            onChange={setDeck}
          />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'SharePreviewBar',
      file: 'components/SharePreviewBar.tsx',
      kw: 'partage aperçu preview bannière opérateur handoff',
      render: () => (
        <Demo label="Bannière d'aperçu d'une scène partagée (vue opérateur) — le seul retour vers Réglages (un vrai invité ne la voit pas). « Fermer l'aperçu » quitte la galerie.">
          <SharePreviewBar />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'HelpBubble',
      file: 'components/HelpBubble.tsx',
      kw: 'aide bulle help mode guide contextuel',
      render: () => (
        <Demo label="Petite bulle d'aide en place — titre + une ligne calme + lien « Voir le guide » (le ✕ la ferme ; le bouton la ramène).">
          <HelpBubbleDemo />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'OfflineBanner',
      file: 'components/OfflineBanner.tsx',
      kw: 'hors ligne offline réseau outbox cache',
      render: () => (
        <Demo label="Barre « Hors ligne » — visible UNIQUEMENT quand l'appareil est vraiment hors ligne (DevTools ▸ Network ▸ Offline). Porte l'estampille « Données du… » + le nombre d'écritures en attente. Deuxième condition indépendante (bmad/10 B-7) : « en ligne » mais rien ne se rafraîchit depuis un moment (borne captive, panne du serveur) → la même barre, teinte plus calme (--stale), « Données de… » sans compte en attente.">
          <OfflineBanner />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'ErrorBoundary',
      file: 'components/ErrorBoundary.tsx',
      kw: 'erreur boundary filet sécurité plantage fallback récupérable',
      render: () => (
        <Demo label="Filet de sécurité de l'app — un throw de rendu devient un écran calme et récupérable. Touche pour déclencher un throw contenu, puis « Réinitialiser » (pas les boutons du fallback, qui rechargent toute la galerie).">
          <BoundaryDemo />
        </Demo>
      ),
    },
    // ── The 2026-09-09 parity pass: primitives COMPONENTS.md already called
    // « gallery-suitable » that had no live specimen here. See devkitParity.test.ts.
    {
      cat: 'Feedback',
      name: 'Loading · LoadState · PairPrompt',
      file: 'components/Fallback.tsx',
      kw: 'chargement loading appairer pair 401 sans maisonnée états page fallback loadStateOf réessayer erreur',
      render: () => (
        <>
          <Demo label="« Chargement… » — le seul état pendant que la PREMIÈRE requête est en vol. Une requête qui a ÉCHOUÉ sans données n'est plus « en chargement » : c'est LoadError (juste au-dessus), et l'oublier a déjà fait tourner Mois et L'auto dans le vide sur un wifi à une barre.">
            <Loading />
          </Demo>
          <Demo label="LoadState / loadStateOf(q) — LA décision, prise une fois : pas de données + erreur → LoadError avec « Réessayer » ; pas de données → l'attente (Skeleton si la FORME est connue, sinon Chargement) ; des données → la surface. Seize scènes écrivaient « if (!data) return <Loading/> » à la main et restaient en chargement pour toujours quand la requête avait ÉCHOUÉ (load-error-rule.test.ts garde la couture). Les trois visages, de gauche à droite : en vol · échoué · arrivé.">
            <LoadState q={{ data: undefined, isError: false, refetch: () => {} }}>jamais rendu</LoadState>
            <LoadState q={{ data: undefined, isError: true, refetch: () => {} }}>jamais rendu</LoadState>
            <LoadState q={{ data: { rows: 3 }, isError: false, refetch: () => {} }}>
              {() => <p className="mono">les données sont là — la surface se rend</p>}
            </LoadState>
          </Demo>
          <Demo label="401 = cet appareil n'a pas de maisonnée. La porte dépend du RÔLE : bascule l'axe Surface ci-dessus — une tablette murale (kiosk) propose « Appairer » en premier, un téléphone (mobile) « Se connecter ». L'autre porte reste dessous, jamais cachée.">
            <PairPrompt />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'TopBar',
      file: 'components/TopBar.tsx',
      kw: 'entête chrome marque thème langue topbar barre haut',
      render: () => (
        <Demo label="Le chrome minimal des surfaces hors-hub (/, /login, /pair, /partage) : marque, jour/nuit, FR/EN. Volontairement sans badge ni compteur. `children` glisse une action de plus à gauche des deux boutons.">
          <TopBar />
        </Demo>
      ),
    },
    {
      cat: 'Rangées & actions',
      name: 'SwipeDeletePane',
      file: 'components/SwipeDeletePane.tsx',
      kw: 'glisser supprimer swipe delete pane rouge rangée liste',
      render: () => (
        <Demo label="Le panneau rouge que `useSwipeToDelete` découvre DERRIÈRE une `.list-row` quand l'avant glisse vers la gauche. Le hook tient le geste, ce composant tient le décor — il était copié à la main dans La liste et Ajout rapide. `aria-hidden` + inerte par choix : le doigt le pilote, et chaque appelant garde un miroir non-tactile (RowActions, un Supprimer de feuille d'édition).">
          <div className="devkit__swipe-demo">
            <SwipeDeletePane label="Supprimer" />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'HelpDot',
      file: 'components/HelpDot.tsx',
      kw: 'aide help point interrogation guide tutoriel comprendre ?',
      render: () => (
        <Demo label="Le « ? » posé après un titre de section : lien direct vers SA carte du guide. Deux conditions le cachent — le mode tutoriel éteint (Réglages ▸ Système ▸ Affichage & veille) et la lentille bambin. Bascule l'axe Audience ci-dessus sur « toddler » : il disparaît, et c'est le comportement attendu, pas un bug de la galerie.">
          <p className="devkit__inline-demo">
            Le babillard <HelpDot card="board" />
          </p>
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'SectionIntro',
      file: 'components/SectionIntro.tsx',
      kw: 'première visite accueil section onboarding intro carte bienvenue découvrir',
      render: () => (
        <Demo label="La carte de PREMIÈRE visite d'un onglet — la moitié progressive et en contexte de l'accueil (le tour couvre les bases transversales). Elle relit le contenu de la carte de guide correspondante, donc les deux ne dérivent jamais. Rejetée une fois, elle ne revient pas… sauf depuis Réglages ▸ Découvrir, parce que « déjà vu » décrit un MOMENT, pas une personne. Rien ici si tu l'as déjà rejetée pour cette section — c'est le vrai état de cet appareil.">
          <SectionIntro card="kitchen" />
        </Demo>
      ),
    },
    {
      cat: 'Saisie',
      name: 'DocUploadButton',
      file: 'components/DocUploadButton.tsx',
      kw: 'document pdf joindre téléverser fichier billet voyage plusieurs',
      render: () => (
        <Demo label="« Joindre un document » — la seule pièce jointe qui n'est PAS un memo (useMemoAttach) : des FICHIERS que tu as déjà, plusieurs d'un coup, chacun devenant sa propre note nommée par son nom de fichier, postée tout de suite. C'est cette pluralité qui l'empêche de partager le modèle à un-seul-brouillon. R2 absent → la puce se cache d'elle-même. ⚠ un fichier choisi ici écrit vraiment dans TA maisonnée.">
          <DocUploadButton
            label="Joindre un document"
            endpoint="trip-notes"
            mediaEndpoint="trip-doc-media"
            affectedKey={['devkit-doc-demo']}
          />
        </Demo>
      ),
    },
    // ── The lenses and cards the fixture switch unlocked ────────────────
    {
      cat: 'Affichage',
      name: 'SimpleBoard',
      file: 'components/board/SimpleBoard.tsx',
      kw: 'simple lentille grand-maman post-lecteur babillard agrandi',
      render: () => <SimpleBoardDemo />,
    },
    {
      cat: 'Toddler',
      name: 'ToddlerBoard',
      file: 'components/board/ToddlerBoard.tsx',
      kw: 'bambin babillard tuiles images lecture à voix haute journée',
      render: () => <ToddlerBoardDemo />,
    },
    {
      cat: 'Affichage',
      name: 'MonthView',
      file: 'components/board/MonthView.tsx',
      kw: 'mois calendrier grille jour panneau rendez-vous repas',
      render: () => <MonthViewDemo />,
    },
    {
      cat: 'Affichage',
      name: 'YearView',
      file: 'components/board/YearView.tsx',
      kw: 'année douze mois vue densité anniversaire scolaire',
      render: () => <YearViewDemo />,
    },
    {
      cat: 'Affichage',
      name: 'RoutinesTab',
      file: 'components/maison/RoutinesTab.tsx',
      kw: 'routines aperçu moments matin soir cartes maison',
      render: () => <RoutinesTabDemo />,
    },
    {
      cat: 'Toddler',
      name: 'NotesKidView',
      file: 'components/cercle/NotesKidView.tsx',
      kw: 'bambin notes famille lecture à voix haute écouter',
      render: () => (
        <Demo label="Les notes de la famille pour un pré-lecteur : on écoute plutôt qu'on lit. Elle va chercher ses propres notes.">
          <BoardLensNote />
          <div className="devkit__lens">
            <NotesKidView />
          </div>
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'SampleBanner',
      file: 'components/SampleBanner.tsx',
      kw: 'exemple bandeau démo bac à sable garder ma maisonnée effacer',
      render: () => (
        <Demo label="Le bandeau des données d'exemple — et, dans un bac à sable de démo, son autre visage : « Garder ma maisonnée ». Il ne s'affiche que si la maisonnée porte encore des données semées, ou si la session est un bac à sable : ici, le plus souvent, rien. C'est le bon comportement, pas un specimen cassé.">
          <SampleBanner />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'WelcomeCard',
      file: 'components/WelcomeCard.tsx',
      kw: 'accueil première fois installation étapes maisonnée nouvelle démarrer',
      render: () => (
        <Demo label="La carte de premier démarrage d'une maisonnée toute neuve : trois étapes, cochées d'après de VRAIS progrès (pas un drapeau local), plus les portes vers le tour guidé et les données d'exemple. Elle disparaît d'elle-même une fois la maison habitée — donc ici, si ta maisonnée est établie, elle ne rend rien.">
          <WelcomeCard members={[{ id: 'm1' }]} />
        </Demo>
      ),
    },
    {
      cat: 'Feedback',
      name: 'DidYouKnowCard · WhatsNewLine',
      file: 'components/operator/discover.tsx',
      kw: 'découvrir savais-tu quoi de neuf réglages astuce nouveauté',
      render: () => (
        <>
          <Demo label="« Le savais-tu ? » — une astuce à la fois dans Réglages ▸ Découvrir, tirée du guide lui-même pour que les deux ne dérivent jamais.">
            <DidYouKnowCard />
          </Demo>
          <Demo label="« Quoi de neuf » — une ligne par nouveauté non vue, puis plus rien. Pas un fil, pas une pastille : une fois lue, elle s'efface pour de bon.">
            <WhatsNewLine />
          </Demo>
        </>
      ),
    },
    // ── Board cards ─────────────────────────────────────────────────────
    // The parity audit excused ~22 components with « needs live household data ».
    // Two of those excuses were simply wrong — DayNote and ActivityBring take props
    // and always did. The rest now have the « Données : Exemple » switch above.
    {
      cat: 'Affichage',
      name: 'DayNote',
      file: 'components/board/DayNote.tsx',
      kw: 'note du jour cuisine babillard mémo journée demain préparation',
      render: () => (
        <>
          <Demo label="La note d'une journée, écrite dans La cuisine et relue en lecture seule sur le babillard. Teintée par la personne qu'elle concerne (ici Camille) ; sans personne, elle prend la teinte neutre de la Maisonnée.">
            <DayNote
              note={{ id: 'dn1', text: 'Sortir le bac bleu · Léa a sa collation spéciale', member_id: 'm1' }}
              members={DEMO_BOARD_MEMBERS}
            />
          </Demo>
          <Demo label="`label` réécrit l'entête — c'est ainsi que la note de PRÉPARATION de demain apparaît aujourd'hui sans se faire passer pour celle d'aujourd'hui.">
            <DayNote
              note={{ id: 'dn2', text: 'Préparer les sacs de piscine ce soir', member_id: null }}
              members={DEMO_BOARD_MEMBERS}
              label="Note · Demain"
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Affichage',
      name: 'ActivityBring',
      file: 'components/board/ActivityBring.tsx',
      kw: 'à apporter avant de partir activité soccer gourde liste modèle todo',
      render: () => (
        <Demo label="« À apporter » dans « Avant de partir » : une activité est un rendez-vous récurrent portant un `bring_template_id` (une liste todo enregistrée), et la carte en montre les items. « Ajouter à cocher » instancie la liste sur la journée en vraies tâches cochables. Les modèles de listes arrivent avec les données d'exemple.">
          <ActivityBring
            events={[
              { id: 'ev1', title: 'Soccer de Léa', bring_template_id: 'tpl-soccer' },
              { id: 'ev2', title: 'Piscine', bring_template_id: 'tpl-piscine' },
            ]}
            day={todayLocalDay()}
          />
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'DepartureCard',
      file: 'components/board/DepartureCard.tsx',
      kw: 'avant de partir départ matin lunchs sacs météo carte babillard',
      render: () => (
        <Demo label="« Avant de partir » — la carte pré-vol du matin. Elle va chercher SES propres données (le payload du babillard, que la page sondait déjà : zéro requête de plus), donc à vide elle ne montre rien. C'est exactement le genre de carte que la galerie ne pouvait pas montrer avant l'interrupteur « Données ».">
          <DepartureCard />
        </Demo>
      ),
    },
    {
      cat: 'Affichage',
      name: 'ARegler',
      file: 'components/board/ARegler.tsx',
      kw: 'à régler frictions signaux anniversaire cadeau manquant babillard puce carte',
      render: () => (
        <>
          <Demo label="« À régler » — les petites frictions que la maison a laissées en plan (une fête sans idée de cadeau, un projet en retard). Elle se lit depuis son propre hook. Vide, elle ne rend RIEN : c'est une carte qui a le droit de disparaître (useReportEmpty), pas une carte qui affiche « rien à régler ».">
            <ARegler enabled variant="card" />
          </Demo>
          <Demo label="`variant='chip'` — la même chose en une puce en ligne, hors CardSlot (elle ne signale donc pas son vide au babillard).">
            <ARegler enabled variant="chip" />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'FaceSheet',
      file: 'components/FaceSheet.tsx',
      kw: 'visage face qui es-tu profil maisonnée feuille choisir personne pastille mot',
      render: () => <FaceSheetDemo />,
    },
    {
      cat: 'Affichage',
      name: 'CarnetDocs',
      file: 'components/cercle/CarnetDocs.tsx',
      kw: 'documents pièces jointes pdf facture manuel carnet voyage vignettes liste',
      render: () => (
        <>
          <Demo label="La bande de documents attachés à un carnet (facture, manuel, photo). Elle est partagée telle quelle entre Le cercle et Voyage — un vrai primitif inter-sections, et c'est pourquoi elle a rejoint cette galerie. Une tuile PDF ouvre une feuille de lecture avec un <iframe> ; une tuile image zoome en plein écran. Ici les clés sont des `.pdf` fictives : la tuile PDF se dessine sans réseau, une image demanderait une vraie clé R2.">
            <CarnetDocs keys={['exemple-facture.pdf', 'exemple-manuel.pdf']} onRemove={() => {}} />
          </Demo>
          <Demo label="`variant='list'` : mêmes vignettes, mais le NOM du fichier à côté — la façon lisible de vérifier une pile de documents de voyage sur un téléphone, où des petits carrés anonymes se ressemblent tous.">
            <CarnetDocs
              keys={['billet-avion.pdf', 'reservation-hotel.pdf']}
              variant="list"
              labelFor={(k) => (k.startsWith('billet') ? 'Billet d’avion.pdf' : 'Réservation hôtel.pdf')}
            />
          </Demo>
        </>
      ),
    },
    {
      cat: 'Saisie',
      name: 'MealPlanPicker',
      file: 'components/kitchen/MealPlanPicker.tsx',
      kw: 'planifier repas jour créneau semaine souper dîner mettre sur un jour',
      render: () => <MealPlanPickerDemo />,
    },
    {
      cat: 'Overlays & chrome',
      name: 'FormScene',
      file: 'components/FormScene.tsx',
      kw: 'scène formulaire plein écran ajout rendez-vous corvée routine projet coquille shell',
      render: () => (
        <Demo label="La coquille `.scene` des formulaires d'ajout de l'opérateur (rendez-vous / corvée / routine / projet maison). Elle apporte le SceneHead, Échap, le renvoi d'un invité, la liste des membres — et depuis 2026-09-09 un `card`, parce que ces cinq écrans étaient les SEULS sans « ? » : précisément là où une première venue rencontre des champs à interpréter. Elle porte aussi le contrat clavier (`.scene` = `.vv-fit` + `.vv-slack` gratuits).">
          <FormSceneDemo />
        </Demo>
      ),
    },
    {
      cat: 'Overlays & chrome',
      name: 'DrawPad',
      file: 'components/DrawPad.tsx',
      kw: 'dessin dessiner pad crayon pinceau remplir calquer aplatir note dessinée scene',
      render: () => (
        <Demo label="Le pad à dessin (#14) : crayon (perfect-freehand), remplissage SOUS l'encre, calques, « Aplatir ». Il rend deux choses à l'appelant — le PNG plat (coup d'œil sur le babillard, partage) ET le JSON de scène ré-éditable — d'où `media_key` + `scene_key` côté schéma. `filigrane` charge un dessin existant en calque de traçage estompé au lieu de traits éditables : on redessine par-dessus, l'original ne bouge pas. Ici rien n'est enregistré : « Enregistrer » referme.">
          <DrawPadDemo />
        </Demo>
      ),
    },
  ]

  // Filter inline, NOT via useMemo. `entries` is rebuilt every render and each
  // entry's `render` closure captures the current interactive-specimen state
  // (readReviewOpen, sheetOpen, the detail-sheet open flag, …). Memoizing `shown`
  // on a hand-kept dep list silently froze those closures whenever the dep list
  // missed a flag — clicking "open" on such a specimen did nothing. Filtering ≤~60
  // entries by substring is microseconds, so just recompute every render and the
  // closures always reflect live state.
  const q = query.trim().toLowerCase()
  const shown = !q
    ? entries
    : entries.filter((e) => (e.name + ' ' + e.file + ' ' + e.cat + ' ' + (e.kw ?? '')).toLowerCase().includes(q))

  // Group the (filtered) entries by category, preserving first-seen order.
  const cats: string[] = []
  for (const e of shown) if (!cats.includes(e.cat)) cats.push(e.cat)

  return (
    <div className="devkit">
      <header className="devkit__bar">
        <div className="devkit__bar-title">
          <Link to="/settings" className="devkit__backbtn" aria-label={t.common.back} title={t.common.back}>
            <Icon name="arrow-left-bold" size={18} />
          </Link>
          <Icon name="gear-six-bold" size={22} />
          <strong>Kit · composants</strong>
          <span className="devkit__count mono">{shown.length}</span>
        </div>
        <input
          className="input devkit__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Chercher un composant ou un fichier…"
          aria-label="Chercher un composant"
        />
        <div className="devkit__axes">
          <AxisToggle<Theme>
            label="Thème"
            value={theme}
            options={[
              { v: 'day', label: 'Jour' },
              { v: 'night', label: 'Nuit' },
            ]}
            onChange={(v) => {
              setTheme(v)
              setThemeMirror(v)
            }}
          />
          <AxisToggle<Surface>
            label="Surface"
            value={surface}
            options={[
              { v: 'kiosk', label: 'Kiosk' },
              { v: 'mobile', label: 'Mobile' },
            ]}
            onChange={setSurface}
          />
          <AxisToggle<Audience>
            label="Audience"
            value={audience}
            options={[
              { v: 'parent', label: 'Parent' },
              { v: 'toddler', label: 'Toddler' },
            ]}
            onChange={setAudience}
          />
          <AxisToggle<'fr' | 'en'>
            label="Langue"
            value={lang}
            options={[
              { v: 'fr', label: 'FR' },
              { v: 'en', label: 'EN' },
            ]}
            onChange={setLang}
          />
          <AxisToggle<'off' | 'on'>
            label="Données"
            value={fixtures ? 'on' : 'off'}
            options={[
              { v: 'off', label: 'Réelles' },
              { v: 'on', label: 'Exemple' },
            ]}
            onChange={(v) => setFixtures(v === 'on')}
          />
        </div>
        {locked && <p className="devkit__warn mono">Kiosk verrouillé (?kid=1) — l’audience est figée.</p>}
        {/* One line, on a page whose point is the specimens below it. The first draft
            ran seven lines at 390px and pushed every card off the screen — the same
            lean rule the app's own surfaces live under (LEAN.md). */}
        {fixtures && (
          <p className="devkit__warn mono">
            Fixtures e2e en lecture, écritures avalées. Ta maisonnée n’est pas touchée.
          </p>
        )}
      </header>

      <main className="devkit__body">
        {shown.length === 0 ? (
          <EmptyState>Aucun composant pour « {query} ».</EmptyState>
        ) : (
          cats.map((cat) => (
            <section key={cat} className="devkit__cat">
              <h2 className="devkit__cat-title">{cat}</h2>
              {shown
                .filter((e) => e.cat === cat)
                .map((e) => (
                  <EntryCard key={e.name} entry={e} open={!!q} />
                ))}
            </section>
          ))
        )}
      </main>
    </div>
  )
}

function swap<T>(arr: T[], a: number, b: number): T[] {
  if (b < 0 || b >= arr.length) return arr
  const next = [...arr]
  next.splice(b, 0, ...next.splice(a, 1))
  return next
}

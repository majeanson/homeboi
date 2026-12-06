import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useT, useLang } from '../../i18n'
import { useOperatorT } from '../../i18n.operator'
import { type HelpMode } from '../../lib/helpMode'
import { OperatorSection } from './OperatorSection'
import { api } from '../../lib/api'
import { useARegler, frictionRow, type Friction } from '../../lib/aRegler'
import { useWrite, writeFailed } from '../../lib/write'
import { useDeferredRemoval } from '../../lib/useDeferredRemoval'
import { A_REGLER_KEY } from '../../lib/queryKeys'
import { Avatar } from '../Avatar'
import { EmptyState } from '../EmptyState'
import { LoadError } from '../LoadError'
import { Icon } from '../Icon'
import { colourFor } from '../../lib/things'

// "Cette semaine ensemble" — a calm, READ-ONLY weekly ritual surface (Réglages).
// The week AHEAD (meals, who's at work, birthdays, events, projects) and the week
// BEHIND ("ce qu'on a fait ensemble" — chores/routines/projects, by FACE). It widens
// the chore-ledger pattern to the whole household and keeps its calm tenet: faces +
// names, NO count / tally / ranking / streak / score (NFR-CALM-1). Data: /api/this-week.

interface Face {
  memberId: string | null
  name: string | null
  avatarKind: string | null
  avatarRef: string | null
  colour: string | null
}
interface WeekData {
  ahead: {
    meals: { date: number; slot: string; title: string }[]
    events: { title: string; at: number; allDay: number; who: string | null }[]
    birthdays: { name: string; at: number; age: number | null }[]
    work: { at: number; label: string | null; who: string | null; face: Face }[]
    projects: { title: string; at: number; color: string | null }[]
  }
  behind: {
    chores: { date: number; choreTitle: string; choreColor: string | null; helpers: Face[] }[]
    routines: { name: string; who: string | null; face: Face }[]
    projects: { title: string; color: string | null }[]
  }
}

const THIS_WEEK_KEY = ['this-week']

export function ThisWeekTogetherSection({ help }: { help?: HelpMode }) {
  const t = useT()
  const o18n = useOperatorT()
  const { lang } = useLang()
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: THIS_WEEK_KEY, queryFn: () => api<WeekData>('this-week') })
  // « À régler » — the cross-domain heads-up rides at the top of the ritual: resolve
  // these few frictions first, then read the week. Always enabled here (Réglages is
  // operator-only). One-tap fix links per row; empties to « Tout est sous contrôle ».
  const allFrictions = useARegler(true).data?.signals ?? []
  // « Plus tard » — quiet ONE friction until tomorrow (migration 0122). It lives
  // HERE, on the full list, not on the board's hero tile: this is the one surface
  // where each friction owns a row with room for its own control, and adding an ✕
  // to the calmest glance in the app would spend chrome on every household that
  // never needs it. The board card links here whenever there's more than one.
  //
  // Household-scoped on purpose: the kitchen tablet must stop nagging about what
  // the phone just acknowledged. Deferred undo, so a mis-tap costs nothing — and
  // nothing is deleted either way, the signal simply returns tomorrow if it's
  // still true.
  // useDeferredRemoval, not a bare undo toast: the scan is LIVE-POLLED, so hiding
  // optimistically and writing later lets the next poll resurrect the row mid-undo
  // (the flash-back glitch this hook exists for). It hides now, holds the write
  // behind the toast, and waits for a fresh frame before un-hiding.
  const write = useWrite()
  const snoozed = useDeferredRemoval(A_REGLER_KEY)
  const snooze = (f: Friction) =>
    snoozed.remove([f.key], t.aRegler.snoozed, () =>
      write('a-regler', { method: 'POST', body: { key: f.key }, affectedKeys: [A_REGLER_KEY] }).catch(writeFailed),
    )

  // Rows mid-snooze are hidden here, keyed by the signal's own stable key.
  const frictions = snoozed.visible(allFrictions.map((f) => ({ ...f, id: f.key })))

  const dayName = (sec: number) => new Date(sec * 1000).toLocaleDateString(loc, { weekday: 'short', day: 'numeric' })

  // A face chip (reuses the chore-ledger Avatar+name idiom). null name → calm fallback.
  const faceChip = (f: Face, i: number) => {
    const label = f.name ?? o18n.ledgerHelperChild
    return (
      <span key={`${f.memberId ?? 'x'}-${i}`} className="ledger__helper">
        <Avatar kind={f.avatarKind} photo={f.avatarRef} colour={f.colour} name={label} size={28} />
        <span className="ledger__name">{label}</span>
      </span>
    )
  }

  const ahead = data?.ahead
  const behind = data?.behind
  const hasAhead =
    !!ahead && (ahead.meals.length || ahead.events.length || ahead.birthdays.length || ahead.work.length || ahead.projects.length)
  const hasBehind =
    !!behind && (behind.chores.length || behind.routines.length || behind.projects.length)

  return (
    <OperatorSection title={o18n.thisWeekTitle} help={help} helpKey="thisWeek">
      <p className="operator__hint mono">{o18n.thisWeekHint}</p>

      {/* « À régler » — the few cross-domain frictions to resolve first, each a one-tap
          fix link. Calm: empties to « Tout est sous contrôle », never a backlog — and an
          empty one drops the marigold ⚠ frame (--clear): an alarm around good news read
          as « something is wrong » (UX walk, 2026-10-01). */}
      <div className={'tweek__regler' + (frictions.length === 0 ? ' tweek__regler--clear' : '')}>
        <h3 className="tweek__col-h">
          <Icon name={frictions.length === 0 ? 'check-bold' : 'warning-bold'} size={14} /> {t.aRegler.title}
        </h3>
        {frictions.length === 0 ? (
          <EmptyState tone="calm">{t.aRegler.empty}</EmptyState>
        ) : (
          frictions.map((f) => {
            const r = frictionRow(f, t)
            return (
              // The « Plus tard » button is a SIBLING of the link, never inside it:
              // a control nested in a link is a nested interactive, which no screen
              // reader or keyboard handles sanely (and is the same defect being
              // fixed in « Notre monde »).
              <div key={f.key} className="tweek__row a-regler__row">
                <Link to={f.href} className="a-regler__row-link">
                  <Icon name={r.icon} size={15} /> <span>{r.text}</span>
                </Link>
                <button
                  type="button"
                  className="tidy-btn a-regler__snooze"
                  onClick={() => snooze(f)}
                  title={t.aRegler.snooze}
                  aria-label={`${t.aRegler.snooze} — ${r.text}`}
                >
                  <Icon name="clock-counter-clockwise-bold" size={15} />
                </button>
              </div>
            )
          })
        )}
      </div>

      {isLoading ? null : isError && !data ? (
        // A failed fetch must NOT read as "an empty, calm week" — that quietly hides
        // real chores/meals/events. Show it as an error (only when we have no cached
        // frame to fall back on; a stale poll keeps showing the last good week).
        // THIS_WEEK_KEY has no `live` poll, so the retry door is the only one there is.
        <LoadError onRetry={() => void refetch()} />
      ) : (
        <div className="tweek">
          {/* ---- Week ahead ---- */}
          <div className="tweek__col">
            <h3 className="tweek__col-h">{o18n.thisWeekAhead}</h3>
            {!ahead || !hasAhead ? (
              <EmptyState tone="calm">{o18n.thisWeekAheadEmpty}</EmptyState>
            ) : (
              <>
                {!!ahead.birthdays.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="cake-bold" size={14} /> {o18n.thisWeekBirthdays}</h4>
                    {ahead.birthdays.map((b, i) => (
                      <div key={i} className="tweek__row">
                        <span className="tweek__when mono">{dayName(b.at)}</span>
                        <span className="tweek__what">
                          {b.name}
                          {b.age != null && <span className="tweek__sub mono"> · {o18n.thisWeekYears(b.age)}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {!!ahead.meals.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="fork-knife-bold" size={14} /> {o18n.thisWeekMeals}</h4>
                    {ahead.meals.map((m, i) => (
                      <div key={i} className="tweek__row">
                        <span className="tweek__when mono">{dayName(m.date)}</span>
                        <span className="tweek__what">{m.title}</span>
                      </div>
                    ))}
                  </div>
                )}
                {!!ahead.work.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="clock-bold" size={14} /> {o18n.thisWeekWork}</h4>
                    {ahead.work.map((w, i) => (
                      <div key={i} className="tweek__row">
                        <span className="tweek__when mono">{dayName(w.at)}</span>
                        <span className="tweek__what tweek__what--face">
                          {faceChip(w.face, i)}
                          {w.label && <span className="tweek__sub mono"> {w.label}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {!!ahead.events.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="calendar-dots-bold" size={14} /> {o18n.thisWeekEvents}</h4>
                    {ahead.events.map((e, i) => (
                      <div key={i} className="tweek__row">
                        <span className="tweek__when mono">{dayName(e.at)}</span>
                        <span className="tweek__what">
                          {e.title}
                          {e.who && <span className="tweek__sub mono"> · {e.who}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {!!ahead.projects.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="paint-brush-bold" size={14} /> {o18n.thisWeekProjects}</h4>
                    {ahead.projects.map((p, i) => (
                      <div key={i} className="tweek__row">
                        <span className="tweek__when mono">{dayName(p.at)}</span>
                        <span className="tweek__what">{p.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* ---- Week behind ---- */}
          <div className="tweek__col">
            <h3 className="tweek__col-h">{o18n.thisWeekBehind}</h3>
            {!behind || !hasBehind ? (
              <EmptyState tone="calm">{o18n.thisWeekBehindEmpty}</EmptyState>
            ) : (
              <>
                {!!behind.chores.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="broom-bold" size={14} /> {o18n.thisWeekChores}</h4>
                    {behind.chores.map((c, i) => (
                      <div key={i} className="tweek__row tweek__row--faces">
                        <span className="tweek__spine" style={{ background: colourFor('chore', c.choreColor) }} aria-hidden="true" />
                        <span className="tweek__chore">{c.choreTitle}</span>
                        <span className="ledger__helpers">{c.helpers.map((h, j) => faceChip(h, j))}</span>
                      </div>
                    ))}
                  </div>
                )}
                {!!behind.routines.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="sun-bold" size={14} /> {o18n.thisWeekRoutines}</h4>
                    {behind.routines.map((r, i) => (
                      <div key={i} className="tweek__row tweek__row--faces">
                        <span className="tweek__chore">{r.name}</span>
                        <span className="ledger__helpers">{faceChip(r.face, i)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {!!behind.projects.length && (
                  <div className="tweek__group">
                    <h4 className="tweek__h mono"><Icon name="paint-brush-bold" size={14} /> {o18n.thisWeekProjects}</h4>
                    {behind.projects.map((p, i) => (
                      <div key={i} className="tweek__row">
                        <span className="tweek__spine" style={{ background: colourFor('project', p.color) }} aria-hidden="true" />
                        <span className="tweek__chore">{p.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </OperatorSection>
  )
}

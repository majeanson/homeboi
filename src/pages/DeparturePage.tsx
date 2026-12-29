import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useT, useLang } from '../i18n'
import { api, isUnauthorized } from '../lib/api'
import { live } from '../lib/query'
import { type Weather, type DayOutlook, weatherIcon, weatherTint, weatherTip } from '../lib/weather'
import { useBoardData } from '../lib/queryHooks'
import { colorOf, nameOf } from '../components/board/types'
import type { TaskCell } from '../lib/tasks'
import { AvatarStack } from '../components/AvatarStack'
import { eventMembers, memberFaces } from '../lib/eventPeople'
import { useFaceRoster } from '../lib/petFaces'
import { todayLocalDay, addLocalDays } from '../lib/localDay'
import { formatDayLong, capitalize } from '../lib/format'
import { MONTH_KEY, WEATHER_KEY } from '../lib/queryKeys'
import { SceneHead } from '../components/SceneHead'
import { EmptyState } from '../components/EmptyState'
import { loadStateOf, PairPrompt } from '../components/Fallback'
import { TodoSection } from '../components/todos/TodoSection'
import { SectionAdd, useSectionAdd } from '../components/SectionAdd'
import { Act } from '../components/board/Act'
import { AutoCard } from '../components/board/AutoCard'
import { ActivityBring } from '../components/board/ActivityBring'
import { DayNote } from '../components/board/DayNote'
import { InlineIcon } from '../components/Icon'
import { useSceneClose, useEscapeKey } from '../lib/sceneNav'

// #17 — departure mode: one calm "before you go" screen for a chosen day (today by
// default, or ?day=<local-midnight sec> when reached from a specific day page).
// It fuses the day's departure CHECKLISTS (the shared TodoSection, checklist
// instances only since the mig-0116 split — loose todos live on « À faire »), that
// day's EVENTS + CORVÉES + fridge/day NOTE (read from /api/month, the same window
// the calendar uses), and — for today — the WEATHER dressing tip and the « L'auto »
// glance. Navigate-only: nothing is written on entry; tick a checklist item and it
// syncs everywhere. Reuses board data + shared components — no new endpoint.

interface DepMonth {
  events: { id: string; title: string; at: number; all_day: number; member_id: string | null; passengers?: string | null; contact_name?: string | null; business_name?: string | null; birthday?: boolean; bring_template_id?: string | null; day: number }[]
  tasks?: TaskCell[]
  dayNotes: { id: string; text: string; member_id: string | null; day: number }[]
}

export function DeparturePage() {
  const t = useT()
  const { lang } = useLang()
  const close = useSceneClose('/board')
  useEscapeKey(close)
  // The checklist picker waits behind the heading ＋ (shared SectionAdd) — see the
  // TodoSection call below.
  const listAdd = useSectionAdd()

  const [params] = useSearchParams()
  const today = todayLocalDay()
  const dayParam = Number(params.get('day'))
  const day = Number.isFinite(dayParam) && dayParam > 0 ? dayParam : today
  const isToday = day === today
  const isTomorrow = day === addLocalDays(today, 1)

  const board = useBoardData().data
  const members = board?.members ?? []
  const wx = useQuery({ queryKey: WEATHER_KEY, queryFn: () => api<{ weather: Weather | null; tomorrow: DayOutlook | null }>('weather'), staleTime: 15 * 60 * 1000 }).data
  const weather = wx?.weather ?? null
  const tip = weatherTip(weather)

  // That day's events + corvées + fridge note, from the same /api/month window the
  // calendar + the day page use (DST-safe, recurring expanded server-side).
  const month = useQuery({ queryKey: [...MONTH_KEY, day, addLocalDays(day, 1)], queryFn: () => api<DepMonth>(`month?from=${day}&to=${addLocalDays(day, 1)}`), ...live })
  const data = month.data
  const events = data?.events ?? []
  const roster = useFaceRoster(members, events) // + the animals, when one is FOR a rendez-vous (review #31)
  // The day's recurring rotation chores (whose turn it is) + today's one-off « À
  // faire » (those are a today glance, so only on the today screen).
  // The day's tasks: the calendar's one rule (every dated task, every occurrence), open ones.
  const chores = (data?.tasks ?? []).filter((c) => !c.done)
  const dayNote = data?.dayNotes?.[0] ?? null

  const timeLabel = (at: number, all_day: number) =>
    all_day ? t.departure.allDay : new Date(at * 1000).toLocaleTimeString(lang === 'fr' ? 'fr-CA' : 'en-CA', { hour: '2-digit', minute: '2-digit' })

  // Header names the day when it isn't today, so a departure reached from « Demain »
  // reads as such.
  const title = isToday ? t.departure.title : `${t.departure.title} · ${capitalize(formatDayLong(day, lang))}`

  // Weather is a "now" glance: the live card for today, tomorrow's outlook for
  // tomorrow, nothing further out.
  const tomorrow = wx?.tomorrow ?? null
  const tomorrowTip = tomorrow ? weatherTip({ bucket: tomorrow.bucket, isDay: true, tempC: tomorrow.lowC }) : null

  if (isUnauthorized(month.error)) return <PairPrompt />
  // One read feeds the plan, the corvées and the day note: its wait, or its one retry, is
  // said once, in the plan section.
  const wait = loadStateOf(month, { shape: 'row', count: 3 })

  return (
    <div className="scene departure"aria-label={title}>
      <SceneHead card="todos" title={title} icon="key-bold" onClose={close} />
      <div className="scene__body departure__body">
        {/* Weather + the one dressing tip — the first glance before the door. */}
        {isToday && weather && (
          <div className="departure__wx" style={{ borderColor: weatherTint(weather) }}>
            <InlineIcon name={weatherIcon(weather)} size={30} color={weatherTint(weather)} />
            <span className="departure__wx-temp">{Math.round(weather.tempC)}°</span>
            <span className="departure__wx-text">
              <span className="departure__wx-cond">{t.weather[weather.bucket]}</span>
              {tip && <span className="departure__wx-tip mono">{t.weather.tip[tip]}</span>}
            </span>
          </div>
        )}
        {isTomorrow && tomorrow && (
          <div className="departure__wx" style={{ borderColor: weatherTint({ bucket: tomorrow.bucket, isDay: true, tempC: tomorrow.highC }) }}>
            <InlineIcon name={weatherIcon({ bucket: tomorrow.bucket, isDay: true, tempC: tomorrow.highC })} size={30} color={weatherTint({ bucket: tomorrow.bucket, isDay: true, tempC: tomorrow.highC })} />
            <span className="departure__wx-temp">{Math.round(tomorrow.highC)}° / {Math.round(tomorrow.lowC)}°</span>
            <span className="departure__wx-text">
              <span className="departure__wx-cond">{t.weather[tomorrow.bucket]}</span>
              {tomorrowTip && <span className="departure__wx-tip mono">{t.weather.tip[tomorrowTip]}</span>}
            </span>
          </div>
        )}

        {/* The day's departure CHECKLISTS (the « Avant de partir » split, mig 0116) —
            checklist instances only, each folded under its title; the loose todos
            live on « À faire ». Tick one here and it syncs everywhere; the picker
            instantiates a saved checklist pinned to THIS day (today, or the ?day=
            a « Demain » departure was opened for). */}
        <TodoSection
          title={t.departure.lists}
          members={members}
          day={isToday ? undefined : day}
          bento={false}
          show="checklists"
          foldSections
          // The picker (« Ajouter à compléter… » + a solid « Ajouter ») sat open
          // between the heading and the day's actual checklists — an add box on a
          // surface you open to READ what to grab before walking out the door. It
          // waits behind the heading's ＋ now (the shared SectionAdd), opens focused,
          // and folds away once something is written.
          picker={listAdd.open ? 'templates' : 'none'}
          addAutoFocus={listAdd.autoFocus}
          onAdded={listAdd.close}
          action={<SectionAdd open={listAdd.open} onToggle={listAdd.toggle} label={t.todos.addPlaceholder} />}
        />

        {/* « À apporter » — the bring-lists for the day's activities (soccer cleats,
            instrument…). One tap promotes one into the checklist above. */}
        <ActivityBring events={events} day={day} />

        {/* The day's fridge / day note (« Sans gluten ce soir »…) — the shared board
            card; read-aloud only in toddler. Hidden when the day carries no note. */}
        {dayNote && <DayNote note={dayNote} members={members} label={t.board.dayNote} />}

        {/* The day's plan — a read-only reminder of what it holds before you go. */}
        <section className="departure__events">
          <h2 className="departure__h mono">{t.departure.today}</h2>
          {wait ?? (events.length === 0 ? (
            <EmptyState tone="calm">{t.departure.noEvents}</EmptyState>
          ) : (
            <ul className="departure__agenda">
              {events.map((e) => {
                const who = e.business_name ?? e.contact_name ?? nameOf(roster, eventMembers(e)[0] ?? null)
                // « Qui » — a face stack when several people share it (the peek + form
                // list them all); a solo rendez-vous keeps its plain name.
                const faces = memberFaces(eventMembers(e), roster)
                return (
                  <li key={e.id} className="departure__ev">
                    <span className="departure__ev-time mono">{timeLabel(e.at, e.all_day)}</span>
                    <span className="departure__ev-title">
                      {e.birthday && <InlineIcon name="cake-bold" size={14} />} {e.title}
                    </span>
                    {faces.length > 1 ? (
                      <AvatarStack faces={faces} size={18} />
                    ) : (
                      who && <span className="departure__ev-who mono">{who}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          ))}
        </section>

        {/* The day's corvées — whose turn it is, before everyone scatters. Read-only
            (the board / day page is where you tick them); hidden when there are none. */}
        {chores.length > 0 && (
          <section className="departure__chores">
            <h2 className="departure__h mono">{t.departure.chores}</h2>
            {chores.map((c) => (
              <Act key={c.id} cat="chore" title={c.title} who={nameOf(members, c.who_id) ?? undefined} color={c.color ?? colorOf(members, c.who_id) ?? undefined} />
            ))}
          </section>
        )}

        {/* « L'auto » — is the car free, who has it, today's rides. A "now" glance, so
            today only; renders nothing when the household uses no car. */}
        {isToday && <AutoCard />}
      </div>
    </div>
  )
}

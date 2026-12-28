import { useQuery } from '@tanstack/react-query'
import { useLang } from '../i18n'
import { useOperatorT } from '../i18n.operator'
import { type HelpMode } from '../lib/helpMode'
import { OperatorSection } from './operator/OperatorSection'
import { api } from '../lib/api'
import { CHORES_LEDGER_KEY } from '../lib/queryKeys'
import { Avatar } from './Avatar'
import { EmptyState } from './EmptyState'
import { loadStateOf } from './Fallback'
import { colourFor } from '../lib/things'

// "Qui a fait quoi cette semaine ?" — the calm, READ-ONLY chore fairness ledger.
// It settles "it's not my turn" by SHOWING the recent shared record, not scoring
// it: day subheadings, the chore's colour spine, the names/faces who pitched in.
// Deliberately NO count, NO tally, NO ranking, NO "you're behind" (NFR-CALM-1) —
// observation only, neutral tone, no urgency. Reads the append-only contribution
// log via /api/chores-ledger (see functions/api/chores-ledger.ts).

interface Helper {
  memberId: string | null
  name: string | null
  role: string
  avatarKind: string | null
  avatarRef: string | null
  colour: string | null
}
interface LedgerRow {
  date: number
  choreId: string
  choreTitle: string
  choreColor: string | null
  helpers: Helper[]
}


export function ChoreLedger({ help }: { help?: HelpMode | undefined }) {
  const o18n = useOperatorT()
  const { lang } = useLang()
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const ledgerQ = useQuery({
    queryKey: CHORES_LEDGER_KEY,
    queryFn: () => api<{ since: number; ledger: LedgerRow[] }>('chores-ledger'),
  })
  const ledger = ledgerQ.data?.ledger ?? []
  const wait = loadStateOf(ledgerQ, { shape: 'row', count: 3 })

  // Group rows under a day subheading, newest day first (the API already sorts
  // newest-first; rows of the same day are contiguous).
  const days: { date: number; rows: LedgerRow[] }[] = []
  for (const row of ledger) {
    const last = days[days.length - 1]
    if (last && last.date === row.date) last.rows.push(row)
    else days.push({ date: row.date, rows: [row] })
  }

  const dayLabel = (sec: number) =>
    new Date(sec * 1000).toLocaleDateString(loc, { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <OperatorSection title={o18n.ledgerTitle} help={help} helpKey="choreLedger">
      {wait ? (
        wait
      ) : days.length === 0 ? (
        <EmptyState tone="calm">{o18n.ledgerEmpty}</EmptyState>
      ) : (
        <div className="ledger">
          {days.map((d) => (
            <div key={d.date} className="ledger__day">
              <h3 className="ledger__date mono">{dayLabel(d.date)}</h3>
              <ul className="ledger__rows">
                {d.rows.map((row) => (
                  <li key={`${d.date}-${row.choreId}`} className="ledger__row">
                    {/* The chore's colour spine — same cue as everywhere a chore
                        shows; purely decorative, never a status. */}
                    <span
                      className="ledger__spine"
                      style={{ background: colourFor('chore', row.choreColor) }}
                      aria-hidden="true"
                    />
                    <div className="ledger__body">
                      <span className="ledger__chore">{row.choreTitle}</span>
                      <span className="ledger__helpers">
                        {row.helpers.map((h, i) => {
                          // A deleted member (null name) falls back to a calm,
                          // role-based label rather than a blank — never a score.
                          const label = h.name ?? o18n.ledgerHelperChild
                          return (
                            <span key={`${h.memberId ?? h.role}-${i}`} className="ledger__helper">
                              <Avatar
                                kind={h.avatarKind}
                                photo={h.avatarRef}
                                colour={h.colour}
                                name={label}
                                size={28}
                              />
                              <span className="ledger__name">{label}</span>
                            </span>
                          )
                        })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </OperatorSection>
  )
}

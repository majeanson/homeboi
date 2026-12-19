import { useQuery } from '@tanstack/react-query'
import { HEALTH_KEY } from '../lib/queryKeys'
import { Link } from 'react-router-dom'
import { TopBar } from '../components/TopBar'
import { useLang } from '../i18n'
import { api } from '../lib/api'
import { CONTACT, PRIVACY, TERMS, type LegalLang as Lang } from '../../shared/legal'

// « Confidentialité » (/confidentialite) and « Conditions » (/conditions) — Wave 4. The copy,
// and why it lives outside `src/i18n.ts`, is in `shared/legal.ts`. This lazy page is its only
// reader in src/; the Worker writes the French version into the initial HTML for a visitor
// without scripts (worker/legalPage.ts).

function LegalScene({ doc }: { doc: typeof PRIVACY }) {
  const { lang } = useLang()
  const l: Lang = lang === 'en' ? 'en' : 'fr'
  const page = doc[l]
  const c = CONTACT[l]
  // The one live fact on an otherwise static page. `/api/health` is open to an
  // unauthenticated visitor by design (it is what /login reads to decide whether the
  // password-reset door exists), which is exactly the caller this page has.
  const health = useQuery({
    queryKey: HEALTH_KEY,
    queryFn: () => api<{ contact: string | null }>('health'),
    staleTime: 60 * 60_000,
  })
  const contact = health.data?.contact ?? null

  return (
    <div className="page">
      <TopBar />
      <main className="narrow">
        <h1>{page.title}</h1>
        <p className="lead">{page.lead}</p>
        <p className="hint mono">{page.updated}</p>
        {page.sections.map((s) => (
          <section key={s.h}>
            <h2>{s.h}</h2>
            {s.p.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>
        ))}
        <section>
          <h2>{c.h}</h2>
          {contact ? (
            <p>
              {c.lead} <a href={`mailto:${contact}`}>{contact}</a>
            </p>
          ) : (
            <p>{c.none}</p>
          )}
        </section>
        <p className="auth__alt mono">
          <Link to={l === 'en' ? '/conditions' : '/conditions'}>{TERMS[l].title}</Link> ·{' '}
          <Link to="/confidentialite">{PRIVACY[l].title}</Link> · <Link to="/">{l === 'en' ? 'Home' : 'Accueil'}</Link>
        </p>
      </main>
    </div>
  )
}

export function PrivacyPage() {
  return <LegalScene doc={PRIVACY} />
}

export function TermsPage() {
  return <LegalScene doc={TERMS} />
}

// /confidentialite and /conditions WITHOUT scripts. Both are lazy SPA routes, so the initial
// HTML was the generic shell: the home pitch under the home <title>. A visitor with scripts
// off, a text extractor or a reviewer reading the policy before signing up got no policy at
// all. Here the Worker writes the French document (the shell is lang="fr-CA"; one language,
// never both stacked) into that shell, the same HTMLRewriter move as injectShareOg.
//
// WHERE IT GOES: in place of the home pitch's contents, inside the same `.boot-pitch` box in
// #root. That box is hidden the .sr-only way and shown only by index.html's <noscript> style,
// so a visitor with scripts sees no flash of French before an English or night screen, and
// createRoot clears it on the first render, as it does the pitch. The copy is
// shared/legal.ts, the module the React page renders.

import { CONTACT, PRIVACY, TERMS, type LegalDoc } from '../shared/legal'

export type LegalKind = 'privacy' | 'terms'

const DOCS: Record<LegalKind, LegalDoc> = { privacy: PRIVACY.fr, terms: TERMS.fr }

/** Which document a path is: exactly /confidentialite or /conditions, a trailing slash allowed. */
export function legalKindFor(path: string): LegalKind | null {
  const m = /^\/*(confidentialite|conditions)\/?$/.exec(path)
  return m ? (m[1] === 'confidentialite' ? 'privacy' : 'terms') : null
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function documentHtml(doc: LegalDoc, contact: string | null): string {
  const c = CONTACT.fr
  const sections = doc.sections.map((s) => `<section><h2>${esc(s.h)}</h2>${s.p.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`).join('')
  const reach = contact ? `<p>${esc(c.lead)} <a href="mailto:${esc(contact)}">${esc(contact)}</a></p>` : `<p>${esc(c.none)}</p>`
  return (
    `<h1>${esc(doc.title)}</h1><p>${esc(doc.lead)}</p><p>${esc(doc.updated)}</p>${sections}` +
    `<section><h2>${esc(c.h)}</h2>${reach}</section>` +
    `<p><a href="/conditions">${esc(TERMS.fr.title)}</a> · <a href="/confidentialite">${esc(PRIVACY.fr.title)}</a> · <a href="/">Accueil</a></p>`
  )
}

// A document is prose, not a pitch: the no-script style index.html gives `.boot-pitch` centres
// it, which reads badly over twenty paragraphs. Only applies with scripts off, like that style.
const NOSCRIPT_STYLE =
  "<noscript><style>.boot-pitch.boot-legal { text-align: left; } .boot-legal h2 { font-family: 'Baloo 2', system-ui, sans-serif; margin-top: 1.5rem; }</style></noscript>"

// FNV-1a, enough to tell two versions of a page apart in an ETag.
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

const tagMatches = (header: string | null, tag: string) => !!header && header.split(',').some((t) => t.trim() === '*' || t.trim().replace(/^W\//, '') === tag.replace(/^W\//, ''))

/**
 * The shell, rewritten into the document. `shell` must be a full 200 HTML answer (fetched
 * without the visitor's conditional headers); the caller checks that. The ETag is the page's
 * own, never the shell's: a browser holding the generic shell under that tag would otherwise
 * be told « not modified » and keep showing it here. It moves with the shell, the copy and
 * the contact, because the copy ships in the Worker and can change while index.html does not.
 */
export function renderLegal(shell: Response, kind: LegalKind, contact: string | null, pageUrl: string, method: string, ifNoneMatch: string | null = null): Response {
  const doc = DOCS[kind]
  const title = `${doc.title} · Babillard`
  const body = documentHtml(doc, contact)
  const headers = new Headers(shell.headers)
  headers.delete('Content-Length')
  headers.delete('Last-Modified')
  const shellTag = shell.headers.get('ETag')
  headers.delete('ETag')
  if (shellTag) {
    const tag = `W/"lg-${hash(`${shellTag}|${kind}|${title}|${pageUrl}|${body}|${NOSCRIPT_STYLE}`)}"`
    headers.set('ETag', tag)
    if (tagMatches(ifNoneMatch, tag)) {
      void shell.body?.cancel()
      return new Response(null, { status: 304, headers })
    }
  }
  const rewritten = new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(title)
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', doc.lead)
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', title)
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', doc.lead)
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', pageUrl)
      },
    })
    .on('head', {
      element(el) {
        el.append(NOSCRIPT_STYLE, { html: true })
      },
    })
    .on('#root .boot-pitch', {
      element(el) {
        el.setAttribute('class', 'boot-pitch boot-legal')
        el.setInnerContent(body, { html: true })
      },
    })
    .transform(new Response(shell.body, { status: shell.status, headers }))
  if (method === 'HEAD') {
    void rewritten.body?.cancel()
    return new Response(null, { status: rewritten.status, headers: rewritten.headers })
  }
  return rewritten
}

/**
 * GET/HEAD on a legal path → the document page, or null (→ the caller serves the untouched
 * shell) for a non-HTML or non-200 shell or any error. Best-effort, like injectShareOg.
 */
export async function serveLegalPage(assets: Fetcher, request: Request, kind: LegalKind, contact: string | undefined): Promise<Response | null> {
  try {
    // Ask for the full shell: the visitor's If-None-Match names THIS page's tag (or the
    // generic shell's), and a 304 from the assets would leave nothing to rewrite.
    const headers = new Headers(request.headers)
    headers.delete('If-None-Match')
    headers.delete('If-Modified-Since')
    const shell = await assets.fetch(new Request(request.url, { method: 'GET', headers }))
    if (shell.status !== 200 || !(shell.headers.get('content-type') ?? '').includes('text/html')) {
      void shell.body?.cancel()
      return null
    }
    // og:url is the canonical address, without the trailing slash a visitor may have typed.
    const pageUrl = `${new URL(request.url).origin}/${kind === 'privacy' ? 'confidentialite' : 'conditions'}`
    // `|| null`: /api/health hands an empty CONTACT_EMAIL to the page, which shows the
    // « none » sentence for it, and so does this.
    return renderLegal(shell, kind, contact || null, pageUrl, request.method, request.headers.get('If-None-Match'))
  } catch {
    return null
  }
}

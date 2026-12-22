import { describe, it, expect } from 'vitest'
import { anon, ORIGIN } from '../functions/test/d1'
import { CONTACT, PRIVACY, TERMS, type LegalDoc } from '../shared/legal'
import { renderLegal } from './legalPage'

// /confidentialite and /conditions are lazy SPA routes, so without scripts they served the
// generic shell: the home pitch under the home title. A stranger (or a reviewer reading the
// policy before signing up, or a text extractor) got no policy at all. The Worker now writes
// the French document into the initial HTML. The copy comes from shared/legal.ts, never
// retyped here, so a wording change cannot leave this test asserting the old text.

// HTMLRewriter escapes what it inserts; the expectations are compared in that form.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const first = (d: LegalDoc) => d.sections[0]!.p[0]!
const last = (d: LegalDoc) => d.sections.at(-1)!.p.at(-1)!

// A phrase of the home pitch (index.html) that no legal document uses.
const PITCH = 'sans compte, directement sur cette page'

describe('the legal pages without scripts', () => {
  for (const [path, doc] of [
    ['/confidentialite', PRIVACY.fr],
    ['/conditions', TERMS.fr],
  ] as const) {
    it(`${path} carries its own document in the initial HTML`, async () => {
      const res = await anon(path)
      expect(res.status).toBe(200)
      const html = await res.text()
      expect(html).toContain(`<title>${esc(doc.title)} · Babillard</title>`)
      expect(html.match(/property="og:title"/g) ?? [], 'one og:title').toHaveLength(1)
      expect(html.match(/property="og:description"/g) ?? []).toHaveLength(1)
      expect(html.match(/property="og:url"/g) ?? []).toHaveLength(1)
      expect(html).toContain(`property="og:url" content="${ORIGIN}${path}"`)
      expect(html).toContain(`name="description" content="${esc(doc.lead)}"`)
      expect(html).toContain(`<h1>${esc(doc.title)}</h1>`)
      expect(html).toContain(esc(doc.updated))
      expect(html).toContain(esc(first(doc)))
      expect(html).toContain(esc(last(doc)))
      for (const s of doc.sections) expect(html).toContain(`<h2>${esc(s.h)}</h2>`)
      expect(html).toContain('href="/confidentialite"')
      expect(html).toContain('href="/conditions"')
      // No home pitch, and French only (the shell is lang="fr-CA"). index.html's comments
      // quote the pitch by name; only real markup counts.
      expect(html.replace(/<!--[\s\S]*?-->/g, '')).not.toContain(PITCH)
      expect(html).not.toContain('Calme par choix')
      expect(html).not.toContain('A calm family board')
      expect(html).not.toContain(esc(PRIVACY.en.lead))
      expect(html).not.toContain(esc(TERMS.en.lead))
    })
  }

  it('the other document is not on the page', async () => {
    const privacy = await (await anon('/confidentialite')).text()
    expect(privacy).not.toContain(esc(first(TERMS.fr)))
    const terms = await (await anon('/conditions')).text()
    expect(terms).not.toContain(esc(first(PRIVACY.fr)))
  })

  it('a trailing slash gets the same page', async () => {
    const html = await (await anon('/conditions/')).text()
    expect(html).toContain(`<h1>${esc(TERMS.fr.title)}</h1>`)
  })

  it('HEAD answers 200 with no body', async () => {
    const res = await anon('/confidentialite', { method: 'HEAD' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toBe('')
  })

  it('an unset CONTACT_EMAIL says so plainly, with no mailto', async () => {
    // The d1 harness binds no CONTACT_EMAIL, like a private deployment.
    const html = await (await anon('/confidentialite')).text()
    expect(html).toContain(`<h2>${esc(CONTACT.fr.h)}</h2>`)
    expect(html).toContain(esc(CONTACT.fr.none))
    expect(html).not.toContain('mailto:')
  })

  it('a set CONTACT_EMAIL is a real, escaped mailto', async () => {
    // A binding cannot be set per test, so the set case runs the same renderer the Worker
    // calls, over the real shell.
    const shell = await anon('/board')
    const res = renderLegal(shell, 'privacy', 'allo@babillard.test', `${ORIGIN}/confidentialite`, 'GET')
    const html = await res.text()
    expect(html).toContain(esc(CONTACT.fr.lead))
    expect(html).toContain('<a href="mailto:allo@babillard.test">allo@babillard.test</a>')
    expect(html).not.toContain(esc(CONTACT.fr.none))
    const odd = await renderLegal(await anon('/board'), 'terms', 'a"<b>@x.test', `${ORIGIN}/conditions`, 'GET').text()
    expect(odd).not.toContain('<b>@x')
    expect(odd).toContain('a&quot;&lt;b&gt;@x.test')
  })

  it('never hands back the shell ETag, and still answers a conditional request', async () => {
    const shell = await anon('/board')
    const shellTag = shell.headers.get('ETag')
    await shell.body?.cancel()
    const res = await anon('/confidentialite')
    const tag = res.headers.get('ETag')
    await res.body?.cancel()
    expect(shellTag, 'the assets binding tags the shell').toBeTruthy()
    expect(tag).toBeTruthy()
    expect(tag).not.toBe(shellTag)
    // A browser holding the GENERIC shell must get the document, not a 304.
    const stale = await anon('/confidentialite', { headers: { 'If-None-Match': shellTag! } })
    expect(stale.status).toBe(200)
    expect(await stale.text()).toContain(`<h1>${esc(PRIVACY.fr.title)}</h1>`)
    // …and one holding THIS page revalidates it.
    const fresh = await anon('/confidentialite', { headers: { 'If-None-Match': tag! } })
    expect(fresh.status).toBe(304)
    expect(await fresh.text()).toBe('')
    // The two documents never share a tag.
    const terms = await anon('/conditions', { headers: { 'If-None-Match': tag! } })
    expect(terms.status).toBe(200)
    await terms.body?.cancel()
  })

  it('leaves the door and the client routes on the plain shell', async () => {
    const door = await (await anon('/')).text()
    expect(door).toContain(PITCH)
    expect(door).toContain('<title>Babillard · Toute la maisonnée, d’un coup d’œil</title>')
    expect(door).not.toContain(esc(first(PRIVACY.fr)))
    const board = await (await anon('/board')).text()
    expect(board).toBe(door)
    // Near misses are client routes too, not the document.
    const near = await (await anon('/confidentialite/plus')).text()
    expect(near).toBe(door)
  })
})

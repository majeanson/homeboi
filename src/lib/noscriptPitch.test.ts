import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The no-JS door (index.html). A stranger walk fetched the site without running JS and got
// nothing but the <title>. The first fix put a pitch in <noscript> (967ac6e9), and the next
// walk (2026-12-06) STILL read only the title: many text extractors and preview bots drop
// <noscript> whole. So the pitch is ordinary markup INSIDE #root (createRoot clears it on
// the first render), visually hidden the .sr-only way so the boot splash stays a wordmark.
// The 2026-12-13 walk then found its two links pointing at "/" (the page itself, a dead tap
// without JS), no picture, and a list of nouns: hence no link, one board picture held in a
// <noscript> (never fetched when scripts run), and a sentence about tonight.

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const html = readFileSync(join(root, 'index.html'), 'utf8')
// Comments mention <noscript> and #root by name; only real markup counts.
const markup = html.replace(/<!--[\s\S]*?-->/g, '')

/** The whole `<div id="root">…</div>`, matched by counting nested divs. */
function rootBlock(src: string): string | null {
  const start = src.indexOf('<div id="root">')
  if (start < 0) return null
  const tag = /<(\/?)div\b[^>]*>/g
  tag.lastIndex = start
  let depth = 0
  for (let m = tag.exec(src); m; m = tag.exec(src)) {
    depth += m[1] ? -1 : 1
    if (depth === 0) return src.slice(start, m.index + m[0].length)
  }
  return null
}

const noscriptsIn = (src: string) => [...src.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((m) => m[1] ?? '')
const noscripts = noscriptsIn(markup)
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

describe('index.html no-JS door', () => {
  const rootDiv = rootBlock(markup) ?? ''
  // The pitch's words: everything in #root but the picture's <noscript>.
  const words = rootDiv.replace(/<noscript>[\s\S]*?<\/noscript>/g, '')

  it('keeps the pitch inside #root, as ordinary markup', () => {
    expect(rootDiv, '#root is missing from index.html').not.toBe('')
    expect(rootDiv).toContain('class="boot-pitch"')
    expect(words).toMatch(/<h1>Babillard<\/h1>/)
    // What you DO with it tonight, not only what is on it.
    expect(words).toMatch(/<p>[^<]*Ce soir[^<]*souper[^<]*coches la liste d’épicerie[^<]*pas de notifications\.<\/p>/)
    expect(words).toMatch(/<p lang="en-CA">[^<]*Tonight[^<]*supper[^<]*tick off the grocery list[^<]*<\/p>/)
    expect(rootDiv).not.toContain('/api/demo')
  })

  it('has no link that goes nowhere without scripts', () => {
    // "/" is this page; /login, /signup, /confidentialite are the React app too.
    expect(rootDiv).not.toMatch(/<a\b/)
    expect(words).toMatch(/<p>Babillard a besoin de JavaScript\.[^<]*sans compte[^<]*<\/p>/)
    expect(words).toMatch(/<p lang="en-CA">Babillard needs JavaScript\.[^<]*without an account[^<]*<\/p>/)
  })

  it('shows one real board picture, sized, described, and only when scripts are off', () => {
    const inRoot = noscriptsIn(rootDiv)
    expect(inRoot, 'the picture sits in exactly one <noscript>, so a JS visitor never fetches it').toHaveLength(1)
    // Outside that <noscript>, #root holds no picture a JS visitor would download.
    expect(words).not.toMatch(/<img\b|<source\b|<picture\b/)
    const pic = inRoot[0] ?? ''
    const imgs = pic.match(/<img\b[^>]*>/g) ?? []
    expect(imgs).toHaveLength(1)
    const img = imgs[0] ?? ''
    expect(attr(img, 'alt')).toMatch(/souper/)
    expect(Number(attr(img, 'width'))).toBeGreaterThan(0)
    expect(Number(attr(img, 'height'))).toBeGreaterThan(0)
    const sources = pic.match(/<source\b[^>]*>/g) ?? []
    for (const s of sources) {
      expect(Number(attr(s, 'width'))).toBeGreaterThan(0)
      expect(Number(attr(s, 'height'))).toBeGreaterThan(0)
    }
    for (const url of [attr(img, 'src'), ...sources.map((s) => attr(s, 'srcset'))]) {
      expect(url).toMatch(/^\/showcase\/[\w-]+\.webp$/)
      expect(existsSync(join(root, 'public', url ?? '')), `${url} is missing from public/`).toBe(true)
    }
  })

  it('does not repeat the pitch inside <noscript>', () => {
    for (const body of noscripts) expect(body).not.toMatch(/Calme par choix|A calm family board|besoin de JavaScript/)
  })

  it('hides the pitch the .sr-only way, never display:none, and shows it when scripts are off', () => {
    const head = markup.slice(0, markup.indexOf('</head>'))
    const rule = /\.boot-pitch\s*\{([^}]*)\}/.exec(head)?.[1] ?? ''
    expect(rule).toMatch(/clip-path:\s*inset\(50%\)/)
    expect(rule).not.toMatch(/display:\s*none|visibility:\s*hidden/)
    expect(noscripts.some((b) => /\.boot-pitch\s*\{[^}]*position:\s*static/.test(b))).toBe(true)
    // The picture never runs past a 320px screen.
    expect(noscripts.some((b) => /\.boot-pitch img\s*\{[^}]*max-width:\s*\d[^;]*;[^}]*height:\s*auto/.test(b))).toBe(true)
  })
})

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The no-JS door (index.html). A stranger walk fetched the site without running JS and got
// nothing but the <title>. The first fix put a pitch in <noscript> (967ac6e9), and the next
// walk (2026-12-06) STILL read only the title: many text extractors and preview bots drop
// <noscript> whole. So the pitch is ordinary markup INSIDE #root (createRoot clears it on
// the first render), visually hidden the .sr-only way so the boot splash stays a wordmark.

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

const noscripts = [...markup.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((m) => m[1] ?? '')

describe('index.html no-JS door', () => {
  const rootDiv = rootBlock(markup) ?? ''

  it('keeps the pitch inside #root, as ordinary markup', () => {
    expect(rootDiv, '#root is missing from index.html').not.toBe('')
    expect(rootDiv).not.toContain('<noscript')
    expect(rootDiv).toContain('class="boot-pitch"')
    expect(rootDiv).toMatch(/<h1>Babillard<\/h1>/)
    expect(rootDiv).toMatch(/<p>[^<]*souper[^<]*liste d’épicerie[^<]*pas de notifications\.<\/p>/)
    expect(rootDiv).toMatch(/<p lang="en-CA">[^<]*supper[^<]*<\/p>/)
    // The door, where « Essayer sans compte » starts the sandbox; never the POST endpoint.
    expect(rootDiv).toMatch(/<a href="\/">Essayer sans compte<\/a>/)
    expect(rootDiv).not.toContain('/api/demo')
  })

  it('does not repeat the pitch inside <noscript>', () => {
    for (const body of noscripts) expect(body).not.toMatch(/souper|supper/)
  })

  it('hides the pitch the .sr-only way, never display:none, and shows it when scripts are off', () => {
    const head = markup.slice(0, markup.indexOf('</head>'))
    const rule = /\.boot-pitch\s*\{([^}]*)\}/.exec(head)?.[1] ?? ''
    expect(rule).toMatch(/clip-path:\s*inset\(50%\)/)
    expect(rule).not.toMatch(/display:\s*none|visibility:\s*hidden/)
    expect(noscripts.some((b) => /\.boot-pitch\s*\{[^}]*position:\s*static/.test(b))).toBe(true)
  })

  it('still says, without scripts, that JavaScript is needed', () => {
    expect(noscripts.some((b) => b.includes('JavaScript'))).toBe(true)
  })
})

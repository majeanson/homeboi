import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The no-JS door (index.html). A stranger walk fetched the site without running JS and got
// nothing but the <title>. The <noscript> says what the app is, FR first then EN, and it
// must sit OUTSIDE #root: React's createRoot clears #root, and the boot splash inside it
// is deliberately a wordmark only (no French copy flashing before an English screen).

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const html = readFileSync(join(root, 'index.html'), 'utf8')
// Comments mention <noscript> by name; only real markup counts.
const markup = html.replace(/<!--[\s\S]*?-->/g, '')

describe('index.html no-JS door', () => {
  const block = /<noscript>([\s\S]*?)<\/noscript>/.exec(markup)

  it('has a <noscript> pitch', () => {
    expect(block, 'index.html lost its <noscript> pitch').not.toBeNull()
  })

  it('holds a French paragraph and an en-CA paragraph', () => {
    const body = block?.[1] ?? ''
    expect(body).toMatch(/<p>[^<]*souper[^<]*<\/p>/)
    expect(body).toMatch(/<p lang="en-CA">[^<]*supper[^<]*<\/p>/)
    expect(body).toMatch(/JavaScript/)
  })

  it('sits outside #root', () => {
    const rootDiv = /<div id="root">[\s\S]*?<\/div><\/div>/.exec(markup)
    expect(rootDiv, '#root markup changed shape; update this guard').not.toBeNull()
    expect(rootDiv?.[0]).not.toContain('<noscript')
    expect(markup.indexOf('<noscript>')).toBeGreaterThan(markup.indexOf('<div id="root">') + (rootDiv?.[0].length ?? 0) - 1)
  })
})

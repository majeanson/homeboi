import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// THE WEBFONTS, SERVED FROM node_modules. index.html links a Google Fonts stylesheet, and a
// stylesheet holds the page's `load` event, which is what `page.goto` waits for. So every
// test depended on Google answering: on 2026-12-26 it stalled a few times in one shard and
// two unrelated routes went red on « page.goto: Timeout 20000ms ».
//
// The real glyphs, not an empty stylesheet: the fit and overflow specs measure text widths.
// knip cannot follow these resolves, so knip.json lists the packages in ignoreDependencies.
const require = createRequire(import.meta.url)
const FAMILIES: Record<string, string[]> = {
  'Baloo 2': [require.resolve('@fontsource-variable/baloo-2/wght.css')],
  'Hanken Grotesk': [require.resolve('@fontsource-variable/hanken-grotesk/wght.css'), require.resolve('@fontsource-variable/hanken-grotesk/wght-italic.css')],
  Caveat: [require.resolve('@fontsource-variable/caveat/wght.css')],
}

const files = new Map<string, string>() // woff2 name → path on disk
const CSS = Object.entries(FAMILIES)
  .flatMap(([family, sheets]) =>
    sheets.map((path) =>
      readFileSync(path, 'utf8')
        .replaceAll(`'${family} Variable'`, `'${family}'`)
        .replace(/url\(\.\/files\/([^)]+)\)/g, (_, name: string) => {
          files.set(name, join(dirname(path), 'files', name))
          return `url(https://fonts.gstatic.com/${name})`
        }),
    ),
  )
  .join('\n')

export async function serveFonts(page: Page) {
  await page.route('https://fonts.googleapis.com/**', async (route) => {
    const asked = new URL(route.request().url()).searchParams.getAll('family').map((f) => f.split(':')[0]!)
    const missing = asked.filter((f) => !(f in FAMILIES))
    // A new family in index.html would otherwise be measured in the fallback font, silently.
    if (missing.length) throw new Error(`e2e/fonts.ts serves no ${missing.join(', ')}: add its @fontsource-variable package`)
    await route.fulfill({ contentType: 'text/css', body: CSS })
  })
  await page.route('https://fonts.gstatic.com/**', async (route) => {
    const path = files.get(new URL(route.request().url()).pathname.slice(1))
    if (!path) return route.abort()
    // Fonts are always fetched with CORS, so the header is required.
    await route.fulfill({ path, contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' } })
  })
}

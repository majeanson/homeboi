import { test, expect } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// THE RECIPE LIVE CONTRACT (`npm run e2e:recipes`, weekly) — the corpus, against the
// LIVE sites. functions/_lib/recipeCorpus.test.ts scores the pages as they were captured;
// this goes and fetches them again, the way the WORKER does (a plain fetch, our
// user-agent), and checks two facts per page:
//
//   1. REACH — a page captured as `direct` must still answer a Worker; one captured as
//      `blocked` (Akamai: recettes.qc.ca, Zeste, IGA…) must still refuse it. A flip
//      either way is news: a site that started refusing needs the bookmark, a site
//      that stopped refusing can drop it from the « blocked » list.
//   2. THE READ — for a reachable page, the production seam (`importFromHtml`) must
//      still read it EXACTLY as `expected.json` says. A site redesign shows up here
//      before a household finds a recipe with no steps.
//
// A red run is the fact that moved. Re-capture (`node scripts/recipe-corpus.mjs capture
// <url>`), read the page, then update expected.json — out loud, in a commit that says
// what changed.
//
// A REACH FLIP IS RED ONLY ON THE SECOND RUN IN A ROW. A datacenter fetch gets refused
// for one run now and then, both attempts included, while the site still answers a
// Worker the next week: Telequebec on 2026-11-23, IGA on 2026-12-02. One red run per
// blip meant one commit flipping `reach` and another flipping it back. So CI hands this
// spec the reach the PREVIOUS run saw (RECIPE_REACH_PREV, restored from the actions
// cache) and the file to record this run's reach in (RECIPE_REACH_NEXT). A flip the
// previous run also saw is red. A first sighting is a `::warning::` and a test
// annotation, and next week's run settles it. With no RECIPE_REACH_PREV (a run by hand),
// every flip is red, as before. A read that moved is always red.

const WORKER_UA = 'Babillard/0.1 (+household planner)'
const ROOT = join(import.meta.dirname, '..')

// The seam and the corpus helpers are Worker-side TypeScript: loaded through Vite's
// module runner (as scripts/recipe-corpus.mjs does) so this spec runs the exact
// production code without pulling the Worker's types into the e2e typecheck.
async function load<T>(rel: string): Promise<T> {
  const { runnerImport } = await import('vite')
  const { module } = await runnerImport<T>(join(ROOT, rel), { configFile: false, logLevel: 'silent' })
  return module
}

interface Expected {
  title: string | null
  ingredients: string[]
  steps: string[]
}
interface Entry {
  id: string
  meta: { url: string; reach: 'direct' | 'blocked'; pending?: string }
  expected: Expected | null
}
interface Corpus {
  loadCorpus(): Entry[]
  expectedOf(d: unknown): Expected
  diffExpected(a: Expected, b: Expected): string[]
}
interface Seam {
  importFromHtml(html: string, url: string): unknown
}
interface Refusal {
  isRefusalPage(html: string): boolean
}
type Reach = Entry['meta']['reach']

// The reach each page showed on the previous run, or null when there is no record to
// lean on (a run by hand, or the first run after the cache expired).
function previousReach(): Record<string, Reach> | null {
  const path = process.env.RECIPE_REACH_PREV
  if (!path) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, Reach>
  } catch {
    return {} // CI asked for the two-run rule but holds no record yet: every flip is a first sighting
  }
}

test('every corpus page: the same reach, the same read', async () => {
  const corpus = await load<Corpus>('functions/test/recipeCorpus.ts')
  const seam = await load<Seam>('functions/_lib/recipeImportPage.ts')
  const refusal = await load<Refusal>('functions/_lib/renderPage.ts')
  const entries = corpus.loadCorpus()
  expect(entries.length).toBeGreaterThanOrEqual(12)
  const problems: string[] = []
  const prev = previousReach()
  const seen: Record<string, Reach> = {}
  for (const e of entries) {
    let html: string | null = null
    try {
      const res = await fetch(e.meta.url, {
        headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': WORKER_UA, 'accept-language': 'fr-CA' },
        redirect: 'follow',
        signal: AbortSignal.timeout(20_000),
      })
      if (res.ok) {
        const body = await res.text()
        if (!refusal.isRefusalPage(body)) html = body
      }
    } catch {
      /* refused at the connection — reach is « blocked » */
    }
    const reach: Reach = html === null ? 'blocked' : 'direct'
    seen[e.id] = reach
    if (reach !== e.meta.reach) {
      const flip = `${e.id}: reach was « ${e.meta.reach} », now « ${reach} »`
      if (prev === null || prev[e.id] === reach) problems.push(prev === null ? flip : `${flip} (two runs in a row)`)
      else {
        console.log(`::warning title=Recipe reach flip (first sighting)::${flip}. Red if the next run sees it too.`)
        test.info().annotations.push({ type: 'reach flip, first sighting', description: flip })
      }
      continue
    }
    if (html === null || !e.expected || e.meta.pending) continue
    const diff = corpus.diffExpected(e.expected, corpus.expectedOf(seam.importFromHtml(html, e.meta.url)))
    if (diff.length) problems.push(`${e.id}: the live page reads differently\n  ${diff.join('\n  ')}`)
  }
  if (process.env.RECIPE_REACH_NEXT) writeFileSync(process.env.RECIPE_REACH_NEXT, JSON.stringify(seen, null, 2))
  console.log(`${entries.length} pages checked, ${problems.length} moved`)
  expect(problems, problems.join('\n')).toEqual([])
})

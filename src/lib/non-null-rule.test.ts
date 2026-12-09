import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// A `!` NON-NULL ASSERTION ONLY EVER GETS RARER IN PRODUCT CODE (solidify 7.3, 2026-11-19).
// `x!.y` tells the compiler « trust me »; at runtime it is `x.y`, and it throws when the
// trust was wrong. The plan meant to ban it outright when the audit counted 7. Turning on
// `noUncheckedIndexedAccess` (2026-11-06) made every `arr[i]` possibly undefined, and most
// of today's sites are an index the line before already proved: 309 in product code
// (`functions/test/` helpers excluded), ~820 in tests. Marc's call (2026-11-19): a RATCHET over product code only. A new `!` costs a
// real narrowing (`if (!x) return`, `?.`, a default) or the removal of an old one; a sweep
// lowers the max in its own commit. Tests are out of scope: a wrong `!` there fails the test.
// 2026-12-02: le Worker (functions, worker, shared), 76 de moins → 233. Il n'en reste aucun.
// 2026-12-04 : SearchPage resserre `res` une fois au lieu de 67 `res!` → 166.
// 2026-12-05 : ThisWeekTogetherSection, 16 de moins (`ahead`/`behind` resserrés dans leur garde) → 150.
// 2026-12-06 : composantes du hub, 45 de moins (un resserrement par valeur) → 105.
// 2026-12-08 : lib/cercle, lib/scale, lib/measure, lib/recipeSections, 33 de moins → 72.
// 2026-12-09 : Notes, DrawPad, Operator, boardCards, cercleShare et treize autres fichiers à zéro, 41 de moins → 31.
// 2026-12-09 : les 31 derniers (lib/colors, lib/cercle, main.tsx et une traîne d'un par fichier), 31 de moins → 0.
//   La règle oxlint passe à `error` pour le code produit (.oxlintrc.json); ce test reste le filet.
//   À zéro, le canari compte les `!` des tests (hors portée, ~836) pour prouver que le décompte tourne.
//
// It counts with oxlint's own `typescript/no-non-null-assertion` (an AST, the same engine
// as `npm run lint`), one hit per assertion. Planted red with a `!` added in format.ts.

const ROOT = join(__dirname, '..', '..')
const NON_NULL_MAX = 0
const DIRS = ['src', 'functions', 'worker', 'shared']

type Diag = { filename: string; labels: { span: { offset: number } }[] }

let allHits = 0

function productAssertions(): string[] {
  const bin = join(ROOT, 'node_modules', 'oxlint', 'bin', 'oxlint')
  // A bare config of its own: .oxlintrc.json turns the rule off for tests, and the canary
  // counts exactly those, so the repo config must not reach this run.
  const config = join(mkdtempSync(join(tmpdir(), 'non-null-')), 'oxlintrc.json')
  writeFileSync(config, JSON.stringify({ plugins: ['typescript'], categories: {}, rules: {} }))
  const run = spawnSync(process.execPath, [bin, '-c', config, '-A', 'all', '-D', 'typescript/no-non-null-assertion', '-f', 'json', ...DIRS], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const out = JSON.parse(run.stdout) as { diagnostics: Diag[] }
  const hits = new Set<string>()
  allHits = out.diagnostics.length
  for (const d of out.diagnostics) {
    const file = relative(ROOT, join(ROOT, d.filename)).split(sep).join('/')
    if (/\.test\.tsx?$/.test(file) || file.includes('/test/')) continue
    hits.add(`${file}@${d.labels[0]?.span.offset ?? 0}`)
  }
  return [...hits]
}

describe('non-null rule: product code only ever has fewer `!`', () => {
  const hits = productAssertions()

  it('the counter sees assertions (canary: the count is not zero by a broken run)', () => {
    // Product code holds none now, so the canary reads the out-of-scope test files' `!`.
    expect(allHits, 'oxlint returned no assertion at all, not even in tests; the spawn or its JSON shape broke').toBeGreaterThan(100)
  })

  it(`at most ${NON_NULL_MAX} non-null assertions in product code (ratchet)`, () => {
    expect(hits.length, `product code has ${hits.length} \`!\` assertions (max ${NON_NULL_MAX}): ${hits.join(', ')}. Narrow instead (\`if (!x) return\`, \`?.\`, a default); never raise the max`).toBeLessThanOrEqual(NON_NULL_MAX)
  })
})

# Voice and copy rules

How Babillard's text is checked so it doesn't read as AI-written. Most of it is
drafted with Claude; readers notice the tells (em dashes, "X, never Y",
"seamless", "au cœur de") within a sentence. The house voice itself (Québécois
"tu", calm, short) is in CLAUDE.md and DISCOVERY.md; this file is the lint.

## What the lint reads

`npm run lint:copy` runs [Vale](https://vale.sh) over every reader string and
reports file, line and key. CI runs it in `ci.yml` and fails on any error or
warning. It reads:

- the dictionaries: `FR` / `EN` in `src/i18n.ts` / `src/i18n.en.ts`, and
  `FR_OPERATOR` / `EN_OPERATOR` (Réglages);
- every `{ fr, en }` record (the guide, the help cards, the glossary, what's
  new) and every `lang === 'fr' ? … : …` ternary.

Not read, on purpose: `functions/_lib/ai.ts` (prompts for the model). Text in
any other shape (a bare string in a component) isn't checked: put it in a
dictionary.

## Setup

- **Vale 3.28.1** (same as CI): `winget install --id errata-ai.Vale --version
  3.28.1 --exact`, then `winget pin add --id errata-ai.Vale --version 3.28.1`.
  Or point `VALE_BIN` at a Vale binary.
- **Parser:** the script needs the TypeScript 5 API and this repo is on
  TypeScript 7, so it pins `typescript-api` (an alias of `typescript@5`).
- `node scripts/copy-lint.mjs --only guideContent,FR.board` checks some files
  or keys; `--json` for tooling. Suggestions print but never fail.
- `scripts/copy-lint.mjs` and `.vale/styles` come from marc-portal and are
  shared by Marc's apps: change only `DIRS`, `SKIP` and `VERBATIM` at the top
  of the script. « unlock » is allowed here (kiosk mode unlocks, literally).

## The rules in one table

| Rule | Level | Example | Instead |
|---|---|---|---|
| `Portal.Dash` | error | `Photo trop lourde — essaie une capture` | `Photo trop lourde : essaie une capture`. Ranges like `1–4` pass. |
| `AiTells.NeverTag` | warning | `a flag, never an inventory` | `a flag, not an inventory` |
| `PortalEN.*` | error / warning | `seamless`, `when it comes to` | Say the plain thing |
| `PortalFR.Tics` | warning | `au cœur de`, `sans effort` | Dis la chose simplement |
| `PortalFR.OQLF` | warning | `checklist`, `bug`, `meeting` | `liste`, `bogue`, `réunion` |

## Conventions

- **No em dashes** in anything a person reads, components and server messages
  included. A label and its value take a colon; joined values take `·`; a
  date range takes an unspaced `–`. Two dashes the code parses stay: recipe
  version titles (`recipeSections.ts`, `recipeDraft.ts`).
- A guide detail stays at two sentences or fewer (`guideBudget.test.ts`):
  replacing a dash with a colon keeps the count.
- **Every English revision gets a French one** that follows the same rules.

## Status

- 2026-12-06: every reader string passes with 0 errors and 0 warnings; the CI
  gate is on.

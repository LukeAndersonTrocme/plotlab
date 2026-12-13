# plotlab ↔ wiki links: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wiki pages link to presets in the app ("Try it in plotlab"), the app opens a preset from `?preset=<id>`, and each step's help panel links to its wiki pages.

**Architecture:** The wiki build (`packages/web/scripts/processes.mjs`, plain Node) reads preset titles from `packages/steps/src/presets.ts` with a regex, which a test guards against drift. A generator script writes a committed step→pages map for the app, and a test checks it is fresh. The app gains a startup check of the URL and extra links in `HelpPanel`.

**Tech Stack:** Node ESM, React + TypeScript (Vite), vitest, pandoc.

**Spec:** `docs/superpowers/specs/2026-12-08-app-wiki-links-design.md`

## Global Constraints

- Public name `bosny`, lowercase. Never use the old private name in public text.
- Frontmatter: `plotlab:` is a step id or a list of them. `presets:` is a list of preset ids.
- Wiki → app link from a page at depth d (path `a/b.md` has d=2): `"../".repeat(d) + "?preset=" + encodeURIComponent(id)`.
- App unknown-preset notice, exactly: `No preset called "<id>".`
- Help panel heading text, exactly: `In the processes wiki:`. Links open in a new tab with `rel="noopener"`.
- Wiki box heading, exactly: `Try it in plotlab:`. Each link's text is the preset's title.
- The real wiki build must still give 46 pages and zero warnings. Never commit `.superpowers/`. Don't push.

## Review Focus

- **A `?preset=` value that is unknown or contains script-like text:** it is shown only as notice text through React, never as HTML. Task 1 test.
- **`?preset=` together with other URL parameters, or a hash:** only `preset` is removed, and the others are kept. Task 1 test.
- **A wiki page with `plotlab: [a, b]` (a list):** both steps get the page in the map. Task 3 test.
- **A wiki page naming an unknown preset or step:** the build warns, shows no broken link, and still builds. Task 2 test.
- **The app served under a different base (`BASE` env):** help links resolve against `import.meta.env.BASE_URL`, not a hard-coded `/plotlab/`. Task 3 test or review check.

---

### Task 1: App opens a preset from the URL

**Files:**
- Create: `packages/web/src/presetUrl.ts`, `packages/web/test/presetUrl.test.ts`
- Modify: `packages/web/src/App.tsx`, in the startup `useEffect` (about lines 152-191), after `setReady(true)` and the first `send`.

**Interfaces:**
- Produces: `presetFromUrl(search: string, ids: readonly string[]): { id: string | null; unknown: string | null; rest: string }`. `rest` is the search string without `preset`: `""` if nothing is left, otherwise starting with `?`.

- [ ] **Step 1:** Write tests:
  - `presetFromUrl("?preset=stipple", ["stipple"])` returns `{id:"stipple", unknown:null, rest:""}`.
  - `"?a=1&preset=nope"` returns `{id:null, unknown:"nope", rest:"?a=1"}`.
  - `""` returns all null and `rest:""`.
  - An encoded `%3Cb%3E` comes back decoded as `unknown`.
- [ ] **Step 2:** Run `pnpm vitest run packages/web/test/presetUrl.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement with `URLSearchParams`. In App:
  1. Once started, read `window.location.search`.
  2. On `id`, call `choosePreset(id)`.
  3. On `unknown`, `setNotice(\`No preset called "${unknown}".\`)`.
  4. In both cases, call `history.replaceState(null, "", location.pathname + rest + location.hash)`.
- [ ] **Step 4:** Run the test, then `pnpm test` and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): open a preset from ?preset= in the URL`.

### Task 2: Wiki "Try it in plotlab" box

**Files:**
- Modify: `packages/web/scripts/processes.mjs`, `packages/web/test/processes.test.ts`, `docs/processes/README.md` (field table), `docs/processes/_template.md`, `docs/processes/processes.css` (`.try`, styled like `.related`)

**Interfaces:**
- Produces:
  - `export function presetTitles(presetsTs: string): Map<string,string>`, which parses `id: "x",` followed by `title: "Y",`.
  - `export function stepIds(stepsSrcDir: string): Set<string>`, the folder names in `packages/steps/src` that contain `help.md`.
  - `export function tryBox(page, titles: Map<string,string>): { md: string; warnings: string[] }`.
  - `build` loads both once and warns on unknown `plotlab:` step ids.

- [ ] **Step 1:** Write tests:
  - `presetTitles` on the real `packages/steps/src/presets.ts` gives the same id→title pairs as the `presets` export from `@plotlab/steps`. This is the drift guard.
  - `tryBox` for `tone/a.md` with `presets: [stipple]` gives `::: try` and `[Stipple portrait](../../?preset=stipple)` (use the real title from the map).
  - An unknown id gives a warning and no link. With no `presets`, the result is `""`.
  - A list in `plotlab: [stipple, nope]` warns about `nope`.
  - A built page contains the box before the Related box.
- [ ] **Step 2:** Run `pnpm vitest run packages/web/test/processes.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. Repo paths are resolved from the script file's location. Place the box in `assembled` between `generated(...)` and `related.md`.
- [ ] **Step 4:** Run `pnpm test`, and run `node packages/web/scripts/processes.mjs --out /tmp/pw`. Expected: PASS, 46 pages, zero warnings.
- [ ] **Step 5:** Commit `feat(processes): Try it in plotlab box from presets frontmatter`.

### Task 3: Help panel links to the wiki

**Files:**
- Create: `packages/web/scripts/wiki-links.mjs`, `packages/web/src/wikiLinks.generated.ts`, `packages/web/test/wikiLinks.test.ts`
- Modify: `packages/web/src/Help.tsx` (`HelpPanel` gets `links?: {title:string; path:string}[]`), `packages/web/src/App.tsx` (line ~1071 passes `wikiLinks[help.id]`; check the step's id field name on `AnyStep`), `packages/web/package.json` (script `"wiki-links": "node scripts/wiki-links.mjs"`)

**Interfaces:**
- Consumes: `collectPages` from `processes.mjs`.
- Produces:
  - `export function wikiLinkMap(pages): Record<string, {title:string; path:string}[]>`. `path` is the `.html` path relative to `processes/`. Entries are sorted by title.
  - `export function renderWikiLinks(map): string`, the TS file text.
  - The generated file exports `wikiLinks`.

- [ ] **Step 1:** Write tests:
  - `wikiLinkMap` of pages with `plotlab: stipple` and `plotlab: [stipple, dither]` gives `stipple` two entries and `dither` one, with paths ending `.html`.
  - The committed `wikiLinks.generated.ts` equals `renderWikiLinks(wikiLinkMap(collectPages(docs/processes)))`. This is the freshness test, with the message `run pnpm --filter @plotlab/web wiki-links`.
  - `HelpPanel` with links renders `In the processes wiki:`, and an `<a>` with `href` ending `processes/tone-as-marks/stippling.html`, `target="_blank"` and `rel="noopener"`.
  - With none, it renders no heading. Use the existing React test setup in `packages/web/test` if there is one. Otherwise test with `renderToStaticMarkup`.
- [ ] **Step 2:** Run `pnpm vitest run packages/web/test/wikiLinks.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. The `href` is `${import.meta.env.BASE_URL}processes/${path}`. Run the generator.
- [ ] **Step 4:** Run `pnpm test`, `pnpm typecheck` and `pnpm build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): help panel links to the processes wiki`.

### Task 4: Content: presets and steps on wiki pages

**Files:**
- Modify: the wiki pages under `docs/processes/` whose `## In plotlab` section names a preset or a step. Regenerate `packages/web/src/wikiLinks.generated.ts`.

- [ ] **Step 1:** For each page with an `## In plotlab` section, read the section. Add `presets:` with every preset it names, by id. Add or extend `plotlab:` with every step whose help text clearly covers the process. Leave a page alone when the section says plotlab can't do it.
- [ ] **Step 2:** Run `pnpm --filter @plotlab/web wiki-links`, `pnpm test` and `node packages/web/scripts/processes.mjs --out /tmp/pw`. Expected: PASS, 46 pages, zero warnings.
- [ ] **Step 3:** Commit `docs(processes): link pages to their plotlab presets and steps`.

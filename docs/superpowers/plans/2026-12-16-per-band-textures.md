# Per-band textures (#119) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In one Fill step, each band can use its own texture (lines, dots, single dot, solid, paper), chosen in the "Per-band settings" table.

**Architecture:** Table columns get a type, number or choice. `visibleWhen` can also look inside a table column. Fill v5 adds a `texture` choice column to `overrides` and picks each band's texture from it, falling back to `kind`.

**Tech Stack:** TypeScript, pnpm monorepo (`packages/engine`, `packages/steps`, `packages/web` React, `packages/cli`), vitest, golden SVG tests.

**Spec:** `docs/superpowers/specs/2026-12-16-per-band-textures-design.md`

## Global Constraints

- Builds on PR #173 (Solid inset, Fill v4). Rebase this branch on `origin/main` once #173 merges, before Task 4.

- Old recipes draw exactly the same paths. Fill goes to `version: 5`, and its migrate leaves params unchanged and adds the note "Fill can now use a different texture per band; nothing changes for this recipe."
- A column with no `type` is a number column, so existing table declarations still work.
- Public text says "bosny" (lowercase) and never calls plotlab "open source".
- New golden SVGs use an A6 page (105×148 mm).
- Run checks from the repo root: `pnpm typecheck && pnpm test && pnpm build`, then `pnpm --filter @plotlab/web smoke`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- A recipe from a later version has `texture: "turing"`. Expect the value to be dropped with an issue, and the band to use `kind`. (Task 1 test.)
- A row for a band that doesn't exist (row 9 with 6 bands) has no effect and doesn't throw. (Task 4 test.)
- Cross-hatch where a lighter band is Paper, Solid or Single dot: darker lines bands don't stack it. (Task 4 test.)
- A band 1 texture row with "Leave the lightest band as paper" on: band 1 is drawn. (Task 4 test.)
- Paper band with "Draw band outlines" on: the outline is drawn and nothing else. (Task 4 test.)

---

### Task 1: Engine, choice columns in tables

**Files:**
- Modify: `packages/engine/src/params.ts` (`TableColumn`, `TableParam`, `ParamValues`, `resolveParams` table case)
- Modify: `packages/cli/src/main.ts:51` (table range shows a choice column's values)
- Test: `packages/engine/test/params.test.ts`

**Interfaces:**
- Produces:
  - `type TableColumn = NumberColumn | ChoiceColumn`, where `NumberColumn = { type?: "number"; label; min; max; step?; unit? }` and `ChoiceColumn = { type: "choice"; label: string; options: Array<{ value: string; label: string }> }`.
  - `type TableValue = Record<string, Record<string, number | string>>`. `TableParam.default` and the `ParamValues` table branch both use it. Export it from the engine.

- [ ] **Step 1: Write the failing tests.** Use a decl with columns `{ spacing: { label, min: 0.1, max: 20 }, texture: { type: "choice", label: "Texture", options: [{value:"lines",label:"Lines"},{value:"solid",label:"Solid"}] } }`.
  - `choice cell keeps a known value`: `{ "5": { texture: "solid" } }` resolves to `{ "5": { texture: "solid" } }` with no issues.
  - `choice cell drops an unknown value`: `{ "5": { texture: "turing", spacing: 2 } }` resolves to `{ "5": { spacing: 2 } }`, with one issue whose message contains `texture` and `turing`.
  - `number column still rejects text`: `{ "5": { spacing: "x" } }` gives `{}` and one issue.
- [ ] **Step 2: Run `pnpm --filter @plotlab/engine test params`.** Expect the new tests to FAIL.
- [ ] **Step 3: Implement.** In the table case, branch on `c.type === "choice"`: accept a string that is in `c.options`, and otherwise report `row ${row}: ${col} must be one of …, got "…"`. In the CLI, a choice column renders as `texture: lines|solid`.
- [ ] **Step 4: Run `pnpm typecheck` and the engine tests.** Expect PASS. Fix the compile errors in the web and steps packages by widening their table types to `TableValue`. Don't change any behaviour there yet.
- [ ] **Step 5: Commit** `feat(engine): table columns can hold a choice from a list (#119)`.

### Task 2: Engine, show a setting when a table column uses it

**Files:**
- Modify: `packages/engine/src/params.ts` (`ParamBase.visibleWhen`, `isVisible`)
- Modify: `packages/cli/src/main.ts:52` (the "only when" text mentions `or any <rowLabel>'s <column>`)
- Test: `packages/engine/test/params.test.ts`

**Interfaces:**
- Produces: `visibleWhen?: { param: string; equals: Array<string|number|boolean>; orColumn?: { param: string; column: string } }`. `isVisible` returns true if the main param matches, or if any row of `values[orColumn.param]` has `row[orColumn.column]` in `equals`.

- [ ] **Step 1: Write the failing tests** `isVisible via a table column`:
  - kind `lines` and `overrides {}`: `dotSize` (equals `["dots"]`) is hidden.
  - kind `lines` and `overrides {"5":{texture:"dots"}}`: shown.
  - kind `lines` and `overrides` undefined: hidden, with no throw.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement** `isVisible` as above.
- [ ] **Step 4: Run the engine tests and typecheck.** Expect PASS.
- [ ] **Step 5: Commit** `feat(engine): visibleWhen can also look in a table column (#119)`.

### Task 3: Web, choice cells in the table control

**Files:**
- Modify: `packages/web/src/ParamControl.tsx:120,178-255` (`TableControl`)

**Interfaces:**
- Consumes: `TableColumn`, `TableValue` (Task 1).

- [ ] **Step 1: Implement.** A choice column renders `<select className="tiny">` with a first option `""` labelled `–`, followed by the column's options. Choosing `""` deletes the cell. Choosing anything else stores the string. `setCell` stores `Number(raw)` only for number columns. "+ Override a band" still seeds the first column, which stays `spacing` for Fill.
- [ ] **Step 2: Run `pnpm typecheck && pnpm --filter @plotlab/web test`.** Expect PASS.
- [ ] **Step 3: Commit** `feat(web): choice cells in per-row tables (#119)`.

(This task gets no unit test because the web package doesn't unit-test `ParamControl`. The smoke run in Task 6 covers rendering.)

### Task 4: Fill v5, a texture per band

**Files:**
- Modify: `packages/steps/src/fill/index.ts`
- Modify: `packages/steps/src/fill/help.md`, then run `pnpm --filter @plotlab/steps gen:help`
- Test: `packages/steps/test/fill.test.ts`
- Regenerate: `golden/approved/*` (Fill cases' embedded recipe only)

**Interfaces:**
- Consumes: `TableValue`, `orColumn` (Tasks 1 and 2).
- Produces: `export function bandTexture(level: number, p: FillParams): "lines" | "dots" | "single" | "solid" | "paper"`, which returns the row's `texture` if it is set and `p.kind` otherwise. `FillParams.overrides: TableValue`. `bandPattern` reads `spacing` and `angle` only when they are numbers.

- [ ] **Step 1: Write the failing tests** in `fill.test.ts`. Reuse the file's existing band fixtures and helpers.
  - `bandTexture falls back to kind`: `bandTexture(3, {kind:"lines", overrides:{"5":{texture:"solid"}}})` gives `"lines"`, and for level 5 it gives `"solid"`.
  - `a solid band among lines`: with kind lines and band N (the darkest) Solid, band N's output matches `solid(...)` for the same rings, pen and angle, and the other bands match the output of a run with no override.
  - `paper band draws nothing but its outline`: with outline on and band 3 Paper, band 3's only feature is its polygon.
  - `band 1 row wins over skipLightest`: with skipLightest on and `{"1":{texture:"dots"}}`, band 1 has features.
  - `cumulative skips non-stackable lighter bands`: with cumulative on and band 2 Solid, band 4 (lines) gets paths from bands 3 and 4 only, none from band 2.
  - `row for a missing band is harmless`: `{"9":{texture:"solid"}}` on 6 bands gives the same output as `{}`.
  - `v4 recipe migrates unchanged`: `fill.migrate(params, 4)` returns the same params and the note above.
- [ ] **Step 2: Run `pnpm --filter @plotlab/steps test fill`.** Expect FAIL.
- [ ] **Step 3: Implement.**
  - Add the `texture` choice column (options Lines `lines`, Dots `dots`, Single dot `single`, Solid `solid`, Paper `paper`), after `spacing` and `angle`.
  - Drop `visibleWhen` from `overrides`.
  - Add `orColumn: { param: "overrides", column: "texture" }` to every kind-keyed `visibleWhen` (`mapping`, `minSpacing`, `maxSpacing`, `angle`, `angleSpread`, `turnCurve`, `dotSize`, `cumulative`, `largestDot`).
  - Update the table's help: "Give one band its own texture, spacing or angle. Bands are numbered from the lightest (1). A texture here wins over Leave the lightest band as paper."
  - In `run`, take `tex = bandTexture(level, params)`. Skip band 1 only when skipLightest is on and the row has no texture. `paper` draws nothing. `single` and `solid` work as today, with `solid` using `bandPattern(...).angle` so the per-band angle override applies. `lines` and `dots` keep the existing branch with `params.kind` replaced by `tex`. The cumulative list keeps lighter levels `j` whose `bandTexture(j)` is lines or dots (minus the skipped band 1), and draws each in its own texture.
  - Set `version: 5` and the migrate note.
- [ ] **Step 4: Run the steps tests.** Expect PASS.
- [ ] **Step 5: Add a paragraph to `help.md`** on per-band textures (for example "darkest band Solid, lightest Dots"), then run `gen:help`.
- [ ] **Step 6: Run `pnpm golden:approve`.** For each changed Fill golden, check that the paths are identical: `diff <(tr '>' '\n' < old) <(tr '>' '\n' < new)` must differ only at line 7, the embedded recipe. Keep the old copies via `git stash` or `git show HEAD:path`.
- [ ] **Step 7: Commit** `feat(fill): a texture per band (#119)`. The body says "Fill goldens: embedded recipe only (version 5); drawn paths identical".

### Task 5: The "Mixed bands" preset

**Files:**
- Modify: `packages/steps/src/presets.ts` (after `filled-mosaic`)
- Create: `golden/cases/mona-mixed-bands.recipe.json` (copied from the Halftone case: A6, ink width 0.3, `"preset": "mixed-bands"`)
- Modify: `packages/web/test/gallery.test.ts:39` (insert `"mixed-bands"` after `"filled-mosaic"`)
- Test: `packages/steps/test/presets.test.ts` (it should already cover every preset; confirm it does)

- [ ] **Step 1: Add the preset.** Use `id: "mixed-bands"` and `title: "Mixed bands"`, with summary "Topographic hatching with a different texture per band: the darkest solid, the lightest dots (experimental)." The steps are the same as `topo-hatch`, but Fill adds `overrides: { "6": { texture: "solid" }, "2": { texture: "dots" } }`. Band 1 stays paper. Render it with `pnpm --filter @plotlab/cli` (or the app), look at it, and adjust the bands if it reads badly.
- [ ] **Step 2: Update the gallery test order** and add the golden case. Run `pnpm golden:approve` and check that the new SVG is under 1 MB.
- [ ] **Step 3: Run `pnpm test`.** Expect PASS.
- [ ] **Step 4: Commit** `feat(presets): Mixed bands (#119)`.

### Task 6: Verify and review

- [ ] Run `pnpm typecheck && pnpm test && pnpm build && pnpm --filter @plotlab/web smoke`. Expect all to PASS.
- [ ] In the built app, open Mixed bands, check that the Texture dropdown shows in Fill › Per-band settings, and check that Dot size appears.
- [ ] Get a fresh whole-branch review (superpowers:requesting-code-review), then fix what it finds.
- [ ] Open the PR with the `pr` skill, link it with `link_pull_request`, and ask Luke before merging.

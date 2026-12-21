# Fill "Mixed by tone" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill gets a top-level "Mixed by tone" choice whose textures attach to ranges of ink density, edited on a light-to-dark strip in the Fill card.

**Architecture:** A new generic engine param type `ranges` (an ordered list of `{ to, value }` spans covering 0..1) holds the texture per range; Fill (v7) picks each shape's texture from its own tone. The web app draws a `ranges` param as a strip (`RangesControl`), with band numbers and edges taken from a new `bands` field on `LayerInfo`. The strip's editing rules are pure functions in `web/src/ranges.ts`, tested on their own.

**Tech Stack:** TypeScript, React 18, Vitest, Playwright smoke scripts (`packages/web/smoke/*.smoke.mjs`).

**Spec:** GitHub issue #216, "Fill: Mixed by tone with a ramp strip". Prototype (variant A picked): branch `prototype/mixed-fill`, `prototypes/mixed-fill/Main.dc.html`.

## Global Constraints

- Words: the glossary reserves **band** for a level's polygon and lists "zone" as a word to avoid. The strip's parts are **texture ranges** ("range" in the UI). Issue #216 says "zone"; the plan and the app say "range". Add the glossary row (Task 3).
- UI copy, verbatim: Fill with option **"Mixed by tone"**; param label **"Texture by tone"**; ends of the strip **"Light"** and **"Dark"**; buttons **"Split range"**, **"Merge with next"**; settings link **"‹Texture› settings ↓"** (e.g. "Stipple settings ↓").
- Tone is ink density 0..1 (0 = paper, 1 = full ink); the strip runs light (left) to dark (right).
- A shape's texture comes from its **own tone** (`shapeTone`): its band's range midpoint, or the cell's tone for Grid cells. It never comes from its band number.
- Edges snap to the input's band edges within **0.03** of tone; **Alt (⌥)** held while dragging places an edge freely. Arrow keys move a focused edge by **0.01** (snapping off).
- The narrowest range is **0.02**; at most **12** ranges.
- Default ranges for a new Mixed fill: `[{to:0.15,value:"paper"},{to:0.45,value:"stipple"},{to:0.8,value:"lines"},{to:1,value:"solid"}]`.
- Under Mixed by tone, **Cross-hatch (cumulative)** and **Leave the lightest band as paper** are hidden and ignored (a Paper range does the second job).
- Engine code imports no DOM or Node APIs. Before claiming done: `pnpm typecheck && pnpm test && pnpm build`.
- Changed help.md → `pnpm --filter @plotlab/steps gen:help`. Changed labels or presets → update `docs/manual/en/` (Fill lives in `06-reference.md`; check `05-howto.md` for per-band text).

## Deviations from #216 (confirm with Luke before building)

- **Old recipes are not converted (item 6).** Levels defaults to quantile cuts, so a band's tone range depends on the image, and `migrate()` sees neither the image nor the Levels step. A conversion by band count would change how old recipes look. Instead, recipes that set textures by band number keep working exactly as they do now, because the Per-band settings Texture column stays. Only the "Mixed bands" preset moves to Mixed by tone. The issue gets a comment saying so.
- **Cross-hatch is hidden, not greyed out (item 5).** The engine has no "disabled" state for a setting; adding one only for this isn't worth it.
- **The ring on the picture (Task 6) is a spike.** It may come back as a follow-up issue if lines don't keep their band on the way to the canvas.

## Review Focus

1. **Recipe with a hand-edited or corrupt `textureRanges`** (unsorted `to`, last `to` ≠ 1, unknown texture, empty list): it loads with the default ranges and a plain-words issue, and never throws. Tests in Task 1.
2. **Grid cells (no band numbers) under Mixed**: each cell takes the texture of its own tone; the strip shows no band numbers and doesn't snap. Tests in Tasks 3 and 4.
3. **Dragging an edge past its neighbour, or off the strip**: the edge stops 0.02 short of the next edge and never crosses it. Tests in Task 4.
4. **Changing Levels' band count with Mixed set**: textures stay with their tone ranges and nothing in the recipe changes. Test in Task 3 (same ranges, 3 vs 6 bands).
5. **CMYK / several layers with different band edges**: the strip shows the bands of the layer being edited (the lane's layer, else the first input layer that has bands). Test in Task 5.

---

### Task 1: Engine `ranges` param type

**Files:**
- Modify: `packages/engine/src/params.ts` (types, `ParamValues`, `isVisible`, `resolveParams`)
- Modify: `packages/engine/src/defaults.ts:13` (`isChanged`)
- Modify: `packages/cli/src/main.ts:57` (describe the type)
- Modify: `packages/web/src/bundle.ts:37` (README wording)
- Test: `packages/engine/test/params.test.ts`, `packages/engine/test/defaults.test.ts`

**Interfaces:**
- Produces:
  - `export interface RangesParam extends ParamBase { type: "ranges"; options: Array<{ value: string; label: string }>; default: RangesValue }`, added to `ParamDecl`.
  - `export type RangesValue = Array<{ to: number; value: string }>`, where `to` is ascending, in (0, 1], and the last `to` is exactly 1.
  - `ParamValues` maps `RangesParam` → `RangesValue`.
  - `export function valueAtTone(ranges: RangesValue, tone: number): string` returns the value of the first range with `tone < to`, else the last range's value (so tone 1 falls in the last range).
  - `export function rangeIndexAt(ranges: RangesValue, tone: number): number`: the index `valueAtTone` uses.
  - `visibleWhen` gains `orRanges?: string`: the name of a `ranges` param. The condition also holds when that param is visible and any of its ranges has a value in `equals`.
  - `export const MIN_RANGE = 0.02`, `export const MAX_RANGES = 12`.

- [ ] **Step 1: Write the failing tests** in `params.test.ts`:
  - `valueAtTone`: ranges `[{to:.2,value:"a"},{to:.5,value:"b"},{to:1,value:"c"}]` give `a` at 0, `b` at 0.2 (an edge belongs to the darker range), `b` at 0.49, `c` at 1.
  - `resolveParams` keeps a valid list unchanged and reports no issue.
  - Each of these falls back to the default with one issue whose message names the problem: not an array; an empty array; `to` not ascending (`[.5,.3,1]`); last `to` is 0.9; an unknown value; more than 12 ranges; a range narrower than 0.02.
  - `isVisible` with `orRanges`: a param with `visibleWhen:{param:"kind",equals:["dots"],orRanges:"r"}` is visible when kind is "mixed" and `r` (itself visible only when kind = "mixed") holds a `dots` range. It is hidden when `r` holds no dots, and hidden when kind is "lines" even if `r` holds dots (because `r` is hidden).
  - In `defaults.test.ts`: `isChanged` is false for a deep-equal copy of the default ranges and true after one `to` moves.

- [ ] **Step 2: Run them to see them fail.** Run: `pnpm vitest run packages/engine/test/params.test.ts packages/engine/test/defaults.test.ts`. Expected: FAIL, `valueAtTone` is not exported.

- [ ] **Step 3: Implement the type, `valueAtTone`, `rangeIndexAt`, the `resolveParams` case "ranges", `orRanges` in `isVisible`, and `isChanged`** (a JSON compare, as for tables). Issue messages are plain words, e.g. `texture ranges must run light to dark: 0.5 comes before 0.3`.

- [ ] **Step 4: Describe the type.**
  - CLI: `range = "[{ to: 0..1, value: a|b|… }, …], last to = 1"`, and `orRanges` adds ` or any of ${w.orRanges}'s values = …` to the condition text.
  - bundle README: `"0–15 % Paper, 15–45 % Stipple, …"` (labels from `options`).

- [ ] **Step 5: Run the tests and the typecheck.** Run: `pnpm vitest run packages/engine packages/web/test/bundle.test.ts && pnpm typecheck`. Expected: PASS, no type errors. Every `switch (d.type)` that the compiler flags as non-exhaustive gets its `ranges` case.

- [ ] **Step 6: Commit.** `git commit -m "feat(engine): ranges param type, a list of spans over tone (#216)"`

---

### Task 2: Band tone ranges on `LayerInfo`

**Files:**
- Modify: `packages/engine/src/layers.ts:6-12, 145-156`
- Test: `packages/engine/test/layers.test.ts`

**Interfaces:**
- Produces: `LayerInfo.bands?: Array<{ lo: number; hi: number }>`. Index `i` holds band `i + 1`'s tone range. It is set only for a geometry layer whose polygons carry `level`, `toneLo` and `toneHi`, and it has length max(level). A missing level gets `{ lo: NaN, hi: NaN }`.

- [ ] **Step 1: Write the failing tests:** a geometry layer of three polygons, levels 1–3, with tone ranges `[0,.3],[.3,.7],[.7,1]`, gives `bands` equal to those three. A layer of LineStrings (Fill output), or of polygons without `toneLo` (Grid cells), has no `bands` key.
- [ ] **Step 2: Run them.** Run: `pnpm vitest run packages/engine/test/layers.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `describeLayers`' geometry branch: one pass over each layer's features, taking the first range seen per level.
- [ ] **Step 4: Run them.** Expected: PASS. Then `pnpm typecheck`.
- [ ] **Step 5: Commit.** `git commit -m "feat(engine): layer info carries each band's tone range (#216)"`

---

### Task 3: Fill v7, "Mixed by tone"

**Files:**
- Modify: `packages/steps/src/fill/index.ts` (params, `bandTexture` → `shapeTexture`, `run`, `migrate`, version 7)
- Modify: `packages/steps/src/fill/help.md`, then `pnpm --filter @plotlab/steps gen:help`
- Modify: `packages/steps/src/presets.ts:101-110` ("Mixed bands")
- Modify: `GLOSSARY.md` (a **Texture range** row), `docs/manual/en/06-reference.md` (Fill), `CHANGELOG.md` (an Unreleased line)
- Test: `packages/steps/test/fill.test.ts`, `packages/steps/test/presets.test.ts`

**Interfaces:**
- Consumes: `RangesParam`, `valueAtTone` (Task 1).
- Produces:
  - Fill param `kind` gains the option `{ value: "mixed", label: "Mixed by tone" }`, listed first.
  - Fill param `textureRanges: RangesParam`, declared right after `kind`. Label "Texture by tone"; options = the 7 textures (Paper, Lines, Dots, Single dot, Solid, Dither, Stipple); default as in Global Constraints; `visibleWhen: { param: "kind", equals: ["mixed"] }`.
  - `FillParams.textureRanges: RangesValue`.
  - `export function shapeTexture(level: number, tone: number, p: FillParams): Texture`. Under kind "mixed" it returns `valueAtTone(p.textureRanges, tone)`; otherwise it behaves as `bandTexture` does today (a row's Texture wins, else `kind`). `bandTexture` stays exported for the cumulative path.
  - Every param whose `visibleWhen` now has `orColumn: { param: "overrides", column: "texture" }` also gets `orRanges: "textureRanges"`.
  - `cumulative` and `skipLightest` are hidden under "mixed". Add `visibleWhen: { param: "kind", equals: ["lines","dots","single","solid","dither","stipple"] }` to `skipLightest`. `cumulative` keeps its rule; `run` ignores both under "mixed".

- [ ] **Step 1: Write the failing tests** in `fill.test.ts`:
  - `shapeTexture` under mixed with the default ranges: tone 0.1 → paper, 0.3 → stipple, 0.6 → lines, 0.95 → solid. A table row `{ "2": { texture: "dots" } }` does **not** win under mixed.
  - Band count doesn't matter: with ranges `[{to:.5,value:"paper"},{to:1,value:"lines"}]`, `run` on 3 even bands draws lines only in bands 2–3 (midpoints 0.5 and 0.83). On 6 even bands it draws lines only in bands 4–6. The params object is the same in both runs.
  - Grid cells (polygons with `tone`, no `level`): a cell at tone 0.3 gets stipple marks and a cell at 0.9 gets the solid zigzag. Assert path counts > 0 and that the 0.1 cell gets none.
  - Under mixed, `skipLightest: true` doesn't drop a band 1 that falls in a Lines range, and `cumulative: true` adds no lighter-band lines (path count equals the non-cumulative run).
  - Visibility: with `kind: "mixed"` and default ranges, `isVisible` is true for `textureRanges`, `stippleSpacing` and `minSpacing`, and false for `ditherCell`, `cumulative`, `skipLightest` and `largestDot`.
  - `migrate(params, 6)` returns the params unchanged, with a note containing "Mixed by tone".
  - In `presets.test.ts`: "Mixed bands" uses `kind: "mixed"` and resolves with no issues.
- [ ] **Step 2: Run them.** Run: `pnpm vitest run packages/steps/test/fill.test.ts packages/steps/test/presets.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `run`, replace each `bandTexture(level, params)` that picks a shape's own texture with `shapeTexture(level, toneOf(f), params)`. This covers the dither/stipple grouping filter and the per-feature switch. `skipped()` returns false under mixed. `levelsToDraw` is `[level]` under mixed. Version 7, with the migrate note "Fill can now mix textures by tone ("Mixed by tone"); nothing changes for this recipe."
- [ ] **Step 4: Rewrite the "Mixed bands" preset.** `kind: "mixed"`, `mapping: "cycle"`, `textureRanges: [{to:.2,value:"dots"},{to:.8,value:"lines"},{to:1,value:"solid"}]`, no `cumulative`, no `overrides`. Summary: "Topographic hatching with a texture per range of tones: dots in the light tones, lines in the middle, solid in the darkest (experimental)."
- [ ] **Step 5: Docs.**
  - help.md: a "Mixed by tone" section saying what the strip does, that textures follow tone so changing Levels keeps them, and how snapping and Alt work. Then run `gen:help`.
  - Glossary row: **Texture range** | A span of ink density that Fill's Mixed by tone draws with one texture | zone | interval of a piecewise map.
  - Manual: Fill reference text.
  - CHANGELOG line.
- [ ] **Step 6: Run the tests.** Run: `pnpm test`. Expected: PASS. If golden output changed, it changed only for "Mixed bands": approve with `pnpm golden:approve` and say so in the commit.
- [ ] **Step 7: Commit.** `git commit -m "feat(fill): Mixed by tone, textures by range of tones (Fill v7, #216)"`

---

### Task 4: Strip editing rules (pure)

**Files:**
- Create: `packages/web/src/ranges.ts`
- Test: `packages/web/test/ranges.test.ts`

**Interfaces:**
- Consumes: `RangesValue`, `MIN_RANGE`, `MAX_RANGES`, `rangeIndexAt` (Task 1).
- Produces (each returns a new value and never mutates its input):
  - `moveEdge(r: RangesValue, k: number, to: number, snaps: number[] | null): RangesValue` moves edge `k`, the edge between range `k` and `k + 1`. It snaps to the nearest of `snaps` within 0.03, then clamps to [prev + MIN_RANGE, next − MIN_RANGE], then rounds to 0.001. `k` = the last index does nothing.
  - `splitRange(r, k): RangesValue` splits range `k` at its middle (rounded to 0.01). Both halves keep its value. It does nothing when the range is narrower than 2·MIN_RANGE or there are already MAX_RANGES ranges.
  - `mergeWithNext(r, k): RangesValue`: range `k` takes over `k + 1`'s span and keeps its own value. It does nothing on the last range.
  - `setValue(r, k, value): RangesValue`.
  - `bandEdges(bands: Array<{lo:number;hi:number}> | undefined): number[]`: the distinct finite inner edges, sorted, without 0 and 1.
  - `bandsInRange(r, k, bands): number[]`: the 1-based band numbers whose midpoint `rangeIndexAt` puts in range `k`.

- [ ] **Step 1: Write the failing tests:**
  - `moveEdge` snaps 0.43 → 0.42 when 0.42 is a band edge. Snaps `null` gives 0.43.
  - Dragging edge 0 to 0.99 with the next edge at 0.45 stops at 0.43. Dragging to −1 stops at 0.02.
  - `splitRange` on `[.2,.5,1]` at k = 1 gives edges `[.2,.35,.5,1]` with the same value twice; on a 0.03-wide range it returns the input unchanged.
  - `mergeWithNext` at k = 0 gives `[{to:.5,value:r[0].value},{to:1,…}]`.
  - `bandEdges` of `[{0,.3},{.3,.7},{.7,1}]` is `[.3,.7]`; of `undefined` it is `[]`.
  - `bandsInRange` with even sixths and edges `[.18,.42,.78,1]` gives `[1]`, `[2,3]`, `[4,5]`, `[6]`.
- [ ] **Step 2: Run them.** Run: `pnpm vitest run packages/web/test/ranges.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `packages/web/src/ranges.ts`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(web): editing rules for texture ranges (#216)"`

---

### Task 5: The strip in the Fill card

**Files:**
- Create: `packages/web/src/RangesControl.tsx`, `packages/web/src/TextureSwatch.tsx`
- Modify: `packages/web/src/ParamControl.tsx:120` (dispatch `ranges`; a `data-param={name}` attribute on each control's root), `packages/web/src/StepList.tsx:358-392` (pass bands and the settings jump), `packages/web/src/styles.css`
- Create: `packages/web/smoke/mixed-fill.smoke.mjs`; add a `"smoke:mixed"` script in `packages/web/package.json`
- Test: `packages/web/test/settings.test.ts`, plus a pure-helper test in `packages/web/test/ranges.test.ts`

**Interfaces:**
- Consumes: Task 4's functions; `LayerInfo.bands` (Task 2).
- Produces:
  - `RangesControl(props: { decl: RangesParam; value: RangesValue; bands?: Array<{lo:number;hi:number}>; onDrag(v): void; onCommit(v): void; onShowSettings?(value: string): void; label: ReactNode })`.
  - `ParamControl` gains the optional props `bands` and `onShowSettings`, passed through for `ranges`.
  - `TextureSwatch(props: { value: string; width: number; height: number })`: a static mid-tone SVG pattern for each of the 7 textures, and an empty paper rectangle for an unknown value.
  - In `web/src/ranges.ts`: `bandsForCard(layers: LayerInfo[], editing: string | undefined): Array<{lo:number;hi:number}> | undefined` returns the edited layer's `bands` if it has them, else the first layer's that does.

Layout (from prototype A, `prototypes/mixed-fill/Main.dc.html`), all inside the card's width:

- band numbers above the strip, each at its band's midpoint; the selected range's bands in the accent colour
- the strip (56 px tall): one `<button>` per range holding its swatch, with the selected range outlined 3 px in `--accent`
- an edge handle per inner edge: a `<button>`, 20 px wide, with an `aria-label` like "Edge between range 2 and 3, at 42 % dark", `cursor: ew-resize` and `touch-action: none`
- band edge ticks under the strip, then "Light" … "Dark"
- under that, the selected range: "Range 2 · 18–42 % dark" with "bands 2, 3" (or "no band here at 6 bands")
- the texture chips (a grid of 4 per row, swatch plus label), "Split range" and "Merge with next", and the "‹Texture› settings ↓" link (none for Paper)

Selection is local state. Dragging calls `onDrag` on every move and `onCommit` on pointer up, as sliders do. Without `bands` (Grid cells, or before the first run), there are no numbers and no snapping.

- [ ] **Step 1: Write the failing tests.**
  - `settings.test.ts`: `splitSettings` puts a `ranges` param in `main`.
  - `ranges.test.ts`: `bandsForCard` picks the edited layer's bands and falls back to the first layer with bands. Layers with different band edges, as in CMYK: editing "m" returns m's bands, not c's.
- [ ] **Step 2: Run them.** Run: `pnpm vitest run packages/web/test/settings.test.ts packages/web/test/ranges.test.ts`. Expected: the `bandsForCard` tests FAIL. The `splitSettings` test may already pass, since only tables and seeds fold away; keep it as a guard.
- [ ] **Step 3: Implement** `bandsForCard`, `TextureSwatch` and `RangesControl`, and the dispatch in `ParamControl`.
  - Pointer handling: `setPointerCapture` on down. On move, the tone is `(clientX − strip.left) / strip.width`; pass `snaps = e.altKey ? null : bandEdges(bands)`.
  - Keys on an edge: ←/→ move it by 0.01 with snaps null, and commit.
- [ ] **Step 4: Wire up StepList.** Pass `bands={bandsForCard(inputLayers(index), editing[index])}` to `ParamControl`. `onShowSettings(texture)` scrolls the card to the first visible param, other than `kind`, whose `visibleWhen.equals` includes `texture`, and gives it the existing `changed` flash class for 1 s. Find it by `[data-param]` inside the card.
- [ ] **Step 5: Write the smoke test** `mixed-fill.smoke.mjs`, modelled on `stale-dim.smoke.mjs`. It must:
  - open the app, apply the "Mixed bands" preset and open the Fill card;
  - assert the strip shows 3 range buttons;
  - click the middle range, then the "Stipple" chip, and assert that range's `aria-label` now ends "Stipple";
  - press → on the first edge's handle and assert its `aria-label` percent went up by 1;
  - assert `.stats .big` (the line count) changed after the texture change.
- [ ] **Step 6: Run everything.** Run: `pnpm typecheck && pnpm test && pnpm --filter @plotlab/web build && (cd packages/web && BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/mixed-fill.smoke.mjs)`. Expected: all pass, and the smoke prints its PASS lines. Then update the manual's Fill screenshot text if it names "Per-band settings" as the way to mix textures.
- [ ] **Step 7: Commit.** `git commit -m "feat(web): texture-by-tone strip in the Fill card (#216)"`

---

### Task 6 (spike): ring the selected range's bands on the picture

**Files:** decided by the spike. Likely `packages/web/src/StageView.tsx`, `App.tsx` and the geometry-to-`Plot` conversion.

- [ ] **Step 1: Find where Fill's output geometry becomes a `Plot`,** and whether a path can keep its feature's `properties.level` as a parallel array (`Plot` layer `levels?: number[]`) without a worker round-trip or a cost on big plots.
- [ ] **Step 2 (if cheap):** `RangesControl` reports `onFocus(levels: number[] | null)` while a range is selected and the card is open. StepList passes it up to App. StageView draws the matching paths again on top in `--accent` at 2× ink width with a 3 2 dash. Test: a pure helper `focusPaths(plotLayer, levels)` returns only those paths. Smoke: selecting a range adds a `.focus-ring` path.
- [ ] **Step 2 (if not cheap):** stop. File a follow-up issue, "Ring the selected texture range's bands on the canvas", with what the spike found, and link it from #216.
- [ ] **Step 3: Commit** (if built). `git commit -m "feat(web): ring the selected texture range on the canvas (#216)"`

---

## Done when

- `pnpm typecheck && pnpm test && pnpm build` pass, and the mixed-fill smoke test passes.
- #216 has a comment with the two deviations (old recipes kept; cross-hatch hidden) and a link to the PR.
- Luke has tried it on the laptop: drag the Levels band count and watch the textures stay put.

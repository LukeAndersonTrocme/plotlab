# Cell Dither in Colour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The cell-dither step takes a per-run palette of paints, gives every cell one paint (nearest in OKLab, error
diffused in linear RGB), can suggest a palette from the picture, outputs one opaque layer per paint, and the CLI feeds a
first colour figure in the paper repo.

**Architecture:** Colour is a separate branch beside the untouched mono path: new pure modules for colour maths and
palettes in the engine, a colour runner on top of the existing channel-generic `diffuse`, layers that may carry their own
ink (ADR 0016), and a `palette` text setting on the step. The paper repo pins the new commit and generates the figure
from the CLI.

**Tech Stack:** TypeScript, vitest (`npx vitest run <file>` from the plotlab root), Node CLI; Python/uv in the paper repo.

**Spec:** `docs/superpowers/specs/2026-12-14-cell-dither-colour-design.md` (approved 2026-12-14)

## Global Constraints

- Mono must stay bit-identical: an empty palette runs today's code; `golden.test.ts` and all existing cellmap/CLI tests
  pass unchanged. The paper's `stress.csv` must be byte-identical after the lock bump (Task 9).
- Public text says **bosny**, lowercase, never his first name. Never "open source" (no LICENSE).
- Help text in plotlab's plain style; `help.md` is the source, `help.generated.ts` regenerated with the repo's script.
- Old recipes load and give the same picture (step version bumps 2 → 3; `palette` default `""`).
- Every family, `--cells` imports included, takes a palette.
- Work on branch `cell-dither-colour` in plotlab; commit per task there; do not push or open a PR until Luke says.
  In the paper repo, do not commit (Luke commits by hand).

## Review Focus

1. **Palette text people actually type:** `#FFF`, upper case, spaces, a trailing comma, a name with spaces
   (`#c8102e signal red`), one entry only. Expect: 3- and 6-digit hex both accepted, case-insensitive, names keep their
   spaces, trailing comma ignored; one entry or a bad hex → a clear error naming the entry, never a silent mono run.
   Tests in Task 1.
2. **Duplicate paints** (`#000 black, #000 black2`): every cell still gets a listed index, deterministic (first wins).
   Test in Task 1.
3. **Error running out of gamut:** after diffusion a cell's linear value can leave [0, 1]; matching clamps for OKLab, the
   error stays unclamped (conservation). A flat target equal to a paint gives exactly that paint everywhere. Test in
   Task 3.
4. **Palette edit reorders layers:** layer ids are `paint-1…n` in palette order; a reorder moves colours between ids,
   and the help text says so. Test in Task 6 (ids follow order).
5. **Picture with fewer distinct colours than `n` asked for** (a flat motif, 3 colours, suggest 6): suggestion returns
   at most the distinct colours, no empty clusters or NaN. Test in Task 4.

---

## File structure

- Create `packages/engine/src/colour.ts`: sRGB ↔ linear, linear RGB → OKLab, hex parsing. Pure.
- Create `packages/engine/src/cellmap/palette.ts`: `Paint`, `parsePalette`, `paletteQuantise`, `paintCertainty`,
  `suggestPalette`.
- Modify `packages/engine/src/cellmap/diffuse.ts`: `diffusePriority` gains channels and a certainty function.
- Modify `packages/engine/src/cellmap/dither.ts`: `cellDitherColour`, `cellDitherColourOnMap`.
- Modify `packages/engine/src/types.ts`, `raster.ts`, `vector.ts`: optional `Layer.ink`.
- Create `docs/adr/0016-layers-may-carry-their-own-ink.md`.
- Modify `packages/steps/src/cell-dither/index.ts`, `help.md`: palette setting, colour branch.
- Modify web: suggest button and read-only derived inks (files named in Task 7).
- Modify `packages/cli/src/celldither.ts`: `--palette`, `--suggest`, colour JSON and render.
- Paper repo: `plotlab.lock`, `figures/scripts/gen_colour.py`, `figures/fig-colour.tex`, supplement or figures-only.

---

### Task 1: Colour maths and palette parsing

**Files:**
- Create: `packages/engine/src/colour.ts`, `packages/engine/src/cellmap/palette.ts`
- Modify: `packages/engine/src/cellmap/index.ts` (export palette), `packages/engine/src/index.ts` (export colour if the
  barrel does not already re-export it)
- Test: `packages/engine/test/colour.test.ts`, `packages/engine/test/cellmap-palette.test.ts`

**Interfaces:**
- Produces:
  - `srgbToLinear(c: number): number`, `linearToSrgb(c: number): number` (0..1, IEC 61966-2-1 piecewise).
  - `linearToOklab(r: number, g: number, b: number): [number, number, number]` (Ottosson 2020 matrices).
  - `parseHex(s: string): [number, number, number] | null` (sRGB 0..1; `#rgb` or `#rrggbb`, case-insensitive).
  - `interface Paint { hex: string; name: string; linear: [number, number, number]; lab: [number, number, number] }`
    (`hex` normalised to lower-case `#rrggbb`; `name` defaults to `hex`).
  - `parsePalette(text: string): Paint[]`: `""`/whitespace → `[]`; otherwise ≥ 2 entries or throw.
  - `paletteQuantise(paints: Paint[]): Quantise` over 3 channels (linear RGB): clamp v to [0,1], to OKLab, nearest
    paint by squared distance (first wins ties), write that paint's linear RGB into `chosen`, return its index.
  - `paintCertainty(paints: Paint[]): (v: Float64Array, at: number) => number`: second-nearest distance minus nearest
    distance in OKLab (Euclidean), on the clamped value.

- [ ] **Step 1: Write the failing tests**
  - `colour.test.ts`: `srgbToLinear(0.5)` ≈ 0.21404 (1e-5); round trip within 1e-12 over 0..1 in 0.01 steps;
    `linearToOklab(1,1,1)` ≈ [1, 0, 0] (1e-4); `linearToOklab(0,0,0)` = [0,0,0]; `parseHex("#FFF")` = [1,1,1];
    `parseHex("#c8102e")` ≈ [200/255, 16/255, 46/255]; `parseHex("c8102e")` and `parseHex("#12345")` → null.
  - `cellmap-palette.test.ts`:
    - `parsePalette("")` and `parsePalette("  ")` → `[]`.
    - `parsePalette("#FFF white, #1d1d1b black,")` → 2 paints, hexes `#ffffff`, `#1d1d1b`, names `white`, `black`.
    - `parsePalette("#c8102e signal red, #000")` → names `signal red`, `#000000`.
    - `parsePalette("#fff")` throws /at least two paints/; `parsePalette("#fff, #12g")` throws with `#12g` in the message.
    - `paletteQuantise` on paints `#000, #fff, #000`: value (0.9,0.9,0.9) → 1; (0,0,0) → 0 (first of the duplicates);
      value (1.4, -0.2, 0.5) does not throw and returns a valid index; `chosen` holds the paint's linear RGB.
    - `paintCertainty` on `#000, #fff`: the value at linear (0.214, 0.214, 0.214) (sRGB mid-grey) is smaller than at
      (0.02, 0.02, 0.02), and both are ≥ 0.

- [ ] **Step 2: Run to verify they fail**
  Run: `npx vitest run packages/engine/test/colour.test.ts packages/engine/test/cellmap-palette.test.ts`
  Expected: FAIL, modules not found.

- [ ] **Step 3: Implement** the functions above in the two files. `Quantise` and its `(v, at, chosen)` contract come
  from `cellmap/types.ts`.

- [ ] **Step 4: Run to verify they pass** (same command). Expected: PASS.

- [ ] **Step 5: Commit** `feat(engine): colour maths and paint palettes`

### Task 2: Priority order for several channels

**Files:**
- Modify: `packages/engine/src/cellmap/diffuse.ts` (`diffusePriority`, `passToNearestUnvisited` if it assumes one
  channel)
- Test: `packages/engine/test/cellmap-diffuse.test.ts`

**Interfaces:**
- Produces: `diffusePriority(map, values, kernel, quantise, seed, opts = {}, channels = 1, certainty?: (v: Float64Array, at: number) => number): Int32Array`.
  `values` has `n × channels` entries. Default certainty is today's `|v[i] − 0.5|` (channels 1). Error passed as in
  `passError(map, v, channels, …)`.

- [ ] **Step 1: Write the failing test** `diffusePriority with 3 channels visits the most certain cell first and
  conserves error mass per channel`: a 3-cell strip map (any existing test helper map), values for 3 channels, a
  certainty that ranks cell 2 highest; assert cell 2's quantised index is decided from its own value only, and the sum
  over cells of `area × (target − chosen)` per channel equals the error dropped at the frame edge (0 when the fallback
  index is passed).
- [ ] **Step 2: Run** `npx vitest run packages/engine/test/cellmap-diffuse.test.ts` → FAIL (wrong arity/length check).
- [ ] **Step 3: Implement**: length check against `n × channels`; `chosen` sized `channels`; `keyOf(i)` =
  `certainty ? certainty(v, i * channels) : Math.abs(v[i] − 0.5)`; quantise at `i * channels`; fallback error per channel.
- [ ] **Step 4: Run** the diffuse, fallback and dither test files and `packages/engine/test/golden.test.ts` → all PASS
  (mono unchanged).
- [ ] **Step 5: Commit** `feat(engine): priority order over several channels`

### Task 3: The colour runner

**Files:**
- Modify: `packages/engine/src/cellmap/dither.ts`
- Test: `packages/engine/test/cellmap-colour.test.ts`

**Interfaces:**
- Consumes: Task 1 `Paint`, `paletteQuantise`, `paintCertainty`, `srgbToLinear`; Task 2 `diffusePriority`.
- Produces:
  - `cellDitherColour(rgb: ArrayLike<number>, grid: Grid, o: CellDitherOptions, paints: Paint[]): { map: CellMap; target: Float64Array; assignment: Int32Array }`
  - `cellDitherColourOnMap(rgb, grid, map: CellMap, o: CellMapDitherOptions, paints): same`
  - `rgb` is linear RGB, 3 per pixel, row-major; `target` is `n × 3` linear RGB per cell (area-weighted, via
    `sampleCells(map, rgb, 3, grid)`).
  - `linearRgbFromImage(img: RawImage): Float64Array` (3 per pixel, sRGB-decoded) in `dither.ts` or `image.ts`.
- Same control flow as `cellDitherMonoOnMap` (orders, kernels, spread, fallback, squares at angle 0), with channels 3,
  `paletteQuantise(paints)`, and `paintCertainty(paints)` for priority. Offset kernels on squares work unchanged
  (they are channel-generic through `passError`).

- [ ] **Step 1: Write the failing tests**
  - `flat in-between colour under two paints mixes in linear RGB`: 200×200 px, 40 mm frame, hex family 1 mm, flat
    linear (0.5, 0.1, 0.1), paints `#ff0000, #000000` → share of red cells by area within 0.02 of 0.5 for each of the
    three orders.
  - `a target equal to a paint gives that paint everywhere`: flat `#c8102e` under `#c8102e, #ffffff, #000000` → every
    assignment 0.
  - `every family and a custom map give only listed paints`: square, hex, triangle, voronoi, and a custom map from
    `squareGrid` passed as `family: "custom"` → all assignments in `[0, paints.length)`.
  - `out-of-gamut running values`: saturated ramp under `#808080, #ffffff` does not throw and assigns valid indices.
- [ ] **Step 2: Run** `npx vitest run packages/engine/test/cellmap-colour.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Factor the shared order/kernel selection out of `cellDitherMonoOnMap` only if the mono
  tests and golden stay green; otherwise duplicate the ~20 lines (mono bit-identity outranks DRY here).
- [ ] **Step 4: Run** the new file, all `cellmap-*.test.ts`, and `golden.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(engine): cell dither in colour`

### Task 4: Suggest a palette from the picture

**Files:**
- Modify: `packages/engine/src/cellmap/palette.ts`
- Test: `packages/engine/test/cellmap-palette.test.ts`

**Interfaces:**
- Produces: `suggestPalette(img: RawImage, n: number, seed: number): Paint[]` (2 ≤ n ≤ 16, else throw). Downsample to
  at most 20 000 pixels (fixed stride), k-means in OKLab, k-means++ seeding from `createRng(seed)`, at most 30
  iterations, centres converted back to sRGB hex (rounded, clamped). Duplicate hexes merged; result sorted by OKLab L,
  light to dark; length ≤ n.

- [ ] **Step 1: Write the failing tests**
  - `same image and seed give the same palette` (twice equal) and a different seed may differ (no assertion on that).
  - `a picture of three flat colours, asked for 6, returns those 3` (hexes equal within 1/255 per channel, light to dark).
  - `n out of range throws` for 1 and 17.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): suggest a palette from the picture`

### Task 5: Layers may carry their own ink (ADR 0016)

**Files:**
- Modify: `packages/engine/src/types.ts` (`Layer.ink?: Ink`), `packages/engine/src/raster.ts:193`,
  `packages/engine/src/vector.ts:49,114`
- Create: `docs/adr/0016-layers-may-carry-their-own-ink.md` (context: palette paints set per run; decision: a layer's
  own ink wins over `recipe.layerInks`, and is read-only in the app; consequences: plates group by ink id, so paint inks
  get ids `paint-1…n`; per-layer settings key on layer ids)
- Test: `packages/engine/test/raster.test.ts` (or the existing raster/composite test file)

**Interfaces:**
- Produces: wherever an ink is resolved for a raster layer: `l.ink ?? inkFor(l.id)`. Plates for layers with their own
  ink are made from that ink (`inkIndex` falls back as today when the ink is not in `recipe.inks`).

- [ ] **Step 1: Write the failing test** `a layer's own ink draws in its colour, opaque`: a Layers output with two
  complementary tone layers carrying inks `#ff0000` and `#0000ff`, `mix: "normal"`, recipe paper white → composite
  pixels are exactly red or blue, never multiplied or paper-coloured; and the SVG export (vector.ts) uses those colours.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** and write the ADR. **Step 4: Run** the test, `golden.test.ts`, and
  the export tests → PASS.
- [ ] **Step 5: Commit** `feat(engine): layers may carry their own ink (ADR 0016)`

### Task 6: The palette setting on the step

**Files:**
- Modify: `packages/steps/src/cell-dither/index.ts`, `packages/steps/src/cell-dither/help.md`, regenerate
  `packages/steps/src/help.generated.ts`
- Test: `packages/steps/test/cell-dither.test.ts` (create if the step has no test file; follow the cmyk step's tests)

**Interfaces:**
- Consumes: Tasks 1, 3, 5.
- Produces: step `version: 3`; params `palette` (`type: "text"`, default `""`, placeholder
  `#f4f1ea white, #1d1d1b black, #c8102e red`) and `suggestColours` (number 2–16, default 6, used by the app's suggest
  action and the CLI). `run`: empty palette → today's code path unchanged; otherwise layers `paint-k` (k from 1), name =
  paint name, `values: { kind: "tone", data }` 1 where the cell has paint k−1, and `ink: { id: "paint-k", name, color: hex, mix: "normal", widthMm: 0.3 }`.
  `invert` is ignored with a palette (help says so).

- [ ] **Step 1: Write the failing tests**
  - `empty palette is today's output`: same image and params as a v2 run → layer data identical to a fixture taken from
    the current `run` before the change (write the fixture first, from main).
  - `palette run: one layer per paint, every covered pixel in exactly one layer, ids follow palette order`.
  - `reordered palette swaps colours between ids` (paint-1 is the first entry's hex).
  - `bad palette text reports an error` (the step's error path, as other steps report bad params).
- [ ] **Step 2: Run** `npx vitest run packages/steps/test/cell-dither.test.ts` → FAIL.
- [ ] **Step 3: Implement**, then update `help.md`: what a palette is (paints for this piece, hex and name), every
  paint becomes a layer including white, colours from the palette only, reordering moves layers, Invert not used, the
  suggest action. Regenerate help.
- [ ] **Step 4: Run** the step tests, golden, and the recipe load tests → PASS.
- [ ] **Step 5: Commit** `feat(steps): cell dither takes a palette of paints`

### Task 7: The app: suggest button and read-only paint inks

**Files:**
- Modify: the params panel that renders step settings (find where `type: "text"` params render in `packages/web/src`),
  `packages/web/src/PagePanel.tsx` (ink list), `packages/web/src/worker.ts` if suggestion must run off the main thread.
- Test: `packages/web/test/` component test in the existing style, if the panel has tests; otherwise a manual check.

**Interfaces:**
- Consumes: `suggestPalette` (Task 4), step params (Task 6).
- Produces: under the cell-dither `palette` field, a "Suggest from picture" button that writes
  `suggestPalette(sourceImage, suggestColours, seed)` as `#hex name` text into `palette` (an undoable edit like any
  param change). Paint layers' inks appear in the ink list with their colours, not editable.

- [ ] **Step 1: Write the failing test** (if testable): clicking suggest on a three-colour fixture writes a palette with
  those three hexes.
- [ ] **Step 2–4:** implement; `npm test` green; manual check in the dev app: suggest, edit a hex, picture updates,
  ink list shows paints read-only.
- [ ] **Step 5: Commit** `feat(web): suggest a palette; paint inks read-only`

### Task 8: The CLI in colour

**Files:**
- Modify: `packages/cli/src/celldither.ts`
- Test: `packages/cli/test/celldither.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4, 6.
- Produces:
  - Flags: `--palette "<text>"` (same syntax as the setting) and `--suggest <n>` (fills the palette from the picture
    with seed = `seed` param); both given → error. `--param palette=…` also works.
  - JSON when a palette is used: `palette: Array<{ hex: string; name: string }>`; each cell gets `paint: number`
    (index) and `target: [r, g, b]` linear; `counts` keyed by paint index (`"0"…`). Mono JSON unchanged (cells keep
    `ink`, `target` a number, counts `"0"/"1"`).
  - `--render` with a palette writes an RGB PNG (paint colours, unowned pixels white); mono render unchanged.

- [ ] **Step 1: Write the failing tests**: mono JSON for a fixture equals the current output (snapshot taken first);
  `--palette` run has `palette`, `paint` per cell in range, counts sum to cell count; `--suggest 3` on a 3-colour
  fixture gives those colours; `--palette` with `--suggest` exits non-zero with a message; `--cells` + `--palette` works.
- [ ] **Step 2: Run** `npx vitest run packages/cli/test/celldither.test.ts` → FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** CLI tests + full `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(cli): celldither --palette and --suggest`

### Task 9: Paper repo: pin, verify mono, first colour figure

**Files (in `~/Documents/cell-dithering-paper`, no commits):**
- Modify: `plotlab.lock` (commit = plotlab branch head after Task 8)
- Create: `figures/scripts/gen_colour.py`, `figures/fig-colour.tex`
- Modify: `paper/supplement.tex` (new figure S7) and `figures/FIGURES.md`

**Interfaces:**
- Consumes: CLI from Task 8 via `figlib.celldither` (extend it to pass `--palette`/`--suggest` and read RGB renders).

- [ ] **Step 1: Verify mono unchanged.** Back up `out/results/stress.csv`; bump the lock; run
  `uv run python -m measure.experiments.stress`; `cmp` against the backup → identical. Any difference: stop and
  report; the colour work must not move mono numbers.
- [ ] **Step 2: Generate the figure** `gen_colour.py`: Mona Lisa 60 mm at mean cell 1.21 mm² with a suggested 5-paint
  palette (seed 1), on hexagons, Voronoi and random dots (`dots_file`); bosny's `data/Non mosaics/9.jpg` (CMY nested
  squares) under `#ffffff white, #000000 black, #ff0000 red, #00ff00 green, #0000ff blue` (none of its own colours);
  a colour ramp strip under the Mona Lisa palette. Each panel beside its source; palette swatches with names printed
  from the JSON. Print per panel: cell count, paints used, mean colour error (OKLab ΔE of area-weighted mean vs source).
- [ ] **Step 3: Build** `make -C paper supplement`; look at the new page with `pdftoppm`.
- [ ] **Step 4: Ledger** the run in `.superpowers/sdd/2026-12-14-cell-dither-colour/progress.md`, then report to Luke
  with the figure, for the B-or-C decision.

---

## Self-review notes

- Spec goals 1–6 → Tasks 1/3/6 (palette, matching, error), 4/7/8 (suggestion), 5/6 (layers), 8 (CLI), 9 (figure).
  Mono bit-identity → Tasks 2, 3, 6, 8, 9. Every family + `--cells` → Tasks 3, 8.
- Non-goals respected: no colour widget, no paint mixing, no measurement programme (Task 9 prints only basic numbers).

# Cell families (vector port) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The cell-dither step gains the paper's cell families (classic tilings, bosny's patterns, our patterns, moiré, random dots, aperiodic and irregular tilings), generated in TypeScript with exact vector outlines and real settings.

**Architecture:** A new region finder in `packages/engine/src/geometry/` turns curves into closed regions (outer ring plus holes), with label-merge and small-piece handling. Generators in `packages/engine/src/cellmap/families/` build curves or tiles per family, use the region finder, split holes, scale to `cellMm`, centre on the frame and clip, then hand polygons to the existing `buildCellMap`. The step (v5) and the CLI pass new params through `cellDitherOptions`.

**Tech Stack:** TypeScript, pnpm workspaces, vitest. Paper repo (private, Python, uv) only for the parity fixtures.

**Spec:** `docs/superpowers/specs/2026-12-16-cell-families-design.md` (read it first; it holds the reasons).

## Global Constraints

- Worktree `~/Documents/GitHub/plotlab-wt/cell-families`, branch `feat/cell-families` from origin/main. One PR per phase. Merging is Luke's call.
- `cellMm` = √(mean cell area) for every family; Python's `mean_area` = `cellMm²`. Moiré hides `cellMm`; ring spacing sets the size.
- `MAX_CELLS` = 250 000, checked before building (existing message style).
- Deterministic for a given seed via `createRng` (`packages/engine/src/rng.ts`).
- Parity requirements: circles use 96 points (`_circle`), arcs 24, moiré rings `max(24, round(2πr/0.3))` points with r in band widths, the same start angles as Python, and each pattern centred on the frame centre. Drop thresholds: 1e-9 unit² for periodic faces, 1e-6 for moiré and line patterns, 1e-4 band-width² for stacked patterns; ripples merge pieces under 0.05 into a neighbour; random dots keep every sliver.
- Hole split = a vertical cut through the first hole's centroid x, repeated until no holes are left (Python `_split_holes`).
- Old families (square, hex, triangle, voronoi) are byte-identical: existing goldens and tests pass unchanged.
- Public text says "bosny" (lowercase), never his first name. Never "open source". New params are labelled experimental in help.
- Port behaviour from `~/Documents/cell-dithering-paper/measure/mosaics.py` and `measure/tilings.py` (private; never copy their comments that mention the paper's results into public code).

## Review Focus

1. **User-set moiré centres that nearly touch** (rings almost tangent, or centres on top of each other): no crash, no NaN, no cell over 1e-6 mm² lost silently; identical centres degrade to one ring set. Test in Task 7.
2. **Frames that aren't square** (A4 portrait, a 300 × 40 mm strip): patterns centre and cover the whole frame, with no empty corner. Test in Task 3 (the cover helper runs every family on 210 × 297 and 300 × 40).
3. **Cell size at the edge of `MAX_CELLS`**, and the largest size (20 mm) on a small frame: the first gives the existing refusal message, and the second gives at least one cell with no throw. Test in Task 3.
4. **Old recipes** (cell-dither v1–v4) open with the same output, and an unknown `tiling` or `pattern` value falls back to a default instead of throwing. Test in Task 4.
5. **Colour palettes on the new families**: colour dithering runs on every new family and assigns only listed paints. Test in Task 9.

---

## Phase 1: region finder + periodic tilings (PR 1)

### Task 1: Parity fixtures from the paper

**Files:**
- Create (paper repo, new branch `plotlab-fixtures` from `draft`, worktree `~/Documents/cell-dithering-paper-wt/fixtures`): `measure/export_fixtures.py`
- Create (plotlab): `packages/engine/test/fixtures/cell-families.json`

**Interfaces:**
- Produces: `cell-families.json` = `{ "frame": {"widthMm": 40, "heightMm": 40}, "cellMm": 1.5, "families": { "<name>": { "count": int, "areaSum": float, "mean": float, "p10": float, "p50": float, "p90": float, "k": float, "random": bool } } }`, for every name in `MOSAICS`, `BOSNY`, `OURS` (not `moire*`), plus `"dots"`. `k` is the mm-per-unit scale `mosaic()` used (absent for dots). `random` is true for dots, the Truchet variants, rings, the stacked patterns, ripples, jigsaw, L-tromino, plus and quadtree.
- A second block, `"moire"`, holds each of `moire`, `moire-three`, `moire-lines` and `moire-uneven` built in band-width units over a 40-unit square centred on the origin: the same stats with k = 1.

- [ ] **Step 1:** Write `export_fixtures.py` using `mosaics.mosaic(name, 40, 40, 2.25)`, `tilings.dots_polygons(40, 40, 2.25, 1)` and `_moire_cells(name, reach)` clipped to ±20, with stats rounded to 9 decimals. Print the JSON to stdout.
- [ ] **Step 2:** Run `uv run python -m measure.export_fixtures > <plotlab worktree>/packages/engine/test/fixtures/cell-families.json`. Expected: JSON with 41 family entries + 4 moiré entries.
- [ ] **Step 3:** Commit in the paper repo (`measure: export cell-family stats for plotlab parity tests`) and in plotlab (`test: cell-family parity fixtures from the paper`).

### Task 2: Region finder

**Files:**
- Create: `packages/engine/src/geometry/regions.ts`, `packages/engine/src/geometry/index.ts`
- Modify: `packages/engine/src/index.ts` (export `findRegions`, `splitHoles`, types)
- Test: `packages/engine/test/geometry-regions.test.ts`

**Interfaces:**
- Produces:
  - `type Curve = { points: Position[]; closed: boolean }`
  - `interface Region { outer: Position[]; holes: Position[][] }` (outer counter-clockwise, holes clockwise, no repeated closing point)
  - `findRegions(curves: Curve[], opts?: { frame?: Frame; snapMm?: number /* default 1e-6 */; minArea?: number /* default 0 */ }): Region[]`. With `frame`, the frame's edges are added as curves and everything outside is dropped.
  - `mergeByLabel(regions: Region[], label: (r: Region, inside: Position) => number): Region[]`: neighbouring regions with the same label become one. `inside` is a point strictly inside the region. Label −1 means drop.
  - `mergeSmall(regions: Region[], minArea: number): Region[]`: each region under `minArea` joins the neighbour it shares the longest edge with.
  - `splitHoles(r: Region): Position[][]`: hole-free rings, by the vertical-cut rule in Global Constraints.

- [ ] **Step 1: Write the failing tests:**
  - `two crossing lines inside a frame give 4 regions summing to the frame area`
  - `a circle (96 points) inside a square frame gives 2 regions; the outer one has 1 hole`
  - `two tangent circles stay separate and lose no area` (area sum = frame area to 1e-9)
  - `shared and collinear overlapping segments are noded once` (two squares sharing half an edge: 3 regions)
  - `mergeByLabel joins same-label neighbours and drops label -1`
  - `mergeSmall moves a 0.01 mm² sliver into its longest-edge neighbour`
  - `splitHoles on an annulus gives 2 simple rings with the annulus's area` (a ring is simple when no two non-adjacent edges intersect)
  - `1000 random segments in a 50 mm frame: region areas sum to 2500 mm² to 1e-6, and every ring is simple`
- [ ] **Step 2:** Run `npx vitest run packages/engine/test/geometry-regions.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.**
  - Snap to an integer grid of `snapMm`.
  - Node the segments with a uniform spatial hash (bucket ≈ the median segment length), doing exact segment intersection in the snapped integer space and splitting segments at the crossings.
  - Build a half-edge graph, walking each face by taking the next edge clockwise.
  - Assign each hole to its smallest containing face with a point-in-polygon test.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(engine): region finder (faces with holes, label merge, small-piece merge, hole split)`.

### Task 3: Periodic tilings and the family registry

**Files:**
- Create: `packages/engine/src/cellmap/families/index.ts` (registry and `familyCells`), `families/fit.ts` (scale, centre, clip), `families/periodic.ts`
- Modify: `packages/engine/src/cellmap/dither.ts` (`CellFamily`, `CellDitherOptions`, `makeCellMap`)
- Test: `packages/engine/test/cellmap-families.test.ts`, `packages/engine/test/helpers/cover.ts`

**Interfaces:**
- Consumes: `findRegions`, `splitHoles` (Task 2); `buildCellMap`, `clipToRect`.
- Produces:
  - `type CellFamily = "square" | "hex" | "triangle" | "voronoi" | "tiling" | "pattern" | "moire" | "dots"`
  - `type TilingName` = the 24 keys of the Python `MOSAICS`, in its order; `const TILINGS: ReadonlyArray<{ name: TilingName; label: string }>`. The labels are the Python titles, with `--` replaced by `–`.
  - `CellDitherOptions` gains `tiling?: TilingName` (default `"3-6-3-6"`), `pattern?: PatternName` (Task 5), and `moire?: MoireOptions` (Task 7).
  - `interface UnitBuild { tiles: Position[][]; unitArea: number }` and `type UnitBuilder = (reach: number, seed: number) => UnitBuild`, the TS form of Python's `_BUILD` (tiles in unit space centred on the origin).
  - `fitToFrame(b: UnitBuilder, frame: Frame, cellMm: number, seed: number): Position[][]`: mirrors Python `mosaic()`. It builds at reach 4 to get `unitArea`, sets k = √(cellMm² / unitArea), rebuilds at reach = hypot(w, h) / 2 / k, then scales, centres and clips. Pieces of 1e-6 mm² or less are dropped.
  - `makeCellMap` routes `tiling` to `familyCells`.
  - `expectCover(map: CellMap, frame: Frame, droppedTolMm2: number)` test helper: the area sum is within `droppedTolMm2` of the frame area, every ring is simple, and 2 000 random points each fall in exactly one cell, allowing a 1e-6 mm boundary band.
- Families in this task: the 8 Archimedean (`_vertex_sets`, `_faces`, `_mod_cell`), the 4 Laves duals (`_dual`) and the 4 floors and walls (`_herringbone`, `_basketweave`, `_two_squares`, `_scales`).

- [ ] **Step 1: Write the failing tests:**
  - `each periodic tiling matches the paper fixture` (count exact; areaSum, mean, p10, p50 and p90 to 1e-6, at 40 × 40 mm, cellMm 1.5)
  - `each periodic tiling covers A4 portrait and a 300 x 40 strip` (expectCover)
  - `the largest cell size on a 10 x 10 mm frame gives at least one cell`
  - `a cell size over MAX_CELLS is refused with the existing message`
- [ ] **Step 2:** Run `npx vitest run packages/engine/test/cellmap-families.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the builders and `fitToFrame`. `_faces` uses `findRegions` on the edge list.
- [ ] **Step 4:** Run the tests and the whole engine suite (`npx vitest run packages/engine`). Expected: PASS, with old families unchanged.
- [ ] **Step 5:** Commit: `feat(engine): periodic tilings as cell families`.

### Task 4: Step v5, CLI and help for tilings

**Files:**
- Modify: `packages/steps/src/cell-dither/index.ts` (params, `migrate`, `cellDitherOptions`, `version: 5`), `packages/steps/src/cell-dither/help.md`, `packages/cli/src/celldither.ts` (`--cells` ignores the new params, like `relax`)
- Regenerate: `packages/steps/src/help.generated.ts` (`pnpm --filter @plotlab/steps gen:help`)
- Test: `packages/steps/test/cell-dither.test.ts` (extend; create it if missing)

**Interfaces:**
- Produces:
  - `family` options gain `{ value: "tiling", label: "Tiling" }`.
  - New param `tiling` (enum from `TILINGS`, default `"3-6-3-6"`, `visibleWhen: { param: "family", equals: ["tiling"] }`).
  - `relax` stays Voronoi-only, and the seed help mentions random tilings.
  - Help says each family is experimental, in plain words.

- [ ] **Step 1: Write the failing tests:**
  - `a v4 recipe migrates to v5 with the same options`
  - `an unknown tiling value falls back to 3-6-3-6`
  - `family=tiling runs and returns one tone layer`
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement, regenerate the help, and run `pnpm typecheck`.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS, with the goldens unchanged.
- [ ] **Step 5:** Build and smoke: `pnpm --filter @plotlab/web smoke`. Then, in a production build (`vite preview --port 5199`, path /plotlab/), pick Cell dither → Tiling → Cairo and check that a picture renders (wait for `.stats .big`).
- [ ] **Step 6:** Commit: `feat(steps): cell dither v5, tilings family`. **Open PR 1** (base main) and stop for Luke's review.

## Phase 2: patterns, moiré, dots (PR 2)

### Task 5: Line patterns (bosny's, and ours drawn from lines)

**Files:**
- Create: `packages/engine/src/cellmap/families/lines.ts`, `families/curves.ts` (`circle`, `arc`, `chord`, `onEdge`, `arcBetween`, `diamond`, the `arrangement` lattice helper)
- Test: extend `cellmap-families.test.ts`

**Interfaces:**
- Produces:
  - `type PatternName` = bosny's `"diamonds" | "diamonds-two" | "glass" | "hex" | "rings"`, then ours `"truchet" | "zigzag" | "hex-truchet" | "flower" | "spiral" | "waves" | "squares" | "triangles" | "spirals" | "mixed" | "ripples"`
  - `const PATTERNS: ReadonlyArray<{ name: PatternName; label: string; by: "bosny" | "plotlab" }>`
  - `arrangement(curves: Curve[], v1: Position, v2: Position, reach: number, minArea: number): UnitBuild` (mirrors Python `_arrangement`, including its unit-area-by-translation-class rule)
- Families in this task: `diamonds`, `diamonds-two`, `glass`, `hex`, `truchet`, `zigzag`, `hex-truchet`, `flower`, `spiral`.

- [ ] **Step 1: Write the failing tests:**
  - `each line pattern matches the fixture`: exact for the deterministic ones; for random ones (`truchet`), count within 5% and mean within 5%.
  - `each line pattern covers A4 and the strip`
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep Python's point counts. Random choices use `createRng(seed)`.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(engine): bosny's patterns and line patterns as cell families`.

### Task 6: Stacked patterns

**Files:**
- Create: `packages/engine/src/cellmap/families/stacked.ts`
- Test: extend `cellmap-families.test.ts`

**Interfaces:**
- Consumes: `findRegions`, `mergeByLabel`, `mergeSmall`, and the disc placer from Task 8. Task 8's `placeDiscs` comes first in the code even though its task is later; build it here if Task 8 isn't done.
- Families in this task: `rings` (bosny's; `_ring_cells`), `waves`, `squares`, `triangles`, `spirals`, `mixed`, `ripples`.
- Rule: draw every target's outline curves. The label is (topmost target index × bands + band index) at the region's inside point, where topmost means the last placed. Then merge. Drop regions under 1e-4 band-width²; for `ripples`, `mergeSmall(0.05 unit²)` instead.

- [ ] **Step 1: Write the failing tests:** each stacked pattern's count and mean within 5% of the fixture (they are random), plus cover on A4 and the strip with the dropped-area tolerance reported.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(engine): stacked-target patterns as cell families`.

### Task 7: Moiré

**Files:**
- Create: `packages/engine/src/cellmap/families/moire.ts`
- Test: `packages/engine/test/cellmap-moire.test.ts`

**Interfaces:**
- Produces:
  - `interface MoireOptions { a: Position; b: Position; c?: Position /* in frame %, 0..100 */; cross: "rings" | "lines"; spacingMm: number; spacingBMm?: number; rings?: number }`
  - Default `{ a: [33, 50], b: [67, 50], cross: "rings", spacingMm: 1 }`
  - `moireCells(frame: Frame, o: MoireOptions): Position[][]`
  - Rings of a set start at radius 0.5 × spacing and step by that set's spacing. `rings` (when set) caps how many rings each set has; by default there are enough to cover the frame. Lines (`cross: "lines"`) are horizontal at y = (k + 0.25) × spacing from centre A.
  - The point count per ring follows the Global Constraints formula with r in units of `spacingMm`.

- [ ] **Step 1: Write the failing tests:**
  - `moire with centres 20.5 spacings apart matches the "moire" fixture` (scale the fixture by spacingMm²; count to 2%, since the frames differ only by clipping)
  - `three centres / lines / uneven match their fixtures` (same rule)
  - `identical centres give one ring set (concentric annuli), no NaN`
  - `centres placed so two rings are tangent to 1e-7 mm: area sum = frame area to 1e-6`
  - `moire covers A4 and the strip`
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. `makeCellMap` routes `moire` here. The step does not show the mean cell size yet: that needs the info line from #162. The help says that ring spacing sets the cell size.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(engine): moiré cell family with settable centres and spacing`.

### Task 8: Random dots

**Files:**
- Create: `packages/engine/src/cellmap/families/dots.ts`
- Test: extend `cellmap-families.test.ts`

**Interfaces:**
- Produces:
  - `placeDiscs(frame: Frame, diameterMm: number, seed: number): Position[]`: dart throwing with a bucket grid (bucket = r/√2) until 20 000 consecutive misses, then a shuffled, jittered lattice sweep (step r/6) over the frame grown by r. A centre is accepted when it is at least r from every earlier centre.
  - `dotsCells(frame: Frame, cellMm: number, seed: number): Position[][]`, with d = 1.0 × √(cellMm² / DOTS_A0). Read `DOTS_A0`'s value from `tilings.py` and copy it as a constant with its calibration comment.
  - Each region's label is the highest-index disc containing its inside point (−1 if none, which can't happen at saturation). Then `mergeByLabel`; no small pieces are dropped.

- [ ] **Step 1: Write the failing tests:**
  - `dots match the fixture` (count and mean within 3%)
  - `dots cover A4 and the strip with no dropped area`
  - `the same seed gives identical cells; seed 2 differs`
  - `every placed centre is at least r from the others`
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(engine): random dots cell family`.

### Task 9: Step params for patterns, moiré and dots

**Files:**
- Modify: `packages/steps/src/cell-dither/index.ts`, `help.md`, `packages/cli/src/celldither.ts`; regenerate the help.
- Test: extend `packages/steps/test/cell-dither.test.ts`, `packages/engine/test/cellmap-colour.test.ts`

**Interfaces:**
- `family` gains `pattern` ("Pattern"), `moire` ("Moiré") and `dots` ("Random dots").
- `pattern` is an enum from `PATTERNS`. Labels for `by: "bosny"` start with "bosny: " (for example "bosny: Nested diamonds"), and those come first.
- Moiré params, all `visibleWhen family = moire`:
  - `moireAx`, `moireAy`, `moireBx`, `moireBy` (%, 0–100);
  - `moireThird` (boolean, default false), with `moireCx` and `moireCy` visible only when it is on;
  - `moireCross` (enum: rings | lines);
  - `moireSpacing` (mm, 0.2–20, default 1);
  - `moireSpacingB` (mm, 0 = same as A);
  - `moireRings` (0 = enough to cover the frame).
- `cellMm` is hidden for `moire`.
- Still version 5 (same PR line as Task 4 if PR 1 isn't merged yet; otherwise v6 with a migrate step).

- [ ] **Step 1: Write the failing tests:**
  - `pattern, moire and dots run and return one tone layer`
  - `colour dithering on every new family assigns only listed paints` (white, black, red palette; 40 mm frame)
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement, then run `pnpm typecheck` and regenerate the help.
- [ ] **Step 4:** Run `pnpm test` and the web smoke test. Then, in a production build, run Moiré with centres moved and check the detail moves.
- [ ] **Step 5:** Commit: `feat(steps): pattern, moiré and random-dot families`. **Open PR 2** and stop for Luke's review.

## Phase 3: aperiodic and irregular tilings (PR 3)

### Task 10: Aperiodic tilings

**Files:**
- Create: `packages/engine/src/cellmap/families/aperiodic.ts`
- Test: extend `cellmap-families.test.ts`

**Interfaces:**
- Adds the `TILINGS` entries `penrose-rhombs`, `penrose-kites`, `ammann-beenker` and `hat`. These are ports of `_penrose_rhombs`, `_penrose_kites` (with `_pair_up`), `_ammann_beenker` and `_hat_level0`/`_hat_grow`/`_hat`, with complex numbers as `[re, im]` pairs.

- [ ] **Step 1: Write the failing tests:** the fixture matches exactly, and each tiling covers A4 and the strip.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Substitution depth is chosen to cover `reach`.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(engine): aperiodic tilings (Penrose, Ammann–Beenker, hat)`.

### Task 11: Irregular tilings that cover any frame

**Files:**
- Create: `packages/engine/src/cellmap/families/irregular.ts`
- Test: extend `cellmap-families.test.ts`

**Interfaces:**
- Adds the `TILINGS` entries `jigsaw`, `l-tromino`, `plus` and `quadtree`, ported from `tilings.py` (`_jigsaw`, `_ltromino`, `_plus`, `_quadtree` with the `interleaved-3` settings). Each one is generated over the frame's own extent instead of a fixed 100 × 100.

- [ ] **Step 1: Write the failing tests:** count and mean within 5% of the fixture, cover on A4 and the strip, and the seed changes the layout.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test`, the typecheck, the smoke test, and a timing check: every family at A4 and cellMm 1 builds in under 3 s in Node. Record the times in the PR.
- [ ] **Step 5:** Commit: `feat(engine): irregular tilings that fill any frame`. **Open PR 3** and stop for Luke's review.

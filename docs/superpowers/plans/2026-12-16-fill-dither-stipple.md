# Fill dither and stipple textures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill gets two new textures, Dither and Stipple. Each is computed once over the page from the shapes' darkness and clipped to each shape, or computed per shape when "Line up with each shape" is on. Fill also warns when the texture is too coarse for the shapes.

**Architecture:** A new pure module, `fill/raster.ts`, builds a tone grid from shapes. It feeds that grid to the existing `ditherTone` and `stipplePoints` and gives each mark to the shape it lands in. `fill/index.ts` (going to v6) calls it once per layer, or once per shape when lined up, and draws each mark: a `discPath` disc for dither, a pen tap for stipple.

**Tech Stack:** TypeScript, a pnpm monorepo, vitest (run from the repo root), and golden SVGs.

**Spec:** `docs/superpowers/specs/2026-12-16-fill-dither-stipple-design.md`

## Global Constraints

- **Tests:** run from the repo root with `npx vitest run <path>`. Packages have no test script of their own.
- **Formatting:** don't run prettier or any formatter. The repo has only `.editorconfig`, so keep edits local and match the surrounding style (long one-line params are fine).
- **Full check:** `pnpm typecheck && pnpm test && pnpm build && pnpm --filter @plotlab/web smoke`.
- **Fill version:** Fill goes to version 6. Migrating from v5 leaves params unchanged, with the note "Fill can now dither or stipple inside shapes; nothing changes for this recipe."
- **New goldens:** A6 paper (105 × 148 mm). Existing Fill goldens may change only in the recipe version embedded in each file, and the commit says so.
- **Labels:** the new textures carry "(experimental)" in the Fill with options.
- **Commits:** end every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Public text:** write "bosny" in lowercase if it appears at all.

## Review Focus

1. **A layer with no dither or stipple shapes, or no shapes at all:** no grid is built, nothing changes, and nothing crashes. Test in Task 2.
2. **A dither or stipple shape at darkness 0:** gets no marks. Test in Task 1.
3. **Band shapes with holes (rings), as Bands makes them:** a mark in a hole goes to the shape that fills the hole, or is dropped, but never goes to the ring around the hole. Test in Task 1.
4. **Band 1 with a dither row while "Leave the lightest band as paper" is on:** the band is drawn, following the #119 rule. Test in Task 2.
5. **A tiny stipple spacing over a whole page:** stops at the Stipple step's dot cap with its warning, rather than hanging. Test in Task 2.

---

### Task 1: The tone grid and the marks (`fill/raster.ts`)

**Files:**
- Create: `packages/steps/src/fill/raster.ts`
- Test: `packages/steps/test/fill-raster.test.ts`

**Interfaces:**
- Consumes:
  - `ditherTone(t: Float64Array, w, h, method: DitherMethod, matrix: number, serpentine: boolean, seed?: number): Uint8Array` and `type DitherMethod`, from `../dither/index.ts`;
  - `stipplePoints(tone: Float32Array, w, h, frame: Frame, o: StippleOptions): Position[]`, from `../stipple/index.ts`;
  - `pointInRing`, from `../bands/trace.ts`.
- Produces:
  - `export interface Shape { rings: Position[][]; tone: number }`
  - `export function shapeIndexAt(shapes: Shape[]): (p: Position) => number`: the index of the **last** shape whose rings contain `p` an odd number of times (so holes count as outside), else -1. Prefilter on bounding boxes.
  - `export function toneGrid(shapes: Shape[], cellMm: number, origin: Position): { tone: Float64Array; w: number; h: number; x0: number; y0: number }`. The grid covers the shapes' combined bounding box. `x0`/`y0` snap down to `origin + k·cellMm`. A cell holds the tone of the shape containing its centre, or 0.
  - `export interface DitherOptions { method: DitherMethod; matrix: number; cellMm: number; seed: number; origin: Position }`
  - `export function ditherMarks(shapes: Shape[], o: DitherOptions): Position[][]`: the centres of inked cells, grouped by shape index (`result[i]` belongs to `shapes[i]`). Serpentine is always on.
  - `export interface StippleMarkOptions { spacing: number; iterations: number; seed: number; warn?: (m: string) => void }`
  - `export function stippleMarks(shapes: Shape[], o: StippleMarkOptions): Position[][]`, grouped by shape the same way. It builds a `toneGrid` at `spacing / 3` with origin `[0, 0]` and turns it into a `Float32Array`. Its frame is the grid's extent. It calls `stipplePoints` with `curve: 1`, then drops points outside every shape.

- [ ] **Step 1: Write the failing tests** in `fill-raster.test.ts`, using `rect(x, y, w, h)` as in `fill.test.ts`:
  - **shapeIndexAt:** for an annulus (outer rect 0–10, inner hole 3–7) plus a square filling the hole, `[5, 5]` gives index 1, `[1, 1]` gives 0, and `[20, 20]` gives -1. With two overlapping squares, the later one wins.
  - **toneGrid:** two squares, at tone 0.2 and 0.8, side by side at x 0–10 and 10–20 with cell 1. The grid has `w === 20` and `h === 10`. Cells in the left half all read 0.2 and cells in the right half 0.8. A square at x 0.5 with origin `[0, 0]` snaps to `x0 === 0`.
  - **ditherMarks, Bayer 4, a flat square:** a 0.5-tone square of 8 × 8 mm with cell 1 gives 32 marks (`toBe(32)`).
  - **ditherMarks, darkness 0:** a tone-0 square gives `[]`.
  - **ditherMarks, page-wide:** two touching 4 × 4 squares, both at tone 0.5 with cell 1 and origin `[0, 0]`. Their marks together equal the marks of one 8 × 4 square at the same tone (same set of centres).
  - **ditherMarks, lined up:** a square at x 0.5 with origin `[0.5, 0]` has its first mark at `x === 1.0` (cell centre 0.5 + 0.5).
  - **stippleMarks:** for two 10 × 10 squares at tones 0.25 and 0.75 with spacing 1, the darker gets between 2.5 and 3.5 times as many dots. Every mark is inside its own shape.
- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run packages/steps/test/fill-raster.test.ts`. Expected: FAIL, because the module isn't found.
- [ ] **Step 3: Implement `raster.ts`** with the interfaces above. `ditherMarks` builds a `toneGrid` at `cellMm` and runs `ditherTone` once. For each inked cell centre, it calls `shapeIndexAt` and pushes the centre into that shape's list, skipping -1.
- [ ] **Step 4: Run the tests and check they pass.** Run `npx vitest run packages/steps/test/fill-raster.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** with `git add packages/steps/src/fill/raster.ts packages/steps/test/fill-raster.test.ts` and the message `feat(fill): tone grid, dither and stipple marks over shapes (#120)`.

### Task 2: Fill v6 draws dither and stipple

**Files:**
- Modify: `packages/steps/src/fill/index.ts`, covering `FillParams`, `Texture`, `stacks`, params, `migrate` and `run`.
- Test: `packages/steps/test/fill.test.ts`, as a new `describe("dither and stipple textures (#120)")`.

**Interfaces:**
- Consumes `Shape`, `ditherMarks` and `stippleMarks` from Task 1, and `discPath(centre, r, penMm, "rings")` from `./disc.ts`.
- Produces:
  - `type Texture` gains `"dither" | "stipple"`;
  - `FillParams` gains `ditherMethod: string`, `ditherCell: number`, `stippleSpacing: number`, `stippleRounds: number` and `seed: number`.

**Params (exact):**
- `kind` options: add `{ value: "dither", label: "Dither (experimental)" }` and `{ value: "stipple", label: "Stipple (experimental)" }`. The `texture` column options gain `Dither` and `Stipple`.
- **`ditherMethod`** is an enum labelled "Dither method", default `"bayer4"`. Its options are:
  - `bayer4`, "Ordered 4 × 4";
  - `bayer8`, "Ordered 8 × 8";
  - `floyd-steinberg`, "Floyd–Steinberg";
  - `atkinson`, "Atkinson";
  - `random`, "Random";
  - `blue-noise`, "Blue noise".

  Map `bayerN` to `method "bayer"` with `matrix N`. **Claude's call:** the matrix size goes into the method list because `visibleWhen` can't combine two conditions, and 2 × 2 gives too few greys to be worth keeping.
- **`ditherCell`**: "Dither cell", 0.3–5 mm, step 0.05, default 1, log scale.
- **`stippleSpacing`**: "Stipple spacing", help "Distance between dots in the darkest shapes.", 0.3–10 mm, step 0.05, default 1, log scale.
- **`stippleRounds`**: "Even out", 0–20, step 1, default 5.
- **`seed`**: `seedParam()`.
- **Visibility:** each new param is visible when `kind` equals its texture, with `orColumn: { param: "overrides", column: "texture" }`. `seed` shows for `["dither", "stipple"]`.
- **`alignToShape` help:** "Off: one grid across the whole page, so neighbouring shapes line up. On: each shape gets its own: lines and dots centred in it, a dither grid starting at its corner, its own stipple scatter (good for squares)."
- **Version 6:** add a `// v6: dither and stipple textures (#120).` comment and the migrate note from Global Constraints.

**Run:** for each layer, gather the polygons whose `bandTexture` is dither, and separately those whose texture is stipple. Skipped bands don't count; that check runs before the gathering.
- **Page-wide (`alignToShape` off):** one `ditherMarks` call per layer, with origin `[0, 0]` and the given seed, and one `stippleMarks` call.
- **Lined up:** one call per shape, with that shape alone. The origin is the shape's bounding-box min corner, and the seed is `(seed + 7919 * i) >>> 0`, where `i` is the shape's index in the layer.
- **Drawing:** emit each shape's marks in the shape's place in the feature order, with the shape's `level`. Dither draws `discPath(c, ditherCell / 2, penMm, "rings")`. Stipple draws a tap `[c, c]`.
- **Overrides and cross-hatch:** `stacks` is unchanged, so dither and stipple never stack. Spacing and angle overrides are ignored for these two textures.
- **Warnings:** pass `ctx.warn` to `stippleMarks`.

- [ ] **Step 1: Write the failing tests:**
  - `is version 6; v5 recipes migrate unchanged with the dither note`.
  - `fill with dither: a flat 50% square inks half its cells as discs`. Use kind dither, Bayer 4 and cell 1 on one 8 × 8 band at tone 0.5. Expect 32 LineString features, each starting within the square.
  - `fill with stipple puts taps inside the shape`. Every feature has two equal coordinates inside the band.
  - `a dither band among lines (per-band row)`. Band 3 gets `{ texture: "dither" }`, and its features are discs while bands 2 and 3 differ in kind.
  - `band 1 with a dither row is drawn even when skipLightest is on`.
  - `cumulative: a dither band adds nothing to darker line bands`. The band-3 line count with band 2 = dither equals the count with band 2 = paper.
  - `lined up: two squares get different stipple scatters`. The squares are identical but at x 0 and x 20. Their mark offsets from each square's corner differ.
  - `a layer with no polygons passes through unchanged with kind dither`.
  - `a tiny stipple spacing over a big shape warns and stops at the dot cap`. Use a 200 × 200 mm shape at tone 1, spacing 0.3, and a `ctx.warn` spy. Expect the warning text to contain "Stopped at".
  - `Dither method shows only when a band uses dither`, using `isVisible` with kind lines and an empty table, and then with a dither row.
- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run packages/steps/test/fill.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the params, version, migrate and run as described above.
- [ ] **Step 4: Run the tests and check they pass.** Run `npx vitest run packages/steps/test/fill.test.ts packages/steps/test/fill-raster.test.ts`. Expected: PASS.
- [ ] **Step 5: Re-approve the goldens.** Run `pnpm golden:approve`, then check that every changed SVG differs only in its embedded recipe: line 7 once split on `>`. Use the same check as #119.
- [ ] **Step 6: Commit** with the message `feat(fill): dither and stipple textures, Fill v6 (#120)`. The body says: "Existing Fill goldens change only in their embedded recipe version."

### Task 3: Too-coarse warning

**Files:**
- Modify: `packages/steps/src/fill/index.ts` (`run`).
- Test: `packages/steps/test/fill.test.ts`.

**Interfaces:** this task consumes `insidePoint(rings).room` from `./textures.ts`.

**Rule:** for each texture, count the shapes using it where `2 · room < 1.5 · cell`. The cell is `ditherCell` for dither and `stippleSpacing` for stipple. If any shapes qualify, call `ctx.warn` once per layer and texture with this exact text:

`` `${n} of ${total} shapes are too small for a ${cell} mm dither cell and get at most a dot or two. Try a smaller Dither cell, or bigger shapes.` ``

For stipple, write "stipple spacing" and "Stipple spacing" in place of "dither cell" and "Dither cell".

- [ ] **Step 1: Write the failing tests:**
  - `warns when squares are too small for the dither cell`: ten 1 mm squares with cell 2 trigger one warning starting "10 of 10 shapes".
  - `no warning for big squares`: 10 mm squares with cell 1 trigger no warning.
- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run packages/steps/test/fill.test.ts -t "too small|big squares"`. Expected: FAIL.
- [ ] **Step 3: Implement the warning.**
- [ ] **Step 4: Run the tests and check they pass.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(fill): warn when dither or stipple is too coarse for the shapes (#120)`.

### Task 4: Preset, goldens, help and speed

**Files:**
- Modify: `packages/steps/src/presets.ts` (after `mixed-bands`), `packages/web/test/gallery.test.ts`, `packages/steps/src/fill/help.md` and `packages/steps/src/help.generated.ts` (via `gen:help`).
- Create:
  - `golden/cases/mona-dithered-mosaic.recipe.json` (a copy of `mona-mixed-bands.recipe.json` with `"preset": "dithered-mosaic"`);
  - `golden/cases/mona-stipple-band.recipe.json` (A6, listing the steps tone, levels 6 (smoothing 0.8), bands (simplify 0.2), fill with `overrides: { "4": { texture: "stipple" } }`, and order);
  - their approved SVGs.

**Preset:**

```ts
{
  id: "dithered-mosaic",
  title: "Dithered mosaic",
  summary: "Mosaic squares filled with an ordered dither lined up with each square: darker squares get more dots (experimental).",
  steps: [s(tone), s(levels, { count: 5, smoothing: 0.5 }), s(cells, { mode: "outline", cellMm: 3, threshold: 0 }), s(fill, { kind: "dither", ditherMethod: "bayer4", ditherCell: 0.75, alignToShape: true, skipLightest: false }), s(order)],
}
```

The cell options should give full-size squares. Copy them from the Halftone preset's `cells` call. The numbers can be tuned after a visual check.

- [ ] **Step 1: Add the preset and the gallery order entry.** Run `npx vitest run packages/web/test/gallery.test.ts`. Expected: PASS.
- [ ] **Step 2: Add the two cases and approve them.** Run `pnpm golden:approve`, then `npx vitest run golden`. Expected: PASS. Look at both SVGs, rendered to PNG, and check that the dots sit inside the squares and inside band 4.
- [ ] **Step 3: Update the help.** Add one paragraph to `help.md`: what dither and stipple do inside shapes, page-wide versus lined up with each shape, and the too-coarse warning. Then run `pnpm --filter @plotlab/steps gen:help`.
- [ ] **Step 4: Check the speed.** Time Fill alone on A4 with the defaults, using a production-build-equivalent Node run of the stipple-band chain on A4 paper. If Fill takes more than 1 s, lower `stippleRounds.max`, or the default, until it doesn't, and note it for the PR body. If it is under 1 s, note the timing.
- [ ] **Step 5: Run the full check.** Run `pnpm typecheck && pnpm test && pnpm build && pnpm --filter @plotlab/web smoke`. Expected: all pass.
- [ ] **Step 6: Commit** with the message `feat(presets): Dithered mosaic, stipple-band golden, Fill help (#120)`.

### After the tasks

- Get a fresh whole-branch review.
- Write the PR body with the `pr` skill. Open the PR "General Fill 4a: dither and stipple textures (#120)" and link it with `link_pull_request`.
- File the Turing follow-up issue (parent #104). Its body covers:
  - the Turing texture in Fill;
  - Turing being on-demand while Fill is live;
  - tracing the field into outlines before clipping;
  - per-tile seeding;
  - the scale warning already built here.
- The PR does not close #120 outright: write "Part of #120", and edit #120 to point to the Turing issue.
- Ask Luke before merging.

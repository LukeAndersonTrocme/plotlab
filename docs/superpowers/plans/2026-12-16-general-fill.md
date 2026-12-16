# General Fill v1.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill (v3) fills any closed shapes (tone bands or Grid cells) with one texture (lines, dots, single dot, solid), with darkness setting density. Halftone and Filled mosaic become presets.

**Architecture:** Extend `packages/steps/src/fill/`. A new `shapes.ts` reads darkness and band number from any polygon. `lattice.ts` gains an anchor point. A new `textures.ts` holds single dot and solid. `index.ts` wires them in behind the `kind` param. No new step and no region-finding module.

**Tech Stack:** TypeScript, vitest, pnpm workspace. Golden SVGs are in `golden/`.

**Spec:** `docs/superpowers/specs/2026-12-16-general-fill-design.md`

## Global Constraints

- Public text says "bosny" (lowercase), never his first name. Never call plotlab "open source".
- Steps work in mm on the paper. No `Math.random()`.
- Fill `version: 3`. v2 recipes migrate with params unchanged.
- Existing goldens (`mona-topo-hatch`, `mona-topo-dots`, `mona-pixel-bands`, all others) must not change. Only the new cases get approved.
- New textures and presets are labelled experimental (in the option label or the preset summary).
- After editing `help.md`: `pnpm --filter @plotlab/steps gen:help`.
- Done means `pnpm typecheck && pnpm test && pnpm build` pass, plus `pnpm --filter @plotlab/web smoke`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Plan refinements to the spec (tell Luke)

1. **Pen width comes from the layer's ink** (`ctx.inkFor(layer.id).widthMm`). Every ink already has a width (ADR 0008/0016), so Fill gets no Pen width setting.
2. **Band number for shapes without `level`**: `level = clamp(floor(darkness · 5) + 1, 1, 5)`, `count = 5`. These are even bands on absolute darkness, not a ranking of distinct values. Ranking shifts band 1 whenever Grid cells' threshold drops the lightest cells, so the lightest band that's left would then be skipped. With Levels (5) upstream, cell tones are band midpoints, so they land in their own band exactly.

## Review Focus

1. **Grid cells with no Levels upstream** (continuous tone, hundreds of distinct values): Fill must not throw, and Smooth lines must use each square's own darkness. Test in Task 1.
2. **A band shape whose bounding-box centre lies in a hole or outside a concave shape**: the single dot must still sit inside the shape and not cross its edge. Test in Task 3.
3. **A darkness of 0, or a shape smaller than the pen**: single dot gives no path or a tap, never NaN coordinates. Solid in a shape narrower than the pen gives at least its outline. Tests in Tasks 3 and 4.
4. **A layer whose ink has no `widthMm`** (old recipes): fall back to 0.5 mm. Test in Task 4.
5. **Line up with each shape on band shapes with holes**: lines stay out of the holes (the scanline even-odd rule still applies after the shift). Test in Task 2.

---

### Task 1: Read darkness and band number from any shape

**Files:**
- Create: `packages/steps/src/fill/shapes.ts`
- Modify: `packages/steps/src/fill/index.ts` (replace the inline `toneOf`, `count` and `level` reading in `run`)
- Test: `packages/steps/test/fill.test.ts` (new `describe("shapes")`)

**Interfaces:**
- Produces: `shapeTone(f: GeoFeature, count: number): number`, which returns 0..1: the `toneLo`/`toneHi` midpoint, else `tone`, else `level / count`.
- Produces: `shapeBands(polys: GeoFeature[]): { levelOf: (f: GeoFeature) => number; count: number }`. If every polygon has a finite `level`, it uses those, and count is the max level. Otherwise every shape gets `clamp(floor(shapeTone · 5) + 1, 1, 5)`, and count is 5.
- Produces: `FALLBACK_BANDS = 5`.

- [ ] **Step 1: Write the failing tests.**
  - `shapeTone` reads the `toneLo/Hi` midpoint (0.2 and 0.4 give 0.3), then `tone` (0.7), then `level/count` (2 of 4 gives 0.5).
  - `shapeBands` on Bands features keeps their levels, and count equals the max.
  - On cells with tones `[0.1, 0.3, 0.5, 0.7, 0.9]` (the Levels-5 midpoints), the levels are `[1, 2, 3, 4, 5]`. On tone 1.0 the level is 5. On tone 0 it is 1.
  - Through `run`, a cell-shaped polygon (`properties: { tone: 0.7, col: 0, row: 0 }`, a 10 mm square) with default params gives more than 0 line paths. That's the blank-page fix.
  - Review Focus 1: 300 cells with tones `i/300` run through Fill (lines, smooth) without throwing, and the darkest cell gets more lines than a cell at tone 0.3.
- [ ] **Step 2: Run `pnpm vitest run packages/steps/test/fill.test.ts`.** Expected: the new tests FAIL (shapes.ts is missing, and the cell gives 0 paths).
- [ ] **Step 3: Implement `shapes.ts`, and use it in `run`.** Use `levelOf(f)` wherever `Number(f.properties.level) || 1` is used today, and `shapeTone` for `toneOf`. Keep the `levelTone` map (for cumulative), keyed by `levelOf`.
- [ ] **Step 4: Run `pnpm vitest run packages/steps/test/fill.test.ts golden`.** Expected: PASS, with goldens unchanged.
- [ ] **Step 5: Commit** with the message `feat(fill): read darkness and band from any shape, so Grid cells can be filled (#117)`.

### Task 2: Line up with each shape

**Files:**
- Modify: `packages/steps/src/fill/lattice.ts` (`rows`, `hatch`, `dots`)
- Modify: `packages/steps/src/fill/index.ts` (new param `alignToShape`, passed through)
- Test: `packages/steps/test/lattice.test.ts`, `packages/steps/test/fill.test.ts`

**Interfaces:**
- Produces: `hatch(rings, spacing, angleDeg, origin: Position = [0, 0])` and `dots(rings, spacing, angleDeg, radiusMm, origin: Position = [0, 0])`. The lattice passes through `origin` instead of the paper's (0, 0). Implement it by shifting the rings by `-origin`, running as today, and shifting the paths back.
- Produces: `shapeCentre(rings: Position[][]): Position`, the outer ring's bounding-box centre, exported from `shapes.ts`.
- Produces: the param `alignToShape: { type: "boolean", label: "Line up with each shape", help: "Off: one grid across the whole page, so neighbouring shapes line up. On: each shape's lines or dots are centred in it (good for squares).", default: false }`, placed right after `outline`.

- [ ] **Step 1: Write the failing tests.**
  - `hatch(rect(0.3, 0.3, 2, 2), 1, 0, [1.3, 1.3])` gives exactly one horizontal line at y = 1.3. With no origin it gives lines at y = 1 and 2.
  - `dots` with origin `[1.3, 1.3]` on the same square, spacing 1, puts a dot at `[1.3, 1.3]`.
  - Review Focus 5: a 10 mm square with a 4 mm square hole in its middle, `alignToShape: true`. No hatch segment's midpoint falls inside the hole.
- [ ] **Step 2: Run `pnpm vitest run packages/steps/test/lattice.test.ts packages/steps/test/fill.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement it.** In `run`, `origin = params.alignToShape ? shapeCentre(rings) : [0, 0]` for lines and dots.
- [ ] **Step 4: Run the same tests plus `golden`.** Expected: PASS, with goldens unchanged.
- [ ] **Step 5: Commit** with the message `feat(fill): line up with each shape option (#117)`.

### Task 3: Single dot texture

**Files:**
- Create: `packages/steps/src/fill/textures.ts`
- Test: `packages/steps/test/fill-textures.test.ts`

**Interfaces:**
- Consumes: `discPath(centre, r, penMm, "rings")` from `fill/disc.ts`, and `shapeCentre` from Task 2.
- Produces: `insidePoint(rings: Position[][]): { at: Position; room: number }`. `at` is `shapeCentre` if it is inside (even-odd over all rings), else the best of a 16×16 grid of sample points over the bounding box, choosing the inside point farthest from every edge. `room` is the distance from `at` to the nearest edge of any ring.
- Produces: `singleDot(rings: Position[][], darkness: number, penMm: number, largestShare: number): Position[][]`. It returns `[]` when `darkness <= 0` or `room <= 0`. Otherwise it returns `[discPath(at, largestShare · room · √darkness, penMm, "rings")]`.

- [ ] **Step 1: Write the failing tests.**
  - Single dot on a 4 mm square at the origin, darkness 1, pen 0.3, share 1: every point of the path lies within 2 mm of `[2, 2]`, and at least one lies beyond 1.5 mm (the disc fills its room).
  - Darkness 0.25 gives a max distance of about half the darkness-1 value. That's area proportional to darkness: radius ratio √0.25 = 0.5, within 0.2 mm.
  - Review Focus 3: darkness 0 gives `[]`, and no coordinate in any output is NaN. A 0.1 mm square with pen 0.5 gives one tap path (`[p, p]`).
  - Review Focus 2: on a C-shaped polygon (a 10×10 square with the 6×4 block at `x 4..10, y 3..7` cut out), `insidePoint(...).at` is inside the C, and every path point is inside the C's bounding rings (point-in-polygon).
- [ ] **Step 2: Run `pnpm vitest run packages/steps/test/fill-textures.test.ts`.** Expected: FAIL (the module is missing).
- [ ] **Step 3: Implement `insidePoint` and `singleDot`** (point-in-polygon by even-odd crossing, and point-to-segment distance).
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(fill): single dot texture (#117)`.

### Task 4: Solid texture, and wiring Fill v3

**Files:**
- Modify: `packages/steps/src/fill/textures.ts` (add `solid`)
- Modify: `packages/steps/src/fill/index.ts` (`kind` options, `largestDot` param, `version: 3`, `migrate`, `run`)
- Modify: `packages/steps/src/fill/help.md`, then run `gen:help`
- Test: `packages/steps/test/fill-textures.test.ts`, `packages/steps/test/fill.test.ts`

**Interfaces:**
- Produces: `SOLID_PITCH = 0.8`. Import `PITCH_SHARE` from `disc.ts` rather than duplicating it.
- Produces: `solid(rings: Position[][], penMm: number, angleDeg: number, origin: Position): Position[][]`, which returns each ring as a closed path (first point repeated), then `hatch(rings, PITCH_SHARE · penMm, angleDeg, origin)`.
- `kind` options become:
  - `lines`: "Lines (hatching)"
  - `dots`: "Dots"
  - `single`: "Single dot (experimental)"
  - `solid`: "Solid (experimental)"

  The `kind` help also says: "Single dot: one dot per shape, bigger where darker (a halftone on Grid cells). Solid: fills each shape with ink at your pen's width."
- New param, right after `dotSize`: `largestDot: { type: "number", label: "Largest dot", help: "The darkest shape's dot, as a share of the room in the shape.", min: 10, max: 100, step: 1, default: 100, unit: "%", visibleWhen: { param: "kind", equals: ["single"] } }`.
- `visibleWhen` on the spacing, angle and mapping params: hide Darkest spacing, Lightest spacing, Pattern, Turn with darkness, Turn mostly in the dark, Per-band settings and Cross-hatch for `single`. Keep Angle for `solid`. Use the existing `visibleWhen` shape with `equals: ["lines", "dots"]`, or with `["lines", "dots", "solid"]` for Angle.
- Pen width in `run`: `const penMm = ctx.inkFor(l.id)?.widthMm || 0.5`.

- [ ] **Step 1: Write the failing tests.**
  - `solid` on a 5 mm square, pen 0.5: the first path is the closed outline (5 points, first equals last), and the hatch lines are 0.4 mm apart (0.8 × 0.5).
  - Review Focus 3: `solid` on a 0.2 mm square, pen 0.5, still returns the outline path.
  - Through Fill: `kind: "single"` on one cell polygon at tone 0.5 gives exactly one path. `kind: "solid"` on a band gives an outline plus more than 10 hatch lines.
  - Review Focus 4: a ctx whose `inkFor` returns an ink without `widthMm` gives a `solid` hatch pitch of 0.4 mm (from the 0.5 fallback).
  - `fill.version === 3`, and `fill.migrate!(P, 2).params` deep-equals `P`.
  - The existing "per-band table sits right after the angle settings" test still passes.
- [ ] **Step 2: Run `pnpm vitest run packages/steps/test/fill-textures.test.ts packages/steps/test/fill.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement it.** In `run`, branch on `params.kind`:
  - `single`: `singleDot(rings, t, penMm, params.largestDot / 100)`, ignoring cumulative.
  - `solid`: `solid(rings, penMm, angle, origin)`, ignoring cumulative and spacing.
  - `lines` and `dots`: as today.

  "Leave the lightest band as paper" and "Draw band outlines" apply to every texture. `migrate`: for `fromVersion < 2` keep today's behaviour. For v2, return the params unchanged with the note (the type requires one): "Fill can now also fill Grid cells; nothing changes for this recipe."
- [ ] **Step 4: Update `help.md`.** Cover the four textures, Largest dot, Line up with each shape, the pen width taken from the layer's ink, and that Fill takes shapes from Bands *or* Grid cells (set Grid cells to "Outline every inked cell" for a halftone). Run `pnpm --filter @plotlab/steps gen:help`.
- [ ] **Step 5: Run `pnpm test`.** Expected: PASS, with goldens unchanged.
- [ ] **Step 6: Commit** with the message `feat(fill): solid texture, Fill v3 (#117)`.

### Task 5: Halftone and Filled mosaic presets

**Files:**
- Modify: `packages/steps/src/presets.ts`
- Create: `golden/cases/mona-halftone.recipe.json`, `golden/cases/mona-filled-mosaic.recipe.json` (copy `mona-vector-mosaic.recipe.json` and change `preset`)
- Create (by approval): `golden/approved/mona-halftone.svg`, `golden/approved/mona-filled-mosaic.svg`
- Modify: `docs/manual/en/*`, wherever presets are listed (grep for "Vector mosaic")

**Interfaces:**
- Consumes: the `fill` params from Task 4 (`kind: "single" | "solid"`, `alignToShape`, `skipLightest`).

- [ ] **Step 1: Add the presets after `vector-mosaic`.**
  - `halftone`, "Halftone": `[s(tone), s(cells, { mode: "outline", cellMm: 3, threshold: 0 }), s(fill, { kind: "single", alignToShape: true, skipLightest: false }), s(order)]`. Summary: "One dot per grid cell, bigger where the picture is darker, like a newspaper photo. Change the cell size in Grid cells and the dot in Fill (experimental)."
  - `filled-mosaic`, "Filled mosaic": `[s(tone), s(levels, { count: 5, smoothing: 0.5 }), s(cells, { mode: "scaled", cellMm: 4, threshold: 10, minSize: 15, maxSize: 95 }), s(fill, { kind: "solid", skipLightest: false }), s(order)]`. Summary: "Vector mosaic's squares filled solid with ink: five sizes of square, one per tone (experimental)."
- [ ] **Step 2: Add the two golden cases.** Run `pnpm vitest run packages/steps/test/presets.test.ts`. Expected: PASS (each loads cleanly and is proven by a case).
- [ ] **Step 3: Run `pnpm golden:approve`, then `git status golden/approved`.** Expected: only the two new SVGs are added, and no existing SVG is modified. Open both SVGs to check them by eye: a dot per cell with darker areas bigger, and filled squares. Tune the preset numbers if needed, then re-approve.
- [ ] **Step 4: Check plot order speed.** Time `pnpm plotlab` (see `packages/cli/src/main.ts` for usage) on the halftone recipe with `paper` A4 at 3 mm cells. Note the time and the path count. If ordering takes more than about 5 s, report it to Luke and don't fix it here.
- [ ] **Step 5: Update the manual's preset list.** `presets.ts` summaries flow in automatically; add the presets by hand only where the manual lists them by hand.
- [ ] **Step 6: Commit** with the message `feat(presets): Halftone and Filled mosaic, presets of Fill (#117)`, noting in the body that the two new goldens were approved.

### Task 6: Verify and open the PR

- [ ] **Step 1: Run `pnpm typecheck && pnpm test && pnpm build`.** Expected: all pass.
- [ ] **Step 2: Run `pnpm --filter @plotlab/web smoke`.** Expected: pass. Also load the built app's Halftone and Filled mosaic presets in the smoke test, or by hand through the preview, and check that they render.
- [ ] **Step 3: Whole-branch review** (superpowers:requesting-code-review). Fix the findings.
- [ ] **Step 4: Push the branch and open a PR** that closes #117. Write the body with the `pr` skill, ending with the Claude Code line. Ask Luke before merging.

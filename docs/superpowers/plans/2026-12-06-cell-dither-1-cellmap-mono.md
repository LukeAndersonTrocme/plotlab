# Cell dither, plan 1: cell maps and black-and-white diffusion

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Error-diffusion dithering over any set of cells (square, hexagon, triangle and Voronoi so far), as a pure engine module plus an experimental `cell-dither` step and a CLI command that writes the cell map as JSON.

**Architecture:** A *cell map* (polygons in paper mm + area + centroid + adjacency) is built by generators in `packages/engine/src/cellmap/`. One diffusion loop visits cells in a generalised scan order, quantises each cell, and passes its error *mass* to unvisited neighbours through a pluggable kernel. The `cell-dither` step samples the image into cells, runs the loop and paints a 1-bit tone layer. On square cells with the Floyd–Steinberg kernel the loop matches the existing `ditherTone` bit for bit.

**Tech Stack:** TypeScript, pnpm monorepo, vitest. New engine dependency: `d3-delaunay` (ISC, pinned).

**Spec:** `~/Documents/Workbench/Professional/Grants/awarded/2026_Art-Science/cell-dithering/2026-12-06-cell-dithering-design.md` (private vault; approved 2026-12-06). This plan covers the spec's build-order stages 1–3: cell map, square + Floyd–Steinberg check, hex/triangle, Voronoi, plus the step and CLI those need.

**Later plans (not this one):**
2. Measurement scripts on black-and-white output (private paper repo, Python, calling this plan's CLI); Hilbert and priority scan orders added there as measured alternatives.
3. Colour: colour-list param type, palette-reduction step, colour diffusion (OKLab matching, linear-RGB error), one layer per palette colour.
4. Image-defined cells (density-weighted Voronoi first).
5. Found mosaics (SVG import) + polygon-SVG and tile-list exports.
6. Colour measurements, then the paper.

## Global Constraints

- Follow `AGENTS.md`: GLOSSARY terms; no DOM-only or Node-only APIs in `packages/engine`; steps work in paper mm; randomness only via `createRng(seed)` with `seedParam()`.
- Public text (help, code comments, commits, PR) names the collaborator only as **bosny**, never by first name.
- Do not add a LICENSE file.
- Engine dependencies are pinned to exact versions (as `fflate`, `utif2`): `"d3-delaunay": "6.0.6"`.
- After editing any `help.md`: `pnpm --filter @plotlab/steps gen:help`.
- Before claiming done: `pnpm typecheck && pnpm test && pnpm build`.
- The existing `dither` step's output must not change (its golden cases pass untouched).
- Work on branch `feat/cell-dither-cellmap` off `main`; commit per task; **do not push or open a PR until Luke says so**.
- Units: **`cellMm` is the side of the square with the same area** in every family, so one cell size gives the same cell count whatever the shape (needed for equal-cell-count comparisons).
- y grows downward on the paper (as in SVG); scan angle 0° means rows, left to right, top band first.

## Review Focus

1. **Image placed with a margin** (frame not at the paper origin, fractional mm offsets): grids stay anchored at paper (0, 0), edge cells are clipped, and no cell yields NaN or a value outside 0/1. → Task 6 test `offset frame`.
2. **Cell size far too small for the paper**: a clear error naming the cell size, not a frozen tab. → Task 6 test `too many cells`.
3. **Image smaller than one cell**: one or a few clipped cells, still a valid layer. → Task 6 test `one big cell`.
4. **Pure white / pure black**: no ink / full ink in every family (error drift at edges must not flip cells). → Task 3 and Task 6 tests.
5. **Preview proxy vs full-resolution export**: cells are defined in mm, so the cell map is the same at both resolutions. → Task 5 test `same cells at two resolutions`.

---

## File structure

```
packages/engine/src/cellmap/
  index.ts       re-exports (engine index adds `export * from "./cellmap/index.ts"`)
  types.ts       CellMap, Neighbour, Tap, Kernel, ScanOrder, Quantise
  geometry.ts    polygon area / centroid / clip-to-rect / point-in-polygon
  build.ts       buildCellMap, findNeighbours (geometric adjacency with tolerance)
  grids.ts       squareGrid, hexGrid, triangleGrid
  voronoi.ts     voronoiCells (jittered start + Lloyd)
  order.ts       scanOrder
  kernels.ts     OFFSET_KERNELS, offsetKernel, geometricKernel
  diffuse.ts     diffuse, monoQuantise
  rasterise.ts   sampleCells, ownerRaster
  dither.ts      CellDitherOptions, MAX_CELLS, makeCellMap, cellDitherMono
packages/engine/test/cellmap-*.test.ts
packages/steps/src/cell-dither/{index.ts,help.md}
packages/steps/test/cell-dither.test.ts
packages/cli/src/celldither.ts, packages/cli/test/celldither.test.ts
golden/cases/gradient-cell-dither-{square,hex,voronoi}.recipe.json
```

Core types (`types.ts`), used by every task:

```ts
import type { Frame, Position } from "../types.ts";

export interface Neighbour { j: number; sharedMm: number; vertexOnly: boolean }

export interface CellMap {
  /** The region the cells cover, paper mm. */
  frame: Frame;
  /** One closed ring per cell (first point not repeated), paper mm. */
  polygons: Position[][];
  centroids: Position[];
  /** mm². */
  areas: Float64Array;
  /** Symmetric: j in neighbours[i] ⇔ i in neighbours[j]. */
  neighbours: Neighbour[][];
  /** Square grids only: cellAt[row * cols + col] = cell index or -1; colRow[2i], colRow[2i+1] = cell i's col, row. */
  grid?: { cols: number; rows: number; cellAt: Int32Array; colRow: Int32Array };
}

export interface ScanOrder { order: Int32Array; reversed: Uint8Array }
export interface Tap { j: number; w: number }
export interface Kernel { taps(i: number, reversed: boolean, visited: Uint8Array): Tap[] }
/** Picks a palette entry for cell values v[at .. at+channels), writes its colour into `chosen`, returns its index. */
export type Quantise = (v: Float64Array, at: number, chosen: Float64Array) => number;
```

---

### Task 1: Geometry and adjacency

**Files:**
- Create: `packages/engine/src/cellmap/{types.ts,geometry.ts,build.ts,index.ts}`
- Modify: `packages/engine/src/index.ts` (add the cellmap export)
- Test: `packages/engine/test/cellmap-geometry.test.ts`

**Interfaces:**
- Produces: `polygonArea(ring: Position[]): number` (absolute), `polygonCentroid(ring: Position[]): Position`, `clipToRect(ring: Position[], x0: number, y0: number, x1: number, y1: number): Position[]` (Sutherland–Hodgman; `[]` when nothing is left; correct area for concave rings), `pointInPolygon(p: Position, ring: Position[]): boolean`, `findNeighbours(polygons: Position[][], tolMm: number): Neighbour[][]`, `buildCellMap(polygons: Position[][], frame: Frame, opts?: { tolMm?: number; grid?: CellMap["grid"] }): CellMap`. `buildCellMap` does not drop polygons (generators drop empty ones first). Default `tolMm` = 1e-6 × √(mean area).

- [ ] **Step 0: Branch**

Run: `git switch main && git pull --ff-only && git switch -c feat/cell-dither-cellmap`

- [ ] **Step 1: Write the failing tests**

```ts
describe("geometry", () => {
  it("area and centroid of a unit square and a right triangle", () => {
    expect(polygonArea([[0,0],[2,0],[2,1],[0,1]])).toBeCloseTo(2, 12);
    expect(polygonCentroid([[0,0],[2,0],[2,1],[0,1]])).toEqual([1, 0.5]);
    expect(polygonArea([[0,0],[3,0],[0,3]])).toBeCloseTo(4.5, 12);
    expect(polygonCentroid([[0,0],[3,0],[0,3]])[0]).toBeCloseTo(1, 12);
  });
  it("area is the same whichever way the ring winds", () => {
    expect(polygonArea([[0,0],[0,1],[2,1],[2,0]])).toBeCloseTo(2, 12);
  });
  it("clipToRect keeps the overlap and returns [] outside", () => {
    expect(polygonArea(clipToRect([[0,0],[2,0],[2,2],[0,2]], 1, 1, 3, 3))).toBeCloseTo(1, 12);
    expect(clipToRect([[0,0],[1,0],[1,1]], 5, 5, 6, 6)).toEqual([]);
    const L: Position[] = [[0,0],[2,0],[2,1],[1,1],[1,2],[0,2]]; // concave, area 3
    expect(polygonArea(clipToRect(L, 0, 0, 2, 2))).toBeCloseTo(3, 12);
  });
  it("pointInPolygon", () => {
    expect(pointInPolygon([0.5, 0.5], [[0,0],[1,0],[1,1],[0,1]])).toBe(true);
    expect(pointInPolygon([1.5, 0.5], [[0,0],[1,0],[1,1],[0,1]])).toBe(false);
  });
});
describe("findNeighbours", () => {
  const sq = (x: number, y: number, s = 1): Position[] => [[x,y],[x+s,y],[x+s,y+s],[x,y+s]];
  it("2×2 squares: edges share length 1, diagonals touch at a vertex only", () => {
    const n = findNeighbours([sq(0,0), sq(1,0), sq(0,1), sq(1,1)], 1e-9);
    expect(n[0]!.find((t) => t.j === 1)).toEqual({ j: 1, sharedMm: 1, vertexOnly: false });
    expect(n[0]!.find((t) => t.j === 3)).toEqual({ j: 3, sharedMm: 0, vertexOnly: true });
    expect(n[0]!.length).toBe(3);
  });
  it("partial edge overlap and T-junctions (a big cell beside two small ones)", () => {
    const n = findNeighbours([sq(0,0,2), sq(2,0), sq(2,1)], 1e-9);
    expect(n[0]!.map((t) => [t.j, t.sharedMm])).toEqual([[1, 1], [2, 1]]);
    expect(n[1]!.find((t) => t.j === 2)!.sharedMm).toBe(1);
  });
  it("snaps edges closer than the tolerance, not farther", () => {
    expect(findNeighbours([sq(0,0), sq(1 + 1e-7, 0)], 1e-6)[0]![0]!.sharedMm).toBeCloseTo(1, 6);
    expect(findNeighbours([sq(0,0), sq(1.01, 0)], 1e-6)[0]).toEqual([]);
  });
  it("is symmetric", () => { /* random 5×5 square grid with jittered-free coords: every (i,j) has (j,i) with equal sharedMm */ });
});
```

Write the symmetric test concretely (5×5 grid of `sq`, check every pair both ways).

- [ ] **Step 2: Run to see them fail**

Run: `pnpm vitest run packages/engine/test/cellmap-geometry.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`findNeighbours`: bucket polygon bounding boxes on a uniform grid ~2 mean cell widths across; for each candidate pair with bboxes overlapping (grown by `tolMm`), `sharedMm` = sum over edge pairs that are collinear within `tolMm` (both endpoints of one edge within `tolMm` of the other's line) of the length where their projections overlap. `sharedMm > tolMm` → edge neighbour; otherwise any vertex of one within `tolMm` of the other's boundary (point-to-segment distance) → `{ sharedMm: 0, vertexOnly: true }`. Neighbour lists sorted by `j`.

- [ ] **Step 4: Run to see them pass** — same command, Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(engine): cell map geometry and adjacency"`

---

### Task 2: Square grid, scan order and the diffusion loop (Floyd–Steinberg check)

**Files:**
- Create: `packages/engine/src/cellmap/{grids.ts,order.ts,kernels.ts,diffuse.ts}`
- Modify: `packages/steps/src/dither/index.ts` (delete local `KERNELS`; use `OFFSET_KERNELS` from `@plotlab/engine`)
- Test: `packages/engine/test/cellmap-diffuse.test.ts` (grid, order); `packages/steps/test/cellmap-fs.test.ts` (the `diffuse = ditherTone` block, kept in steps because the engine must not depend on steps)

**Interfaces:**
- Consumes: `buildCellMap`, `CellMap`, `Kernel`, `ScanOrder`, `Quantise` (Task 1).
- Produces:
  - `squareGrid(frame: Frame, cellMm: number): CellMap`: squares of side `cellMm` with a corner at paper (0, 0), clipped to the frame, empty ones dropped, row-major order, `grid` filled.
  - `scanOrder(map: CellMap, o: { angleDeg: number; bandMm: number; serpentine: boolean }): ScanOrder`: with u = (cos θ, sin θ), v = (−sin θ, cos θ), band = `Math.round((c·v − min c·v) / bandMm)`; sort by band, then by c·u (descending on odd bands when serpentine), then by index. `reversed[i] = 1` for cells in odd bands when serpentine.
  - `type OffsetKernelName = "floyd-steinberg" | "atkinson"`; `OFFSET_KERNELS: Record<OffsetKernelName, ReadonlyArray<readonly [dx: number, dy: number, w: number]>>` with exactly the values now in `dither/index.ts`.
  - `offsetKernel(map: CellMap, name: OffsetKernelName): Kernel`: throws `"offset kernels need a square grid"` without `map.grid`; taps at (col ± dx, row + dy), dx mirrored when `reversed`; taps off the grid or on a `-1` cell are dropped (same edge behaviour as `ditherTone`).
  - `diffuse(map: CellMap, values: Float64Array, channels: number, scan: ScanOrder, kernel: Kernel, quantise: Quantise): Int32Array`: palette index per cell; `values` (cells × channels) is copied, not mutated.
  - `monoQuantise: Quantise`: index 1 when `v[at] >= 0.5`, else 0; `chosen[0] = index`.

- [ ] **Step 1: Write the failing tests**

```ts
const frameAt0 = (w: number, h: number): Frame => ({ xMm: 0, yMm: 0, widthMm: w, heightMm: h });
describe("squareGrid", () => {
  it("1 mm cells on a w×h frame at the origin are numbered like pixels", () => {
    const m = squareGrid(frameAt0(7, 5), 1);
    expect(m.polygons.length).toBe(35);
    expect(m.grid!.cellAt[3 * 7 + 4]).toBe(3 * 7 + 4);
    expect(m.centroids[3 * 7 + 4]).toEqual([4.5, 3.5]);
  });
  it("is anchored at the paper origin and clips edge cells", () => {
    const m = squareGrid({ xMm: 0.5, yMm: 0, widthMm: 2, heightMm: 1 }, 1);
    expect([...m.areas]).toEqual([0.5, 1, 0.5]);
  });
  it("interior cells have 4 edge and 4 vertex-only neighbours", () => {
    const m = squareGrid(frameAt0(5, 5), 1), n = m.neighbours[12]!;
    expect(n.filter((t) => !t.vertexOnly).length).toBe(4);
    expect(n.filter((t) => t.vertexOnly).length).toBe(4);
  });
});
describe("scanOrder", () => {
  it("serpentine raster on a square grid", () => {
    const s = scanOrder(squareGrid(frameAt0(3, 2), 1), { angleDeg: 0, bandMm: 1, serpentine: true });
    expect([...s.order]).toEqual([0, 1, 2, 5, 4, 3]);
    expect([...s.reversed]).toEqual([0, 0, 0, 1, 1, 1]);
  });
  it("90° scans columns", () => {
    expect([...scanOrder(squareGrid(frameAt0(2, 2), 1), { angleDeg: 90, bandMm: 1, serpentine: false }).order]).toEqual([0, 2, 1, 3]);
  });
});
describe("diffuse on square cells = ditherTone", () => {
  for (const [w, h] of [[1, 1], [7, 5], [64, 48]] as const)
    for (const method of ["floyd-steinberg", "atkinson"] as const)
      for (const serpentine of [true, false])
        it(`${method} ${w}×${h} serpentine=${serpentine}`, () => {
          const rng = createRng(w * 1000 + h), t = Float64Array.from({ length: w * h }, () => rng());
          const m = squareGrid(frameAt0(w, h), 1);
          const got = diffuse(m, t, 1, scanOrder(m, { angleDeg: 0, bandMm: 1, serpentine }), offsetKernel(m, method), monoQuantise);
          expect([...got]).toEqual([...ditherTone(t, w, h, method, 4, serpentine)]);
        });
});
```

- [ ] **Step 2: Run to see them fail** — `pnpm vitest run packages/engine/test/cellmap-diffuse.test.ts packages/steps/test/cellmap-fs.test.ts`, Expected: FAIL.

- [ ] **Step 3: Implement**

The loop, error-mass conserving (spec §Algorithm step 4). The `aᵢ === aⱼ` branch keeps the square case bit-identical to `ditherTone`:

```ts
for (const i of scan.order) {
  const at = i * channels, index = quantise(v, at, chosen);
  out[i] = index; visited[i] = 1;
  for (const { j, w } of kernel.taps(i, scan.reversed[i] === 1, visited)) {
    if (visited[j]) continue;
    const ai = map.areas[i]!, aj = map.areas[j]!;
    for (let c = 0; c < channels; c++) {
      const err = v[at + c]! - chosen[c]!;
      v[j * channels + c]! += ai === aj ? err * w : (err * ai * w) / aj;
    }
  }
}
```

Then switch `dither/index.ts` to `OFFSET_KERNELS`.

- [ ] **Step 4: Run to see them pass**, then `pnpm vitest run packages/steps/test/dither.test.ts golden` — Expected: PASS, dither goldens unchanged.

- [ ] **Step 5: Commit** — `git commit -m "feat(engine): square cell maps and cell error diffusion; matches Floyd–Steinberg exactly"`

---

### Task 3: Hexagon and triangle grids, geometric kernel

**Files:**
- Modify: `packages/engine/src/cellmap/{grids.ts,kernels.ts}`
- Test: `packages/engine/test/cellmap-kernels.test.ts`

**Interfaces:**
- Consumes: Task 1–2 functions.
- Produces:
  - `hexGrid(frame: Frame, cellMm: number): CellMap`: pointy-top regular hexagons, side s = cellMm·√(2 / (3√3)), a centre at paper (0, 0), rows 1.5·s apart, odd rows (by absolute row index) shifted √3·s / 2; clipped, empties dropped.
  - `triangleGrid(frame: Frame, cellMm: number): CellMap`: equilateral, side t = cellMm·√(4 / √3), rows of height t·√3 / 2 alternating up/down, a vertex at paper (0, 0); clipped, empties dropped.
  - `interface GeometricOptions { vertexContact: number; forwardBias: number; strength: number }`; `GEOMETRIC_DEFAULTS: GeometricOptions = { vertexContact: 0.25, forwardBias: 0.5, strength: 1 }`.
  - `geometricKernel(map: CellMap, angleDeg: number, o?: Partial<GeometricOptions>): Kernel`. For each unvisited neighbour j: d = cⱼ − cᵢ, r = |d|, â = (cos θ, sin θ), negated when `reversed`; L = `vertexOnly ? vertexContact·√min(aᵢ, aⱼ) : sharedMm`; raw = (L / r)·(1 + forwardBias·(d·â) / r); weights = raw scaled to sum to `strength`; no unvisited neighbours → `[]` (that error is dropped).

- [ ] **Step 1: Write the failing tests**

```ts
const F: Frame = { xMm: 0, yMm: 0, widthMm: 60, heightMm: 60 };
const families = { square: squareGrid, hex: hexGrid, triangle: triangleGrid };
describe("grids", () => {
  for (const [name, make] of Object.entries(families)) {
    it(`${name}: cells tile the frame and interior cells have area cellMm²`, () => {
      const m = make(F, 1.5), sum = m.areas.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(3600, 6);
      expect(Math.max(...m.areas)).toBeCloseTo(2.25, 9);
    });
  }
  it("hex interior: 6 edge neighbours, side s, no vertex-only", () => { /* pick the cell nearest (30, 30) */ });
  it("triangle interior: 3 edge neighbours of side t and 9 vertex-only", () => { /* same */ });
});
describe("geometricKernel", () => {
  it("weights sum to strength and skip visited cells", () => {
    const m = hexGrid(F, 2), i = /* cell nearest (30,30) */, visited = new Uint8Array(m.polygons.length);
    visited[m.neighbours[i]![0]!.j] = 1;
    const taps = geometricKernel(m, 0, { strength: 0.75 }).taps(i, false, visited);
    expect(taps.reduce((s, t) => s + t.w, 0)).toBeCloseTo(0.75, 12);
    expect(taps.some((t) => visited[t.j])).toBe(false);
  });
  it("favours the cell ahead over the cell behind-below on squares", () => { /* square 5×5, cell 12, nothing visited: w(13) > w(16) */ });
  it("conserves error mass between cells of different size", () => {
    const big: Position[] = [[0,0],[2,0],[2,2],[0,2]], small: Position[] = [[2,0],[3,0],[3,1],[2,1]];
    const m = buildCellMap([big, small], { xMm: 0, yMm: 0, widthMm: 3, heightMm: 2 });
    const run = (v: number[]) => [...diffuse(m, Float64Array.from(v), 1, { order: Int32Array.of(0, 1), reversed: new Uint8Array(2) }, geometricKernel(m, 0), monoQuantise)];
    expect(run([0.4, 0])).toEqual([0, 1]); // 0.4 × 4 mm² lands on a 1 mm² cell: 1.6
    const m2 = buildCellMap([small, big], { xMm: 0, yMm: 0, widthMm: 3, heightMm: 2 });
    expect([...diffuse(m2, Float64Array.of(0.4, 0), 1, { order: Int32Array.of(0, 1), reversed: new Uint8Array(2) }, geometricKernel(m2, 0), monoQuantise)]).toEqual([0, 0]); // 0.1
  });
});
describe("tone is kept on flat greys, every family", () => {
  for (const [name, make] of Object.entries(families))
    for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1])
      it(`${name} at ${t}`, () => {
        const m = make(F, 1), n = m.polygons.length;
        const out = diffuse(m, new Float64Array(n).fill(t), 1, scanOrder(m, { angleDeg: 0, bandMm: 1, serpentine: true }), geometricKernel(m, 0), monoQuantise);
        let ink = 0; for (let i = 0; i < n; i++) ink += out[i]! * m.areas[i]!;
        if (t === 0 || t === 1) expect(ink / 3600).toBe(t);
        else expect(Math.abs(ink / 3600 - t)).toBeLessThan(0.02);
      });
});
```

Write the commented test bodies concretely.

- [ ] **Step 2: Run to see them fail** — `pnpm vitest run packages/engine/test/cellmap-kernels.test.ts`.
- [ ] **Step 3: Implement** the two generators and `geometricKernel` as specified.
- [ ] **Step 4: Run to see them pass.**
- [ ] **Step 5: Commit** — `git commit -m "feat(engine): hexagon and triangle cell maps, geometric diffusion kernel"`

---

### Task 4: Voronoi cells

**Files:**
- Modify: `packages/engine/package.json` (add `"d3-delaunay": "6.0.6"`; `pnpm install`)
- Create: `packages/engine/src/cellmap/voronoi.ts`
- Test: `packages/engine/test/cellmap-voronoi.test.ts`

**Interfaces:**
- Produces: `voronoiCells(frame: Frame, cellMm: number, o: { relax: number; seed: number }): CellMap`. Start points: gx = max(1, round(W / cellMm)), gy = max(1, round(H / cellMm)), one uniform point per stratum (W/gx × H/gy) from `createRng(seed)`; so the count is exactly gx·gy. Then `relax` rounds of Lloyd (each site moves to its clipped cell's centroid). Cells from `Delaunay.from(points).voronoi([x0, y0, x1, y1]).cellPolygon(i)` (drop the repeated closing point), adjacency via `buildCellMap`.

The spec says Poisson-disk start. A jittered grid gives an exact cell count, which the equal-cell-count comparisons need, and Lloyd relaxation removes the difference; note this in the commit message.

- [ ] **Step 1: Write the failing tests**

```ts
const F: Frame = { xMm: 2, yMm: 3, widthMm: 40, heightMm: 30 };
it("count is gx·gy and cells tile the frame", () => {
  const m = voronoiCells(F, 1.5, { relax: 5, seed: 1 });
  expect(m.polygons.length).toBe(Math.round(40 / 1.5) * Math.round(30 / 1.5));
  expect(m.areas.reduce((a, b) => a + b, 0)).toBeCloseTo(1200, 6);
});
it("same seed, same cells; another seed, other cells", () => {
  expect(voronoiCells(F, 2, { relax: 3, seed: 7 }).polygons).toEqual(voronoiCells(F, 2, { relax: 3, seed: 7 }).polygons);
  expect(voronoiCells(F, 2, { relax: 3, seed: 8 }).polygons).not.toEqual(voronoiCells(F, 2, { relax: 3, seed: 7 }).polygons);
});
it("relaxation evens out cell areas", () => {
  const cv = (a: Float64Array) => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length) / m; };
  const raw = cv(voronoiCells(F, 1, { relax: 0, seed: 1 }).areas), relaxed = cv(voronoiCells(F, 1, { relax: 10, seed: 1 }).areas);
  expect(relaxed).toBeLessThan(raw);
  expect(relaxed).toBeLessThan(0.15);
});
it("interior cells have about six edge neighbours", () => {
  /* mean edge-neighbour count over cells whose centroid is ≥ 3 mm from the frame edge: between 5.5 and 6.5 */
});
it("one cell when the frame is smaller than a cell", () => {
  expect(voronoiCells({ xMm: 0, yMm: 0, widthMm: 0.5, heightMm: 0.5 }, 5, { relax: 2, seed: 1 }).polygons.length).toBe(1);
});
```

- [ ] **Step 2: Run to see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to see them pass**, plus `pnpm typecheck` (d3-delaunay types ship with the package; if not, add `@types/d3-delaunay` pinned to root devDependencies).
- [ ] **Step 5: Commit** — `git commit -m "feat(engine): Voronoi cell maps (jittered start, Lloyd relaxation)"`

---

### Task 5: Sampling the image into cells, painting cells back

**Files:**
- Create: `packages/engine/src/cellmap/rasterise.ts`
- Test: `packages/engine/test/cellmap-rasterise.test.ts`

**Interfaces:**
- Consumes: `CellMap`, `clipToRect`, `pointInPolygon`, `polygonArea`; `Grid` from `../step.ts`.
- Produces:
  - `sampleCells(map: CellMap, data: Float32Array, channels: number, grid: Grid): Float64Array`: per cell, the coverage-weighted mean of each channel, coverage = area of the cell clipped to each pixel's square (pixel x covers `frame.xMm + x·widthMm/width` to the next). Exact for piecewise-constant pixels. Cells of any size, including smaller than a pixel. A fast path for pixels wholly inside a convex cell is allowed.
  - `ownerRaster(map: CellMap, grid: Grid): Int32Array`: per pixel, the cell containing the pixel centre, or -1.

- [ ] **Step 1: Write the failing tests**

```ts
const grid = (w: number, h: number, frame = { xMm: 0, yMm: 0, widthMm: w, heightMm: h }): Grid => ({ width: w, height: h, frame });
it("flat tone samples flat, every family", () => { /* 30×30 px, square/hex/triangle/voronoi at 2.3 mm: every sample within 1e-9 of 0.3 */ });
it("a cell straddling a hard edge gets the covered share", () => {
  const data = Float32Array.from({ length: 4 * 2 }, (_, p) => (p % 4 < 1 ? 1 : 0)); // column 0 is ink
  const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 4, heightMm: 2 }, 2);
  expect([...sampleCells(m, data, 1, grid(4, 2))]).toEqual([0.5, 0]);
});
it("a cell smaller than a pixel takes that pixel's value", () => { /* 2×1 px [0.2, 0.8], 0.25 mm squares: cells in pixel 1 sample 0.8 */ });
it("averages each channel separately", () => { /* 3-channel 2×2 image, one 2 mm cell: mean of each channel */ });
it("ownerRaster on aligned 1 mm squares is the identity", () => {
  const m = squareGrid({ xMm: 0, yMm: 0, widthMm: 6, heightMm: 4 }, 1);
  expect([...ownerRaster(m, grid(6, 4))]).toEqual([...Array(24).keys()]);
});
it("same cells at two resolutions", () => {
  const frame = { xMm: 1.2, yMm: 0.7, widthMm: 40, heightMm: 30 };
  /* hexGrid(frame, 1.7): sampleCells of the same smooth ramp rendered on a 40×30 and a 160×120 grid over this frame agree per cell within 0.02
     (the cell map itself takes no pixel grid, so preview and export cut the same cells) */
});
```

- [ ] **Step 2: Run to see them fail.** - [ ] **Step 3: Implement.** - [ ] **Step 4: Run to see them pass.**
- [ ] **Step 5: Commit** — `git commit -m "feat(engine): sample images into cells and paint cells to pixels"`

---

### Task 6: The `cell-dither` step

**Files:**
- Create: `packages/engine/src/cellmap/dither.ts`; `packages/steps/src/cell-dither/{index.ts,help.md}`
- Modify: `packages/steps/src/index.ts` (export + `allSteps`, placed right after `dither`), `packages/steps/src/help.generated.ts` (via `gen:help`), `GLOSSARY.md` (rows **Cell map** and **Cell dither** after **Dither**)
- Create: `golden/cases/gradient-cell-dither-{square,hex,voronoi}.recipe.json` + approved PNGs
- Test: `packages/steps/test/cell-dither.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces (engine, `dither.ts`):
  - `type CellFamily = "square" | "hex" | "triangle" | "voronoi"`
  - `interface CellDitherOptions { family: CellFamily; cellMm: number; relax: number; seed: number; kernel: "geometric" | OffsetKernelName; spread: number; angleDeg: number; serpentine: boolean }` (`spread` 0..1 = geometric `strength`; offset kernels apply on square only, other families always use geometric)
  - `MAX_CELLS = 250_000`
  - `makeCellMap(frame: Frame, o: CellDitherOptions): CellMap`: throws ``Cell size ${cellMm} mm makes about ${n} cells on this picture; the most is 250 000. Make the cell size bigger.`` when W·H / cellMm² > MAX_CELLS, before generating.
  - `cellDitherMono(ink: Float32Array, grid: Grid, o: CellDitherOptions): { map: CellMap; target: Float64Array; assignment: Int32Array }`: scan band = `cellMm`.
- Produces (steps): `cellDither` step and `cellDitherOptions(p: ParamValues<typeof cellDither.params>): CellDitherOptions` (exported for the CLI).

Step definition: `id: "cell-dither"`, `version: 1`, `title: "Cell dither"`, `experimental: true`, `input: "image"`, `output: "layers"`, `cost: "on-demand"`, `summary: "Dither the image over cells of any shape (squares, hexagons, triangles or irregular Voronoi tiles): each cell becomes full ink or bare paper."`. Params:

| key | type | values | default | visible when |
|---|---|---|---|---|
| `family` | enum | square "Squares", hex "Hexagons", triangle "Triangles", voronoi "Irregular (Voronoi)" | `hex` | |
| `cellMm` | number mm | 0.2..20 step 0.1 | 1 | |
| `relax` | number | 0..30 step 1, label "Evenness" | 8 | family = voronoi |
| `seed` | `seedParam()` | | 1 | family = voronoi |
| `squareKernel` | enum | floyd-steinberg "Floyd–Steinberg", atkinson "Atkinson", geometric "By shape" | `floyd-steinberg` | family = square |
| `spread` | number % | 50..100 step 1, label "Error passed on" | 100 | family = hex/triangle/voronoi |
| `angle` | number deg | 0..180 step 1, label "Scan direction" | 0 | |
| `serpentine` | boolean | | true | |
| `invert` | boolean | | false | |

`run`: ink = `invert ? lum : 1 − lum` (as `dither`), `cellDitherMono`, then paint with `ownerRaster` (uncovered pixels 0). Output one layer `{ id: "cell-dither", name: "Cell dither", values: { kind: "tone", data } }` with the input's size and frame. Every param gets plain-language `help` in the style of `dither`.

`help.md`: same sections as `dither/help.md` (What it does / Analog history / What the sliders do physically). Say the idea came from bosny ("bosny asked why every dither starts from a square pixel…"); the analog-history paragraph is a placeholder "*To be written with bosny.*" (mosaic tesserae, hexagonal halftone screens). Note that cell size means the side of a square of the same area, so shapes compare fairly.

- [ ] **Step 1: Write the failing tests** (helpers `inkImage`, `run` as in `dither.test.ts`)

```ts
const families = ["square", "hex", "triangle", "voronoi"] as const;
it("is experimental", () => expect(cellDither.experimental).toBe(true));
for (const family of families) describe(family, () => {
  it("only 0/1; white gives no ink, black all ink", async () => { /* 24×24 at 1 mm, cellMm 1.5 */ });
  it("more ink where darker, strip by strip", async () => { /* 8 strips × 16 mm, h 64, cellMm 1: on-fraction rises strictly */ });
  it("keeps the input's size and frame, one tone layer", async () => { /* 13×7 */ });
  it("offset frame: no NaN, only 0/1", async () => { /* frame { xMm: 3.3, yMm: 4.7, widthMm: 20, heightMm: 15 }, 40×30 px, ramp */ });
  it("one big cell: image smaller than a cell", async () => { /* 8×8 px at 1 mm, cellMm 20: valid 0/1 layer */ });
});
it("square + Floyd–Steinberg at 1 mm on 1 mm pixels equals Dither", async () => {
  /* inkImage with frame at origin, 48×32, smooth ramp + noise; cell-dither { family: square, cellMm: 1, squareKernel: floyd-steinberg, serpentine: true }
     equals dither { method: floyd-steinberg, dotMm: 1, serpentine: true } pixel for pixel */
});
it("too many cells: a clear error", async () => {
  await expect(run(inkImage(200, 200, () => 0.5), { cellMm: 0.2 })).rejects.toThrow(/cell size/i);
});
it("Voronoi: same seed same output, other seed other output", async () => { /* 40×40 ramp */ });
```

The "equals Dither" test needs the inkImage frame at `xMm: 0, yMm: 0` (dither's own test helper uses 3, 4; write a local helper).

- [ ] **Step 2: Run to see them fail** — `pnpm vitest run packages/steps/test/cell-dither.test.ts`.
- [ ] **Step 3: Implement** `dither.ts`, the step, `help.md`; run `pnpm --filter @plotlab/steps gen:help`; register; GLOSSARY rows:
  - `| **Cell map** | The cells a picture is cut into for Cell dither, with which cells touch | cells, tiles, tesserae | polygons + adjacency |`
  - `| **Cell dither** | Dithering where each cell, of any shape, is full ink or bare paper | shaped dither, mosaic dither | error diffusion over a cell map |`
- [ ] **Step 4: Run to see them pass**, then `pnpm vitest run packages/steps` (the step-contract and help-sync tests cover the new step).
- [ ] **Step 5: Golden cases.** Copy `gradient-dither-floyd-steinberg.recipe.json` three times, with steps `[{ "step": "cell-dither", "version": 1, "params": { "family": "square" | "hex" | "voronoi", "cellMm": 2 } }]`. Run `pnpm golden:approve`, open the three PNGs and check they look like dithered gradients made of the right shapes, then `pnpm test`.
- [ ] **Step 6: Commit** — `git commit -m "feat(steps): experimental Cell dither step (squares, hexagons, triangles, Voronoi); new goldens approved"`

---

### Task 7: CLI `plotlab celldither` (cell map as JSON)

**Files:**
- Create: `packages/cli/src/celldither.ts`, `packages/cli/test/celldither.test.ts`
- Modify: `packages/cli/src/main.ts` (USAGE line + dispatch)

**Interfaces:**
- Consumes: `readSource` (`io.ts`), `resolveParams`, `luminance`, `cellDitherMono`, `cellDither`, `cellDitherOptions`.
- Produces: `cellDitherJson(img: RawImage, rawParams: Record<string, unknown>, widthMm?: number): CellDitherJson` and the command
  `plotlab celldither <image> -o <out.json> [--width-mm <n>] [--param key=value]…`
  (`--param` repeatable via `parseArgs` `multiple: true`; values parsed as JSON, falling back to string). Frame `{ xMm: 0, yMm: 0, widthMm, heightMm: widthMm·h/w }`, default `widthMm` = image width in pixels (1 px = 1 mm). Non-image sources: error `"celldither needs a raster image"`. Param issues from `resolveParams`: printed as warnings, defaults used.

```ts
interface CellDitherJson {
  step: "cell-dither"; version: number; frame: Frame; params: Record<string, unknown>;
  cells: Array<{ polygon: Position[]; centroid: Position; area: number; target: number; ink: 0 | 1; neighbours: number[] }>;
  counts: { "0": number; "1": number };
}
```

- [ ] **Step 1: Write the failing tests**

```ts
it("writes one entry per cell with consistent counts", () => {
  const img: RawImage = { width: 20, height: 10, channels: 1, data: new Float32Array(200).fill(0.5) };
  const j = cellDitherJson(img, { family: "hex", cellMm: 2 });
  expect(j.cells.length).toBeGreaterThan(0);
  expect(j.counts["0"] + j.counts["1"]).toBe(j.cells.length);
  expect(j.frame).toEqual({ xMm: 0, yMm: 0, widthMm: 20, heightMm: 10 });
  expect(j.cells.every((c) => Math.abs(c.target - 0.5) < 1e-6)).toBe(true);
});
it("--width-mm scales the frame", () => { /* widthMm 100 → heightMm 50 */ });
it("neighbour lists are symmetric", () => { /* every i in cells[j].neighbours ⇔ j in cells[i].neighbours */ });
```

- [ ] **Step 2: Run to see them fail.** - [ ] **Step 3: Implement**, wire into `main.ts`.
- [ ] **Step 4: Run to see them pass**, then a smoke run: `pnpm plotlab celldither golden/fixtures/gradient.png -o /tmp/cd.json --param family='"voronoi"' --param cellMm=4 && head -c 300 /tmp/cd.json` — Expected: JSON starting `{"step":"cell-dither"`.
- [ ] **Step 5: Commit** — `git commit -m "feat(cli): celldither writes the cell map and assignment as JSON"`

---

### Task 8: Finish

- [ ] **Step 1:** `pnpm typecheck && pnpm test && pnpm build` — Expected: all pass.
- [ ] **Step 2:** `pnpm dev`, add Cell dither to a recipe on the Mona Lisa fixture, check each family renders, the experimental badge shows, and help opens. Note anything a non-programmer would trip on.
- [ ] **Step 3:** Report to Luke with screenshots of the four families; **ask before pushing** the branch and opening the PR (PR body via the `pr` skill; public wording "bosny").

import { describe, expect, it } from "vitest";
import type { Position } from "../src/index.ts";
import type { CellMap, Kernel } from "../src/cellmap/index.ts";
import { buildCellMap, CellIndex, diffuse, diffusePriority, geometricKernel, hexGrid, monoQuantise, scanOrder, voronoiCells } from "../src/cellmap/index.ts";

/** 30×30 unit squares separated by 0.1 mm gaps: no cell touches another. */
function islands(): CellMap {
  const polys: Position[][] = [];
  for (let r = 0; r < 30; r++) for (let c = 0; c < 30; c++) {
    const x = c * 1.1, y = r * 1.1;
    polys.push([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]);
  }
  return buildCellMap(polys, { xMm: 0, yMm: 0, widthMm: 33, heightMm: 33 });
}

/** Hex map with 30% of cells shrunk to 90% about their centroid, so they lose adjacency. */
function shrunkHex(): CellMap {
  const m = hexGrid({ xMm: 0, yMm: 0, widthMm: 40, heightMm: 40 }, 1.5);
  const polys = m.polygons.map((p, i) => {
    if ((i * 7919) % 10 >= 3) return p;
    const [cx, cy] = m.centroids[i]!;
    return p.map(([x, y]): Position => [cx + 0.9 * (x - cx), cy + 0.9 * (y - cy)]);
  });
  return buildCellMap(polys, m.frame);
}

const meanInk = (m: CellMap, out: Int32Array) => {
  let ink = 0, area = 0;
  out.forEach((o, i) => { ink += o * m.areas[i]!; area += m.areas[i]!; });
  return ink / area;
};
const flat = (m: CellMap, t: number) => new Float64Array(m.polygons.length).fill(t);
const scan = (m: CellMap) => scanOrder(m, { angleDeg: 0, bandMm: m.rowPitchMm ?? 1, serpentine: true });
const kernelFor = (m: CellMap): Kernel => geometricKernel(m, 0, { forwardBias: 0 });

describe("CellIndex", () => {
  it("returns the k nearest unvisited cells by centroid distance, nearest first", () => {
    const m = islands(), idx = new CellIndex(m), visited = new Uint8Array(900);
    visited[1] = 1;
    const got = idx.nearestUnvisited(0, visited, 3);
    expect(got.length).toBe(3);
    expect(got).not.toContain(0);
    expect(got).not.toContain(1);
    expect(got[0]).toBe(30);
    expect(new Set(got.slice(1))).toEqual(new Set([2, 31]));
  });
  it("matches brute force on a hex map", () => {
    const m = hexGrid({ xMm: 0, yMm: 0, widthMm: 30, heightMm: 30 }, 1.5), idx = new CellIndex(m), visited = new Uint8Array(m.polygons.length);
    for (let i = 0; i < visited.length; i += 3) visited[i] = 1;
    for (const i of [0, 40, 123, m.polygons.length - 1]) {
      const [px, py] = m.centroids[i]!;
      const want = m.centroids.map((c, j) => ({ j, r: Math.hypot(c[0] - px, c[1] - py) })).filter(({ j }) => !visited[j] && j !== i).sort((a, b) => a.r - b.r).slice(0, 6);
      const got = idx.nearestUnvisited(i, visited, 6);
      expect(got.map((j) => Math.hypot(m.centroids[j]![0] - px, m.centroids[j]![1] - py))).toEqual(want.map(({ r }) => r));
    }
  });
  it("returns fewer than k when few remain, none when all are visited", () => {
    const m = islands(), visited = new Uint8Array(900).fill(1);
    expect(new CellIndex(m).nearestUnvisited(0, visited, 6)).toEqual([]);
    visited[500] = 0;
    expect(new CellIndex(m).nearestUnvisited(0, visited, 6)).toEqual([500]);
  });
});

describe("all islands hold tone", () => {
  const m = islands(), k = kernelFor(m);
  it("diffuse (scan, geometric)", () => {
    expect(meanInk(m, diffuse(m, flat(m, 0.25), 1, scan(m), k, monoQuantise))).toBe(0);
    const out = diffuse(m, flat(m, 0.25), 1, scan(m), k, monoQuantise, { fallback: new CellIndex(m) });
    expect(Math.abs(meanInk(m, out) - 0.25)).toBeLessThan(0.01);
  });
  it("diffusePriority", () => {
    expect(meanInk(m, diffusePriority(m, flat(m, 0.25), k, monoQuantise, 1))).toBe(0);
    const out = diffusePriority(m, flat(m, 0.25), k, monoQuantise, 1, { fallback: new CellIndex(m) });
    expect(Math.abs(meanInk(m, out) - 0.25)).toBeLessThan(0.01);
  });
});

describe("30% islands", () => {
  const m = shrunkHex(), k = kernelFor(m);
  for (const t of [0.25, 0.5]) {
    it(`tone ${t} held by diffuse and diffusePriority`, () => {
      const a = diffuse(m, flat(m, t), 1, scan(m), k, monoQuantise, { fallback: new CellIndex(m) });
      const b = diffusePriority(m, flat(m, t), k, monoQuantise, 1, { fallback: new CellIndex(m) });
      expect(Math.abs(meanInk(m, a) - t)).toBeLessThan(0.01);
      expect(Math.abs(meanInk(m, b) - t)).toBeLessThan(0.01);
    });
  }
});

describe("mass is conserved per fallback step", () => {
  it("each fallback hand-off moves exactly err·aᵢ", () => {
    const m = islands(), n = m.polygons.length, base = new CellIndex(m);
    const events: Array<{ i: number; calls: number[] }> = [];
    const spy = Object.assign(Object.create(base) as CellIndex, {
      nearestUnvisited(i: number, visited: Uint8Array, kk: number) { const r = base.nearestUnvisited(i, visited, kk); events.push({ i, calls: r }); return r; },
    });
    // a varied target so errors are not all identical
    const values = Float64Array.from({ length: n }, (_, i) => 0.1 + 0.6 * ((i * 37) % 11) / 10);
    // the quantiser sees the running values before each visit, so it can diff them across each pass
    let step = 0, last: { i: number; err: number; before: Float64Array } | null = null;
    const checks: number[] = [];
    const quant: typeof monoQuantise = (v, at, chosen) => {
      if (last) {
        let moved = 0;
        for (let j = 0; j < n; j++) moved += m.areas[j]! * (v[j]! - last.before[j]!);
        if (events.length > step) { checks.push(Math.abs(moved - last.err * m.areas[last.i]!)); step = events.length; }
      }
      const idx = monoQuantise(v, at, chosen);
      last = { i: at, err: v[at]! - chosen[0]!, before: Float64Array.from(v) };
      return idx;
    };
    diffuse(m, values, 1, scan(m), kernelFor(m), quant, { fallback: spy });
    expect(events.length).toBeGreaterThan(800);
    expect(checks.length).toBeGreaterThan(800);
    // only receivers change between visits, so Σ aⱼΔvⱼ = err·aᵢ
    for (const c of checks) expect(c).toBeLessThan(1e-12);
  });
});

describe("fallback honours the error strength", () => {
  /** Runs `run` with a spying index; returns |Σ aⱼΔvⱼ − f·err·aᵢ| for every hand-off, found by diffing values between visits. */
  function handOffErrors(f: number, run: (m: CellMap, values: Float64Array, quant: typeof monoQuantise, opts: { fallback: CellIndex; fallbackStrength: number }) => void): number[] {
    const m = islands(), n = m.polygons.length, base = new CellIndex(m);
    let calls = 0;
    const spy = Object.assign(Object.create(base) as CellIndex, {
      nearestUnvisited(i: number, visited: Uint8Array, kk: number) { calls++; return base.nearestUnvisited(i, visited, kk); },
    });
    const values = Float64Array.from({ length: n }, (_, i) => 0.1 + 0.6 * ((i * 37) % 11) / 10);
    let seen = 0, last: { i: number; err: number; before: Float64Array } | null = null;
    const checks: number[] = [];
    const quant: typeof monoQuantise = (v, at, chosen) => {
      if (last && calls > seen) {
        let moved = 0;
        for (let j = 0; j < n; j++) moved += m.areas[j]! * (v[j]! - last.before[j]!);
        checks.push(Math.abs(moved - f * last.err * m.areas[last.i]!));
        seen = calls;
      }
      const idx = monoQuantise(v, at, chosen);
      last = { i: at, err: v[at]! - chosen[0]!, before: Float64Array.from(v) };
      return idx;
    };
    run(m, values, quant, { fallback: spy, fallbackStrength: f });
    return checks;
  }
  it("diffuse at spread 50% moves exactly half the mass", () => {
    const checks = handOffErrors(0.5, (m, v, q, opts) => void diffuse(m, v, 1, scan(m), kernelFor(m), q, opts));
    expect(checks.length).toBeGreaterThan(800);
    for (const c of checks) expect(c).toBeLessThan(1e-12);
  });
  it("diffusePriority fallback path conserves mass, at full and half strength", () => {
    for (const f of [1, 0.5]) {
      // diffusePriority picks its own order, so the quantiser's `at` is the visited cell.
      const checks = handOffErrors(f, (m, v, q, opts) => void diffusePriority(m, v, kernelFor(m), q, 1, opts));
      expect(checks.length).toBeGreaterThan(800);
      for (const c of checks) expect(c).toBeLessThan(1e-12);
    }
  });
});

describe("last cell drops, nothing hangs", () => {
  const sq = (x: number): Position[] => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]];
  for (const cells of [1, 2]) {
    it(`${cells}-cell map finishes with valid indices at every order`, () => {
      const m = buildCellMap(Array.from({ length: cells }, (_, c) => sq(c * 1.5)), { xMm: 0, yMm: 0, widthMm: 3, heightMm: 1 });
      const k = kernelFor(m), opts = { fallback: new CellIndex(m) };
      const outs = [diffuse(m, flat(m, 0.4), 1, scan(m), k, monoQuantise, opts), diffusePriority(m, flat(m, 0.4), k, monoQuantise, 1, opts)];
      for (const out of outs) {
        expect(out.length).toBe(cells);
        for (const o of out) expect([0, 1]).toContain(o);
      }
    });
  }
});

describe("default is unchanged", () => {
  // Fingerprints (FNV-1a of the ink indices : ink count) of main's (1fbc30e) diffuse / diffusePriority output,
  // computed by running the pre-change diffuse.ts on these fixtures.
  const fr = { xMm: 0, yMm: 0, widthMm: 40, heightMm: 40 };
  const fp = (o: Int32Array) => { let h = 2166136261; for (const x of o) h = Math.imul(h ^ x, 16777619) >>> 0; return `${h}:${o.reduce((a, b) => a + b, 0)}`; };
  const cases = [
    ["hex", hexGrid(fr, 1.5), "381584565:274", "1279892282:271"],
    ["voronoi", voronoiCells(fr, 1.5, { relax: 2, seed: 7 }), "3874085000:257", "3900007155:256"],
  ] as const;
  for (const [name, m, scanFp, prioFp] of cases) {
    it(`${name}: no-opts output matches main`, () => {
      const v = Float64Array.from(m.centroids, ([x, y]) => 0.15 + 0.7 * (x / 40) * (0.5 + 0.5 * Math.sin(y / 5)));
      expect(fp(diffuse(m, v, 1, scan(m), geometricKernel(m, 0), monoQuantise))).toBe(scanFp);
      expect(fp(diffusePriority(m, v, geometricKernel(m, 0, { forwardBias: 0 }), monoQuantise, 1))).toBe(prioFp);
    });
  }
});

describe("CellIndex reuse", () => {
  it("one instance gives the same result on every run", () => {
    const m = islands(), k = kernelFor(m), idx = new CellIndex(m), v = flat(m, 0.25);
    const a = diffuse(m, v, 1, scan(m), k, monoQuantise, { fallback: idx });
    expect(diffuse(m, v, 1, scan(m), k, monoQuantise, { fallback: idx })).toEqual(a);
    expect(diffusePriority(m, v, k, monoQuantise, 1, { fallback: idx })).toEqual(diffusePriority(m, v, k, monoQuantise, 1, { fallback: new CellIndex(m) }));
  });
});

import { describe, expect, it } from "vitest";
import type { Frame, Position } from "../src/index.ts";
import { createRng, findRegions, mergeByLabel, mergeSmall, splitHoles } from "../src/index.ts";
import type { Curve, Region } from "../src/index.ts";

function signedArea(ring: Position[]): number {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % n]!;
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}
const regionArea = (r: Region) => signedArea(r.outer) + r.holes.reduce((s, h) => s + signedArea(h), 0);
const total = (rs: Region[]) => rs.reduce((s, r) => s + regionArea(r), 0);

/** Orientation sign on the 1e-6 mm grid (exact for the coordinates these tests use). */
function orient(a: Position, b: Position, c: Position): number {
  const q = (v: number) => Math.round(v * 1e6);
  const d = (q(b[0]) - q(a[0])) * (q(c[1]) - q(a[1])) - (q(b[1]) - q(a[1])) * (q(c[0]) - q(a[0]));
  return Math.sign(d);
}
function onSeg(a: Position, b: Position, p: Position): boolean {
  return Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
}
function segsTouch(a: Position, b: Position, c: Position, d: Position): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (o1 === 0 && onSeg(a, b, c)) || (o2 === 0 && onSeg(a, b, d)) || (o3 === 0 && onSeg(c, d, a)) || (o4 === 0 && onSeg(c, d, b));
}
/** A ring is simple when no two non-adjacent edges meet and no two adjacent edges fold back on each other. */
function isSimple(ring: Position[]): boolean {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!, c = ring[(i + 2) % n]!;
    if (orient(a, b, c) === 0 && (c[0] - b[0]) * (b[0] - a[0]) + (c[1] - b[1]) * (b[1] - a[1]) < 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segsTouch(a, b, ring[j]!, ring[(j + 1) % n]!)) return false;
    }
  }
  return true;
}
const allRings = (rs: Region[]) => rs.flatMap((r) => [r.outer, ...r.holes]);

function circle(cx: number, cy: number, r: number, n = 96): Curve {
  const points: Position[] = [];
  for (let i = 0; i < n; i++) points.push([cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
  return { points, closed: true };
}
const square = (x: number, y: number, s: number): Curve => ({ points: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]], closed: true });
const frame50: Frame = { xMm: 0, yMm: 0, widthMm: 50, heightMm: 50 };

describe("findRegions", () => {
  it("two crossing lines inside a frame give 4 regions summing to the frame area", () => {
    const rs = findRegions(
      [
        { points: [[-10, -5], [60, 55]], closed: false },
        { points: [[-10, 55], [60, -5]], closed: false },
      ],
      { frame: frame50 },
    );
    expect(rs).toHaveLength(4);
    expect(total(rs)).toBeCloseTo(2500, 9);
    for (const r of rs) {
      expect(signedArea(r.outer)).toBeGreaterThan(0);
      expect(r.holes).toEqual([]);
      expect(isSimple(r.outer)).toBe(true);
    }
  });

  it("a circle (96 points) inside a square frame gives 2 regions; the outer one has 1 hole", () => {
    const rs = findRegions([circle(25, 25, 10)], { frame: frame50 });
    expect(rs).toHaveLength(2);
    const withHole = rs.filter((r) => r.holes.length === 1);
    expect(withHole).toHaveLength(1);
    expect(signedArea(withHole[0]!.holes[0]!)).toBeLessThan(0);
    expect(withHole[0]!.holes[0]!).toHaveLength(96);
    expect(total(rs)).toBeCloseTo(2500, 9);
  });

  it("two tangent circles stay separate and lose no area", () => {
    const rs = findRegions([circle(20, 25, 5), circle(30, 25, 5)], { frame: frame50 });
    expect(rs).toHaveLength(3);
    expect(Math.abs(total(rs) - 2500)).toBeLessThan(1e-9);
    const outer = rs.find((r) => r.holes.length > 0)!;
    expect(outer.holes).toHaveLength(2);
    for (const ring of allRings(rs)) expect(isSimple(ring)).toBe(true);
  });

  it("shared and collinear overlapping segments are noded once", () => {
    // Frame [0,20]×[0,10]; square A [0,10]² and square B [10,15]×[0,5] share half of A's right edge, and both lie
    // along the frame's edges. The L-shaped gap round B is the third region.
    const framed = findRegions([square(0, 0, 10), square(10, 0, 5)], { frame: { xMm: 0, yMm: 0, widthMm: 20, heightMm: 10 } });
    expect(framed).toHaveLength(3);
    expect(total(framed)).toBeCloseTo(200, 9);
    expect(framed.map(regionArea).sort((a, b) => a - b)).toEqual([25, 75, 100].map((a) => expect.closeTo(a, 9)));
    // Without a frame: the two squares, and nothing for the outside.
    const rs = findRegions([square(0, 0, 10), square(10, 5, 10)]);
    expect(rs).toHaveLength(2);
    expect(total(rs)).toBeCloseTo(200, 9);
    // The same edge drawn twice counts once.
    const twice = findRegions([square(0, 0, 10), square(0, 0, 10), { points: [[0, 5], [10, 5]], closed: false }]);
    expect(twice).toHaveLength(2);
    for (const ring of allRings([...rs, ...framed, ...twice])) expect(isSimple(ring)).toBe(true);
  });

  it("dangling segments and islands: a stub is ignored, an island becomes a hole of the smallest face round it", () => {
    const rs = findRegions(
      [
        square(10, 10, 30),
        square(20, 20, 10),
        { points: [[12, 12], [15, 15]], closed: false }, // floats inside the big square
        { points: [[10, 25], [15, 25]], closed: false }, // T from the big square's edge, ends inside
      ],
      { frame: frame50 },
    );
    expect(rs).toHaveLength(3);
    expect(total(rs)).toBeCloseTo(2500, 9);
    const ring = rs.find((r) => Math.abs(regionArea(r) - (900 - 100)) < 1e-6)!;
    expect(ring.holes).toHaveLength(1);
    for (const r of allRings(rs)) expect(isSimple(r)).toBe(true);
  });

  it("islands side by side and nested go to the right faces", () => {
    // Frame 50; squares A and B side by side; inside A a square C; inside C a square D.
    const rs = findRegions([square(5, 5, 20), square(30, 5, 15), square(10, 10, 10), square(13, 13, 4)], { frame: frame50 });
    expect(rs).toHaveLength(5);
    const byArea = (a: number) => rs.find((r) => Math.abs(regionArea(r) - a) < 1e-6)!;
    expect(byArea(2500 - 400 - 225).holes).toHaveLength(2); // the frame face holds A and B
    expect(byArea(400 - 100).holes).toHaveLength(1); // A holds C
    expect(byArea(100 - 16).holes).toHaveLength(1); // C holds D
    expect(byArea(16).holes).toHaveLength(0);
    expect(byArea(225).holes).toHaveLength(0);
    expect(total(rs)).toBeCloseTo(2500, 9);
  });

  it("1000 random segments in a 50 mm frame: region areas sum to 2500 mm² to 1e-6, and every ring is simple", () => {
    const rnd = createRng(7);
    const curves: Curve[] = [];
    for (let i = 0; i < 1000; i++) {
      const x = rnd() * 60 - 5, y = rnd() * 60 - 5, a = rnd() * Math.PI * 2, l = 2 + rnd() * 20;
      curves.push({ points: [[x, y], [x + l * Math.cos(a), y + l * Math.sin(a)]], closed: false });
    }
    const t0 = performance.now();
    const rs = findRegions(curves, { frame: frame50 });
    const ms = performance.now() - t0;
    console.log(`1000 random segments: ${rs.length} regions in ${ms.toFixed(0)} ms`);
    expect(Math.abs(total(rs) - 2500)).toBeLessThan(1e-6);
    for (const r of rs) {
      expect(signedArea(r.outer)).toBeGreaterThan(0);
      for (const h of r.holes) expect(signedArea(h)).toBeLessThan(0);
    }
    for (const ring of allRings(rs)) expect(isSimple(ring)).toBe(true);
  });

  describe("T-junctions: a line ending on another line joins it (#178)", () => {
    const expectCover = (rs: Region[], n: number, area = 2500) => {
      expect(rs).toHaveLength(n);
      expect(Math.abs(total(rs) - area)).toBeLessThan(1e-6);
      for (const r of rs) expect(regionArea(r)).toBeGreaterThan(0);
      for (const ring of allRings(rs)) expect(isSimple(ring)).toBe(true);
    };
    const lerp = (a: Position, b: Position, t: number): Position => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    /** p moved `d` mm along the unit normal of a→b (left of it for d > 0). */
    const offset = (a: Position, b: Position, p: Position, d: number): Position => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [p[0] - (d * (b[1] - a[1])) / l, p[1] + (d * (b[0] - a[0])) / l];
    };
    const seg = (a: Position, b: Position): Curve => ({ points: [a, b], closed: false });

    it("axis-aligned: stubs ending on a line's interior and at its vertex", () => {
      const host = seg([0, 25], [50, 25]);
      // Mid-segment, from below and above.
      expectCover(findRegions([host, seg([10, 0], [10, 25]), seg([30, 50], [30, 25])], { frame: frame50 }), 4);
      // At a vertex of a polyline host.
      const poly: Curve = { points: [[0, 25], [20, 25], [50, 25]], closed: false };
      expectCover(findRegions([poly, seg([20, 0], [20, 25])], { frame: frame50 }), 3);
    });

    it("oblique: a stub ending exactly (in floating point) on a line's interior, 400 random cases", () => {
      const rnd = createRng(178);
      let missed = 0;
      for (let i = 0; i < 400; i++) {
        const a: Position = [0, 10 + rnd() * 30], b: Position = [50, 10 + rnd() * 30];
        const p = lerp(a, b, 0.1 + rnd() * 0.8);
        // From the bottom edge (y = 0) to the point on the host.
        const rs = findRegions([seg(a, b), seg([5 + rnd() * 40, 0], p)], { frame: frame50 });
        if (rs.length !== 3) missed++;
        else expectCover(rs, 3);
      }
      expect(missed).toBe(0);
    });

    it("oblique: an end a hair short of or past the line (±1e-12 … ±3e-7 mm) still joins it", () => {
      const rnd = createRng(1178);
      let missed = 0;
      for (const d of [-3e-7, -1e-9, -1e-12, 1e-12, 1e-9, 3e-7]) {
        for (let i = 0; i < 100; i++) {
          const a: Position = [0, 10 + rnd() * 30], b: Position = [50, 10 + rnd() * 30];
          // a→b runs left to right, so its left (y up) is +y: the stub comes from below (y = 0).
          const p = offset(a, b, lerp(a, b, 0.1 + rnd() * 0.8), d);
          const rs = findRegions([seg(a, b), seg([5 + rnd() * 40, 0], p)], { frame: frame50 });
          if (rs.length !== 3) missed++;
          else expectCover(rs, 3);
        }
      }
      expect(missed).toBe(0);
    });

    it("an end well short of the line (5 snap steps) stays a loose stub", () => {
      const a: Position = [0, 12.3456789], b: Position = [50, 37.654321];
      const p = offset(a, b, lerp(a, b, 0.4), -5e-6);
      expectCover(findRegions([seg(a, b), seg([20, 0], p)], { frame: frame50 }), 2);
    });

    it("several T's on one oblique segment, from both sides", () => {
      const rnd = createRng(5);
      let missed = 0;
      for (let i = 0; i < 50; i++) {
        const a: Position = [0, 10 + rnd() * 30], b: Position = [50, 10 + rnd() * 30];
        const curves: Curve[] = [seg(a, b)];
        for (let k = 0; k < 4; k++) curves.push(seg([2 + 12 * k + rnd() * 10, 0], lerp(a, b, 0.05 + 0.22 * k + rnd() * 0.2)));
        for (let k = 0; k < 3; k++) curves.push(seg([2 + 16 * k + rnd() * 10, 50], lerp(a, b, 0.05 + 0.3 * k + rnd() * 0.25)));
        const rs = findRegions(curves, { frame: frame50 });
        if (rs.length !== 9) missed++;
        else expectCover(rs, 9);
      }
      expect(missed).toBe(0);
    });

    it("a stub drawn twice, or ending on a line drawn twice, still joins", () => {
      const rnd = createRng(178178);
      let missed = 0;
      for (let i = 0; i < 200; i++) {
        const a: Position = [0, 10 + rnd() * 30], b: Position = [50, 10 + rnd() * 30];
        const p = lerp(a, b, 0.1 + rnd() * 0.8), q: Position = [5 + rnd() * 40, 0];
        // The line twice (once reversed), the stub twice.
        const rs = findRegions([seg(a, b), seg(b, a), seg(q, p), seg(q, p)], { frame: frame50 });
        if (rs.length !== 3) missed++;
        else expectCover(rs, 3);
      }
      expect(missed).toBe(0);
    });

    it("T's on a circle: at its polyline vertices (to a hair) and mid-edge", () => {
      const rnd = createRng(11);
      let missed = 0;
      for (let i = 0; i < 100; i++) {
        const c = circle(25 + rnd(), 25 + rnd(), 10 + rnd() * 3);
        const pts = c.points;
        const k = Math.floor(rnd() * 24);
        // Left stub to a vertex nudged by up to 1e-12, right stub to the middle of an edge, a chord across the circle
        // between two other edges' interiors.
        const v = pts[48 + k]!, vNear: Position = [v[0] + (rnd() - 0.5) * 2e-12, v[1] + (rnd() - 0.5) * 2e-12];
        const m = lerp(pts[k]!, pts[k + 1]!, rnd());
        const c0 = lerp(pts[24 + k]!, pts[25 + k]!, rnd()), c1 = lerp(pts[72 + k]!, pts[(73 + k) % 96]!, rnd());
        const rs = findRegions([c, seg([0, v[1]], vNear), seg([50, m[1]], m), seg(c0, c1)], { frame: frame50 });
        if (rs.length !== 4) missed++;
        else expectCover(rs, 4);
      }
      expect(missed).toBe(0);
    });
  });

  it("minArea drops small faces", () => {
    const rs = findRegions([square(0, 0, 10), square(10, 0, 0.01)], { minArea: 0.001 });
    expect(rs).toHaveLength(1);
  });
});

describe("merging", () => {
  it("mergeByLabel joins same-label neighbours and drops label -1", () => {
    // A 3×3 grid of 10 mm squares; label by column: left = 0, middle = 1, right = -1.
    const curves: Curve[] = [];
    for (let i = 1; i < 3; i++) {
      curves.push({ points: [[i * 10, 0], [i * 10, 30]], closed: false });
      curves.push({ points: [[0, i * 10], [30, i * 10]], closed: false });
    }
    const rs = findRegions(curves, { frame: { xMm: 0, yMm: 0, widthMm: 30, heightMm: 30 } });
    expect(rs).toHaveLength(9);
    const merged = mergeByLabel(rs, (_r, p) => (p[0] < 10 ? 0 : p[0] < 20 ? 1 : -1));
    expect(merged).toHaveLength(2);
    for (const r of merged) expect(regionArea(r)).toBeCloseTo(300, 9);
    for (const r of merged) {
      expect(r.holes).toEqual([]);
      expect(isSimple(r.outer)).toBe(true);
      expect(signedArea(r.outer)).toBeGreaterThan(0);
    }
  });

  it("mergeByLabel dissolves an island into its surround when they share a label", () => {
    const rs = findRegions([square(20, 20, 10)], { frame: frame50 });
    expect(rs).toHaveLength(2);
    const one = mergeByLabel(rs, () => 3);
    expect(one).toHaveLength(1);
    expect(one[0]!.holes).toEqual([]);
    expect(regionArea(one[0]!)).toBeCloseTo(2500, 9);
  });

  it("mergeSmall moves a 0.01 mm² sliver into its longest-edge neighbour", () => {
    // Two 10×10 squares side by side, and a 0.1×0.1 sliver at the top of the shared edge, inside the left square's
    // corner: it shares 0.1 mm with the right square and 0.2 mm with the left one.
    const rs = findRegions([square(0, 0, 10), square(10, 0, 10), { points: [[9.9, 10], [9.9, 9.9], [10, 9.9]], closed: false }]);
    expect(rs).toHaveLength(3);
    const sliver = rs.find((r) => Math.abs(regionArea(r) - 0.01) < 1e-9);
    expect(sliver).toBeDefined();
    const merged = mergeSmall(rs, 0.05);
    expect(merged).toHaveLength(2);
    const areas = merged.map(regionArea).sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(100, 9);
    expect(areas[1]).toBeCloseTo(100, 9);
    for (const r of merged) expect(isSimple(r.outer)).toBe(true);
    // The left square got it back: its merged outline is the plain square again (with the old corner points kept).
    const left = merged.find((r) => r.outer.every(([x]) => x <= 10))!;
    expect(regionArea(left)).toBeCloseTo(100, 9);
  });
});

describe("splitHoles", () => {
  it("splitHoles on an annulus gives 2 simple rings with the annulus's area", () => {
    const rs = findRegions([circle(25, 25, 20), circle(25, 25, 10)]);
    const annulus = rs.find((r) => r.holes.length === 1)!;
    expect(annulus).toBeDefined();
    const pieces = splitHoles(annulus);
    expect(pieces).toHaveLength(2);
    const sum = pieces.reduce((s, p) => s + signedArea(p), 0);
    expect(sum).toBeCloseTo(regionArea(annulus), 9);
    for (const p of pieces) {
      expect(signedArea(p)).toBeGreaterThan(0);
      expect(isSimple(p)).toBe(true);
    }
  });

  it("splitHoles leaves a hole-free region alone and keeps cutting until no hole is left", () => {
    expect(splitHoles({ outer: [[0, 0], [1, 0], [1, 1]], holes: [] })).toEqual([[[0, 0], [1, 0], [1, 1]]]);
    // Two holes side by side: the first cut misses the second hole, so it takes a second cut.
    const rs = findRegions([square(0, 0, 30), square(5, 10, 5), square(20, 10, 5)]);
    const holed = rs.find((r) => r.holes.length === 2)!;
    const pieces = splitHoles(holed);
    expect(pieces.length).toBe(3);
    expect(pieces.reduce((s, p) => s + signedArea(p), 0)).toBeCloseTo(900 - 50, 9);
    for (const p of pieces) expect(isSimple(p)).toBe(true);
  });
});

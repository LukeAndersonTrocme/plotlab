import { describe, expect, it } from "vitest";
import { estimateLayer, getMachine, moveTime, segmentTime, strokeSegmentTimes, strokeTime } from "../src/index.ts";

describe("moveTime", () => {
  it("trapezoid: long move ≈ d/v plus acceleration overhead", () => {
    // 1000 mm at 100 mm/s, a = 1000: accel phase 0.1 s each end, 5 mm each.
    expect(moveTime(1000, 100, 1000)).toBeCloseTo(0.2 + 990 / 100, 6);
  });
  it("triangle: short move never reaches vMax", () => {
    expect(moveTime(1, 100, 1000)).toBeCloseTo(2 * Math.sqrt(1 / 1000), 6);
  });
  it("zero-length move is free", () => expect(moveTime(0, 100, 1000)).toBe(0));
});

describe("segmentTime", () => {
  it("matches moveTime when it starts and ends at the same speed", () => {
    for (const [d, v] of [[1000, 0], [1, 0], [50, 20], [0.3, 20]] as const) expect(segmentTime(d, v, v, 100, 1000)).toBeCloseTo(moveTime(d, 100, 1000, v), 9);
  });
  it("speeds up from one speed to another", () => {
    // 0 → 40 mm/s at 1000 mm/s²: 0.8 mm in 0.04 s, then 9.2 mm at 40 mm/s, ending at 40.
    expect(segmentTime(10, 0, 40, 40, 1000)).toBeCloseTo(0.04 + 9.2 / 40, 9);
  });
});

describe("strokeTime (#146)", () => {
  const vMax = 300, a = 2000, k = 0.3; // the GCC Expert II profile
  /** A circle of radius r as n chords, starting on the right. */
  const circle = (r: number, n: number, turns = 1) => Array.from({ length: n * turns + 1 }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)] as [number, number]);

  it("a straight line split into many points takes as long as the line", () => {
    const pts = Array.from({ length: 101 }, (_, i) => [i, 0] as [number, number]);
    expect(strokeTime(pts, vMax, a, k)).toBeCloseTo(moveTime(100, vMax, a), 9);
  });
  it("a small circle runs at √(accel × radius), however many chords draw it", () => {
    // 1 mm circle: √(2000 × 0.5) ≈ 31.6 mm/s round 3.14 mm, plus speeding up and slowing down.
    const v = Math.sqrt(a * 0.5), d = Math.PI;
    const expected = d / v + v / a;
    for (const n of [24, 64, 256]) expect(strokeTime(circle(0.5, n), vMax, a, k) / expected, `${n} chords`).toBeCloseTo(1, 1);
    const t24 = strokeTime(circle(0.5, 24), vMax, a, k), t256 = strokeTime(circle(0.5, 256), vMax, a, k);
    expect(Math.abs(t24 / t256 - 1)).toBeLessThan(0.05);
  });
  it("a big circle runs at full speed", () => {
    // r = 100 mm: √(2000 × 100) ≈ 447 mm/s, over the 300 mm/s draw speed.
    expect(strokeTime(circle(100, 360), vMax, a, k) / moveTime(2 * Math.PI * 100, vMax, a)).toBeCloseTo(1, 2);
  });
  it("a spiral follows its radius: slow at the centre, faster outwards", () => {
    // Archimedean spiral from r = 0.2 to 3 mm in 0.3 mm turns, about 3° a chord.
    const pts: [number, number][] = [];
    for (let th = 0; ; th += Math.PI / 60) {
      const r = 0.2 + (0.3 * th) / (2 * Math.PI);
      if (r > 3) break;
      pts.push([r * Math.cos(th), r * Math.sin(th)]);
    }
    // Expected: ∫ ds / √(a r) along the spiral.
    let expected = 0;
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1]!, pts[i]!];
      expected += Math.hypot(q[0] - p[0], q[1] - p[1]) / Math.min(vMax, Math.sqrt(a * Math.hypot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)));
    }
    expect(strokeTime(pts, vMax, a, k) / expected).toBeCloseTo(1, 1);
  });
  it("slows to the corner speed at a right angle", () => {
    // Square, 50 mm sides: each corner at 0.3 × 300 = 90 mm/s.
    const sq: [number, number][] = [[0, 0], [50, 0], [50, 50], [0, 50], [0, 0]];
    const vc = vMax * k;
    const expected = segmentTime(50, 0, vc, vMax, a) + 2 * segmentTime(50, vc, vc, vMax, a) + segmentTime(50, vc, 0, vMax, a);
    expect(strokeTime(sq, vMax, a, k)).toBeCloseTo(expected, 9);
  });
  it("a tap (one point, or the same point twice) takes no drawing time", () => {
    expect(strokeTime([[5, 5]], vMax, a, k)).toBe(0);
    expect(strokeTime([[5, 5], [5, 5]], vMax, a, k)).toBe(0);
  });
});

describe("estimateLayer", () => {
  it("counts draw and travel lengths", () => {
    const e = estimateLayer([[[10, 0], [20, 0]]], getMachine("generic"));
    expect(e.drawLengthMm).toBeCloseTo(10);
    expect(e.travelLengthMm).toBeCloseTo(30); // 10 out, 20 home
    expect(e.timeS).toBeGreaterThan(0);
  });
});

describe("estimatePlot", () => {
  it("sums passes and counts pen changes between them", async () => {
    const { estimatePlot } = await import("../src/index.ts");
    const m = getMachine("generic");
    const ink = (id: string) => ({ id, name: id, color: "#000", mix: "multiply" as const, widthMm: 0.5 });
    const layer = (id: string) => ({ id, name: id, ink: ink(id), paths: [[[10, 0], [20, 0]] as [number, number][]] });
    const e = estimatePlot({ kind: "plot", paper: { widthMm: 100, heightMm: 100 }, layers: [layer("a"), layer("b")], ordered: true }, m);
    expect(e.passes).toHaveLength(2);
    expect(e.penChanges).toBe(1);
    expect(e.totalS).toBeCloseTo(e.passes[0]!.timeS + e.passes[1]!.timeS + m.pen.changeS);
    // The same pen twice in a row (two drawings on one page) stays in the machine.
    const same = estimatePlot({ kind: "plot", paper: { widthMm: 100, heightMm: 100 }, layers: [layer("a"), { ...layer("b"), ink: ink("a") }], ordered: true }, m);
    expect(same.penChanges).toBe(0);
  });
});

describe("strokeSegmentTimes (#188)", () => {
  const vMax = 60, a = 1500, k = 0.3;
  const circle = (r: number, n: number): [number, number][] =>
    Array.from({ length: n + 1 }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);
  it("sums to strokeTime", () => {
    const L: [number, number][] = [[0, 0], [10, 0], [10, 0], [10, 10]];
    for (const p of [L, circle(1, 64)]) {
      const { pts, times } = strokeSegmentTimes(p, vMax, a, k);
      expect(times.length).toBe(pts.length - 1);
      expect(times.reduce((s, t) => s + t, 0)).toBeCloseTo(strokeTime(p, vMax, a, k), 12);
    }
    expect(strokeSegmentTimes(L, vMax, a, k).pts.length).toBe(3);
  });
});

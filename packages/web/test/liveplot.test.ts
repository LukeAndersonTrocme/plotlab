import { describe, expect, it } from "vitest";
import type { Ink, Plot } from "@plotlab/engine";
import { estimatePlot, getMachine } from "@plotlab/machines";
import { buildTimeline, frameAt, strokeNear, type LiveEvent } from "../src/liveplot.ts";

const ink = (id: string, color: string): Ink => ({ id, name: id, color, mix: "multiply", widthMm: 0.5 });
/** Two passes: light (two 10 mm strokes) then dark (one 20 mm stroke and a dot). */
const plot: Plot = {
  kind: "plot",
  paper: { widthMm: 100, heightMm: 100 },
  ordered: true,
  layers: [
    { id: "light", name: "Light", ink: ink("Yellow", "#f2d500"), paths: [[[0, 0], [10, 0]], [[0, 10], [10, 10]]] },
    { id: "dark", name: "Dark", ink: ink("Black", "#1a1a1a"), paths: [[[0, 20], [20, 20]], [[50, 50]]] },
  ],
};
const m = getMachine("generic");
const tl = buildTimeline(plot, m);
const ev = <K extends LiveEvent["kind"]>(k: K, pred: (e: Extract<LiveEvent, { kind: K }>) => boolean = () => true) =>
  tl.events.find((e): e is Extract<LiveEvent, { kind: K }> => e.kind === k && pred(e as Extract<LiveEvent, { kind: K }>))!;
const count = (p: Plot) => p.layers.reduce((n, l) => n + l.paths.length, 0);

describe("live plot timeline (#188)", () => {
  it("total equals estimatePlot", () => {
    expect(tl.totalS).toBeCloseTo(estimatePlot(plot, m).totalS, 9);
    const withEmpty: Plot = { ...plot, layers: [plot.layers[0]!, { ...plot.layers[1]!, id: "none", paths: [] }, plot.layers[1]!] };
    expect(buildTimeline(withEmpty, m).totalS).toBeCloseTo(estimatePlot(withEmpty, m).totalS, 9);
  });

  it("nothing drawn at 0, everything at total", () => {
    expect(count(frameAt(plot, tl, 0).plot)).toBe(0);
    const end = frameAt(plot, tl, tl.totalS);
    expect(end.plot).toBe(plot);
    expect(end.head).toBeNull();
  });

  it("head moves along the stroke", () => {
    const d = ev("draw", (e) => e.layer === 0 && e.path === 0);
    const f = frameAt(plot, tl, d.startS + d.durS / 2);
    expect(f.head!.down).toBe(true);
    expect(f.head!.at[0]).toBeGreaterThan(0);
    expect(f.head!.at[0]).toBeLessThan(10);
    expect(f.head!.at[0]).toBeCloseTo(5, 6);
  });

  it("travel is pen up", () => {
    const t = ev("travel", (e) => e.durS > 0);
    expect(frameAt(plot, tl, t.startS + t.durS / 2).head!.down).toBe(false);
  });

  it("a dot turns dark after its pen time", () => {
    const p = ev("pen", (e) => e.layer === 1 && e.at[0] === 50);
    const has = (s: number) => frameAt(plot, tl, s).plot.layers[1]!.paths.some((q) => q.length === 1 && q[0]![0] === 50);
    expect(has(p.startS + p.durS - 1e-6)).toBe(false);
    expect(has(p.startS + p.durS + 1e-6)).toBe(true);
  });

  it("pen change reports the next pen", () => {
    const c = ev("change");
    const f = frameAt(plot, tl, c.startS + c.durS / 2);
    expect(f.changeTo).toBe("dark");
    expect(f.plot.layers[0]!.paths).toEqual(plot.layers[0]!.paths);
  });

  it("strokeNear returns the stroke's start", () => {
    const p = ev("pen", (e) => e.layer === 1 && e.at[0] === 0);
    expect(strokeNear(plot, tl, [10, 20.2], 2)).toBeCloseTo(p.startS, 9);
  });

  it("strokeNear returns null beyond the radius", () => {
    expect(strokeNear(plot, tl, [90, 90], 2)).toBeNull();
  });
});

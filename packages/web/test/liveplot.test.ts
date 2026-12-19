import { describe, expect, it } from "vitest";
import type { Ink, Plot } from "@plotlab/engine";
import { estimatePlot, getMachine } from "@plotlab/machines";
import { buildTimeline, clockElapsed, clockPause, clockResume, clockSeek, clockStart, frameAt, liveKey, nextHold, strokeNear, type LiveEvent } from "../src/liveplot.ts";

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

describe("live plot clock (#188)", () => {
  it("elapsed follows wall time across a gap", () => {
    expect(clockElapsed(clockStart(1000), 61000)).toBe(60);
  });

  it("pause freezes, resume continues", () => {
    let c = clockStart(0);
    c = clockPause(c, 10_000);
    expect(clockElapsed(c, 40_000)).toBe(10);
    c = clockResume(c, 40_000);
    expect(clockElapsed(c, 45_000)).toBe(15);
  });

  it("seek sets elapsed and keeps pause", () => {
    const c = clockSeek(clockPause(clockStart(0), 5000), 42, 9000);
    expect(clockElapsed(c, 20_000)).toBe(42);
    expect(c.pausedAtS).not.toBeNull();
    const r = clockSeek(clockStart(0), 42, 9000);
    expect(clockElapsed(r, 10_000)).toBe(43);
  });

  it("nextHold finds the pen change", () => {
    const c = ev("change");
    expect(nextHold(tl, 0, tl.totalS)).toBe(c.startS);
    expect(nextHold(tl, c.startS, tl.totalS)).toBeNull();
  });
});

describe("liveKey (#188)", () => {
  it("liveKey changes when plot or machine changes", () => {
    expect(liveKey(plot, "generic")).toBe(liveKey(plot, "generic"));
    expect(liveKey({ ...plot, layers: [plot.layers[0]!] }, "generic")).not.toBe(liveKey(plot, "generic"));
    expect(liveKey(plot, "nextdraw-1117")).not.toBe(liveKey(plot, "generic"));
  });
});

describe("live plot review fixes (#188)", () => {
  const one: Plot = { ...plot, layers: [{ ...plot.layers[1]!, id: "solo", paths: [[[0, 0], [100, 0]]] }] };
  const t1 = buildTimeline(one, m);

  it("the last stroke of a pass draws progressively", () => {
    const d = t1.events.find((e) => e.kind === "draw")!;
    const f = frameAt(one, t1, d.startS + d.durS / 2);
    const drawn = f.plot.layers[0]!.paths[0]!;
    expect(drawn.at(-1)![0]).toBeCloseTo(50, 6);
    expect(f.head!.at[0]).toBeCloseTo(50, 6);
  });

  it("liveKey is the same for a re-run with the same lines", () => {
    const copy: Plot = JSON.parse(JSON.stringify(plot));
    expect(liveKey(copy, "generic")).toBe(liveKey(plot, "generic"));
    const moved: Plot = JSON.parse(JSON.stringify(plot));
    moved.layers[0]!.paths[0]![1]![0] = 11;
    expect(liveKey(moved, "generic")).not.toBe(liveKey(plot, "generic"));
  });

  it("strokeNear prefers the stroke closest in time among nearby ones", () => {
    const twice: Plot = { ...plot, layers: [plot.layers[0]!, { ...plot.layers[1]!, paths: [[[0, 0], [10, 0]]] }] };
    const tt = buildTimeline(twice, m);
    const first = tt.penS[0]![0]!, second = tt.penS[1]![0]!;
    expect(strokeNear(twice, tt, [5, 0.1], 2, first + 1)).toBe(first);
    expect(strokeNear(twice, tt, [5, 0.1], 2, second + 1)).toBe(second);
  });
});

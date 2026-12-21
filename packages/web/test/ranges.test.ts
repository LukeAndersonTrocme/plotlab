import { describe, expect, it } from "vitest";
import type { LayerInfo, RangesValue } from "@plotlab/engine";
import { bandEdges, bandsForCard, bandsInRange, focusLevels, mergeWithNext, moveEdge, setValue, splitRange } from "../src/ranges.ts";

const r3: RangesValue = [
  { to: 0.2, value: "paper" },
  { to: 0.45, value: "stipple" },
  { to: 1, value: "solid" },
];
const edges = (r: RangesValue) => r.map((x) => x.to);

describe("moveEdge", () => {
  it("rounds before it clamps, so a neighbour off the 0.001 grid still leaves MIN_RANGE", () => {
    // Edge 1 is dragged left past its neighbouring edge at 0.2004: it stops MIN_RANGE short.
    const r: RangesValue = [
      { to: 0.2004, value: "paper" },
      { to: 0.5, value: "stipple" },
      { to: 1, value: "solid" },
    ];
    const out = moveEdge(r, 1, 0.15, null);
    expect(out[1]!.to - out[0]!.to).toBeGreaterThanOrEqual(0.02 - 1e-9);
  });
  it("snaps to a nearby band edge, or not when snaps is null", () => {
    expect(moveEdge(r3, 1, 0.43, [0.42])[1]!.to).toBe(0.42);
    expect(moveEdge(r3, 1, 0.43, null)[1]!.to).toBe(0.43);
    expect(moveEdge(r3, 1, 0.3, [0.42])[1]!.to).toBe(0.3);
  });
  it("takes a snap exactly 0.03 away", () => {
    expect(moveEdge(r3, 1, 0.42, [0.45])[1]!.to).toBe(0.45);
  });
  it("stops 0.02 short of the neighbours", () => {
    const r: RangesValue = [{ to: 0.2, value: "a" }, { to: 0.45, value: "b" }, { to: 1, value: "c" }];
    expect(moveEdge(r, 0, 0.99, null)[0]!.to).toBe(0.43);
    expect(moveEdge(r, 0, -1, null)[0]!.to).toBe(0.02);
    expect(moveEdge(r, 1, 0.1, null)[1]!.to).toBe(0.22);
  });
  it("clamp wins over snap", () => {
    expect(moveEdge(r3, 1, 0.99, [0.995])[1]!.to).toBe(0.98);
  });
  it("does nothing for the last index and never mutates", () => {
    const before = JSON.stringify(r3);
    expect(moveEdge(r3, 2, 0.5, null)).toEqual(r3);
    moveEdge(r3, 0, 0.3, null);
    expect(JSON.stringify(r3)).toBe(before);
  });
});

describe("splitRange", () => {
  it("splits at the middle, keeping the value", () => {
    const out = splitRange([{ to: 0.2, value: "a" }, { to: 0.5, value: "b" }, { to: 1, value: "c" }], 1);
    expect(edges(out)).toEqual([0.2, 0.35, 0.5, 1]);
    expect(out[1]!.value).toBe("b");
    expect(out[2]!.value).toBe("b");
  });
  it("keeps both halves at least 0.02 wide for off-grid edges", () => {
    const r: RangesValue = [{ to: 0.205, value: "a" }, { to: 0.245, value: "b" }, { to: 1, value: "c" }];
    const out = splitRange(r, 1);
    expect(out).toHaveLength(4);
    expect(out[1]!.to - 0.205).toBeGreaterThanOrEqual(0.02 - 1e-9);
    expect(0.245 - out[1]!.to).toBeGreaterThanOrEqual(0.02 - 1e-9);
  });
  it("does nothing on a narrow range or at 12 ranges", () => {
    const narrow: RangesValue = [{ to: 0.03, value: "a" }, { to: 1, value: "b" }];
    expect(splitRange(narrow, 0)).toEqual(narrow);
    const full: RangesValue = Array.from({ length: 12 }, (_, i) => ({ to: i === 11 ? 1 : (i + 1) / 12, value: "a" }));
    expect(splitRange(full, 3)).toEqual(full);
  });
});

describe("mergeWithNext", () => {
  it("range k takes over k+1's span and keeps its value", () => {
    expect(mergeWithNext([{ to: 0.2, value: "a" }, { to: 0.5, value: "b" }, { to: 1, value: "c" }], 0)).toEqual([
      { to: 0.5, value: "a" },
      { to: 1, value: "c" },
    ]);
  });
  it("does nothing on the last range", () => {
    expect(mergeWithNext(r3, 2)).toEqual(r3);
  });
});

describe("setValue", () => {
  it("changes one value without mutating", () => {
    const out = setValue(r3, 1, "lines");
    expect(out[1]!.value).toBe("lines");
    expect(r3[1]!.value).toBe("stipple");
  });
});

describe("bandEdges and bandsInRange", () => {
  it("lists distinct inner edges", () => {
    expect(bandEdges([{ lo: 0, hi: 0.3 }, { lo: 0.3, hi: 0.7 }, { lo: 0.7, hi: 1 }])).toEqual([0.3, 0.7]);
    expect(bandEdges(undefined)).toEqual([]);
  });
  it("assigns bands to ranges by midpoint", () => {
    const bands = Array.from({ length: 6 }, (_, i) => ({ lo: i / 6, hi: (i + 1) / 6 }));
    const r: RangesValue = [0.18, 0.42, 0.78, 1].map((to) => ({ to, value: "x" }));
    expect([0, 1, 2, 3].map((k) => bandsInRange(r, k, bands))).toEqual([[1], [2, 3], [4, 5], [6]]);
  });
});

describe("bandsForCard", () => {
  const c: LayerInfo = { id: "c", name: "Cyan", kind: "lines", bands: [{ lo: 0, hi: 0.3 }, { lo: 0.3, hi: 1 }] };
  const m: LayerInfo = { id: "m", name: "Magenta", kind: "lines", bands: [{ lo: 0, hi: 0.6 }, { lo: 0.6, hi: 1 }] };
  const plain: LayerInfo = { id: "k", name: "Black", kind: "lines" };
  it("shows the bands of the layer being edited (CMYK: m's, not c's)", () => {
    expect(bandsForCard([c, m], "m")).toBe(m.bands);
    expect(bandsForCard([c, m], "c")).toBe(c.bands);
  });
  it("falls back to the first layer that has bands", () => {
    expect(bandsForCard([plain, m, c], undefined)).toBe(m.bands);
    expect(bandsForCard([plain, m, c], "k")).toBe(m.bands);
    expect(bandsForCard([plain, m], "gone")).toBe(m.bands);
  });
  it("is undefined when no layer has bands (Grid cells, before the first run)", () => {
    expect(bandsForCard([plain], undefined)).toBeUndefined();
    expect(bandsForCard([], "m")).toBeUndefined();
  });
});

describe("focusLevels (#216)", () => {
  const band = (cuts: number[]) => cuts.slice(0, -1).map((lo, i) => ({ lo, hi: cuts[i + 1]! }));
  // Two inks whose Levels cut the tones differently: the same range holds different band numbers.
  const c: LayerInfo = { id: "c", name: "Cyan", kind: "lines", bands: band([0, 0.1, 0.2, 0.5, 1]) };
  const m: LayerInfo = { id: "m", name: "Magenta", kind: "lines", bands: band([0, 0.4, 0.6, 0.8, 1]) };
  const grid: LayerInfo = { id: "g", name: "Cells", kind: "lines" };
  const r: RangesValue = [
    { to: 0.3, value: "paper" },
    { to: 0.7, value: "lines" },
    { to: 1, value: "solid" },
  ];
  it("gives each layer its own band numbers for the picked range", () => {
    const out = focusLevels({ ranges: r, k: 1 }, ["c", "m"], [c, m]);
    expect(out.get("c")).toEqual([3]);
    expect(out.get("m")).toEqual([2]);
    expect(focusLevels({ ranges: r, k: 0 }, ["c", "m"], [c, m]).get("c")).toEqual([1, 2]);
  });
  it("marks nothing for a layer with no bands or not among the inputs", () => {
    const out = focusLevels({ ranges: r, k: 1 }, ["g", "x"], [c, grid]);
    expect(out.get("g")).toEqual([]);
    expect(out.get("x")).toEqual([]);
  });
});

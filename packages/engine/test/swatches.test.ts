import { describe, expect, it } from "vitest";
import { cornersFit, createRng, coverageOf, fitPen, hatchColour, hexOf, linearOf, linearToSrgb, measuredHatch, penPaint, plotToHpgl, readMeasured, readSheet, sheetPlot, strokeText, swatchSheets, DEFAULT_HPGL, type Corners, type MeasuredPen, type Position, type ScanPixels, type SheetPen, type SwatchSheet } from "../src/index.ts";

type Rgb = [number, number, number];
const hatch = (ink: string, paper: string, w: number, s: number) => hexOf(hatchColour(linearOf(ink), linearOf(paper), w, s));
const patches = (ink: string, paper: string, w: number) => ({ paper: "Bristol", paperColor: paper, solid: ink, lines: [0.6, 0.8, 1.2, 3].map((s) => ({ spacingMm: s, color: hatch(ink, paper, w, s) })) });

describe("fitting a pen", () => {
  it("finds the drawn width at 0.8 mm, and the check agrees both ways", () => {
    const f = fitPen(patches("#000000", "#ffffff", 0.4));
    expect(f.measured.widthMm).toBeCloseTo(0.4, 2);
    expect(f.measured.method).toBe("width");
    expect(f.check!.width!.miss).toBeLessThan(0.01);
    expect(linearOf(f.check!.between!.color)[1]).toBeCloseTo(0.667, 2);
  });
  it("leaves out a filled patch: 0.7 mm at 1.2 mm is 0.417, not 0.479", () => {
    const f = fitPen(patches("#000000", "#ffffff", 0.7));
    expect(linearOf(f.check!.between!.color)[1]).toBeCloseTo(0.417, 2);
    expect(f.measured.widthMm).toBeCloseTo(0.7, 2);
  });
  it("fits a wide pen at 3 mm, and says so when every patch is filled or the colours are too alike", () => {
    expect(fitPen(patches("#c02020", "#f4f1ea", 2)).measured.widthMm).toBeCloseTo(2, 1);
    expect(fitPen(patches("#c02020", "#f4f1ea", 4))).toMatchObject({ noWidth: "filled", measured: { method: "width" } });
    expect(fitPen(patches("#c02020", "#f4f1ea", 4)).measured.widthMm).toBeUndefined();
    expect(fitPen(patches("#f3f0e8", "#f4f1ea", 0.4))).toMatchObject({ noWidth: "too-alike" });
    expect(fitPen(patches("#000000", "#ffffff", 0.001))).toMatchObject({ noWidth: "no-lines" });
  });
  it("never fits at 1.2 mm: a wrong patch there changes the check and nothing else", () => {
    const p = patches("#000000", "#ffffff", 0.4), wrong = { ...p, lines: p.lines.map((l) => (l.spacingMm === 1.2 ? { ...l, color: "#808080" } : l)) };
    const a = fitPen(p), b = fitPen(wrong);
    expect(b.measured.widthMm).toBe(a.measured.widthMm);
    expect(b.check!.between!.color).toBe(a.check!.between!.color);
  });
  it("goes between the swatches when the width misses and that misses less", () => {
    // Ink that spreads less where lines are further apart.
    const ink = "#000000", paper = "#ffffff", w: Record<number, number> = { 0.6: 0.42, 0.8: 0.5, 1.2: 0.36, 3: 0.3 };
    const f = fitPen({ paper: "x", paperColor: paper, solid: ink, lines: Object.entries(w).map(([s, v]) => ({ spacingMm: Number(s), color: hatch(ink, paper, v, Number(s)) })) });
    expect(f.check!.width!.miss).toBeGreaterThan(0.03);
    expect(f.check!.between!.miss).toBeLessThan(f.check!.width!.miss);
    expect(f.measured.method).toBe("between");
    const at = (s: number) => linearOf(hexOf(measuredHatch(f.measured, s)!))[1];
    expect(at(0.6)).toBeCloseTo(1 - 0.7, 2);
    expect(at(3)).toBeCloseTo(0.9, 2);
    expect(at(30)).toBeCloseTo(0.99, 2);
    expect(at(0.1)).toBe(0);
  });
  it("coverage counts most where paper and ink differ most", () => {
    const yellow: Rgb = [1, 0.9, 0.1], white: Rgb = [1, 1, 1];
    expect(coverageOf([1, 0.95, 0.55], white, yellow)).toBeCloseTo(0.5, 6);
    expect(coverageOf([1, 1, 1], white, [0.99, 0.99, 0.97])).toBeNull();
  });
  it("is read back whole or not at all", () => {
    const m = fitPen(patches("#102030", "#ffffff", 0.4)).measured;
    expect(readMeasured(JSON.parse(JSON.stringify(m)))).toEqual(m);
    for (const bad of [null, 3, { ...m, solid: "red" }, { ...m, lines: [null] }, { ...m, lines: [{ spacingMm: 0, color: "#000000" }] }]) expect(readMeasured(bad)).toBeUndefined();
  });
});

describe("a measured pen's paint", () => {
  const m: MeasuredPen = fitPen(patches("#202020", "#f0ece0", 0.46)).measured;
  const ink = { name: "Sharpie", color: "#000000", widthMm: 0.4, measured: m };
  it("comes from the scan, solid or hatched", () => {
    expect(penPaint(ink, "#f0ece0", { kind: "solid" })).toMatchObject({ hex: "#202020", from: "measured" });
    const p = penPaint(ink, "#f0ece0", { kind: "lines", spacingMm: 1 });
    expect(p.from).toBe("measured");
    p.linear.forEach((v, k) => expect(v).toBeCloseTo(hatchColour(linearOf("#202020"), linearOf("#f0ece0"), 0.46, 1)[k]!, 2));
  });
  it("shows the page's paper between the lines, whichever method", () => {
    const want = hatchColour(linearOf("#202020"), [1, 1, 1], 0.46, 1.5);
    for (const method of ["width", "between"] as const) penPaint({ ...ink, measured: { ...m, method } }, "#ffffff", { kind: "lines", spacingMm: 1.5 }).linear.forEach((v, k) => expect(v).toBeCloseTo(want[k]!, 1));
  });
  it("without a fitted width uses the pen's own, and says predicted; a chisel tip ignores the scan", () => {
    const { widthMm: _w, ...rest } = m;
    expect(penPaint({ ...ink, measured: rest }, "#ffffff", { kind: "lines", spacingMm: 1 }).from).toBe("predicted");
    expect(penPaint({ ...ink, tip: { widthMm: 3, angleDeg: 0 } }, "#ffffff", { kind: "lines", spacingMm: 1 })).toMatchObject({ hex: "#000000", from: "own" });
  });
});

const A4 = { widthMm: 210, heightMm: 297 };
const pensOf = (n: number): SheetPen[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Pen ${i}`, color: ["#c02020", "#101010", "#2040c0", "#208040"][i % 4]!, widthMm: [0.4, 0.5, 0.7, 2][i % 4]! }));
const make = (n: number, page = A4) => swatchSheets({ id: "s", code: "K3F", pens: pensOf(n), paper: "Bristol 250 g", date: "2026-12-30", page });

describe("the sheet", () => {
  it("takes 11 pens, and more pens take more sheets", () => {
    expect(make(11).map((s) => s.rows.length)).toEqual([11]);
    expect(make(12).map((s) => [s.sheet, s.sheets, s.rows.length])).toEqual([[1, 2, 11], [2, 2, 1]]);
  });
  it("keeps every line on A4 and on Letter, clear of the edge", () => {
    for (const page of [A4, { widthMm: 215.9, heightMm: 279.4 }]) {
      const plot = sheetPlot(make(11, page)[0]!);
      expect(plot.layers).toHaveLength(11);
      for (const [x, y] of plot.layers.flatMap((l) => l.paths.flat())) expect(x >= 7 && y >= 7 && x <= page.widthMm - 7 && y <= page.heightMm - 7).toBe(true);
      expect(plotToHpgl(plot, DEFAULT_HPGL)).toHaveLength(11);
    }
  });
  it("is written by the darkest thin pen, which goes first", () => {
    const s = make(4)[0]!;
    expect(s.rows.map((r) => r.pen.id)).toEqual(["p1", "p0", "p2", "p3"]);
    const wide = swatchSheets({ id: "s", code: "K3F", pens: [{ id: "a", name: "a", color: "#000000", widthMm: 5 }, { id: "b", name: "b", color: "#ffff00", widthMm: 3 }], paper: "", date: "", page: A4 })[0]!;
    expect(wide.rows[0]!.pen.id).toBe("b");
  });
  it("keeps each patch's ink within 1.5 mm of the patch, with whole lines in the measured middle", () => {
    const s = make(4)[0]!, plot = sheetPlot(s);
    s.rows.forEach((r, i) => r.lines.forEach(({ spacingMm, at: [x, y] }) => {
      const half = r.pen.widthMm / 2, ys = plot.layers[i]!.paths.filter((p) => p.length === 2 && p[0]![1] === p[1]![1] && Math.min(p[0]![0], p[1]![0]) >= x && Math.max(p[0]![0], p[1]![0]) <= x + 16 && p[0]![1] >= y && p[0]![1] <= y + 16).map((p) => p[0]![1]);
      expect(Math.min(...ys) - half).toBeGreaterThanOrEqual(y - 1.5 - 1e-6);
      expect(Math.max(...ys) + half).toBeLessThanOrEqual(y + 17.5 + 1e-6);
      expect(ys.filter((v) => v > y + 2 && v < y + 14)).toHaveLength(Math.round(12 / spacingMm));
    }));
  });
  it("writes accents plainly, unknown signs as ?, and cuts what doesn't fit", () => {
    expect(strokeText("é", 0, 0, 3)).toEqual(strokeText("E", 0, 0, 3));
    expect(strokeText("漢", 0, 0, 3)).toEqual(strokeText("?", 0, 0, 3));
    expect(Math.max(...strokeText("W".repeat(99), 0, 0, 3, 50).flat().map((p) => p[0]))).toBeLessThanOrEqual(50);
  });
});

/** A scan of the sheet's own plot: true drawn widths, turned, and with light falling off down and across the page. */
function fakeScan(s: SwatchSheet, drawn: (id: string) => number, o: { dpi?: number; deg?: number; slope?: number; paper?: string } = {}): { scan: ScanPixels; corners: Corners } {
  const k = (o.dpi ?? 300) / 25.4, a = ((o.deg ?? 0) * Math.PI) / 180, W = Math.round(228 * k), H = Math.round(312 * k), paper = linearOf(o.paper ?? "#f4f1ea"), SUB = 4;
  const toPx = ([x, y]: Position): Position => [k * (10 + x * Math.cos(a) - (y - 0) * Math.sin(a)), k * (4 + x * Math.sin(a) + y * Math.cos(a))];
  const toMm = (px: number, py: number): Position => { const x = px / k - 10, y = py / k - 4; return [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)]; };
  const plot = sheetPlot(s), data = new Uint8ClampedArray(W * H * 4);
  // Bare paper everywhere, with a little noise, as a scanner gives it.
  const rng = createRng(7), ground = paper.map((v) => 255 * linearToSrgb(v));
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : ground[i % 4]! + rng() * 4 - 2;
  const lit = (y: number, x: number) => 1 - (o.slope ?? 0) * (0.7 * (y / 297) + 0.3 * (x / 210));
  const cells = s.rows.flatMap((r, i) => [r.solid, ...r.lines.map((l) => l.at), r.bare].map((at) => ({ at, ink: linearOf(r.pen.color), half: drawn(r.pen.id) / 2, ys: plot.layers[i]!.paths.filter((p) => p.length === 2 && p[0]![1] === p[1]![1] && p.every(([x, y]) => x >= at[0] && x <= at[0] + 16 && y >= at[1] && y <= at[1] + 16)).map((p) => p[0]![1]) })));
  for (const { at: [x0, y0], ink, half, ys } of cells) {
    const box = [[x0, y0 - 2], [x0 + 16, y0 - 2], [x0 + 16, y0 + 18], [x0, y0 + 18]].map((p) => toPx(p as Position));
    const [l, r, t, b] = [Math.min(...box.map((p) => p[0])), Math.max(...box.map((p) => p[0])), Math.min(...box.map((p) => p[1])), Math.max(...box.map((p) => p[1]))].map(Math.round) as [number, number, number, number];
    for (let y = t; y < b; y++) for (let x = l; x < r; x++) {
      let hit = 0;
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const [, my] = toMm(x + (i + 0.5) / SUB, y + (j + 0.5) / SUB);
        if (ys.some((v) => Math.abs(v - my) <= half)) hit++;
      }
      const c = hit / SUB ** 2, [mx, my] = toMm(x + 0.5, y + 0.5), o4 = (y * W + x) * 4;
      for (let q = 0; q < 3; q++) data[o4 + q] = Math.round(255 * linearToSrgb((c * ink[q]! + (1 - c) * paper[q]!) * lit(my, mx)));
    }
  }
  return { scan: { width: W, height: H, channels: 4, data }, corners: s.marks.map(toPx) as Corners };
}

describe("reading a scan", () => {
  it("gives back each width to 0.02 mm from a turned scan with uneven light", () => {
    const s = make(4)[0]!, drawn: Record<string, number> = { p0: 0.46, p1: 0.52, p2: 0.74, p3: 2.1 };
    const { scan, corners } = fakeScan(s, (id) => drawn[id]!, { deg: 2, slope: 0.1 });
    const read = readSheet(scan, s, corners);
    for (const p of read.pens) expect(Math.abs(p.measured.widthMm! - drawn[p.pen.id]!), p.pen.id).toBeLessThan(0.02);
    expect(read.warnings).toEqual([]);
  }, 30_000);
  it("refuses corners that don't make the sheet's shape, or are the wrong way round", () => {
    const s = make(1)[0]!, c = s.marks.map(([x, y]) => [x * 12, y * 12]) as Corners;
    expect(cornersFit(s, c)).toBe(true);
    expect(cornersFit(s, [[c[0][0] + 60, c[0][1]], c[1], c[2], c[3]])).toBe(false);
    expect(cornersFit(s, [c[1], c[0], c[3], c[2]])).toBe(false);
    expect(cornersFit(s, [c[0], c[0], c[0], c[0]])).toBe(false);
  });
  it("keeps wide pens' widths when the boxes sit up to 1.5 mm off", () => {
    const s = make(4)[0]!, { scan, corners } = fakeScan(s, (id) => (id === "p3" ? 2.4 : 0.5)), k = 300 / 25.4;
    for (const [dx, dy] of [[0, 1.5], [0, -1.5], [1.5, 1]] as const) {
      const read = readSheet(scan, s, corners.map(([x, y]) => [x + dx * k, y + dy * k]) as Corners);
      expect(Math.abs(read.pens.find((p) => p.pen.id === "p3")!.measured.widthMm! - 2.4), `${dx},${dy}`).toBeLessThan(0.05);
    }
  }, 30_000);
  it("refuses a scan marked upside down, with few pens or many", () => {
    for (const n of [1, 2, 4, 8, 11]) {
      const s = make(n)[0]!, { scan, corners: [a, b, c, d] } = fakeScan(s, () => 0.4, { dpi: 100 });
      expect(() => readSheet(scan, s, [c, d, a, b]), String(n)).toThrow(/upside down/);
      expect(readSheet(scan, s, [a, b, c, d]).pens).toHaveLength(n);
    }
  }, 60_000);
  it("doubts a pen without ink, and one of another colour", () => {
    const s = make(4)[0]!, { scan, corners } = fakeScan(s, (id) => ({ p0: 0, p3: 2 })[id] ?? 0.5);
    const other: SwatchSheet = { ...s, rows: s.rows.map((r) => (r.pen.id === "p2" ? { ...r, pen: { ...r.pen, color: "#208040" } } : r)) };
    expect(Object.fromEntries(readSheet(scan, other, corners).pens.map((p) => [p.pen.id, p.doubt]))).toEqual({ p0: "no-ink", p1: undefined, p2: "other-colour", p3: undefined });
    const blank = fakeScan(s, () => 0);
    expect(() => readSheet(blank.scan, s, blank.corners)).toThrow(/upside down|bare paper/);
  }, 30_000);
  it("reads light ink on dark paper", () => {
    const s = swatchSheets({ id: "s", code: "K3F", pens: [{ id: "w", name: "White", color: "#f0f0f0", widthMm: 0.7 }], paper: "Black", date: "", page: A4 })[0]!, { scan, corners } = fakeScan(s, () => 0.7, { paper: "#181818" });
    expect(readSheet(scan, s, corners).pens[0]!.measured.widthMm).toBeCloseTo(0.7, 1);
  }, 30_000);
  it("fills the solid patch's measured middle for every width", () => {
    for (let w = 0.3; w <= 10; w += 0.3) {
      const s = swatchSheets({ id: "s", code: "", pens: [{ id: "w", name: "", color: "#000000", widthMm: w }], paper: "", date: "", page: A4 })[0]!, [x, y] = s.rows[0]!.solid;
      const downs = sheetPlot(s).layers[0]!.paths.filter((p) => p.length === 2 && p[0]![1] === p[1]![1] && Math.min(p[0]![0], p[1]![0]) >= x && Math.max(p[0]![0], p[1]![0]) <= x + 16 && p[0]![1] >= y && p[0]![1] <= y + 16).map((p) => p[0]![1] - y).sort((a, b) => a - b);
      expect(downs[0]! - w / 2).toBeLessThanOrEqual(2);
      expect(downs.at(-1)! + w / 2).toBeGreaterThanOrEqual(14);
      downs.slice(1).forEach((d, i) => expect(d - downs[i]!).toBeLessThanOrEqual(w / 2 + 1e-9));
    }
  });
  it("notices a grey scan and a coarse one", () => {
    const s = make(4)[0]!, { scan, corners: [a, b, c, d] } = fakeScan(s, () => 0.4, { dpi: 150 });
    expect(readSheet(scan, s, [a, b, c, d]).warnings).toEqual([expect.stringMatching(/about 150 dpi/)]);
    const grey: ScanPixels = { ...scan, data: scan.data.map((_, i) => scan.data[i - (i % 4) + 1]!) };
    expect(readSheet(grey, s, [a, b, c, d]).warnings.join()).toMatch(/no colour/);
    expect(() => readSheet({ ...scan, width: 200, height: 200 }, s, [a, b, c, d])).toThrow(/outside this scan/);
  }, 30_000);
});

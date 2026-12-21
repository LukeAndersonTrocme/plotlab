import { describe, expect, it } from "vitest";
import { applyStep, defaultParams, isVisible, type GeoFeature, type Geometry, type Ink, type Position, type StepContext } from "@plotlab/engine";
import { fill } from "../src/index.ts";
import { bandPattern, bandTexture, shapeTexture } from "../src/fill/index.ts";
import { FALLBACK_BANDS, shapeBands, shapeCentre, shapeTone } from "../src/fill/shapes.ts";

const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.5 };
const ctx: StepContext = { paper: { widthMm: 40, heightMm: 40 }, target: { kind: "plotter" }, inks: [ink], inkFor: () => ink, passOrder: "light-to-dark" };
const rect = (x: number, y: number, w: number, h: number): Position[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const band = (level: number, x: number, count = 3): GeoFeature => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [rect(x, 0.5, 10, 10)] },
  properties: { level, toneLo: (level - 1) / count, toneHi: level / count },
});
const geo = (features: GeoFeature[]): Geometry => ({ kind: "geometry", paper: ctx.paper, layers: [{ id: "b", name: "Bands", features: { type: "FeatureCollection", features } }] });
const P = { ...defaultParams(fill.params) };
const run = async (features: GeoFeature[], params: Partial<typeof P> = {}) =>
  ((await applyStep(fill, geo(features), { params: { ...P, ...params } }, ctx)) as Geometry).layers[0]!.features.features;

describe("bandPattern", () => {
  it("continuous: darker bands get denser lines", () => {
    expect(bandPattern(3, 0.9, 3, P).spacing).toBeLessThan(bandPattern(2, 0.4, 3, P).spacing);
  });
  it("cycle: horizontal, vertical, then the diagonals (old R pattern)", () => {
    const p = { ...P, mapping: "cycle", skipLightest: true };
    expect([2, 3, 4, 5].map((l) => bandPattern(l, 0.5, 5, p).angle)).toEqual([0, 90, 45, 135]);
  });
  it("cycle: turn with darkness adds to each band's direction (#112)", () => {
    const p = { ...P, mapping: "cycle", skipLightest: true, angleSpread: 40 };
    // Tones 0.25, 0.5, 0.75, 1 → 10°, 20°, 30°, 40° on top of 0, 90, 45, 135.
    expect([2, 3, 4, 5].map((l) => bandPattern(l, l / 4 - 0.25, 5, p).angle)).toEqual([10, 110, 75, 175]);
  });
  it("the curve puts most of the turn in the dark bands; 0 is steady", () => {
    const steady = { ...P, angle: 0, angleSpread: 90, turnCurve: 0 };
    expect(bandPattern(2, 0.5, 3, steady).angle).toBe(45);
    const curved = { ...steady, turnCurve: 1 };
    // t^(1 + 4c): half-dark turns 90 · 0.5⁵ ≈ 2.8°, the darkest still the whole 90°.
    expect(bandPattern(2, 0.5, 3, curved).angle).toBeCloseTo(90 * 0.5 ** 5);
    expect(bandPattern(3, 1, 3, curved).angle).toBe(90);
    const cyc = { ...curved, angle: 45, mapping: "cycle", skipLightest: true };
    expect(bandPattern(3, 0.5, 5, cyc).angle).toBeCloseTo(90 + 90 * 0.5 ** 5);
  });
  it("v1 recipes in cycle mode keep their look: a hidden turn is set to 0", () => {
    const m = fill.migrate!({ ...P, mapping: "cycle", angleSpread: 30 }, 1);
    expect(m.params.angleSpread).toBe(0);
    expect(fill.migrate!({ ...P, mapping: "continuous", angleSpread: 30 }, 1).params.angleSpread).toBe(30);
  });
  it("the per-band table sits right after the angle settings", () => {
    const names = Object.keys(fill.params);
    expect(names.indexOf("overrides")).toBe(names.indexOf("turnCurve") + 1);
  });
  it("an override for one band wins", () => {
    const p = { ...P, overrides: { "3": { spacing: 7, angle: 12 } } };
    expect(bandPattern(3, 0.9, 3, p)).toEqual({ spacing: 7, angle: 12 });
  });
});

describe("fill", () => {
  it("leaves the lightest band as paper by default", async () => {
    const out = await run([band(1, 0), band(2, 12)]);
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((f) => f.properties.level === 2)).toBe(true);
  });
  it("cumulative cross-hatch adds lighter bands' lines to darker bands", async () => {
    const plain = (await run([band(2, 0), band(3, 12)])).filter((f) => f.properties.level === 3).length;
    const cum = (await run([band(2, 0), band(3, 12)], { cumulative: true })).filter((f) => f.properties.level === 3).length;
    expect(cum).toBeGreaterThan(plain);
  });
  it("dots instead of lines", async () => {
    const out = await run([band(3, 0)], { kind: "dots" });
    expect(out.length).toBeGreaterThan(4);
    expect(out.every((f) => f.geometry.type === "LineString")).toBe(true);
  });
  it("keeps outlines when asked, and passes contour lines through", async () => {
    const line: GeoFeature = { type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [5, 5]] }, properties: { level: 1 } };
    const out = await run([band(2, 0), line], { outline: true });
    expect(out).toContainEqual(line);
    expect(out.some((f) => f.geometry.type === "Polygon")).toBe(true);
  });
  it("copes with a huge number of tiny bands (speckled images)", async () => {
    const many = Array.from({ length: 200000 }, (_, i): GeoFeature => ({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [rect(i % 400, Math.floor(i / 400) * 0.01, 0.05, 0.005)] },
      properties: { level: (i % 3) + 1 },
    }));
    await expect(run(many)).resolves.toBeDefined();
  });
});


const cell = (tone: number, x = 0, y = 0, size = 10): GeoFeature => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [rect(x, y, size, size)] },
  properties: { tone, col: 0, row: 0 },
});

describe("shapes", () => {
  it("shapeTone reads the band's tone range, then tone, then level/count", () => {
    const f = (properties: Record<string, unknown>): GeoFeature => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [rect(0, 0, 1, 1)] }, properties });
    expect(shapeTone(f({ toneLo: 0.2, toneHi: 0.4, tone: 0.9, level: 1 }), 4)).toBeCloseTo(0.3);
    expect(shapeTone(f({ tone: 0.7, level: 1 }), 4)).toBe(0.7);
    expect(shapeTone(f({ level: 2 }), 4)).toBe(0.5);
  });
  it("shapeBands keeps Bands' own levels", () => {
    const { levelOf, count } = shapeBands([band(1, 0), band(3, 12)]);
    expect(count).toBe(3);
    expect(levelOf(band(3, 12))).toBe(3);
  });
  it("shapeBands puts shapes without a level into 5 even darkness bands", () => {
    const cs = [0.1, 0.3, 0.5, 0.7, 0.9, 1, 0].map((t) => cell(t));
    const { levelOf, count } = shapeBands(cs);
    expect(count).toBe(FALLBACK_BANDS);
    expect(cs.map(levelOf)).toEqual([1, 2, 3, 4, 5, 5, 1]);
  });
});

describe("fill on Grid cells", () => {
  it("a mosaic square gets lines (not a blank page)", async () => {
    const out = await run([cell(0.7)]);
    expect(out.filter((f) => f.geometry.type === "LineString").length).toBeGreaterThan(0);
  });
  it("continuous-tone cells: no throw, darker squares get more lines", async () => {
    const cs = Array.from({ length: 300 }, (_, i) => cell(i / 300, (i % 20) * 10, Math.floor(i / 20) * 10));
    const out = await run(cs, { skipLightest: false });
    const linesIn = (x: number, y: number) => out.filter((f) => { const [p] = f.geometry.coordinates as Position[]; return p![0] >= x && p![0] <= x + 10 && p![1] >= y && p![1] <= y + 10; }).length;
    // i = 299 is darkest (x 190, y 140); i = 90 is tone 0.3 (x 100, y 40).
    expect(linesIn(190, 140)).toBeGreaterThan(linesIn(100, 40));
  });
});

describe("line up with each shape", () => {
  it("shapeCentre is the outer ring's bounding-box centre", () => {
    expect(shapeCentre([rect(2, 4, 6, 2)])).toEqual([5, 5]);
  });
  it("alignToShape centres the lattice in each square", async () => {
    // 1.5 mm cell from 0.25: paper grid at spacing ≥ 1 vs one centred line.
    const sq: GeoFeature = { type: "Feature", geometry: { type: "Polygon", coordinates: [rect(0.25, 0.25, 1.5, 1.5)] }, properties: { tone: 1 } };
    const out = await run([sq], { alignToShape: true, angle: 0, minSpacing: 2, maxSpacing: 2, skipLightest: false });
    const ys = out.filter((f) => f.geometry.type === "LineString").map((f) => (f.geometry.coordinates as Position[])[0]![1]);
    expect(ys).toEqual([1]);
  });
});

describe("fill v3 textures", () => {
  it("single dot: one path per cell", async () => {
    const out = await run([cell(0.5)], { kind: "single", skipLightest: false });
    expect(out).toHaveLength(1);
  });
  it("solid on a band: outline plus a dense hatch", async () => {
    const out = await run([band(3, 0)], { kind: "solid" });
    expect(out.length).toBe(2);
    expect((out[1]!.geometry.coordinates as Position[]).length).toBeGreaterThan(20);
    const first = out[0]!.geometry.coordinates as Position[];
    expect(first[0]).toEqual(first[first.length - 1]);
  });
  it("solid takes the layer's pen width, 0.5 mm when the ink has none", async () => {
    const noWidth = { ...ink, widthMm: undefined } as unknown as Ink;
    const c2: StepContext = { ...ctx, inkFor: () => noWidth };
    const res = (await applyStep(fill, geo([band(3, 0)]), { params: { ...P, kind: "solid", angle: 0 } }, c2)) as Geometry;
    const ys = [...new Set(res.layers[0]!.features.features.slice(1).flatMap((f) => (f.geometry.coordinates as Position[]).map((p) => +p[1].toFixed(6))))].sort((a, b) => a - b);
    expect(ys[1]! - ys[0]!).toBeCloseTo(0.4);
  });
  it("v2 and v3 recipes migrate unchanged, and a v3 Solid recipe is told about the inset", () => {
    expect(fill.migrate!(P, 2).params).toEqual(P);
    expect(fill.migrate!(P, 3).params).toEqual(P);
    expect(fill.migrate!({ ...P, kind: "solid" }, 3).note).toMatch(/half a pen inside/);
  });
});

describe("a texture per band (#119)", () => {
  const at = (out: GeoFeature[], level: number) => out.filter((f) => f.properties.level === level);
  it("bandTexture falls back to kind", () => {
    const p = { ...P, kind: "lines", overrides: { "5": { texture: "solid" } } };
    expect(bandTexture(3, p)).toBe("lines");
    expect(bandTexture(5, p)).toBe("solid");
  });
  it("a solid band among lines", async () => {
    const shapes = [band(2, 0), band(3, 12)];
    const mixed = await run(shapes, { overrides: { "3": { texture: "solid" } } });
    expect(at(mixed, 3)).toEqual(at(await run(shapes, { kind: "solid" }), 3));
    expect(at(mixed, 2)).toEqual(at(await run(shapes), 2));
  });
  it("paper band draws nothing but its outline", async () => {
    const out = await run([band(2, 0), band(3, 12)], { outline: true, overrides: { "3": { texture: "paper" } } });
    expect(at(out, 3).map((f) => f.geometry.type)).toEqual(["Polygon"]);
    expect(at(out, 2).length).toBeGreaterThan(1);
  });
  it("band 1 row wins over skipLightest", async () => {
    const out = await run([band(1, 0), band(2, 12)], { skipLightest: true, overrides: { "1": { texture: "dots" } } });
    expect(at(out, 1).length).toBeGreaterThan(0);
  });
  it("cumulative skips non-stackable lighter bands", async () => {
    const b = (level: number) => band(level, 12 * level, 4);
    const withSolid2 = await run([b(2), b(3), b(4)], { cumulative: true, overrides: { "2": { texture: "solid" } } });
    const without2 = await run([b(3), b(4)], { cumulative: true });
    expect(at(withSolid2, 4)).toEqual(at(without2, 4));
    expect(at(withSolid2, 4).length).toBeGreaterThan(at(await run([b(4)]), 4).length);
  });
  it("cumulative draws each lighter band in its own texture", async () => {
    const b = (level: number) => band(level, 12 * level, 4);
    const dots3 = await run([b(3), b(4)], { cumulative: true, overrides: { "3": { texture: "dots" } } });
    const lines3 = await run([b(3), b(4)], { cumulative: true });
    expect(at(dots3, 4).length).toBeGreaterThan(at(lines3, 4).length);
  });
  it("row for a missing band is harmless", async () => {
    const shapes = [band(2, 0), band(3, 12)];
    expect(await run(shapes, { overrides: { "9": { texture: "solid" } } })).toEqual(await run(shapes, { overrides: {} }));
  });
  it("v4 recipes migrate unchanged", () => {
    const m = fill.migrate!(P, 4);
    expect(m.params).toEqual(P);
    expect(m.note).toMatch(/^Fill can now use a different texture per band; nothing changes for this recipe\./);
  });
  it("a v4 Solid recipe's hidden per-band angle is dropped, so it draws as before", async () => {
    const v4 = { ...P, kind: "solid", overrides: { "3": { angle: 0 }, "2": { angle: 10, spacing: 2 } } };
    const m = fill.migrate!(v4, 4);
    expect(m.params.overrides).toEqual({ "2": { spacing: 2 } });
    const shapes = [band(2, 0), band(3, 12)];
    expect(await run(shapes, m.params as typeof P)).toEqual(await run(shapes, { kind: "solid" }));
  });
  it("a v3 Solid recipe gets every upgrade: the inset note, the per-band note and the hidden angle dropped", () => {
    const m = fill.migrate!({ ...P, kind: "solid", overrides: { "3": { angle: 0 } } }, 3);
    expect(m.params.overrides).toEqual({});
    expect(m.note).toMatch(/half a pen inside/);
    expect(m.note).toMatch(/texture per band/);
  });
  it("a v4 Lines recipe keeps its per-band angles", () => {
    const v4 = { ...P, kind: "lines", overrides: { "3": { angle: 0 } } };
    expect(fill.migrate!(v4, 4).params).toEqual(v4);
  });
  it("the table shows for every kind, and Dot size shows when a band uses dots", () => {
    expect("visibleWhen" in fill.params.overrides).toBe(false);
    expect(isVisible(fill.params, "dotSize", { ...P, kind: "lines", overrides: { "2": { texture: "dots" } } })).toBe(true);
    expect(isVisible(fill.params, "dotSize", { ...P, kind: "lines" })).toBe(false);
  });
});

describe("dither and stipple textures (#120)", () => {
  const square = (x: number, size: number, tone: number): GeoFeature => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [rect(x, 0, size, size)] }, properties: { tone } });
  const inSquare = (p: Position, x: number, size: number) => p[0] >= x && p[0] <= x + size && p[1] >= 0 && p[1] <= size;
  const at = (out: GeoFeature[], level: number) => out.filter((f) => f.properties.level === level);
  const coords = (f: GeoFeature) => (f.geometry as { coordinates: Position[] }).coordinates;
  it("v5 recipes migrate unchanged with the dither note", () => {
    const m = fill.migrate!(P, 5);
    expect(m.params).toEqual(P);
    expect(m.note).toMatch(/^Fill can now dither or stipple inside shapes; nothing changes for this recipe\./);
  });
  it("fill with dither: a flat 50% square inks half its cells as discs", async () => {
    const out = await run([square(0, 8, 0.5)], { kind: "dither", ditherMethod: "bayer4", ditherCell: 1 });
    expect(out.length).toBe(32);
    for (const f of out) {
      expect(f.geometry.type).toBe("LineString");
      expect(inSquare(coords(f)[0]!, 0, 8)).toBe(true);
    }
  });
  it("fill with stipple puts taps inside the shape", async () => {
    const out = await run([square(0, 10, 0.6)], { kind: "stipple" });
    expect(out.length).toBeGreaterThan(10);
    for (const f of out) {
      const [a, b] = coords(f);
      expect(a).toEqual(b);
      expect(inSquare(a!, 0, 10)).toBe(true);
    }
  });
  it("a dither band among lines (per-band row)", async () => {
    const shapes = [band(2, 0), band(3, 12)];
    const mixed = await run(shapes, { overrides: { "3": { texture: "dither" } } });
    expect(at(mixed, 3)).toEqual(at(await run(shapes, { kind: "dither" }), 3));
    expect(at(mixed, 2)).toEqual(at(await run(shapes), 2));
  });
  it("band 1 with a dither row is drawn even when skipLightest is on", async () => {
    const out = await run([band(1, 0), band(2, 12)], { skipLightest: true, overrides: { "1": { texture: "dither" } } });
    expect(at(out, 1).length).toBeGreaterThan(0);
  });
  it("cumulative: a dither band adds nothing to darker line bands", async () => {
    const b = (level: number) => band(level, 12 * level, 4);
    const dither2 = await run([b(2), b(3)], { cumulative: true, overrides: { "2": { texture: "dither" } } });
    const paper2 = await run([b(2), b(3)], { cumulative: true, overrides: { "2": { texture: "paper" } } });
    expect(at(dither2, 3)).toEqual(at(paper2, 3));
  });
  it("lined up: two identical squares get different stipple scatters", async () => {
    const out = await run([square(0, 10, 0.6), square(20, 10, 0.6)], { kind: "stipple", alignToShape: true });
    const rel = (x: number) => out.map((f) => coords(f)[0]!).filter((p) => inSquare(p, x, 10)).map((p) => `${(p[0] - x).toFixed(3)},${p[1].toFixed(3)}`).sort();
    expect(rel(0).length).toBeGreaterThan(0);
    expect(rel(0)).not.toEqual(rel(20));
  });
  it("a layer with no polygons passes through unchanged with kind dither", async () => {
    const lineOnly: GeoFeature = { type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [5, 5]] }, properties: {} };
    expect(await run([lineOnly], { kind: "dither" })).toEqual([lineOnly]);
  });
  it("a tiny stipple spacing over a big shape warns and stops at the dot cap", async () => {
    const warnings: string[] = [];
    await applyStep(fill, geo([square(0, 200, 1)]), { params: { ...P, kind: "stipple", stippleSpacing: 0.3, stippleRounds: 0 } }, { ...ctx, warn: (m) => warnings.push(m) });
    expect(warnings.some((w) => w.includes("Stopped at") && w.includes("Stipple spacing"))).toBe(true);
  });
  it("lined up: the dot cap holds for the whole layer, with one warning", async () => {
    const many: GeoFeature[] = Array.from({ length: 100 }, (_, i) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [rect((i % 10) * 20, Math.floor(i / 10) * 20, 20, 20)] }, properties: { tone: 1 } }));
    const warnings: string[] = [];
    const out = (await applyStep(fill, geo(many), { params: { ...P, kind: "stipple", stippleSpacing: 0.3, stippleRounds: 0, alignToShape: true } }, { ...ctx, warn: (m) => warnings.push(m) })) as Geometry;
    expect(out.layers[0]!.features.features.length).toBeLessThanOrEqual(63000);
    expect(warnings.filter((w) => w.includes("Stopped at")).length).toBe(1);
  }, 30000);
  it("Dither method shows only when a band uses dither", () => {
    expect(isVisible(fill.params, "ditherMethod", { ...P, kind: "lines", overrides: {} })).toBe(false);
    expect(isVisible(fill.params, "ditherMethod", { ...P, kind: "lines", overrides: { "2": { texture: "dither" } } })).toBe(true);
  });
  const warnRun = async (features: GeoFeature[], params: Partial<typeof P>) => {
    const warnings: string[] = [];
    await applyStep(fill, geo(features), { params: { ...P, ...params } }, { ...ctx, warn: (m) => warnings.push(m) });
    return warnings;
  };
  it("warns when squares are too small for the dither cell", async () => {
    const tiny = Array.from({ length: 10 }, (_, i) => square(i * 2, 1, 0.5));
    const w = await warnRun(tiny, { kind: "dither", ditherCell: 2 });
    expect(w.length).toBe(1);
    expect(w[0]).toMatch(/^10 of 10 shapes are too small for a 2 mm dither cell/);
  });
  it("no warning for big squares", async () => {
    expect(await warnRun([square(0, 10, 0.5), square(12, 10, 0.5)], { kind: "dither", ditherCell: 1 })).toEqual([]);
  });
});

describe("mixed by tone (#216)", () => {
  const M = { ...P, kind: "mixed" };
  const at = (out: GeoFeature[], level: number) => out.filter((f) => f.properties.level === level);
  const coords = (f: GeoFeature) => (f.geometry as { coordinates: Position[] }).coordinates;
  it("is version 7; v6 recipes migrate unchanged with a Mixed by tone note", () => {
    expect(fill.version).toBe(7);
    const m = fill.migrate!(P, 6);
    expect(m.params).toEqual(P);
    expect(m.note).toContain("Mixed by tone");
  });
  it("Mixed by tone is listed first, and Texture by tone comes right after Fill with", () => {
    expect(fill.params.kind.options[0]).toEqual({ value: "mixed", label: "Mixed by tone" });
    const names = Object.keys(fill.params);
    expect(names.indexOf("textureRanges")).toBe(names.indexOf("kind") + 1);
    expect(fill.params.textureRanges.label).toBe("Texture by tone");
    expect(fill.params.textureRanges.default).toEqual([
      { to: 0.15, value: "paper" },
      { to: 0.45, value: "stipple" },
      { to: 0.8, value: "lines" },
      { to: 1, value: "solid" },
    ]);
  });
  it("shapeTexture follows the shape's tone under mixed, and a table row does not win", () => {
    expect([0.1, 0.3, 0.6, 0.95].map((t) => shapeTexture(2, t, M))).toEqual(["paper", "stipple", "lines", "solid"]);
    const rows = { ...M, overrides: { "2": { texture: "dots" } } };
    expect(shapeTexture(2, 0.6, rows)).toBe("lines");
  });
  it("shapeTexture outside mixed behaves as bandTexture", () => {
    const p = { ...P, kind: "lines", overrides: { "2": { texture: "dots" } } };
    expect(shapeTexture(2, 0.6, p)).toBe("dots");
    expect(shapeTexture(3, 0.6, p)).toBe("lines");
  });
  it("the band count doesn't matter: textures stay with their tones", async () => {
    const params = { ...M, textureRanges: [{ to: 0.5, value: "paper" }, { to: 1, value: "lines" }] };
    const b = (level: number, count: number) => band(level, 12 * level, count);
    const three = await run([1, 2, 3].map((l) => b(l, 3)), params);
    expect([1, 2, 3].map((l) => at(three, l).length > 0)).toEqual([false, true, true]);
    const six = await run([1, 2, 3, 4, 5, 6].map((l) => b(l, 6)), params);
    expect([1, 2, 3, 4, 5, 6].map((l) => at(six, l).length > 0)).toEqual([false, false, false, true, true, true]);
  });
  it("Grid cells take the texture of their own tone", async () => {
    const out = await run([cell(0.1, 0), cell(0.3, 20), cell(0.9, 40)], M);
    const inCell = (x: number) => out.filter((f) => { const p = coords(f)[0]!; return p[0] >= x && p[0] <= x + 10; });
    expect(inCell(0)).toEqual([]);
    const stipple = inCell(20);
    expect(stipple.length).toBeGreaterThan(0);
    for (const f of stipple) expect(coords(f)[0]).toEqual(coords(f)[1]);
    const solidPaths = inCell(40);
    expect(solidPaths.length).toBeGreaterThan(0);
    // Solid: its inset outline, then the dense zigzag.
    expect(Math.max(...solidPaths.map((f) => coords(f).length))).toBeGreaterThan(20);
  });
  it("ignores Leave the lightest band as paper: a band 1 in a Lines range is drawn", async () => {
    const out = await run([band(1, 0), band(2, 12)], { ...M, skipLightest: true, textureRanges: [{ to: 1, value: "lines" }] });
    expect(at(out, 1).length).toBeGreaterThan(0);
  });
  it("ignores cross-hatch: no lighter bands' lines are added", async () => {
    const params = { ...M, textureRanges: [{ to: 1, value: "lines" }] };
    const shapes = [band(2, 0), band(3, 12)];
    const cum = await run(shapes, { ...params, cumulative: true });
    const plain = await run(shapes, { ...params, cumulative: false });
    expect(at(cum, 3).length).toBe(at(plain, 3).length);
  });
  it("shows the settings of the textures in its ranges, and hides cross-hatch and leave-lightest", () => {
    const vis = (name: string) => isVisible(fill.params, name, M);
    expect(["textureRanges", "stippleSpacing", "minSpacing"].map(vis)).toEqual([true, true, true]);
    expect(["ditherCell", "cumulative", "skipLightest", "largestDot"].map(vis)).toEqual([false, false, false, false]);
    expect(isVisible(fill.params, "textureRanges", P)).toBe(false);
    expect(isVisible(fill.params, "skipLightest", P)).toBe(true);
  });
  it("a leftover Per-band Texture row doesn't reveal settings Mixed ignores", () => {
    const stale = { ...M, overrides: { "2": { texture: "lines" }, "3": { texture: "dither" } } };
    expect(["cumulative", "ditherCell", "ditherMethod"].map((n) => isVisible(fill.params, n, stale))).toEqual([false, false, false]);
  });
});

import { describe, expect, it } from "vitest";
import type { Position } from "../src/index.ts";
import {
  buildCellMap, CellIndex, cellDitherColour, cellDitherColourOnMap, diffusePriority, geometricKernel, linearRgbFromImage,
  paintCertainty, paletteQuantise, parsePalette, PATTERNS, TILINGS, squareGrid, srgbToLinear,
  type CellDitherOptions, type CellFamily, type CellMap, type CellOrder,
} from "../src/index.ts";

const frame = { xMm: 0, yMm: 0, widthMm: 40, heightMm: 40 };
const grid = { width: 200, height: 200, frame };
const base: CellDitherOptions = { family: "hex", cellMm: 1, relax: 8, seed: 1, kernel: "geometric", spread: 1, angleDeg: 0, serpentine: true, order: "scan", shareByArea: false };
const ORDERS: CellOrder[] = ["scan", "hilbert", "priority"];

/** Flat linear RGB over the 200×200 grid. */
function flatRgb(r: number, g: number, b: number): Float64Array {
  const out = new Float64Array(200 * 200 * 3);
  for (let i = 0; i < out.length; i += 3) { out[i] = r; out[i + 1] = g; out[i + 2] = b; }
  return out;
}

/** Fully saturated hues left to right, dark to light top to bottom, in linear RGB. */
function hueRamp(): Float64Array {
  const out = new Float64Array(200 * 200 * 3);
  for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) {
    const h = (x / 200) * 6, k = Math.floor(h), f = h - k, v = (y + 1) / 200;
    const rgb = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][k]!;
    for (let c = 0; c < 3; c++) out[(y * 200 + x) * 3 + c] = rgb[c]! * v;
  }
  return out;
}

const expectListed = (assignment: Int32Array, count: number) => {
  for (const a of assignment) { expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThan(count); }
};

describe("cellDitherColour", () => {
  it("flat in-between colour under two paints mixes in linear RGB", () => {
    const paints = parsePalette("#ff0000, #000000");
    for (const order of ORDERS) {
      const { map, assignment } = cellDitherColour(flatRgb(0.5, 0.1, 0.1), grid, { ...base, order }, paints);
      let red = 0, area = 0;
      for (let i = 0; i < assignment.length; i++) { if (assignment[i] === 0) red += map.areas[i]!; area += map.areas[i]!; }
      expect(Math.abs(red / area - 0.5), `${order}: red share ${red / area}`).toBeLessThan(0.02);
    }
  });

  it("returns the raw mean as target, not the colour the paints can reach", () => {
    const { target } = cellDitherColour(flatRgb(0.5, 0.1, 0.1), grid, base, parsePalette("#ff0000, #000000"));
    for (let at = 0; at < target.length; at += 3) {
      expect(target[at]).toBeCloseTo(0.5, 9); expect(target[at + 1]).toBeCloseTo(0.1, 9); expect(target[at + 2]).toBeCloseTo(0.1, 9);
    }
  });

  it("a target equal to a paint gives that paint everywhere", () => {
    const paints = parsePalette("#c8102e, #ffffff, #000000");
    const [r, g, b] = paints[0]!.linear;
    for (const order of ORDERS) {
      const { assignment } = cellDitherColour(flatRgb(r, g, b), grid, { ...base, order }, paints);
      expect(assignment.every((a) => a === 0), order).toBe(true);
    }
  });

  it("colour dithering on every new family assigns only listed paints", () => {
    const paints = parsePalette("#ffffff white, #000000 black, #ff0000 red");
    const rgb = hueRamp();
    const runs: Array<[string, Partial<CellDitherOptions>]> = [
      ...PATTERNS.map((p): [string, Partial<CellDitherOptions>] => [`pattern ${p.name}`, { family: "pattern", pattern: p.name, cellMm: 2 }]),
      ["moire rings", { family: "moire", moire: { spacingMm: 1 } }],
      ["moire lines + third", { family: "moire", moire: { cross: "lines", spacingMm: 1, spacingBMm: 1.5, c: [50, 20] } }],
      ["dots", { family: "dots", cellMm: 2 }],
      ...TILINGS.map(({ name }): [string, Partial<CellDitherOptions>] => [`tiling ${name}`, { family: "tiling", tiling: name, cellMm: 2 }]),
    ];
    for (const [label, o] of runs) {
      const { map, target, assignment } = cellDitherColour(rgb, grid, { ...base, ...o }, paints);
      expect(map.polygons.length, label).toBeGreaterThan(10);
      expect(target.length, label).toBe(map.polygons.length * 3);
      expectListed(assignment, paints.length);
      expect(new Set(assignment).size, `${label}: uses more than one paint`).toBeGreaterThan(1);
    }
  });

  it("every family and a custom map give only listed paints", () => {
    const paints = parsePalette("#f4f1ea white, #1d1d1b black, #c8102e red, #1f5aa6 blue");
    const rgb = hueRamp();
    for (const family of ["square", "hex", "triangle", "voronoi"] as CellFamily[]) {
      for (const order of ORDERS) {
        const { map, target, assignment } = cellDitherColour(rgb, grid, { ...base, family, cellMm: 2, order }, paints);
        expect(target.length).toBe(map.polygons.length * 3);
        expectListed(assignment, paints.length);
      }
    }
    const custom = squareGrid(frame, 2);
    for (const order of ORDERS) {
      const { map, assignment } = cellDitherColourOnMap(rgb, grid, custom, { ...base, family: "custom", order }, paints);
      expect(map).toBe(custom);
      expectListed(assignment, paints.length);
    }
  });

  it("square offset kernels take a palette too", () => {
    const paints = parsePalette("#ffffff, #000000, #c8102e");
    for (const kernel of ["floyd-steinberg", "atkinson"] as const) {
      const { assignment } = cellDitherColour(hueRamp(), grid, { ...base, family: "square", cellMm: 2, kernel }, paints);
      expectListed(assignment, paints.length);
    }
  });

  /** Area-weighted share per paint and area-weighted mean linear RGB of the chosen paints. */
  function summary(map: CellMap, assignment: Int32Array, paints: ReturnType<typeof parsePalette>) {
    const share = new Float64Array(paints.length), mean = new Float64Array(3);
    let area = 0;
    for (let i = 0; i < assignment.length; i++) {
      const a = map.areas[i]!, p = paints[assignment[i]!]!;
      share[assignment[i]!]! += a; area += a;
      for (let c = 0; c < 3; c++) mean[c]! += a * p.linear[c]!;
    }
    return { share: Array.from(share, (s) => s / area), mean: Array.from(mean, (m) => m / area) };
  }

  const GREY_PALETTES = [["white, black, red", "#ffffff, #000000, #ff0000"], ["the help palette", "#f4f1ea white, #1d1d1b black, #c8102e red"]] as const;

  /** Flat sRGB ½ grey under `text`: red share < 2% and area-weighted mean within 0.02 of the grey, per family and order. */
  function expectGreyKept(text: string, families: CellFamily[], orders: CellOrder[]) {
    const paints = parsePalette(text), g = srgbToLinear(0.5);
    for (const family of families) {
      for (const order of orders) {
        const { map, assignment } = cellDitherColour(flatRgb(g, g, g), grid, { ...base, family, order }, paints);
        const { share, mean } = summary(map, assignment, paints);
        expect(share[2], `${family} ${order}: red share`).toBeLessThan(0.02);
        for (let c = 0; c < 3; c++) expect(Math.abs(mean[c]! - g), `${family} ${order}: mean channel ${c} = ${mean[c]}`).toBeLessThan(0.02);
      }
    }
  }

  for (const [label, text] of GREY_PALETTES) {
    it(`flat grey under ${label}, scan order, uses almost no red and keeps the mean`, () => {
      expectGreyKept(text, ["square", "hex"], ["scan"]);
    });

    if (label === "white, black, red") {
      it(`flat grey under ${label} keeps the mean in every family and order`, () => {
        expectGreyKept(text, ["square", "hex", "voronoi"], ORDERS);
      });
    } else {
      // Known open: with linear-RGB matching (ADR 0017) a warm white leaves red nearer than white or black to the
      // midtones the running error passes through, so Hilbert and priority order still give 3-4.5% red (OKLab gave
      // 6-44%). A paint the target's mix doesn't need should not be chosen (MBVC, Shaked et al. 1996); then make
      // this a plain `it`.
      it.fails(`flat grey under ${label} keeps the mean in every family and order (open: MBVC)`, () => {
        expectGreyKept(text, ["square", "hex", "voronoi"], ORDERS);
      });
    }
  }

  it("flat grey under the help palette stays within 5% red and 0.03 of the mean in every family and order", () => {
    const paints = parsePalette(GREY_PALETTES[1][1]), g = srgbToLinear(0.5);
    for (const family of ["square", "hex", "voronoi"] as CellFamily[]) {
      for (const order of ORDERS) {
        const { map, assignment } = cellDitherColour(flatRgb(g, g, g), grid, { ...base, family, order }, paints);
        const { share, mean } = summary(map, assignment, paints);
        expect(share[2], `${family} ${order}: red share`).toBeLessThan(0.05);
        for (let c = 0; c < 3; c++) expect(Math.abs(mean[c]! - g), `${family} ${order}: mean channel ${c}`).toBeLessThan(0.03);
      }
    }
  });

  it("matches on the running colour as it is, outside 0..1, with no NaN and a valid paint", () => {
    const paints = parsePalette("#ffffff, #000000, #ff0000"), q = paletteQuantise(paints), cert = paintCertainty(paints);
    const chosen = new Float64Array(3);
    for (const v of [[-3, 5, -1], [2, 2, 2], [-1, -1, -1], [0.5, -0.4, -0.4]]) {
      const index = q(Float64Array.from(v), 0, chosen);
      expect(index).toBeGreaterThanOrEqual(0); expect(index).toBeLessThan(3);
      expect(Number.isFinite(cert(Float64Array.from(v), 0)), `${v}`).toBe(true);
    }
  });

  it("a hue ramp under two greys (targets far outside the paints' hull) assigns listed paints", () => {
    const paints = parsePalette("#808080, #ffffff");
    for (const family of ["square", "hex", "voronoi"] as CellFamily[]) {
      for (const order of ORDERS) {
        const { assignment } = cellDitherColour(hueRamp(), grid, { ...base, family, cellMm: 2, order }, paints);
        expectListed(assignment, paints.length);
      }
    }
  });
});

describe("diffusePriority over 3 channels through the fallback", () => {
  /** 20×20 unit squares 0.1 mm apart: no cell touches another, so every hand-off goes through the fallback. */
  function islands(): CellMap {
    const polys: Position[][] = [];
    for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) {
      const x = c * 1.1, y = r * 1.1;
      polys.push([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]);
    }
    return buildCellMap(polys, { xMm: 0, yMm: 0, widthMm: 22, heightMm: 22 });
  }

  it("conserves area-weighted error per channel, bar the last cell's", () => {
    const m = islands(), n = m.polygons.length, paints = parsePalette("#ffffff, #000000, #c8102e, #1f5aa6");
    const target = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { target[i * 3] = 0.3 + 0.4 * ((i * 7) % 11) / 11; target[i * 3 + 1] = 0.2; target[i * 3 + 2] = 0.6 * (i % 5) / 5; }
    const q = paletteQuantise(paints), chosenOf: number[][] = [];
    let last = [0, 0, 0];
    const quantise = (v: Float64Array, at: number, chosen: Float64Array) => {
      const index = q(v, at, chosen);
      chosenOf[at / 3] = [...chosen];
      last = [0, 1, 2].map((c) => v[at + c]! - chosen[c]!);
      return index;
    };
    const k = geometricKernel(m, 0, { forwardBias: 0 });
    let fallbacks = 0;
    const spy = new CellIndex(m), nearest = spy.nearestUnvisited.bind(spy);
    spy.nearestUnvisited = (i, visited, count) => (fallbacks++, nearest(i, visited, count));
    const out = diffusePriority(m, target, k, quantise, 1, { fallback: spy }, 3, paintCertainty(paints));
    expect(fallbacks).toBeGreaterThan(n / 2);
    expectListed(out, paints.length);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += m.areas[i]! * (target[i * 3 + c]! - chosenOf[i]![c]!);
      expect(sum, `channel ${c}`).toBeCloseTo(m.areas[0]! * last[c]!, 9);
    }
  });
});

describe("linearRgbFromImage", () => {
  it("decodes sRGB to linear, 3 per pixel, from 1, 3 or 4 channels", () => {
    const enc = [0, 0.5, 1];
    expect(Array.from(linearRgbFromImage({ width: 1, height: 1, channels: 3, data: Float32Array.from(enc) }))).toEqual(enc.map((x) => srgbToLinear(Math.fround(x))));
    expect(Array.from(linearRgbFromImage({ width: 1, height: 1, channels: 4, data: Float32Array.of(0, 0.5, 1, 0.2) }))).toEqual(enc.map((x) => srgbToLinear(Math.fround(x))));
    const g = srgbToLinear(Math.fround(0.25));
    expect(Array.from(linearRgbFromImage({ width: 2, height: 1, channels: 1, data: Float32Array.of(0.25, 0.25) }))).toEqual([g, g, g, g, g, g]);
  });
});

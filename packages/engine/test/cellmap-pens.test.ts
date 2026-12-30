import { describe, expect, it } from "vitest";
import { hatchColour, hexOf, linearToSrgb, penPaint, suggestPens, type CellMark, type RawImage } from "../src/index.ts";

const grey = (v: number): [number, number, number] => [v, v, v];
const greyHex = (v: number) => hexOf(grey(v));
/** A picture of these linear RGB colours, one row of 50 pixels each. */
const picture = (...colours: Array<[number, number, number]>): RawImage => ({
  width: 50, height: colours.length, channels: 3,
  data: Float32Array.from(colours.flatMap((c) => Array.from({ length: 50 }, () => c.map(linearToSrgb)).flat())),
});
const pen = (id: string, color: string, widthMm = 0.4) => ({ id, name: id, color, widthMm });
const lines = (spacingMm: number): CellMark => ({ kind: "lines", spacingMm });
const solid: CellMark = { kind: "solid" };
const paper = penPaint({ name: "Paper", color: "#ffffff", widthMm: 0 }, "#ffffff", solid);
const suggest = (img: RawImage, pens: Array<ReturnType<typeof pen> & { tip?: { widthMm: number; angleDeg: number } }>, mark: CellMark, n: number) =>
  suggestPens(img, pens.map((p) => ({ id: p.id, paint: penPaint(p, "#ffffff", mark) })), paper, n);

describe("the colour of a hatched cell", () => {
  it("is coverage × ink + the rest × paper, in linear light", () => {
    expect(hatchColour(grey(0), grey(1), 0.4, 0.8)[0]).toBeCloseTo(0.5, 6);
    expect(hatchColour(grey(0), grey(1), 0.4, 1.2)[0]).toBeCloseTo(0.6667, 4);
    expect(hatchColour(grey(0.5), grey(1), 0.4, 0.8)[0]).toBeCloseTo(0.75, 6);
    expect(hatchColour(grey(0.5), grey(1), 0.4, 1.2)[0]).toBeCloseTo(0.8333, 4);
  });
  it("is the ink itself once the lines touch", () => {
    expect(hatchColour(grey(0.2), grey(1), 0.8, 0.6)).toEqual(grey(0.2));
  });
  it("is not predicted for a chisel tip: its own colour stands in, and says so", () => {
    const p = penPaint({ ...pen("c", "#000000"), tip: { widthMm: 3, angleDeg: 45 } }, "#ffffff", lines(0.8));
    expect([p.hex, p.predicted]).toEqual(["#000000", false]);
    expect(penPaint(pen("r", "#000000"), "#ffffff", lines(0.8)).predicted).toBe(true);
    expect(penPaint(pen("r", "#000000"), "#ffffff", solid).predicted).toBe(false);
  });
});

describe("suggestPens", () => {
  const black = pen("black", "#000000"), mid = pen("grey", greyHex(0.5));
  it("one pen for a mid grey: the grey one for solid cells, the black one for hatched", () => {
    const flat = picture(grey(0.5));
    for (const pens of [[black, mid], [mid, black]]) {
      expect(suggest(flat, pens, solid, 1).ids).toEqual(["grey"]);
      expect(suggest(flat, pens, lines(0.8), 1).ids).toEqual(["black"]);
    }
  });
  const colours = [pen("red", "#d02020"), pen("green", "#20a030"), pen("blue", "#2040c0"), pen("yellow", "#f0d020"), pen("black", "#101010")];
  const rgb = picture([0.63, 0.014, 0.014], [0.014, 0.35, 0.03], [0.014, 0.05, 0.53]);
  it("finds the pens a picture was made with, in library order", () => {
    expect(suggest(rgb, colours, solid, 3).ids).toEqual(["red", "green", "blue"]);
  });
  it("leaves out pens that don't help", () => {
    expect(suggest(picture(grey(0.5)), [mid, black, { ...black, id: "twin" }], solid, 3).ids).toEqual(["grey"]);
    expect(suggest(picture(grey(1)), colours, solid, 4).ids).toEqual([]);
  });
  it("a big library is searched a pen at a time, with the same answer every time", () => {
    const many = [...colours, ...Array.from({ length: 40 }, (_, i) => pen(`p${i}`, greyHex(0.3 + i / 100)))];
    const a = suggest(rgb, many, solid, 3);
    expect(a.ids).toEqual(["red", "green", "blue"]);
    expect(suggest(rgb, many, solid, 3)).toEqual(a);
  });
  it("says how much of the picture is darker than the pens can go", () => {
    const half = picture(grey(0.9), grey(0.05));
    expect(suggest(half, [black], lines(0.8), 1).darker).toBeCloseTo(0.5, 6);
    expect(suggest(half, [black], solid, 1).darker).toBe(0);
  });
  it("a grey picture (one channel) works too", () => {
    const g: RawImage = { width: 20, height: 1, channels: 1, data: new Float32Array(20).fill(linearToSrgb(0.5)) };
    expect(suggest(g, [black, mid], solid, 1).ids).toEqual(["grey"]);
  });
  it("answers in good time for a full library", () => {
    const noisy: RawImage = { width: 300, height: 200, channels: 3, data: Float32Array.from({ length: 180000 }, (_, i) => ((i * i * 7919 + i * 104729) % 65521) / 65521) };
    const t = performance.now();
    suggest(noisy, [...colours, ...Array.from({ length: 35 }, (_, i) => pen(`p${i}`, hexOf([(i % 5) / 5, (i % 7) / 7, (i % 3) / 3])))], lines(0.8), 8);
    expect(performance.now() - t).toBeLessThan(20000);
  });
});

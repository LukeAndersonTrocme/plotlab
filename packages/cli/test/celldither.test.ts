import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import { encodePng, squareGrid, type RawImage } from "@plotlab/engine";
import { cellDitherJson, codeVersionFrom, renderCells } from "../src/celldither.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const main = join(root, "packages", "cli", "src", "main.ts");
const grey = (w: number, h: number, v: number): RawImage => ({ width: w, height: h, channels: 1, data: new Float32Array(w * h).fill(v) });

describe("cellDitherJson", () => {
  it("writes one entry per cell with consistent counts", () => {
    const j = cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 });
    expect(j.step).toBe("cell-dither");
    expect(j.cells.length).toBeGreaterThan(0);
    expect(j.counts["0"] + j.counts["1"]).toBe(j.cells.length);
    expect(j.frame).toEqual({ xMm: 0, yMm: 0, widthMm: 20, heightMm: 10 });
    expect(j.cells.every((c) => Math.abs(c.target - 0.5) < 1e-6)).toBe(true);
  });
  it("describes the kernel constants and code version", () => {
    const j = cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2, spread: 80 });
    expect(j.kernelConstants).toEqual({ vertexContact: 0.25, forwardBias: 0.5, strength: 0.8, areaWeighted: false });
    expect(typeof j.codeVersion).toBe("string");
    expect(j.codeVersion.length).toBeGreaterThan(0);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, spread: 80 }).kernelConstants.strength).toBe(1);
  });
  it("reports forwardBias 0 for the hilbert and priority orders", () => {
    const j = cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2, order: "priority" });
    expect(j.params.order).toBe("priority");
    expect(j.kernelConstants.forwardBias).toBe(0);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, order: "hilbert" }).kernelConstants.forwardBias).toBe(0);
  });
  it("says whether the nearest-cells fallback was on, and mirrors shareByArea in the kernel constants", () => {
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }).fallback).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "floyd-steinberg", weights: "shape" }).fallback).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "floyd-steinberg" }).fallback).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "atkinson", weights: "shape" }).fallback).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "geometric" }).fallback).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, order: "hilbert" }).fallback).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "voronoi", cellMm: 2, shareByArea: true }).kernelConstants.areaWeighted).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "voronoi", cellMm: 2 }).kernelConstants.areaWeighted).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }).version).toBe(8);
  });
  it("refuses pens on the page: it has no page", () => {
    expect(() => cellDitherJson(grey(4, 4, 0.5), { use: "pens", pens: ["a"] })).toThrow(/no page/);
  });
  it("--width-mm scales the frame", () => {
    const j = cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }, 100);
    expect(j.frame).toEqual({ xMm: 0, yMm: 0, widthMm: 100, heightMm: 50 });
  });
  it("neighbour lists are symmetric", () => {
    const j = cellDitherJson(grey(20, 10, 0.3), { family: "voronoi", cellMm: 2 });
    j.cells.forEach((c, i) => c.neighbours.forEach((n) => expect(j.cells[n]!.neighbours).toContain(i)));
  });
});

describe("cellDitherJson ablation params", () => {
  it("weights none: threshold assignment, fallback reported false", () => {
    for (const [v, ink] of [[0.2, 1], [0.8, 0]] as const) {
      const j = cellDitherJson(grey(20, 10, v), { family: "hex", cellMm: 2, weights: "none" });
      expect(j.fallback).toBe(false);
      expect(j.params.weights).toBe("none");
      expect(j.cells.every((c) => c.ink === ink)).toBe(true);
    }
  });
  it("order warnsdorff runs and is reported", () => {
    const j = cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2, order: "warnsdorff" });
    expect(j.params.order).toBe("warnsdorff");
    expect(j.counts["0"] + j.counts["1"]).toBe(j.cells.length);
  });
  it("reports the diffusion settings, zeta as a fraction", () => {
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }).diffusion).toEqual({ weights: "edge", transfer: "mass", zeta: 0 });
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2, weights: "ak", transfer: "tone", zeta: 25 }).diffusion).toEqual({ weights: "ak", transfer: "tone", zeta: 0.25 });
  });
  it("linear tone changes the target of a colour image", () => {
    const rgb: RawImage = { width: 20, height: 10, channels: 3, data: new Float32Array(20 * 10 * 3).fill(0.5) };
    const a = cellDitherJson(rgb, { family: "hex", cellMm: 2 }), b = cellDitherJson(rgb, { family: "hex", cellMm: 2, linear: true });
    expect(a.cells[0]!.target).not.toBeCloseTo(b.cells[0]!.target, 3);
  });
  it("rejects bad weights, transfer and zeta, naming the param", () => {
    const img = grey(20, 10, 0.5);
    expect(() => cellDitherJson(img, { weights: "foo" })).toThrow(/weights:/);
    expect(() => cellDitherJson(img, { transfer: "foo" })).toThrow(/transfer:/);
    expect(() => cellDitherJson(img, { zeta: 150 })).toThrow(/zeta:/);
    expect(() => cellDitherJson(img, { zeta: -1 })).toThrow(/zeta:/);
  });
});

describe("plotlab celldither", () => {
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", main, ...args], { cwd: root, encoding: "utf8" });
  it("writes JSON from a PNG with repeatable --param", () => {
    const out = join(mkdtempSync(join(tmpdir(), "cd-")), "cd.json");
    const r = run(["celldither", "golden/fixtures/gradient.png", "-o", out, "--param", 'family="square"', "--param", "cellMm=4"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(readFileSync(out, "utf8"));
    expect(j.params.family).toBe("square");
    expect(j.cells.length).toBeGreaterThan(0);
  });
  it("--param order=warnsdorff runs and reports the order; weights=none gives fallback false", () => {
    const dir = mkdtempSync(join(tmpdir(), "cd-"));
    const a = run(["celldither", "golden/fixtures/gradient.png", "-o", join(dir, "a.json"), "--param", "order=warnsdorff", "--param", "cellMm=4"]);
    expect(a.status).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "a.json"), "utf8")).params.order).toBe("warnsdorff");
    const b = run(["celldither", "golden/fixtures/gradient.png", "-o", join(dir, "b.json"), "--param", "weights=none", "--param", "cellMm=4"]);
    expect(b.status).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "b.json"), "utf8")).fallback).toBe(false);
  });
  it("--param weights=foo exits 1 naming weights", () => {
    const r = run(["celldither", "golden/fixtures/gradient.png", "-o", join(tmpdir(), "x.json"), "--param", "weights=foo"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("weights:");
  });
  it("refuses a non-raster source", () => {
    const r = run(["celldither", "golden/fixtures/drawing.svg", "-o", join(tmpdir(), "x.json")]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("celldither needs a raster image");
  });
});

describe("renderCells", () => {
  it("renders a 2×2 square map", () => {
    const frame = { xMm: 0, yMm: 0, widthMm: 2, heightMm: 2 };
    const r = renderCells(squareGrid(frame, 1), [1, 0, 0, 1], frame, 4);
    expect([r.width, r.height]).toEqual([8, 8]);
    const at = (x: number, y: number) => r.data[y * 8 + x];
    expect([at(0, 0), at(3, 3), at(4, 0), at(7, 3), at(0, 4), at(3, 7), at(4, 4), at(7, 7)]).toEqual([0, 0, 255, 255, 255, 255, 0, 0]);
  });
});

describe("celldither --render", () => {
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", main, ...args], { cwd: root, encoding: "utf8" });
  const tmp = () => mkdtempSync(join(tmpdir(), "cd-"));
  it("render size follows ppmm, not the input", () => {
    const dir = tmp();
    const r = run(["celldither", "golden/fixtures/gradient.png", "-o", join(dir, "a.json"), "--width-mm", "60", "--render", join(dir, "a.png"), "--ppmm", "5", "--param", "cellMm=4"]);
    expect(r.status).toBe(0);
    const png = readFileSync(join(dir, "a.png"));
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
    const j = JSON.parse(readFileSync(join(dir, "a.json"), "utf8"));
    expect(j.render).toEqual({ path: join(dir, "a.png"), ppmm: 5, width: w, height: h, pxMm: [60 / w, j.frame.heightMm / h] });
    expect(w).toBe(300);
    expect(h).toBe(Math.round(22.5 * 5)); // gradient.png is 128×48 px, so 60 mm wide is 22.5 mm tall
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(0);
  });
  it("rejects ppmm 0 and 100", () => {
    for (const v of ["0", "100"]) {
      const dir = tmp();
      const r = run(["celldither", "golden/fixtures/gradient.png", "-o", join(dir, "a.json"), "--render", join(dir, "a.png"), "--ppmm", v]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain(`"${v}"`);
    }
  });
  it("rejects --ppmm without --render", () => {
    const dir = tmp();
    const r = run(["celldither", "golden/fixtures/gradient.png", "-o", join(dir, "a.json"), "--ppmm", "5"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("--ppmm only applies with --render");
  });
  it("rejects a ppmm that rounds the render to zero pixels", () => {
    const frame = { xMm: 0, yMm: 0, widthMm: 20, heightMm: 2 };
    expect(() => renderCells(squareGrid(frame, 1), new Array(40).fill(0), frame, 0.2)).toThrow("--ppmm 0.2 makes the render 4×0 px; use a larger --ppmm");
  });
  it("has render null without --render", () => {
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }).render).toBeNull();
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }).cellsFile).toBeNull();
  });
});

describe("celldither --cells", () => {
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", main, ...args], { cwd: root, encoding: "utf8" });
  /** A 20×20 px left-to-right grey ramp, written as a PNG; at --width-mm 10 it is a 10×10 mm picture. */
  const ramp = (dir: string) => {
    const data = new Uint8Array(20 * 20);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) data[y * 20 + x] = Math.round((x / 19) * 255);
    const path = join(dir, "ramp.png");
    writeFileSync(path, encodePng({ width: 20, height: 20, format: "gray", data }));
    return path;
  };
  const cellsFile = (dir: string, content: unknown) => {
    const path = join(dir, "cells.json");
    writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
    return path;
  };
  const squares = (closed: boolean) => {
    const polygons: number[][][] = [];
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const ring = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]];
        polygons.push(closed ? [...ring, [c, r]] : ring);
      }
    }
    return { polygons };
  };
  const dither = (dir: string, extra: string[]) => {
    const out = join(dir, `${extra.join("_").replace(/[^a-z0-9]/gi, "")}.json`);
    const r = run(["celldither", ramp(dir), "-o", out, "--width-mm", "10", "--param", 'order="hilbert"', "--param", 'squareKernel="geometric"', ...extra]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    return JSON.parse(readFileSync(out, "utf8"));
  };

  it("dithers given squares like the square family", () => {
    const dir = mkdtempSync(join(tmpdir(), "cd-"));
    const path = cellsFile(dir, squares(false));
    const custom = dither(dir, ["--cells", path]);
    const family = dither(dir, ["--param", 'family="square"', "--param", "cellMm=1"]);
    expect(custom.cells.length).toBe(100);
    expect(custom.cells.map((c: { ink: number }) => c.ink)).toEqual(family.cells.map((c: { ink: number }) => c.ink));
    expect(custom.counts["1"]).toBeGreaterThan(0);
    expect(custom.counts["0"]).toBeGreaterThan(0);
    expect(custom.params.family).toBe("custom");
    expect(custom.cellsFile).toEqual({ path, count: 100 });
    expect(custom.fallback).toBe(true);
  });
  it("clips polygons to the frame", () => {
    const dir = mkdtempSync(join(tmpdir(), "cd-"));
    const path = cellsFile(dir, { polygons: [[[-2, 2], [2, 2], [2, 6], [-2, 6]]] });
    const j = dither(dir, ["--cells", path, "--render", join(dir, "a.png")]);
    expect(j.cells.length).toBe(1);
    expect(j.cells[0].area).toBeCloseTo(8, 9);
    expect(j.cells[0].polygon.every((p: number[]) => p[0]! >= 0)).toBe(true);
    expect(j.cellsFile).toEqual({ path, count: 1 });
    expect(j.render.width).toBe(80);
  });
  it("accepts closed rings", () => {
    const dir = mkdtempSync(join(tmpdir(), "cd-"));
    const open = dither(dir, ["--cells", cellsFile(dir, squares(false))]);
    const closed = dither(dir, ["--cells", cellsFile(dir, squares(true))]);
    expect(closed.cells.map((c: { polygon: number[][] }) => c.polygon.length)).toEqual(new Array(100).fill(4));
    expect(closed.cells.map((c: { ink: number }) => c.ink)).toEqual(open.cells.map((c: { ink: number }) => c.ink));
  });
  it("rejects invalid JSON and empty overlap", () => {
    const dir = mkdtempSync(join(tmpdir(), "cd-"));
    const fail = (path: string) => {
      const r = run(["celldither", ramp(dir), "-o", join(dir, "x.json"), "--width-mm", "10", "--cells", path]);
      expect(r.status).toBe(1);
      return r.stderr;
    };
    const missing = join(dir, "missing.json");
    expect(fail(missing)).toContain(`--cells ${missing}: `);
    const bad = cellsFile(dir, "{ not json");
    expect(fail(bad)).toContain(`--cells ${bad}: `);
    expect(fail(cellsFile(dir, { polygons: [[[0, 0], [1, 0]]] }))).toMatch(/--cells .*cells\.json: polygon 0 /);
    expect(fail(cellsFile(dir, { shapes: [] }))).toMatch(/--cells .*cells\.json: /);
    const outside = cellsFile(dir, { polygons: [[[20, 20], [21, 20], [21, 21]]] });
    expect(fail(outside)).toContain(`--cells ${outside}: no cell overlaps the picture`);
  });
  it("warns once that the cell-making params are ignored, and ignores them", () => {
    const dir = mkdtempSync(join(tmpdir(), "cd-"));
    const path = cellsFile(dir, squares(false));
    const out = join(dir, "x.json");
    const r = run(["celldither", ramp(dir), "-o", out, "--width-mm", "10", "--cells", path, "--param", 'order="hilbert"', "--param", 'family="voronoi"', "--param", "cellMm=3", "--param", "relax=2"]);
    expect(r.status).toBe(0);
    expect(r.stderr.match(/warning:/g)).toHaveLength(1);
    expect(r.stderr).toContain("family, cellMm, relax are ignored");
    const j = JSON.parse(readFileSync(out, "utf8"));
    expect(j.params.cellMm).toBeUndefined();
    expect(j.cells.map((c: { ink: number }) => c.ink)).toEqual(dither(dir, ["--cells", path]).cells.map((c: { ink: number }) => c.ink));
  });
});

describe("codeVersionFrom", () => {
  const git = (status: string) => (args: string[]) => (args[0] === "rev-parse" ? "abc1234\n" : args[0] === "status" ? status : undefined);
  it("is the bare hash for a clean checkout", () => {
    expect(codeVersionFrom(git(""))).toBe("abc1234");
  });
  it("adds -dirty when tracked files have changes", () => {
    expect(codeVersionFrom(git(" M x.ts\n"))).toBe("abc1234-dirty");
  });
  it("treats a failed status check as dirty", () => {
    expect(codeVersionFrom((args) => (args[0] === "rev-parse" ? "abc1234" : undefined))).toBe("abc1234-dirty");
  });
  it("asks git to ignore untracked files", () => {
    const seen: string[][] = [];
    codeVersionFrom((args) => (seen.push(args), args[0] === "rev-parse" ? "abc1234" : ""));
    expect(seen).toContainEqual(["status", "--porcelain", "--untracked-files=no"]);
  });
});

describe("celldither in colour", () => {
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", main, ...args], { cwd: root, encoding: "utf8" });
  const dir = mkdtempSync(join(tmpdir(), "cd-"));
  /** 24×12 px, three flat bands: pure red, green, blue. */
  const bands = () => {
    const data = new Uint8Array(24 * 12 * 3);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 24; x++) data[(y * 24 + x) * 3 + Math.floor(x / 8)] = 255;
    const path = join(dir, "bands.png");
    writeFileSync(path, encodePng({ width: 24, height: 12, format: "rgb", data }));
    return path;
  };
  const PALETTE = "#ffffff white, #000000 black, #ff0000 red";
  const go = (extra: string[]) => {
    const out = join(dir, `o${Math.random().toString(36).slice(2)}.json`);
    const r = run(["celldither", bands(), "-o", out, "--param", "cellMm=2", ...extra]);
    return { r, out };
  };

  it("--palette writes palette, paint per cell and counts by paint index", () => {
    const { r, out } = go(["--palette", PALETTE]);
    expect(r.status).toBe(0);
    const j = JSON.parse(readFileSync(out, "utf8"));
    expect(j.palette).toEqual([{ hex: "#ffffff", name: "white" }, { hex: "#000000", name: "black" }, { hex: "#ff0000", name: "red" }]);
    expect(j.cells.every((c: { paint: number; ink?: number }) => Number.isInteger(c.paint) && c.paint >= 0 && c.paint < 3 && c.ink === undefined)).toBe(true);
    expect(j.cells.every((c: { target: number[] }) => c.target.length === 3)).toBe(true);
    const total = Object.values(j.counts as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(total).toBe(j.cells.length);
    expect(Object.keys(j.counts).every((k) => ["0", "1", "2"].includes(k))).toBe(true);
    expect(j.params.palette).toBe(PALETTE);
  });
  it("target is the raw linear mean, not the hull-projected one", () => {
    const { out } = go(["--palette", PALETTE]);
    const j = JSON.parse(readFileSync(out, "utf8"));
    // Pure green is outside the hull of white, black and red; the raw mean of a cell inside the green band stays [0, 1, 0].
    const green = j.cells.find((c: { centroid: number[] }) => c.centroid[0]! > 11 && c.centroid[0]! < 13);
    expect(green.target[0]).toBeCloseTo(0, 6);
    expect(green.target[1]).toBeCloseTo(1, 6);
  });
  it("--param palette=... works like --palette", () => {
    const a = JSON.parse(readFileSync(go(["--palette", PALETTE]).out, "utf8"));
    const b = JSON.parse(readFileSync(go(["--param", `palette="${PALETTE}"`]).out, "utf8"));
    expect(b.cells.map((c: { paint: number }) => c.paint)).toEqual(a.cells.map((c: { paint: number }) => c.paint));
  });
  it("--suggest 3 on a three-colour picture gives those colours", () => {
    const { r, out } = go(["--suggest", "3"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(readFileSync(out, "utf8"));
    expect(j.palette.map((p: { hex: string }) => p.hex).sort()).toEqual(["#0000ff", "#00ff00", "#ff0000"]);
    expect(j.params.palette).toBeTruthy();
  });
  it("--palette with --suggest exits non-zero with a message", () => {
    const { r } = go(["--palette", PALETTE, "--suggest", "3"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("--palette and --suggest");
  });
  it("--suggest outside 2 to 16 is refused", () => {
    expect(go(["--suggest", "1"]).r.status).toBe(1);
    expect(go(["--suggest", "x"]).r.status).toBe(1);
  });
  it("--suggest on a one-colour picture says so", () => {
    const flat = join(dir, "flat.png");
    writeFileSync(flat, encodePng({ width: 8, height: 8, format: "rgb", data: new Uint8Array(8 * 8 * 3).fill(128) }));
    const r = run(["celldither", flat, "-o", join(dir, "flat.json"), "--suggest", "3"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("only one colour");
  });
  it("--render with a palette writes an RGB PNG in the paints' colours", () => {
    const png = join(dir, "c.png");
    const { r, out } = go(["--palette", PALETTE, "--render", png, "--ppmm", "2"]);
    expect(r.status).toBe(0);
    const buf = readFileSync(png);
    expect(buf[25]).toBe(2); // colour type: RGB
    const j = JSON.parse(readFileSync(out, "utf8"));
    expect(j.render.pxMm[0]).toBeCloseTo(j.frame.widthMm / j.render.width, 12);
  });
  it("--render: an owned pixel has its cell's paint, an unowned one is white", () => {
    // 2 mm squares over the left half only; no white paint, so white can only mean "no cell".
    const polygons: number[][][] = [];
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) polygons.push([[c * 2, r * 2], [c * 2 + 2, r * 2], [c * 2 + 2, r * 2 + 2], [c * 2, r * 2 + 2]]);
    const cells = join(dir, "half.json"), png = join(dir, "half.png");
    writeFileSync(cells, JSON.stringify({ polygons }));
    const { r, out } = go(["--cells", cells, "--palette", "#000000 black, #ff0000 red, #0000ff blue", "--render", png, "--ppmm", "2"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(readFileSync(out, "utf8"));
    const img = PNG.sync.read(readFileSync(png));
    expect([img.width, img.height]).toEqual([48, 24]);
    const at = (x: number, y: number) => [0, 1, 2].map((k) => img.data[(y * img.width + x) * 4 + k]);
    const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    // Pixel (6, 10) is at (3.25, 5.25) mm, inside the square [2, 4] × [4, 6].
    const cell = j.cells.find((c: { polygon: number[][] }) => c.polygon.some((p) => p[0] === 2 && p[1] === 4) && c.polygon.some((p) => p[0] === 4 && p[1] === 6));
    expect(at(6, 10)).toEqual(hexRgb(j.palette[cell.paint].hex));
    expect(at(40, 12)).toEqual([255, 255, 255]);
  });
  it("--cells takes the palette too", () => {
    const polygons: number[][][] = [];
    for (let r = 0; r < 12; r++) for (let c = 0; c < 24; c++) polygons.push([[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]]);
    const cells = join(dir, "cells.json");
    writeFileSync(cells, JSON.stringify({ polygons }));
    const { r, out } = go(["--cells", cells, "--palette", PALETTE]);
    expect(r.status).toBe(0);
    const j = JSON.parse(readFileSync(out, "utf8"));
    expect(j.cells.length).toBe(288);
    expect(j.cellsFile.count).toBe(288);
    expect(j.params.family).toBe("custom");
    expect(j.cells.every((c: { paint: number }) => c.paint >= 0 && c.paint < 3)).toBe(true);
  });
  it("mono JSON has no palette and keeps ink and numeric target", () => {
    const j = cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 });
    expect("palette" in j).toBe(false);
    expect(typeof j.cells[0]!.target).toBe("number");
    expect([0, 1]).toContain(j.cells[0]!.ink);
  });
});

describe("cellDitherJson patterns, moiré and dots", () => {
  it("runs each new family and records its settings", () => {
    const pattern = cellDitherJson(grey(20, 20, 0.5), { family: "pattern", pattern: "rings", cellMm: 2 });
    expect(pattern.params.pattern).toBe("rings");
    expect(pattern.cells.length).toBeGreaterThan(10);
    const moire = cellDitherJson(grey(20, 20, 0.5), { family: "moire", moireSpacing: 1.5, moireCross: "lines" });
    expect([moire.params.moireSpacing, moire.params.moireCross]).toEqual([1.5, "lines"]);
    expect(moire.cells.length).toBeGreaterThan(10);
    expect(moire.fallback).toBe(true);
    expect(cellDitherJson(grey(20, 20, 0.5), { family: "dots", cellMm: 2 }).cells.length).toBeGreaterThan(10);
  });
  it("refuses a misspelt pattern or a bad moiré setting instead of running the default", () => {
    const img = grey(20, 20, 0.5);
    expect(() => cellDitherJson(img, { family: "pattern", pattern: "diamond" })).toThrow(/pattern:/);
    expect(() => cellDitherJson(img, { family: "moire", moireCross: "line" })).toThrow(/moireCross:/);
    expect(() => cellDitherJson(img, { family: "moire", moireSpacing: 0.1 })).toThrow(/moireSpacing:/);
    expect(() => cellDitherJson(img, { family: "moire", moireAx: 120 })).toThrow(/moireAx:/);
  });
  it("--cells ignores the pattern and moiré settings, and drops them from params", () => {
    const warnings: string[] = [];
    const cells = { path: "cells.json", polygons: [[[0, 0], [10, 0], [10, 10], [0, 10]], [[10, 0], [20, 0], [20, 10], [10, 10]]] as [number, number][][] };
    const j = cellDitherJson(grey(20, 10, 0.5), { pattern: "glass", moireSpacing: 2, moireThird: true }, 20, (m) => warnings.push(m), cells);
    expect(warnings.join("\n")).toMatch(/pattern, moireThird, moireSpacing are ignored/);
    expect(Object.keys(j.params).filter((k) => k === "pattern" || k.startsWith("moire"))).toEqual([]);
  });
});

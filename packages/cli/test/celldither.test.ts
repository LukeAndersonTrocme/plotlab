import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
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
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "floyd-steinberg" }).fallback).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "atkinson" }).fallback).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, squareKernel: "geometric" }).fallback).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "square", cellMm: 2, order: "hilbert" }).fallback).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "voronoi", cellMm: 2, shareByArea: true }).kernelConstants.areaWeighted).toBe(true);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "voronoi", cellMm: 2 }).kernelConstants.areaWeighted).toBe(false);
    expect(cellDitherJson(grey(20, 10, 0.5), { family: "hex", cellMm: 2 }).version).toBe(2);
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

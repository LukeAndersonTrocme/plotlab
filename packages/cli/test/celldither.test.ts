import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { squareGrid, type RawImage } from "@plotlab/engine";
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

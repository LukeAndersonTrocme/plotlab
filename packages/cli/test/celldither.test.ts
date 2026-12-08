import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { RawImage } from "@plotlab/engine";
import { cellDitherJson, codeVersionFrom } from "../src/celldither.ts";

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
    expect(j.kernelConstants).toEqual({ vertexContact: 0.25, forwardBias: 0.5, strength: 0.8 });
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

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { cellDitherMono, encodePng, GEOMETRIC_DEFAULTS, ownerRaster, resolveParams, usesGeometricKernel, type CellMap, type Frame, type GeometricOptions, type Position, type RawImage } from "@plotlab/engine";
import { cellDither, cellDitherInk, cellDitherOptions } from "@plotlab/steps";
import { readSource } from "./io.ts";

/** The cell map and per-cell ink assignment, for measurement scripts outside this repo. */
export interface CellDitherJson {
  step: "cell-dither";
  version: number;
  frame: Frame;
  params: Record<string, unknown>;
  /** The geometric kernel's constants as used, with the strength actually applied (squares always use 1). */
  kernelConstants: GeometricOptions;
  /** Whether error with no touching unvisited cell went to the nearest unvisited cells (geometric kernel runs only). */
  fallback: boolean;
  /** Short git hash of the code that made this file, else the package version, else "unknown". */
  codeVersion: string;
  cells: Array<{ polygon: Position[]; centroid: Position; area: number; target: number; ink: 0 | 1; neighbours: number[] }>;
  counts: { "0": number; "1": number };
  /**
   * The PNG painted by `--render`, or null when none was asked for. `pxMm` is one pixel's actual width and
   * height in mm; it can differ slightly from 1/ppmm because width and height are rounded to whole pixels.
   */
  render: { path: string; ppmm: number; width: number; height: number; pxMm: [number, number] } | null;
}

/**
 * Best effort: git hash of the checkout, with "-dirty" when tracked files have uncommitted changes or git status fails,
 * else the CLI package version. `run` returns a git command's stdout, or undefined if it failed. Never throws.
 */
export function codeVersionFrom(run: (args: string[]) => string | undefined): string {
  try {
    const hash = run(["rev-parse", "--short", "HEAD"])?.trim();
    if (hash) {
      // A failed status check is not proof of a clean tree, so it counts as dirty.
      const status = run(["status", "--porcelain", "--untracked-files=no"]);
      return status === undefined || status.trim() ? `${hash}-dirty` : hash;
    }
  } catch {
    // fall through to the package version
  }
  try {
    return (createRequire(import.meta.url)("../package.json") as { version?: string }).version ?? "unknown";
  } catch {
    return "unknown";
  }
}

function codeVersion(): string {
  const cwd = dirname(fileURLToPath(import.meta.url));
  return codeVersionFrom((args) => {
    try {
      return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return undefined; // not a git checkout, or git is missing
    }
  });
}

/** Run the cell-dither step's engine on an image and describe every cell. `widthMm` defaults to the pixel width (1 px = 1 mm). */
export function cellDitherJson(img: RawImage, rawParams: Record<string, unknown>, widthMm: number = img.width, warn: (m: string) => void = () => {}): CellDitherJson {
  return cellDitherRun(img, rawParams, widthMm, warn).json;
}

function cellDitherRun(img: RawImage, rawParams: Record<string, unknown>, widthMm: number, warn: (m: string) => void): { json: CellDitherJson; map: CellMap; assignment: Int32Array } {
  const { values, issues } = resolveParams(cellDither.params, rawParams);
  for (const i of issues) warn(`${i.param}: ${i.message}`);
  const frame: Frame = { xMm: 0, yMm: 0, widthMm, heightMm: (widthMm * img.height) / img.width };
  const options = cellDitherOptions(values);
  const ink = cellDitherInk(img, values.invert);
  const { map, target, assignment } = cellDitherMono(ink, { width: img.width, height: img.height, frame }, options);
  const counts = { "0": 0, "1": 0 };
  const cells = map.polygons.map((polygon, i) => {
    const v = assignment[i] ? 1 : 0;
    counts[v === 1 ? "1" : "0"]++;
    return { polygon, centroid: map.centroids[i]!, area: map.areas[i]!, target: target[i]!, ink: v as 0 | 1, neighbours: map.neighbours[i]!.map((n) => n.j) };
  });
  const json: CellDitherJson = { step: "cell-dither", version: cellDither.version, frame, params: { ...values }, kernelConstants: { ...GEOMETRIC_DEFAULTS, forwardBias: options.order === "scan" ? GEOMETRIC_DEFAULTS.forwardBias : 0, strength: options.family === "square" ? 1 : options.spread, areaWeighted: options.shareByArea }, fallback: usesGeometricKernel(options), codeVersion: codeVersion(), cells, counts, render: null };
  return { json, map, assignment };
}

/** Largest `--ppmm`: 64 px/mm is about 1625 dpi. */
export const MAX_PPMM = 64;

/**
 * Paint the cells at `ppmm` pixels per mm: ink cells 0 (black), paper and unowned pixels 255.
 * Each pixel takes the cell that owns its centre.
 */
export function renderCells(map: CellMap, assignment: ArrayLike<number>, frame: Frame, ppmm: number): { width: number; height: number; data: Uint8Array } {
  const width = Math.round(frame.widthMm * ppmm);
  const height = Math.round(frame.heightMm * ppmm);
  if (width < 1 || height < 1) throw new Error(`--ppmm ${ppmm} makes the render ${width}×${height} px; use a larger --ppmm`);
  const owner = ownerRaster(map, { width, height, frame });
  const data = new Uint8Array(width * height);
  for (let k = 0; k < data.length; k++) {
    const o = owner[k]!;
    data[k] = o >= 0 && assignment[o] ? 0 : 255;
  }
  return { width, height, data };
}

function parseValue(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

/** `plotlab celldither <image> -o <out.json> [--width-mm <n>] [--render <out.png> [--ppmm <n>]] [--param key=value]…` */
export function celldither(args: string[], usage: string): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { out: { type: "string", short: "o" }, "width-mm": { type: "string" }, render: { type: "string" }, ppmm: { type: "string" }, param: { type: "string", multiple: true } },
  });
  const path = positionals[0];
  if (!path || !values.out) {
    process.stderr.write(usage);
    return 2;
  }
  const warn = (m: string) => process.stderr.write(`warning: ${m}\n`);
  const source = readSource(path, warn);
  if (!("channels" in source) || ("kind" in source && source.kind === "layers")) throw new Error("celldither needs a raster image");
  let widthMm: number | undefined;
  if (values["width-mm"] !== undefined) {
    widthMm = Number(values["width-mm"]);
    if (!(widthMm > 0)) throw new Error(`--width-mm must be a positive number, got "${values["width-mm"]}"`);
  }
  let ppmm = 8;
  if (values.ppmm !== undefined) {
    ppmm = Number(values.ppmm);
    if (!(ppmm > 0 && ppmm <= MAX_PPMM)) throw new Error(`--ppmm must be above 0 and at most ${MAX_PPMM}, got "${values.ppmm}"`);
  }
  if (values.ppmm !== undefined && !values.render) throw new Error("--ppmm only applies with --render");
  const raw: Record<string, unknown> = {};
  for (const p of values.param ?? []) {
    const eq = p.indexOf("=");
    if (eq < 1) throw new Error(`--param needs key=value, got "${p}"`);
    raw[p.slice(0, eq)] = parseValue(p.slice(eq + 1));
  }
  const { json, map, assignment } = cellDitherRun(source, raw, widthMm ?? source.width, warn);
  if (values.render) {
    const px = renderCells(map, assignment, json.frame, ppmm);
    writeFileSync(values.render, encodePng({ width: px.width, height: px.height, format: "gray", data: px.data }, ppmm * 25.4));
    json.render = { path: values.render, ppmm, width: px.width, height: px.height, pxMm: [json.frame.widthMm / px.width, json.frame.heightMm / px.height] };
  }
  writeFileSync(values.out, JSON.stringify(json) + "\n");
  process.stdout.write(`${values.out}  ${json.cells.length} cells  ink ${json.counts["1"]}, paper ${json.counts["0"]}\n`);
  return 0;
}

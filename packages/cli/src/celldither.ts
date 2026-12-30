import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  buildCellMap,
  cellDitherColour,
  cellDitherColourOnMap,
  cellDitherMono,
  cellDitherMonoOnMap,
  clipToRect,
  encodePng,
  GEOMETRIC_DEFAULTS,
  linearRgbFromImage,
  MAX_CELLS,
  ownerRaster,
  parsePalette,
  polygonArea,
  resolveParams,
  spacedThousands,
  suggestPalette,
  usesGeometricKernel,
  type CellMap,
  type CellMapDitherOptions,
  type Frame,
  type CellTransfer,
  type CellWeights,
  type GeometricOptions,
  type Paint,
  type Position,
  type RawImage,
} from "@plotlab/engine";
import { cellDither, cellDitherInk, cellDitherOptions } from "@plotlab/steps";
import { readSource } from "./io.ts";

/** The cell map and per-cell ink assignment, for measurement scripts outside this repo. */
export interface CellDitherJson {
  step: "cell-dither";
  version: number;
  frame: Frame;
  params: Record<string, unknown>;
  /** The geometric kernel's constants, with the strength actually applied (squares always use 1). They describe the kernel used only when `diffusion.weights` is "shape" and no offset kernel ran. */
  kernelConstants: GeometricOptions;
  /** How error was passed on: neighbour weights, what is carried (ink mass or tone), and ζ as a fraction 0..1. */
  diffusion: { weights: CellWeights; transfer: CellTransfer; zeta: number };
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
  /** The `--cells` file and how many of its polygons overlap the picture (one cell each), or null when the cells were cut by `family`. */
  cellsFile: { path: string; count: number } | null;
}

/**
 * The JSON for a run with a palette: each cell carries the index of its paint and its raw mean colour in linear RGB
 * (before the colour is moved into what the paints can mix); `counts` is keyed by paint index.
 */
export interface CellDitherColourJson extends Omit<CellDitherJson, "cells" | "counts"> {
  palette: Array<{ hex: string; name: string }>;
  cells: Array<{ polygon: Position[]; centroid: Position; area: number; target: [number, number, number]; paint: number; neighbours: number[] }>;
  counts: Record<string, number>;
}

/** Polygons read from a `--cells` file, and the path they came from (for messages and the JSON). */
export interface CellsInput { path: string; polygons: Position[][] }

/**
 * Read a `--cells` file: `{ "polygons": [[[x, y], …], …] }` in paper mm, in the picture's frame (origin top-left).
 * A ring may repeat its first point at the end; the repeat is dropped. Errors name the file.
 */
export function readCellsFile(path: string): CellsInput {
  const fail = (reason: string) => new Error(`--cells ${path}: ${reason}`);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw fail(e instanceof Error ? e.message : String(e));
  }
  const raw = typeof data === "object" && data !== null ? (data as { polygons?: unknown }).polygons : undefined;
  if (!Array.isArray(raw)) throw fail('expected { "polygons": [[[x, y], ...], ...] }');
  const isPoint = (p: unknown): p is Position => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v));
  const polygons = raw.map((ring: unknown, i) => {
    if (!Array.isArray(ring) || !ring.every(isPoint)) throw fail(`polygon ${i} is not a list of [x, y] points`);
    const points = ring.slice();
    const first = points[0], last = points[points.length - 1];
    if (points.length > 1 && first![0] === last![0] && first![1] === last![1]) points.pop();
    if (points.length < 3) throw fail(`polygon ${i} has fewer than 3 points`);
    return points;
  });
  return { path, polygons };
}

/** Clip the polygons to the frame, drop those left empty, and wrap the rest as a map. */
function cellsMap(cells: CellsInput, frame: Frame): CellMap {
  const x1 = frame.xMm + frame.widthMm, y1 = frame.yMm + frame.heightMm;
  const kept: Position[][] = [];
  for (const ring of cells.polygons) {
    const clipped = clipToRect(ring, frame.xMm, frame.yMm, x1, y1);
    if (clipped.length >= 3 && polygonArea(clipped) > 1e-9 * polygonArea(ring)) kept.push(clipped);
  }
  if (!kept.length) throw new Error(`--cells ${cells.path}: no cell overlaps the picture`);
  if (kept.length > MAX_CELLS) throw new Error(`--cells ${cells.path}: ${spacedThousands(kept.length)} cells overlap the picture; the most is ${spacedThousands(MAX_CELLS)}.`);
  return buildCellMap(kept, frame);
}

/** The moiré settings, which only shape moiré cells. */
const MOIRE_PARAMS = Object.keys(cellDither.params).filter((k) => k.startsWith("moire"));
/** Step params that only shape the cells `family` cuts, so a `--cells` run ignores them (and drops them from the JSON). */
const CELL_SHAPE_PARAMS = ["family", "cellMm", "relax", "tiling", "pattern", ...MOIRE_PARAMS];
/** Experimental params: a bad value would silently run the default, so it is refused rather than warned about. */
const REFUSE_BAD = ["weights", "transfer", "zeta", "linear", "tiling", "pattern", ...MOIRE_PARAMS];

/** Step params a `--cells` run ignores: the cell-shaping ones, and `seed` unless it breaks ties in order "priority". */
function ignoredWithCells(raw: Record<string, unknown>, order: string): string[] {
  return [...CELL_SHAPE_PARAMS, "seed"].filter((k) => k in raw && !(k === "seed" && order === "priority"));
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
export function cellDitherJson(img: RawImage, rawParams: Record<string, unknown>, widthMm: number = img.width, warn: (m: string) => void = () => {}, cells?: CellsInput): CellDitherJson {
  const { json } = cellDitherRun(img, rawParams, widthMm, warn, cells);
  if ("palette" in json) throw new Error("this run has a palette; use cellDitherColourJson");
  return json;
}

/** `cellDitherJson` for a run with a palette (the `palette` param is not empty). */
export function cellDitherColourJson(img: RawImage, rawParams: Record<string, unknown>, widthMm: number = img.width, warn: (m: string) => void = () => {}, cells?: CellsInput): CellDitherColourJson {
  const { json } = cellDitherRun(img, rawParams, widthMm, warn, cells);
  if (!("palette" in json)) throw new Error("this run has no palette; use cellDitherJson");
  return json;
}

interface CellDitherRun { map: CellMap; assignment: Int32Array; paints: Paint[] }

function cellDitherRun(img: RawImage, rawParams: Record<string, unknown>, widthMm: number, warn: (m: string) => void, cells?: CellsInput): CellDitherRun & { json: CellDitherJson | CellDitherColourJson } {
  const { values, issues } = resolveParams(cellDither.params, rawParams);
  // A bad value for an experimental param would silently run the default, so refuse it.
  const bad = issues.find((i) => REFUSE_BAD.includes(i.param));
  if (bad) throw new Error(`${bad.param}: ${bad.message}`);
  for (const i of issues) warn(`${i.param}: ${i.message}`);
  // Pens come from a recipe's page, which this command doesn't have.
  if (values.use === "pens") throw new Error("celldither has no page, so it can't draw with its pens: give the colours with --palette, or use plotlab run with a recipe");
  const frame: Frame = { xMm: 0, yMm: 0, widthMm, heightMm: (widthMm * img.height) / img.width };
  const grid = { width: img.width, height: img.height, frame };
  const stepOptions = cellDitherOptions(values);
  // A given map is dithered like the non-square families: geometric kernel, nearest-cells fallback on.
  const options: CellMapDitherOptions = cells ? { ...stepOptions, family: "custom" } : stepOptions;
  const params: Record<string, unknown> = { ...values };
  if (cells) {
    const ignored = ignoredWithCells(rawParams, options.order);
    if (ignored.length) warn(`--cells takes the cells from the file, so ${ignored.join(", ")} ${ignored.length > 1 ? "are" : "is"} ignored`);
    for (const k of CELL_SHAPE_PARAMS) delete params[k];
    params.family = "custom";
  }
  const paints = parsePalette(values.palette);
  const givenMap = cells ? cellsMap(cells, frame) : undefined;
  const nbrs = (map: CellMap, i: number) => map.neighbours[i]!.map((n) => n.j);
  let map: CellMap, assignment: Int32Array;
  let cellEntries: CellDitherJson["cells"] | CellDitherColourJson["cells"];
  let counts: CellDitherJson["counts"] | CellDitherColourJson["counts"];
  if (paints.length > 0) {
    const rgb = linearRgbFromImage(img);
    let target: Float64Array;
    ({ map, target, assignment } = givenMap ? cellDitherColourOnMap(rgb, grid, givenMap, options, paints) : cellDitherColour(rgb, grid, stepOptions, paints));
    const tally: Record<string, number> = {};
    paints.forEach((_, k) => (tally[String(k)] = 0));
    cellEntries = map.polygons.map((_, i) => {
      const k = assignment[i]!;
      tally[String(k)]!++;
      return { polygon: map.polygons[i]!, centroid: map.centroids[i]!, area: map.areas[i]!, target: [target[i * 3]!, target[i * 3 + 1]!, target[i * 3 + 2]!] as [number, number, number], paint: k, neighbours: nbrs(map, i) };
    });
    counts = tally;
  } else {
    const ink = cellDitherInk(img, values.invert, values.linear);
    let target: Float64Array;
    ({ map, target, assignment } = givenMap ? cellDitherMonoOnMap(ink, grid, givenMap, options) : cellDitherMono(ink, grid, stepOptions));
    const mono = { "0": 0, "1": 0 };
    cellEntries = map.polygons.map((_, i) => {
      const v = assignment[i] ? 1 : 0;
      mono[v === 1 ? "1" : "0"]++;
      return { polygon: map.polygons[i]!, centroid: map.centroids[i]!, area: map.areas[i]!, target: target[i]!, ink: v as 0 | 1, neighbours: nbrs(map, i) };
    });
    counts = mono;
  }
  const kernelConstants: GeometricOptions = {
    ...GEOMETRIC_DEFAULTS,
    forwardBias: options.order === "scan" ? GEOMETRIC_DEFAULTS.forwardBias : 0,
    strength: options.family === "square" ? 1 : options.spread,
    areaWeighted: options.shareByArea,
  };
  const head = {
    step: "cell-dither" as const,
    version: cellDither.version,
    frame,
    params,
    kernelConstants,
    diffusion: { weights: options.weights ?? "shape", transfer: options.transfer ?? "mass", zeta: options.zeta ?? 0 },
    fallback: options.weights !== "none" && usesGeometricKernel(options),
    codeVersion: codeVersion(),
  };
  const tail = { render: null, cellsFile: cells ? { path: cells.path, count: map.polygons.length } : null };
  const json = paints.length > 0
    ? ({ ...head, palette: paints.map((p) => ({ hex: p.hex, name: p.name })), cells: cellEntries, counts, ...tail } as CellDitherColourJson)
    : ({ ...head, cells: cellEntries, counts, ...tail } as CellDitherJson);
  return { json, map, assignment, paints };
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

/** `renderCells` in colour: each pixel is the hex colour of its cell's paint (sRGB); unowned pixels are white. RGB, 3 bytes per pixel. */
export function renderPaints(map: CellMap, assignment: ArrayLike<number>, paints: Paint[], frame: Frame, ppmm: number): { width: number; height: number; data: Uint8Array } {
  const width = Math.round(frame.widthMm * ppmm);
  const height = Math.round(frame.heightMm * ppmm);
  if (width < 1 || height < 1) throw new Error(`--ppmm ${ppmm} makes the render ${width}×${height} px; use a larger --ppmm`);
  const owner = ownerRaster(map, { width, height, frame });
  const rgb = paints.map((p) => [1, 3, 5].map((i) => parseInt(p.hex.slice(i, i + 2), 16)));
  const data = new Uint8Array(width * height * 3).fill(255);
  for (let k = 0; k < width * height; k++) {
    const o = owner[k]!;
    if (o >= 0) data.set(rgb[assignment[o]!]!, k * 3);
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

/** `plotlab celldither <image> -o <out.json> [--width-mm <n>] [--cells <polygons.json>] [--palette <text> | --suggest <n>] [--render <out.png> [--ppmm <n>]] [--param key=value]…` */
export function celldither(args: string[], usage: string): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { out: { type: "string", short: "o" }, "width-mm": { type: "string" }, cells: { type: "string" }, palette: { type: "string" }, suggest: { type: "string" }, render: { type: "string" }, ppmm: { type: "string" }, param: { type: "string", multiple: true } },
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
  if (values.palette !== undefined) raw.palette = values.palette;
  if (values.suggest !== undefined) {
    if (typeof raw.palette === "string" && raw.palette.trim() !== "") throw new Error("--palette and --suggest cannot be used together; give one or the other");
    const n = Number(values.suggest);
    if (!Number.isInteger(n) || n < 2 || n > 16) throw new Error(`--suggest must be a whole number from 2 to 16, got "${values.suggest}"`);
    const { values: resolved } = resolveParams(cellDither.params, raw);
    const suggested = suggestPalette(source, n, resolved.seed);
    if (suggested.length < 2) throw new Error("--suggest: the picture has only one colour, so there is no palette to suggest; give the paints with --palette");
    raw.palette = suggested.map((p) => p.hex).join(", ");
  }
  const cells = values.cells !== undefined ? readCellsFile(values.cells) : undefined;
  const { json, map, assignment, paints } = cellDitherRun(source, raw, widthMm ?? source.width, warn, cells);
  if (values.render) {
    const px = paints.length > 0 ? renderPaints(map, assignment, paints, json.frame, ppmm) : renderCells(map, assignment, json.frame, ppmm);
    writeFileSync(values.render, encodePng({ width: px.width, height: px.height, format: paints.length > 0 ? "rgb" : "gray", data: px.data }, ppmm * 25.4));
    json.render = { path: values.render, ppmm, width: px.width, height: px.height, pxMm: [json.frame.widthMm / px.width, json.frame.heightMm / px.height] };
  }
  writeFileSync(values.out, JSON.stringify(json) + "\n");
  const summary = "palette" in json ? json.palette.map((p, k) => `${p.name} ${json.counts[String(k)]}`).join(", ") : `ink ${json.counts["1"]}, paper ${json.counts["0"]}`;
  process.stdout.write(`${values.out}  ${json.cells.length} cells  ${summary}\n`);
  return 0;
}

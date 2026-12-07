import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { cellDitherMono, luminance, resolveParams, type Frame, type Position, type RawImage } from "@plotlab/engine";
import { cellDither, cellDitherOptions } from "@plotlab/steps";
import { readSource } from "./io.ts";

/** The cell map and per-cell ink assignment, for measurement scripts outside this repo. */
export interface CellDitherJson {
  step: "cell-dither";
  version: number;
  frame: Frame;
  params: Record<string, unknown>;
  cells: Array<{ polygon: Position[]; centroid: Position; area: number; target: number; ink: 0 | 1; neighbours: number[] }>;
  counts: { "0": number; "1": number };
}

/** Run the cell-dither step's engine on an image and describe every cell. `widthMm` defaults to the pixel width (1 px = 1 mm). */
export function cellDitherJson(img: RawImage, rawParams: Record<string, unknown>, widthMm: number = img.width, warn: (m: string) => void = () => {}): CellDitherJson {
  const { values, issues } = resolveParams(cellDither.params, rawParams);
  for (const i of issues) warn(`${i.param}: ${i.message}`);
  const frame: Frame = { xMm: 0, yMm: 0, widthMm, heightMm: (widthMm * img.height) / img.width };
  const lum = luminance(img);
  const ink = new Float64Array(img.width * img.height);
  for (let i = 0; i < ink.length; i++) ink[i] = values.invert ? lum[i]! : 1 - lum[i]!;
  const { map, target, assignment } = cellDitherMono(ink, { width: img.width, height: img.height, frame }, cellDitherOptions(values));
  const counts = { "0": 0, "1": 0 };
  const cells = map.polygons.map((polygon, i) => {
    const v = assignment[i] ? 1 : 0;
    counts[v === 1 ? "1" : "0"]++;
    return { polygon, centroid: map.centroids[i]!, area: map.areas[i]!, target: target[i]!, ink: v as 0 | 1, neighbours: map.neighbours[i]!.map((n) => n.j) };
  });
  return { step: "cell-dither", version: cellDither.version, frame, params: { ...values }, cells, counts };
}

function parseValue(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

/** `plotlab celldither <image> -o <out.json> [--width-mm <n>] [--param key=value]…` */
export function celldither(args: string[], usage: string): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { out: { type: "string", short: "o" }, "width-mm": { type: "string" }, param: { type: "string", multiple: true } },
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
  const raw: Record<string, unknown> = {};
  for (const p of values.param ?? []) {
    const eq = p.indexOf("=");
    if (eq < 1) throw new Error(`--param needs key=value, got "${p}"`);
    raw[p.slice(0, eq)] = parseValue(p.slice(eq + 1));
  }
  const json = cellDitherJson(source, raw, widthMm, warn);
  writeFileSync(values.out, JSON.stringify(json) + "\n");
  process.stdout.write(`${values.out}  ${json.cells.length} cells  ink ${json.counts["1"]}, paper ${json.counts["0"]}\n`);
  return 0;
}

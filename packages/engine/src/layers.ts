import type { RecipeStep } from "./recipe.ts";
import type { AnyStep, StepContext, StepWarning } from "./step.ts";
import type { GeoFeature, Geometry, GeometryLayer, Image, Ink, Layer, Layers, LayerValueKind, StageData } from "./types.ts";

/** A layer as the UI sees it in a step's output. */
export interface LayerInfo {
  id: string;
  name: string;
  kind: LayerValueKind | "lines";
  /** The layer's own ink (a paint): shown read-only (ADR 0016). */
  ink?: Ink;
  /** The page ink the layer is tied to (ADR 0019): shown read-only too. */
  inkId?: string;
  /** For a band layer: band i + 1's tone range at index i (see `bandRanges`). Absent otherwise. */
  bands?: Array<{ lo: number; hi: number }>;
}

/**
 * The tone range of each band, from a layer's polygons that carry `level`, `toneLo` and `toneHi`
 * (the Bands step). The first range seen for a level wins; a level with no polygon gets NaN ends.
 * Undefined when no polygon carries a range (line layers, Grid cells).
 */
function bandRanges(features: GeoFeature[]): Array<{ lo: number; hi: number }> | undefined {
  const byLevel: Array<{ lo: number; hi: number } | undefined> = [];
  let found = false;
  for (const f of features) {
    const { level, toneLo, toneHi } = f.properties;
    if (f.geometry.type !== "Polygon" || typeof level !== "number" || !Number.isInteger(level) || level < 1) continue;
    if (typeof toneLo !== "number" || typeof toneHi !== "number") continue;
    found = true;
    byLevel[level - 1] ??= { lo: toneLo, hi: toneHi };
  }
  if (!found) return undefined;
  return Array.from({ length: byLevel.length }, (_, i) => byLevel[i] ?? { lo: NaN, hi: NaN });
}

const KIND_WORDS: Record<LayerValueKind, string> = { tone: "tone", categories: "categories" };
const SUGGEST: Record<LayerValueKind, string> = {
  tone: "Add a step that turns categories into tone before it.",
  categories: "Add Levels before it to turn tone into categories.",
};

/** Thrown when a layer-acting step meets a layer kind it can't handle. Plain language for the UI. */
export class LayerKindError extends Error {}

/**
 * Apply a layer-acting step: transform the selected layers with their per-layer params.
 * Unselected layers pass through in place (layers → layers) or ride along as
 * `rasterLayers` (layers → lines).
 */
export async function applyLayerStep(
  def: AnyStep,
  input: Layers,
  rs: Pick<RecipeStep, "params" | "layers" | "layerParams">,
  ctx: StepContext,
  warnings?: StepWarning[],
): Promise<StageData> {
  const sel = rs.layers ?? "all";
  const selected = (l: Layer) => sel === "all" || sel.includes(l.id);
  const accepts: LayerValueKind[] = def.accepts ?? ["tone", "categories"];
  for (const l of input.layers) {
    if (selected(l) && !accepts.includes(l.values.kind)) {
      const want = accepts.map((k) => KIND_WORDS[k]).join(" or ");
      const verb = def.output === "geometry" ? "traces" : "works on";
      // Cells already chosen a pen for: cutting them into levels again isn't the way out.
      if (l.inkId !== undefined && l.values.kind === "categories") throw new LayerKindError(`${def.title} can't work on whole cells, which is what "${l.name}" holds. Use Bands and then Fill instead.`);
      throw new LayerKindError(
        `${def.title} ${verb} ${want} layers, but "${l.name}" holds ${KIND_WORDS[l.values.kind]}. ${SUGGEST[accepts[0]!]}`,
      );
    }
  }
  const grid = { width: input.width, height: input.height, frame: input.frame };
  // Params were validated by loadRecipe; the registry erases their static type.
  // Progress runs once from 0 to 1 across all the selected layers, not once per layer.
  const total = input.layers.filter(selected).length;
  let done = 0;
  const run = async (l: Layer) => {
    const k = done++;
    const progress = ctx.progress && ((f: number) => ctx.progress!((k + f) / total));
    const warn = warnings ? collect(warnings, l.id) : ctx.warn;
    const out = await def.runLayer!(l, { ...rs.params, ...rs.layerParams?.[l.id] } as never, { ...ctx, progress, warn }, grid);
    // The one place a layer's pen follows it, traced or not, so no step has to pass it on.
    return l.inkId === undefined ? out : { ...out, inkId: l.inkId };
  };
  if (def.output === "layers") {
    const layers: Layer[] = [];
    for (const l of input.layers) layers.push(selected(l) ? ((await run(l)) as Layer) : l);
    return { ...input, layers };
  }
  const lines: GeometryLayer[] = [];
  const rest: Layer[] = [];
  for (const l of input.layers) {
    if (selected(l)) lines.push((await run(l)) as GeometryLayer);
    else rest.push(l);
  }
  return {
    kind: "geometry",
    paper: ctx.paper,
    layers: lines,
    ...(rest.length ? { rasterLayers: { ...input, layers: rest } } : {}),
  };
}

/**
 * A layer step on lines that still carry layers (a line step before it took only some):
 * it works on those layers, and the lines already made stay. A line step adds its lines
 * after them, so each ink can have its own line step (ADR 0009). That order (lines in the
 * order they were made) is deliberate and harmless: the plot orders its passes by the
 * recipe's `passOrder` (`toPlot`), and print screen angles go by layer id.
 */
async function applyToLeftLayers(def: AnyStep, input: Geometry, rs: Pick<RecipeStep, "params" | "layers" | "layerParams">, ctx: StepContext, warnings?: StepWarning[]): Promise<Geometry> {
  const left = input.rasterLayers;
  if (!left) return input;
  const out = await applyLayerStep(def, left, rs, ctx, warnings);
  if (out.kind === "layers") return { ...input, rasterLayers: out };
  const geo = out as Geometry;
  const { rasterLayers: _, ...lines } = input;
  return { ...lines, layers: [...input.layers, ...geo.layers], ...(geo.rasterLayers ? { rasterLayers: geo.rasterLayers } : {}) };
}

/** Whether a step takes a layer selector and per-layer settings: layer steps, and lines steps that treat each layer on its own (Fill). */
export const actsPerLayer = (def: AnyStep | undefined): boolean => !!def && (!!def.runLayer || (!!def.linesPerLayer && def.input === "geometry" && def.output === "geometry"));

/**
 * A lines-per-layer step (Fill) with a selector or per-layer settings: run on each selected
 * layer alone with its own settings (keeping its place among the layers, which its print
 * screen angle may depend on); the other layers' lines pass through.
 */
async function applyLinesPerLayer(def: AnyStep, input: Geometry, rs: Pick<RecipeStep, "params" | "layers" | "layerParams">, ctx: StepContext, warnings?: StepWarning[]): Promise<Geometry> {
  const sel = rs.layers ?? "all";
  const layers: GeometryLayer[] = [];
  for (const [i, l] of input.layers.entries()) {
    if (sel !== "all" && !sel.includes(l.id)) {
      layers.push(l);
      continue;
    }
    const screenAngle = ctx.screenAngle && ((id: string) => ctx.screenAngle!(id, i));
    const out = (await def.run!({ ...input, layers: [l] }, { ...rs.params, ...rs.layerParams?.[l.id] } as never, { ...ctx, screenAngle, warn: warnings ? collect(warnings, l.id) : ctx.warn })) as Geometry;
    layers.push(...out.layers);
  }
  return { ...input, layers };
}

/** A `warn` that appends to `into`, tagged with the layer, skipping repeats. */
function collect(into: StepWarning[], layer?: string): (message: string) => void {
  return (message) => {
    if (into.some((w) => w.message === message && w.layer === layer)) return;
    into.push(layer === undefined ? { message } : { message, layer });
  };
}

/**
 * Run any step on its input, whole-stage or per layer. Given `warnings`, the step's `warn`
 * calls are collected there (deduplicated, tagged with the layer for per-layer runs);
 * otherwise `ctx.warn` is passed through as is.
 */
export async function applyStep(
  def: AnyStep,
  input: StageData,
  rs: Pick<RecipeStep, "params" | "layers" | "layerParams">,
  ctx: StepContext,
  warnings?: StepWarning[],
): Promise<StageData> {
  if (def.runLayer && input.kind === "geometry") return applyToLeftLayers(def, input, rs, ctx, warnings);
  if (def.runLayer) return applyLayerStep(def, input as Layers, rs, ctx, warnings);
  const own = Array.isArray(rs.layers) || Object.values(rs.layerParams ?? {}).some((o) => Object.keys(o).length > 0);
  if (actsPerLayer(def) && input.kind === "geometry" && own) return applyLinesPerLayer(def, input, rs, ctx, warnings);
  return def.run!(input, rs.params as never, warnings ? { ...ctx, warn: collect(warnings) } : ctx);
}

/** The layers in a stage's output, for selectors and ink assignment in the UI. */
export function describeLayers(data: StageData): LayerInfo[] {
  const own = (l: { inkId?: string }) => (l.inkId === undefined ? {} : { inkId: l.inkId });
  const raster = (ls: Layers | undefined): LayerInfo[] => (ls?.layers ?? []).map((l) => ({ id: l.id, name: l.name, kind: l.values.kind, ...(l.ink && { ink: l.ink }), ...own(l) }));
  switch (data.kind) {
    case "image":
      return [];
    case "layers":
      return raster(data);
    case "geometry":
      return [
        ...data.layers.map((l): LayerInfo => {
          const bands = bandRanges(l.features.features);
          return { id: l.id, name: l.name, kind: "lines", ...own(l), ...(bands && { bands }) };
        }),
        ...raster(data.rasterLayers),
      ];
    case "plot":
      return [...data.layers.map((l): LayerInfo => ({ id: l.id, name: l.name, kind: "lines", ...own(l) })), ...raster(data.rasterLayers)];
  }
}

/**
 * What the result view composites besides lines (ADR 0009: a layer's chain may stop at any
 * stage): the image if the chain never left it, the layers if it ends at layers, or the
 * layers that stopped before becoming lines.
 */
export function leftoverRasters(data: StageData): { image: Image | null; layers: Layers | null } {
  switch (data.kind) {
    case "image":
      return { image: data, layers: null };
    case "layers":
      return { image: null, layers: data };
    case "geometry":
    case "plot":
      return { image: null, layers: data.rasterLayers ?? null };
  }
}

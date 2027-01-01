import { STAGE_WORDS } from "./chain.ts";
import { activeDrawing, drawingKey, mergeDrawings, standalone, type DrawingOutput } from "./drawings.ts";
import { applyStep, describeLayers, type LayerInfo } from "./layers.ts";
import { lanesOf, printScreenAngle } from "./lanes.ts";
import { MAX_WORKING_SIDE, placeOnPaper, resample, workingSize } from "./layout.ts";
import { applyMask, maskWeight, resolveMask, type Weight } from "./mask.ts";
import { inkFor, toPlot, withoutBudget, workingMmPerPx } from "./project.ts";
import type { Recipe } from "./recipe.ts";
import type { StepContext, StepRegistry, StepWarning } from "./step.ts";
import { sourceStage, type Frame, type Geometry, type GeoFeature, type Image, type Layer, type Layers, type Plot, type Position, type RawGeometry, type RawImage, type Source, type StageData, type StageKind } from "./types.ts";

/** A source as placed on the paper: what step 1 receives. */
export type Placed = Image | Layers | Geometry;
/** The placed form of a source type (a RawImage places as an Image, and so on). */
export type PlacedOf<S extends Source> = S extends { kind: "layers" } ? Layers : S extends { kind: "geometry" } ? Geometry : Image;

export interface StepResult {
  index: number;
  step: string;
  output: StageData;
  ms: number;
  cached: boolean;
  /** The layers in this step's output (for selectors and ink assignment). */
  layers: LayerInfo[];
  /** What the step reported while it ran (kept with the cached output, so a cache hit still shows them). */
  warnings: StepWarning[];
}

/** Each step's warnings as lines, "Stipple: Stopped at …", for places that list them as text (the CLI, a batch's notes). */
export function stepWarningLines(results: StepResult[], registry: StepRegistry): string[] {
  return results.flatMap((r) => {
    const title = registry.get(r.step)?.title ?? r.step;
    return r.warnings.map((w) => {
      // Name the layer only when the step made more than one, so one-layer output reads plainly.
      const layer = w.layer !== undefined && r.layers.length > 1 ? ` (${r.layers.find((l) => l.id === w.layer)?.name ?? w.layer})` : "";
      return `${title}${layer}: ${w.message}`;
    });
  });
}

export interface RunOptions {
  sourceKey?: string;
  /** Proxy runs: cap the working raster's long side (e.g. 400 while dragging). */
  maxSidePx?: number;
  onStep?: (r: StepResult) => void;
  /**
   * false = stop before an on-demand step whose cached output is stale (the app shows a
   * Run button instead). Default true: the CLI and tests run everything.
   */
  runOnDemand?: boolean;
  /** How far a slow step has got (0..1), by its place in the chain (#114): for a progress bar. */
  onProgress?: (index: number, fraction: number) => void;
  /**
   * Asked before each step that's about to run or be reused (`cached`); false ends the run
   * there, with what the chain has made so far as the output. For a run that only needs the
   * first few steps, or only the quick ones.
   */
  before?: (index: number, cached: boolean) => boolean;
  /**
   * Where the page's other drawings may already be finished at full size: a drag's low-res run
   * takes their lines from there instead of drawing them again.
   */
  finished?: Pipeline;
}

/** A source placed on the paper (`Pipeline.placeStage`), ready to run a recipe from (`Pipeline.runFrom`). */
export interface PlacedStage {
  data: Placed;
  /** What it was placed from and how: the start of every step's cache key. */
  key: string;
  /** Where the picture (or the lines) sits on the paper. */
  frame: Frame;
  /** Project-level warnings from placing (e.g. working resolution capped). */
  warnings: string[];
  /** Smaller than the recipe's working size (`maxSidePx` made a difference). */
  preview?: true;
}

export interface RunOutput<P extends Placed = Placed> {
  output: StageData;
  results: StepResult[];
  /** The source as placed on paper (rasters at working resolution): what step 1 receives. */
  placed: P;
  /** The plot to preview/export: the output if it is a plot, traced-order lines if it ends at lines, else null. */
  plot: Plot | null;
  /** Project-level warnings (e.g. working resolution capped). Step warnings are on each result. */
  warnings: string[];
  /** Indices of on-demand steps held back because they need re-running (empty or one entry). */
  stale: number[];
  /** The page's other drawings alone, to show around a step being looked at; null when there are none. */
  others: { output: StageData; plot: Plot | null } | null;
}

export class StepError extends Error {
  constructor(
    public readonly index: number,
    message: string,
  ) {
    super(message);
  }
}

function checkEntry(stage: StageKind, recipe: Recipe): void {
  if (recipe.input === stage) return;
  throw new Error(`This source enters as ${STAGE_WORDS[stage]}, but the recipe starts at ${STAGE_WORDS[recipe.input]}. Set the recipe's "input" to "${stage}".`);
}

/** The cache of a page with one drawing, which has no id. */
const ALONE = "";

type StepCache = Map<number, { key: string; output: StageData; warnings: StepWarning[] }>;

/**
 * Runs recipes. The source is first placed on paper at the working resolution, then each
 * step's output is cached keyed on (upstream key, step, version, params), so changing
 * step N only recomputes steps N..end.
 *
 * A Pipeline is tied to one source; make a new one (or call `reset`) for a new source.
 */
export class Pipeline {
  /** Each drawing's step outputs, by drawing id: working on another drawing and back runs nothing again. */
  private caches = new Map<string, StepCache>();
  /** Each drawing's finished output (`drawingKey`), for `RunOptions.finished`. */
  private done = new Map<string, { key: string; out: DrawingOutput }>();
  /** What each drawing's cache was last filled for (`drawingKey`), for `adopt`. */
  private ran = new Map<string, string>();
  /** The last masks worked out from the picture, by their settings: smoothing it takes a moment. */
  private weights = new Map<string, Weight | null>();
  private placed: { key: string; data: Placed } | null = null;

  constructor(readonly registry: StepRegistry) {}

  reset(): void {
    this.caches.clear();
    this.done.clear();
    this.ran.clear();
    this.weights.clear();
    this.placed = null;
  }

  /** The source on the paper at the working size, which `run` starts from. Kept, so asking again for the same is free. */
  placeStage(source: Source, recipe: Recipe, opts: Pick<RunOptions, "sourceKey" | "maxSidePx"> = {}): PlacedStage {
    if (sourceStage(source) === "geometry") return this.placeGeometry(source as RawGeometry, recipe, opts);
    const src = source as Exclude<Source, RawGeometry>;
    const { frame, crop } = placeOnPaper(src, recipe.paper, recipe.layout);
    const mmpp = workingMmPerPx(recipe);
    const full = workingSize(frame, crop, mmpp);
    let size = full;
    let preview: { preview?: true } = {};
    if (opts.maxSidePx) {
      const proxy = workingSize(frame, crop, mmpp, Math.min(opts.maxSidePx, MAX_WORKING_SIDE));
      if (proxy.width < size.width) {
        size = proxy;
        preview = { preview: true };
      }
    }
    const key = JSON.stringify([opts.sourceKey ?? "source", frame, crop, size.width, size.height]);
    if (this.placed?.key !== key) {
      const { width, height } = size;
      let data: Placed;
      if ("kind" in src && src.kind === "layers") {
        const layers = src.layers.map((l): Layer => {
          if (l.values.kind === "tone") return { ...l, values: { kind: "tone", data: resample({ width: src.width, height: src.height, channels: 1, data: l.values.data }, crop, width, height) } };
          // Labels can't be averaged: take the nearest source pixel.
          const out = new Uint16Array(width * height);
          for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
              const sx = Math.min(src.width - 1, Math.floor(crop.x + ((x + 0.5) * crop.w) / width));
              const sy = Math.min(src.height - 1, Math.floor(crop.y + ((y + 0.5) * crop.h) / height));
              out[y * width + x] = l.values.data[sy * src.width + sx]!;
            }
          return { ...l, values: { ...l.values, data: out } };
        });
        data = { kind: "layers", width, height, frame, layers };
      } else {
        const img = src as RawImage;
        data = { kind: "image", width, height, channels: img.channels, data: resample(img, crop, width, height), frame };
      }
      this.placed = { key, data };
    }
    return { data: this.placed.data, key, frame, warnings: full.warnings, ...preview };
  }

  /** Lines are scaled into the frame like an image would be (ADR 0005); there is no working resolution. */
  private placeGeometry(src: RawGeometry, recipe: Recipe, opts: Pick<RunOptions, "sourceKey">): PlacedStage {
    const { frame, crop } = placeOnPaper({ width: src.widthMm, height: src.heightMm }, recipe.paper, recipe.layout);
    const key = JSON.stringify([opts.sourceKey ?? "source", "geometry", frame, crop]);
    const warnings = crop.w < src.widthMm - 1e-9 || crop.h < src.heightMm - 1e-9 ? ["Fill crops images, but lines outside the frame aren't cut off yet: use Fit for SVG sources."] : [];
    if (this.placed?.key !== key) {
      const s = frame.widthMm / crop.w;
      const at = (p: Position): Position => [frame.xMm + (p[0] - crop.x) * s, frame.yMm + (p[1] - crop.y) * s];
      const move = (f: GeoFeature): GeoFeature =>
        f.geometry.type === "LineString"
          ? { ...f, geometry: { type: "LineString", coordinates: f.geometry.coordinates.map(at) } }
          : { ...f, geometry: { type: "Polygon", coordinates: f.geometry.coordinates.map((r) => r.map(at)) } };
      const layers = src.layers.map((l) => ({ ...l, features: { type: "FeatureCollection" as const, features: l.features.features.map(move) } }));
      this.placed = { key, data: { kind: "geometry", paper: recipe.paper, layers } };
    }
    return { data: this.placed.data, key, frame, warnings };
  }

  async run<S extends Source>(source: S, recipe: Recipe, opts: RunOptions = {}): Promise<RunOutput<PlacedOf<S>>> {
    checkEntry(sourceStage(source), recipe); // before placing, which can be slow
    return (await this.runFrom(this.placeStage(source, recipe, opts), recipe, opts)) as RunOutput<PlacedOf<S>>;
  }

  /** Run a recipe from a picture already on the paper, without its source (`sourceKey` and `maxSidePx` have done their work). */
  async runFrom(placed: PlacedStage, recipe: Recipe, opts: RunOptions = {}): Promise<RunOutput> {
    checkEntry(placed.data.kind, recipe);
    const active = activeDrawing(recipe);
    const id = active?.id ?? ALONE;
    const own = this.masked(recipe, id);
    const sourceKey = opts.sourceKey ?? "source";
    this.adopt(id, drawingKey(sourceKey, own));
    const ran = await this.runChain(id, placed, own, opts);
    const warnings = [...placed.warnings];
    // A partial run is about this drawing's steps only.
    const r = opts.before ? ran : { ...ran, ...this.mask(ran, recipe, id, own, placed, warnings) };
    const main = { ...r, placed: placed.data, warnings, others: null };
    if (!active || opts.before) return main;

    if (!placed.preview && !r.stale.length) this.done.set(id, { key: drawingKey(sourceKey, own), out: { id, output: r.output, plot: r.plot } });
    const outs: DrawingOutput[] = [];
    for (const d of recipe.drawings!) {
      if (!d.chain || d.hidden) continue;
      const theirs = this.masked(recipe, d.id);
      const key = drawingKey(sourceKey, theirs);
      // Lines are in mm, so full-size ones fit a preview; layers are pixels, and don't.
      const ready = opts.finished?.done.get(d.id);
      if (ready?.key === key && ready.out.plot && !ready.out.plot.rasterLayers) {
        outs.push(ready.out);
        continue;
      }
      this.adopt(d.id, key);
      try {
        const o = await this.runChain(d.id, placed, theirs, { runOnDemand: opts.runOnDemand });
        const out = { id: d.id, ...this.mask(o, recipe, d.id, theirs, placed, warnings) };
        outs.push(out);
        // Stroke order only changes the time, and the readout already says "traced order".
        const looks = o.stale.some((i) => this.registry.get(theirs.steps[i]!.step)?.output !== "plot");
        if (looks) warnings.push(`“${d.name}” has a slow step that hasn't run with these settings, so it shows without it. Exports run it; to see it now, open that drawing and press Run.`);
        if (!o.stale.length && !placed.preview) this.done.set(d.id, { key, out });
      } catch (e) {
        // Not a StepError: its place is in the other drawing, not in the steps on screen.
        throw new Error(`“${d.name}” can't be drawn: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const ids = new Set(recipe.drawings!.map((d) => d.id));
    for (const k of this.caches.keys()) if (k !== ALONE && !ids.has(k)) this.caches.delete(k);
    for (const k of this.ran.keys()) if (k !== ALONE && !ids.has(k)) this.ran.delete(k);
    for (const k of this.done.keys()) if (!ids.has(k)) this.done.delete(k);
    if (!outs.length) return main;
    const all = mergeDrawings(recipe, [{ id, output: r.output, plot: r.plot }, ...outs]);
    const { output, plot } = mergeDrawings(recipe, outs);
    return { ...main, output: all.output, plot: all.plot, warnings: [...warnings, ...all.warnings], others: { output, plot } };
  }

  /** A drawing by itself, its mask worked out (`resolveMask`): all that its part of the page depends on. */
  private masked(recipe: Recipe, id: string): Recipe {
    const { mask: _m, ...own } = standalone(recipe, id);
    const { mask } = resolveMask(recipe, id);
    return { ...own, ...(mask && { mask }) };
  }

  /** What a drawing's steps made, kept to where its mask says. The steps' own results stay whole. */
  private mask(ran: Pick<RunOutput, "output" | "plot">, recipe: Recipe, id: string, own: Recipe, placed: PlacedStage, warnings: string[]): Pick<RunOutput, "output" | "plot"> {
    const whole = { output: ran.output, plot: ran.plot };
    const name = recipe.drawings?.find((d) => d.id === id)?.name;
    const { missing } = resolveMask(recipe, id);
    if (missing !== undefined) warnings.push(`“${missing}” has no mask for ${name ? `“${name}”` : "this drawing"} to be the opposite of, so it is drawn everywhere.`);
    const mask = own.mask;
    if (!mask || mask.kind === "opposite") return whole;
    const key = JSON.stringify([placed.key, mask]);
    let weight = this.weights.get(key);
    if (weight === undefined) {
      const image = placed.data.kind === "image" ? placed.data : null;
      weight = maskWeight(mask, placed.frame, image);
      // Only this placement's: each one by tone holds a picture.
      const here = JSON.stringify([placed.key]).slice(0, -1);
      for (const k of this.weights.keys()) if (!k.startsWith(here) || this.weights.size > 7) this.weights.delete(k);
      this.weights.set(key, weight);
    }
    if (weight) return applyMask(whole, weight);
    warnings.push(`A mask by tone needs a picture, so ${name ? `“${name}”` : "this drawing"} is drawn everywhere.`);
    return whole;
  }

  /**
   * The same drawing under another id (the last one left on a page has none, and the first one
   * gets one when a second is added) takes over what it had worked out, slow steps included.
   */
  private adopt(id: string, key: string): void {
    if (this.ran.get(id) === key) return;
    const from = [...this.ran].find(([k, v]) => k !== id && v === key)?.[0];
    const had = from !== undefined && this.caches.get(from);
    if (had) this.caches.set(id, new Map(had));
    this.ran.set(id, key);
  }

  /** One drawing's steps, each reused from its cache when nothing before it changed. */
  private async runChain(id: string, placed: PlacedStage, recipe: Recipe, opts: RunOptions): Promise<Pick<RunOutput, "output" | "plot" | "results" | "stale">> {
    let cache = this.caches.get(id);
    if (!cache) this.caches.set(id, (cache = new Map()));
    // Print screen angles only mean something once the picture is split into inks.
    const angles = recipe.screenAngles === true && lanesOf(recipe, this.registry).split !== null;
    const ctx: StepContext = {
      paper: recipe.paper,
      target: recipe.target,
      inks: recipe.inks,
      inkFor: (id, inkId) => inkFor(recipe, id, inkId),
      passOrder: recipe.passOrder,
      screenAngle: (id, i) => (angles ? printScreenAngle(id, i) : 0),
      ...(placed.preview && { preview: true as const }),
    };
    // A pen's chisel tip is only the preview (#122) and its library link only a label (#221):
    // leaving them out keeps a slow plot step done.
    const inkKey = JSON.stringify([recipe.inks.map(({ tip: _tip, penId: _penId, ...ink }) => ink), recipe.layerInks, recipe.passOrder]);
    const widthKey = JSON.stringify([recipe.inks.map((i) => [i.id, i.widthMm]), recipe.layerInks]);
    let key = `${placed.key}|${JSON.stringify(withoutBudget(recipe.target))}`;
    let data: StageData = placed.data;
    const results: StepResult[] = [];
    const stale: number[] = [];
    for (const [index, rs] of recipe.steps.entries()) {
      if (rs.enabled === false) continue;
      const def = this.registry.get(rs.step);
      if (!def) throw new StepError(index, `unknown step "${rs.step}"`);
      // A layer step may work on the layers that lines still carry (`fitsStage`).
      const onLeftLayers = !!def.runLayer && def.input === "layers" && data.kind === "geometry";
      if (def.input !== data.kind && !onLeftLayers) throw new StepError(index, `${def.title} needs ${def.input} but receives ${data.kind}`);
      key = `${key}>${def.id}@${def.version}${JSON.stringify([rs.params, rs.layers, rs.layerParams])}`;
      if (def.output === "plot") key += inkKey;
      if (def.usesScreenAngles && angles) key += "|screen-angles";
      if (def.usesInkWidths && def.output !== "plot") key += widthKey;
      const inks = def.inkKey?.(rs.params as never, recipe.inks);
      if (inks !== undefined) key += `|inks${JSON.stringify(inks)}`;
      const hit = cache.get(index);
      if (opts.runOnDemand === false && def.cost === "on-demand" && hit?.key !== key) {
        stale.push(index);
        break;
      }
      if (opts.before && !opts.before(index, hit?.key === key)) break;
      const t0 = performance.now();
      let cached = false;
      let warnings: StepWarning[] = [];
      if (hit && hit.key === key) {
        data = hit.output;
        warnings = hit.warnings;
        cached = true;
      } else {
        try {
          // Params were validated by loadRecipe; the registry erases their static type.
          const progress = opts.onProgress && ((f: number) => opts.onProgress!(index, f));
          data = await applyStep(def, data, rs, progress ? { ...ctx, progress } : ctx, warnings);
        } catch (e) {
          if (e instanceof StepError) throw e;
          throw new StepError(index, e instanceof Error ? e.message : String(e));
        }
        cache.set(index, { key, output: data, warnings });
      }
      const r: StepResult = { index, step: def.id, output: data, ms: performance.now() - t0, cached, layers: describeLayers(data), warnings };
      results.push(r);
      opts.onStep?.(r);
    }
    // Drop cache entries past the end of a shortened recipe.
    for (const k of cache.keys()) if (k >= recipe.steps.length) cache.delete(k);
    const plot = data.kind === "plot" ? data : data.kind === "geometry" ? toPlot(data, ctx) : null;
    return { output: data, results, plot, stale };
  }
}

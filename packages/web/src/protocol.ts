import type { ExportFormat, Frame, LayerInfo, Paint, PenChoice, Plot, Recipe, Source, StageKind, StepWarning } from "@plotlab/engine";
import type { PlotEstimate } from "@plotlab/machines";
import type { PlacedPicture } from "./dragProtocol.ts";

/** What to show in the view: a step's output (by index), the placed source, or the end result. */
export type InspectTarget = number | "source" | null;

/** A raster encoded as PNG, laid over `frame` on the paper. `color` is null for images. */
export interface RasterView {
  id: string;
  name: string;
  color: string | null;
  mix: "multiply" | "normal";
  frame: Frame;
  png: Blob;
}

/** A stage's data, ready to draw: rasters (image or layers) and/or lines. */
export interface InspectView {
  kind: StageKind | "source";
  /** Step index, or -1 for the source. */
  index: number;
  /** The step's id (`RecipeStep.id`), or "source": what this is a view of, whatever its place in the chain. */
  step: string;
  rasters: RasterView[];
  plot: Plot | null;
}

export interface StepInfo {
  index: number;
  /** The step's stable id (`RecipeStep.id`). */
  id: string;
  step: string;
  ms: number;
  cached: boolean;
  layers: LayerInfo[];
  /** What the step reported while it ran (shown on its card). */
  warnings: StepWarning[];
}

export type ToWorker =
  | { type: "source"; source: Source; key: string }
  | {
      type: "run";
      id: number;
      recipe: Recipe;
      proxy: boolean;
      inspect: InspectTarget;
      /** Compare stages: also send each of these stages from this same run (one per strip); null = not comparing. */
      compare: InspectTarget[] | null;
      runOnDemand: boolean;
      proof: boolean;
      /** Also send strip thumbnails, this many pixels on the paper's long side; null = none. */
      thumbs: number | null;
      /** Plot mode's strip: also draw one picture per pass, in the background, at this size; null = none. */
      passes: number | null;
      /** Also send the picture as placed on the paper, for the view worker, when it's not the one last sent. */
      placed: boolean;
    }
  /** Suggest a palette from the source picture; answered with `suggested`. */
  | { type: "suggest"; id: number; n: number; seed: number }
  /** Rank pens for the picture as it reaches step `step`; answered with `suggested-pens`. */
  | { type: "suggest-pens"; id: number; recipe: Recipe; step: string; pens: Array<{ id: string; paint: Paint }>; paper: Paint; n: number }
  /** Full-resolution run (on-demand steps included) → files for the target. */
  | { type: "export"; id: number; recipe: Recipe; format: ExportFormat; stem: string }
  /** A checkpoint's picture: the end result of `recipe`, `side` px on the paper's long side. */
  | { type: "thumbnail"; id: number; recipe: Recipe; side: number }
  /**
   * Preset gallery pictures, one per item, drawn in the background (a run or export that
   * arrives meanwhile goes first). A newer gallery request replaces what's left of this one.
   */
  | { type: "gallery"; id: number; side: number; items: Array<{ key: string; recipe: Recipe }> };

export type FromWorker =
  | {
      type: "result";
      id: number;
      proxy: boolean;
      plot: Plot | null;
      estimate: PlotEstimate | null;
      warnings: string[];
      /** The working raster: what step 1 sees (full-resolution runs only; null for SVG lines). */
      working: { width: number; height: number; mmPerPx: number } | null;
      steps: StepInfo[];
      /** On-demand steps that need a Run (their output would be stale). */
      stale: number[];
      /** The same, by step id (`stale` is by place in this run's recipe). */
      staleIds: string[];
      /** The image or layers wherever the chain stopped short of lines, to composite under the plot. */
      rasterLayers: RasterView[];
      /** The page's other drawings alone (ADR 0021), to show faintly around a step; null when there are none. */
      others: { rasters: RasterView[]; plot: Plot | null } | null;
      inspected: InspectView | null;
      /** Compare stages: one view per asked-for strip (null for a step that isn't there); null when not asked. */
      compared: Array<InspectView | null> | null;
      underlay: RasterView | null;
      /** The page as it will export (when asked for). */
      proof: RasterView | null;
    }
  /**
   * Strip thumbnails after a run, by box key ("source" or step id). Sent after the result and
   * cut short when a newer request is waiting (the canvas comes first), so `items` may cover
   * only some of `keys`; keys not listed are no longer in the strip. keys null: none could be
   * drawn (the strip stays as it was); sent so the app stops waiting for this run's pictures.
   */
  | { type: "thumbs"; id: number; side: number; keys: string[] | null; items: Array<{ key: string; png: Blob }> }
  /** After run `id`, when asked: the picture as placed on the paper, for the view worker (`viewChannel.ts`). */
  | ({ type: "placed"; id: number } & PlacedPicture)
  /**
   * One pass's picture for Plot mode's strip (that pen's lines only), drawn in the background
   * after a run. `keys`: the run's passes (layer ids); pictures of other passes are gone.
   */
  | { type: "pass-thumb"; id: number; keys: string[]; key: string; png: Blob | null }
  /** A checkpoint's picture; null if it couldn't be drawn. */
  | { type: "thumbnail"; id: number; png: Blob | null }
  /** One preset gallery picture; null if that preset couldn't be drawn on this source. */
  | { type: "gallery-thumb"; id: number; key: string; png: Blob | null }
  | { type: "exported"; id: number; name: string; mime: string; data: Uint8Array | string; notes: string[] }
  | { type: "suggested"; id: number; text: string | null; error: string | null }
  | { type: "suggested-pens"; id: number; choice: PenChoice | null; error: string | null }
  | { type: "export-error"; id: number; message: string }
  /** How far a slow step in run (or export) `id` has got, 0..1 (#114); sent while it works. */
  | { type: "progress"; id: number; index: number; fraction: number }
  | { type: "error"; id: number; index?: number; message: string };

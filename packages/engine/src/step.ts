import type { ParamDecls, ParamValues } from "./params.ts";
import type { PassOrder, Target } from "./project.ts";
import type { Frame, GeometryLayer, Ink, Layer, LayerValueKind, Paper, StageDataOf, StageKind } from "./types.ts";

/**
 * Cost hint for the UI. `live` steps recompute while a slider is dragged; `on-demand`
 * steps show an Update button. A global Live/Manual toggle overrides it.
 */
export type StepCost = "live" | "on-demand";

/** What a step can see besides its input: project-level settings from the recipe. */
export interface StepContext {
  paper: Paper;
  target: Target;
  inks: Ink[];
  /**
   * The ink for a layer id. Only steps that output a plot should depend on inks: the
   * pipeline leaves ink changes out of other steps' cache keys so recolouring is instant.
   * A step that sets `usesInkWidths` may read the ink's `widthMm` (its cache keys on widths).
   */
  inkFor(layerId: string, inkId?: string): Ink;
  passOrder: PassOrder;
  /**
   * The print screen angle (degrees) to turn a layer's lattice by, given its id and place
   * among the layers: the layer's print angle when the recipe's screen angles are on, else 0.
   * Only steps that set `usesScreenAngles` may depend on it (the pipeline keys their cache on it).
   */
  screenAngle?(layerId: string, index: number): number;
  /**
   * Set on a drag preview running at a lower resolution than the real run: leave out warnings
   * about the working detail, since the real run may be fine.
   */
  preview?: true;
  /** Report progress 0..1 for slow steps. */
  progress?: (fraction: number) => void;
  /**
   * Tell the person something went sideways without failing (e.g. a cap was hit), in plain
   * words: what happened and what to change. Shown on the step's card and printed by the CLI.
   * The pipeline always provides it; it is optional so steps can be called without one.
   */
  warn?: (message: string) => void;
}

/** A warning a step raised while it ran. `layer` is set for per-layer runs (ADR 0009). */
export interface StepWarning {
  message: string;
  layer?: string;
}

/** The pixel grid all layers of a Layers value share. */
export interface Grid {
  width: number;
  height: number;
  frame: Frame;
}

/** What a layer-acting step returns for one layer. */
export type LayerOutOf<O extends StageKind> = O extends "layers" ? Layer : O extends "geometry" ? GeometryLayer : never;

export interface StepDefinition<
  I extends StageKind = StageKind,
  O extends StageKind = StageKind,
  D extends ParamDecls = ParamDecls,
> {
  /** Stable id used in recipes and on the CLI. */
  id: string;
  /** Bump when output for the same params changes. Provide `migrate` for param changes. */
  version: number;
  title: string;
  /**
   * New method that may still change: the UI shows a badge, and recipes written for an
   * older version load with a warning instead of a guaranteed `migrate` (ADR 0002).
   */
  experimental?: boolean;
  /** One-line summary (tooltip, `steps list`). */
  summary: string;
  input: I;
  output: O;
  cost: StepCost;
  params: D;
  /** Long-form help (markdown): analog history, what the sliders do physically. */
  help: string;
  /** Whole-stage steps implement `run`. */
  run?(input: StageDataOf<I>, params: ParamValues<D>, ctx: StepContext): StageDataOf<O> | Promise<StageDataOf<O>>;
  /**
   * Layer-acting steps (input "layers") implement `runLayer` instead. The engine applies
   * it to the selected layers with their per-layer params and passes the rest through
   * (ADR 0009).
   */
  runLayer?(layer: Layer, params: ParamValues<D>, ctx: StepContext, grid: Grid): LayerOutOf<O> | Promise<LayerOutOf<O>>;
  /**
   * Default inks for the layers this step makes, by layer id (e.g. Separate CMYK's cyan,
   * magenta, yellow and black). Adding the step to a recipe adds any of these inks the
   * recipe lacks (matched by ink id) and points layers that have no ink yet at them.
   */
  layerInks?: Record<string, Ink>;
  /**
   * A lines → lines step that treats each layer on its own (Fill). Like a layer step it takes
   * a layer selector and per-layer settings (ADR 0009, Independent inks): the engine runs it
   * on each selected layer with that layer's settings and passes the others through.
   */
  linesPerLayer?: boolean;
  /** Lattice steps (Fill): their output follows the recipe's print screen angles (`StepContext.screenAngle`). */
  usesScreenAngles?: boolean;
  /** Steps that draw at the pen's width (Fill's solid and single dot): their output follows each layer's ink width. */
  usesInkWidths?: boolean;
  /**
   * What this step's output depends on in the page's inks, for its cache key; undefined for
   * nothing (then recolouring doesn't run it again). Cell dither matches cells to the pens' colours.
   */
  inkKey?(params: ParamValues<D>, inks: Ink[]): unknown;
  /** Layer value kinds `runLayer` can handle (default: both). */
  accepts?: LayerValueKind[];
  /**
   * Upgrade params written for an older version. Return the new params plus a
   * human-readable note shown as a warning. `scope` is "layer" when upgrading a per-layer
   * override (which holds only the keys the user set), so new keys belong at "step" only.
   */
  migrate?(params: Record<string, unknown>, fromVersion: number, scope?: "step" | "layer"): { params: Record<string, unknown>; note: string };
}

/** Identity helper that keeps the generic types inferred. */
export function defineStep<I extends StageKind, O extends StageKind, D extends ParamDecls>(
  def: StepDefinition<I, O, D>,
): StepDefinition<I, O, D> {
  if (!def.run === !def.runLayer) throw new Error(`step "${def.id}" must define exactly one of run / runLayer`);
  if (def.runLayer && (def.input !== "layers" || (def.output !== "layers" && def.output !== "geometry"))) {
    throw new Error(`step "${def.id}": runLayer needs layers → layers or layers → lines`);
  }
  return def;
}

// The registry erases per-step generics; validation happens through `resolveParams`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyStep = StepDefinition<any, any, any>;

export class StepRegistry {
  private steps = new Map<string, AnyStep>();
  constructor(steps: AnyStep[] = []) {
    for (const s of steps) this.register(s);
  }
  register(step: AnyStep): void {
    if (this.steps.has(step.id)) throw new Error(`step "${step.id}" registered twice`);
    this.steps.set(step.id, step);
  }
  get(id: string): AnyStep | undefined {
    return this.steps.get(id);
  }
  list(): AnyStep[] {
    return [...this.steps.values()];
  }
}

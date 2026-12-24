import { Pipeline, placementKey, type Recipe, type RecipeStep, type Source, type StageData, type StepRegistry } from "@plotlab/engine";
import type { FromViewWorker, PlacedPicture, ViewRequest } from "./dragProtocol.ts";
import type { InspectView } from "./protocol.ts";

/** Longest side of the low-res proxy used while dragging. */
export const PROXY_SIDE = 400;
/** While dragging, a stage is drawn at full size when its steps take no longer than this. */
export const VIEW_BUDGET_MS = 25;
/** Largest placed picture the view worker keeps at full size (24 MB in colour). */
export const VIEW_MAX_PIXELS = 2_000_000;

/**
 * The picture on the paper for the view worker, at both sizes; null for a source of lines.
 * `full` and `proxy` are the pipeline worker's own, so what they've already placed is reused.
 */
export function placedPicture(full: Pipeline, proxy: Pipeline, src: { source: Source; key: string }, recipe: Recipe): PlacedPicture | null {
  const big = full.placeStage(src.source, recipe, { sourceKey: src.key });
  if (big.data.kind === "geometry") return null;
  const preview = proxy.placeStage(src.source, recipe, { sourceKey: src.key, maxSidePx: PROXY_SIDE });
  if (preview.data.kind === "geometry") return null;
  const pixels = big.data.width * big.data.height;
  return {
    sourceKey: src.key,
    placement: placementKey(recipe),
    full: pixels <= VIEW_MAX_PIXELS ? big : null,
    preview,
    scale: (preview.data.width * preview.data.height) / pixels,
  };
}

/** A stage to draw: `target` is the step's place in the chain. */
export interface DrawnStage {
  data: StageData;
  target: number;
  size: "full" | "preview";
}

/** What a stage's picture depends on besides its data. */
const look = (r: Recipe, target: number) => JSON.stringify([r.steps[target]!.id, r.inks, r.layerInks, r.passOrder, r.paper]);

/**
 * The view worker's work: while a slider moves, draw the stages being looked at, starting
 * from the picture on the paper and stopping at the last of them. The pipeline worker runs
 * the whole chain at preview size meanwhile (the marks), so nothing here waits for it.
 */
export class DragViews {
  private readonly full: Pipeline;
  private readonly preview: Pipeline;
  private picture: PlacedPicture | null = null;
  /** Each step's time here at full size, by id: a running average that starts from `hint`, its time in the full run. */
  private fullMs = new Map<string, { hint: number; ms: number }>();
  /** The same at preview size. */
  private previewMs = new Map<string, number>();
  /** What was last sent for each place, to skip a stage that didn't change. */
  private sent = new Map<number, { data: StageData; look: string }>();

  constructor(private readonly registry: StepRegistry) {
    this.full = new Pipeline(registry);
    this.preview = new Pipeline(registry);
  }

  /** The picture to start from, from now on. */
  take(p: PlacedPicture): void {
    this.picture = p;
    this.full.reset();
    this.preview.reset();
    this.sent.clear();
  }

  /** Draw a request's stages in order, each posted as soon as it's drawn; `viewed` ends it, whatever happens. */
  async answer(req: ViewRequest, draw: (s: DrawnStage, recipe: Recipe) => Promise<InspectView>, post: (m: FromViewWorker) => void): Promise<void> {
    if (req.first) this.sent.clear();
    const left: number[] = [];
    for (const [at, target] of req.targets.entries()) {
      // The full run that handed the picture over also put it on screen, at full size.
      if (target === "source" && this.picture) continue;
      try {
        const stage = typeof target === "number" && req.recipe.steps[target] ? await this.stage(req, target) : null;
        if (!stage) {
          left.push(at);
          this.sent.delete(at);
          continue;
        }
        const was = this.sent.get(at), now = { data: stage.data, look: look(req.recipe, stage.target) };
        if (was && was.data === now.data && was.look === now.look) continue;
        post({ type: "view", id: req.id, at, view: await draw(stage, req.recipe) });
        this.sent.set(at, now);
      } catch {
        // The marks run fails at the same step and says why.
        left.push(at);
        this.sent.delete(at);
      }
    }
    post({ type: "viewed", id: req.id, left });
  }

  /** The stage at full size if its steps are quick enough, else at preview size; null when Compare leaves it to the marks. */
  private async stage(req: ViewRequest, target: number): Promise<DrawnStage | null> {
    const p = this.picture;
    if (!p) return null;
    const { recipe } = req;
    const fullEst = (id: string) => {
      const hint = req.fullMs[id] ?? Infinity, own = this.fullMs.get(id);
      return own?.hint === hint ? own.ms : hint;
    };
    if (p.full) {
      const r = await this.upTo(this.full, p.full, recipe, target, fullEst, VIEW_BUDGET_MS);
      if (r) {
        for (const x of r.results) {
          if (x.cached) continue;
          const id = recipe.steps[x.index]!.id;
          this.fullMs.set(id, { hint: req.fullMs[id] ?? Infinity, ms: average(fullEst(id), x.ms) });
        }
        return { data: r.output, target, size: "full" };
      }
    }
    const previewEst = (id: string) => this.previewMs.get(id) ?? fullEst(id) * p.scale;
    const r = await this.upTo(this.preview, p.preview, recipe, target, previewEst, req.targets.length > 1 ? VIEW_BUDGET_MS : Infinity);
    if (!r) return null;
    for (const x of r.results) if (!x.cached) this.previewMs.set(recipe.steps[x.index]!.id, average(previewEst(recipe.steps[x.index]!.id), x.ms));
    return { data: r.output, target, size: "preview" };
  }

  /** Run up to `target`; null, without running anything, when the steps that need it would take longer than `budgetMs`. */
  private async upTo(pipe: Pipeline, from: PlacedPicture["preview"], recipe: Recipe, target: number, estimate: (id: string) => number, budgetMs: number) {
    let asked = false, over = false;
    const r = await pipe.runFrom(from, recipe, {
      runOnDemand: false,
      before: (index, cached) => {
        if (index > target) return false;
        if (cached || asked) return true;
        // The first step that has to run: every step after it has to as well.
        asked = true;
        over = this.cost(recipe.steps.slice(index, target + 1), estimate) > budgetMs;
        return !over;
      },
    });
    return over ? null : r;
  }

  /** What these steps would take together; an on-demand step never runs here, and nothing runs after it. */
  private cost(steps: RecipeStep[], estimate: (id: string) => number): number {
    let ms = 0;
    for (const s of steps) {
      if (s.enabled === false) continue;
      if (this.registry.get(s.step)?.cost === "on-demand") break;
      ms += estimate(s.id);
    }
    return ms;
  }
}

/** A running average: one slow moment doesn't decide, a step that's really slow does within a picture or two. */
const average = (was: number, ms: number) => (Number.isFinite(was) ? was * 0.7 + ms * 0.3 : ms);

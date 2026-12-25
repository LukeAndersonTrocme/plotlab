import { Pipeline, placementKey, type PlacedStage, type Recipe, type RecipeStep, type Source, type StageData, type StepRegistry, type StepResult } from "@plotlab/engine";
import type { FromViewWorker, PlacedPicture, ViewRequest } from "./dragProtocol.ts";
import type { InspectView } from "./protocol.ts";

/** Longest side of the low-res proxy used while dragging. */
export const PROXY_SIDE = 400;
/** While dragging, a stage is drawn at full size when the steps that change with the slider take no longer than this. */
export const VIEW_BUDGET_MS = 25;
/** The steps before those run once, for a drag's first picture, and are kept: it may wait this long for them. */
export const SETUP_BUDGET_MS = 200;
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
  /** The same at preview size (`hint` is still the time at full size). */
  private previewMs = new Map<string, { hint: number; ms: number }>();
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
    // Placed differently (a request that waited while the margin changed): this picture isn't it.
    if (this.picture?.placement !== placementKey(req.recipe)) return post({ type: "viewed", id: req.id, left: [...req.targets.keys()] });
    for (const [at, target] of req.targets.entries()) {
      // The full run that handed the picture over also put it on screen, at full size.
      if (target === "source") continue;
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
    const hintOf = (id: string) => req.fullMs[id] ?? Infinity;
    // What this worker measured counts until the step's next full run says something new.
    const measured = (times: Map<string, { hint: number; ms: number }>, id: string) => {
      const t = times.get(id);
      return t?.hint === hintOf(id) ? t.ms : undefined;
    };
    const fullEst = (id: string) => measured(this.fullMs, id) ?? hintOf(id);
    const previewEst = (id: string) => measured(this.previewMs, id) ?? fullEst(id) * p.scale;
    const learn = (times: Map<string, { hint: number; ms: number }>, estimate: (id: string) => number, results: StepResult[]) => {
      for (const x of results) {
        if (x.cached) continue;
        const id = recipe.steps[x.index]!.id;
        times.set(id, { hint: hintOf(id), ms: average(estimate(id), x.ms) });
      }
    };
    if (p.full) {
      const r = await this.upTo(this.full, p.full, req, target, fullEst);
      if (r) {
        learn(this.fullMs, fullEst, r.results);
        return { data: r.output, target, size: "full" };
      }
    }
    const r = await this.upTo(this.preview, p.preview, req, target, req.targets.length > 1 ? previewEst : null);
    if (!r) return null;
    learn(this.previewMs, previewEst, r.results);
    return { data: r.output, target, size: "preview" };
  }

  /** Run up to `target`; null, without running anything, when `estimate` says that's too slow. No estimate: run it anyway. */
  private async upTo(pipe: Pipeline, from: PlacedStage, { recipe, changed }: ViewRequest, target: number, estimate: ((id: string) => number) | null) {
    let asked = false, over = false;
    const r = await pipe.runFrom(from, recipe, {
      runOnDemand: false,
      before: (index, cached) => {
        if (index > target) return false;
        if (cached || asked || !estimate) return true;
        // The first step that has to run: every step after it has to as well.
        asked = true;
        over = this.tooSlow(recipe.steps.slice(index, target + 1), changed - index, estimate);
        return !over;
      },
    });
    return over ? null : r;
  }

  /** Whether these steps are too slow for a drag: those from `changed` on run for every picture, those before it once. */
  private tooSlow(steps: RecipeStep[], changed: number, estimate: (id: string) => number): boolean {
    let once = 0, always = 0;
    for (const [i, s] of steps.entries()) {
      if (s.enabled === false) continue;
      // Never run here, so nothing after it runs either.
      if (this.registry.get(s.step)?.cost === "on-demand") break;
      if (i < changed) once += estimate(s.id);
      else always += estimate(s.id);
    }
    return once > SETUP_BUDGET_MS || always > VIEW_BUDGET_MS;
  }
}

/** A running average: one slow moment doesn't decide, a step that's really slow does within a picture or two. */
const average = (was: number, ms: number) => (Number.isFinite(was) ? was * 0.7 + ms * 0.3 : ms);

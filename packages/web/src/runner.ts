import type { ExportFormat, Paint, PenChoice, Plot, Recipe, Source } from "@plotlab/engine";
import type { PlotEstimate } from "@plotlab/machines";
import type { FromWorker, InspectTarget, InspectView, RasterView, StepInfo, ToWorker } from "./protocol.ts";
import { mergeStages, ViewChannel, type Stages } from "./viewChannel.ts";

export interface RunState {
  plot: Plot | null;
  estimate: PlotEstimate | null;
  warnings: string[];
  working: { width: number; height: number; mmPerPx: number } | null;
  steps: StepInfo[];
  stale: number[];
  /** The stale steps by id: the strip's statuses follow ids, so a reorder can't borrow another step's. */
  staleIds: string[];
  rasterLayers: RasterView[];
  /** The page's other drawings alone (ADR 0021); null when there are none. */
  others: { rasters: RasterView[]; plot: Plot | null } | null;
  inspected: InspectView | null;
  /** Compare stages: one view per strip, from the same run as the canvas; null when not comparing. */
  compared: Array<InspectView | null> | null;
  underlay: RasterView | null;
  proof: RasterView | null;
  /** Strip thumbnails by box key ("source" or step id); they may lag the canvas a little. */
  thumbs: Record<string, Blob>;
  /** Thumbnail keys received from the latest run (the rest are stale while busy or thumbsPending). */
  freshThumbs: string[];
  /**
   * The latest run has ended but its strip thumbnails haven't arrived yet (the worker posts
   * them after the result), so the strip still shows the run before's pictures.
   */
  thumbsPending: boolean;
  /** Plot mode's strip: one picture per pass, by layer id; drawn in the background, so they may lag. */
  passThumbs: Record<string, Blob>;
  /** True while a slider's drag is on the canvas: the lines, at least, are a low-res proxy's (full resolution comes on release). */
  refining: boolean;
  busy: boolean;
  /** A slow step's progress in the run in flight (#114): its place in the chain, 0..1; null when none reported. */
  progress: { index: number; fraction: number } | null;
  error: { message: string; index?: number } | null;
}

export const EMPTY_RUN: RunState = {
  plot: null,
  estimate: null,
  warnings: [],
  working: null,
  steps: [],
  stale: [],
  staleIds: [],
  rasterLayers: [],
  others: null,
  inspected: null,
  compared: null,
  underlay: null,
  proof: null,
  thumbs: {},
  freshThumbs: [],
  thumbsPending: false,
  passThumbs: {},
  refining: false,
  busy: false,
  progress: null,
  error: null,
};

/** Place of the first step of `recipe` that isn't the same in `was`; past the end when none differs. */
function firstChanged(was: Recipe | null, recipe: Recipe): number {
  const i = recipe.steps.findIndex((s, k) => JSON.stringify(s) !== JSON.stringify(was?.steps[k]));
  return i < 0 ? recipe.steps.length : i;
}

/**
 * Talks to the pipeline worker. Coalesces requests: at most one run in flight, and only
 * the latest pending request is kept, so dragging a slider never builds a queue.
 *
 * With `dragViews`, a second worker draws the stage being looked at while a slider moves
 * (`viewChannel.ts`, ADR 0018), so the canvas doesn't wait for the rest of the chain. The
 * proxy run still brings everything else: the lines, the strip, the time (the *marks*).
 */
export class Runner {
  private worker = Runner.spawn();
  private disposed = false;
  /** The source last sent, to send again to a fresh worker after Cancel. */
  private source: { source: Source; key: string } | null = null;
  private nextId = 1;
  private inFlight: number | null = null;
  /** The run last sent: only its thumbnails count as fresh. */
  private latestRun: number | null = null;
  /** Whether the run in flight was sent with a strip (the worker then posts its thumbnails). */
  private inFlightThumbs = false;
  /** The ended run whose thumbnails are still to come; null when none. */
  private thumbsFor: number | null = null;
  private pending: { recipe: Recipe; proxy: boolean; runOnDemand: boolean; position: number } | null = null;
  /** Draws the stage looked at while a slider moves; null when not asked for. */
  private readonly views: ViewChannel | null;
  /** The latest request to `views`: how far the drag has got. */
  private position = 0;
  private inFlightPosition = 0;
  /** The stages of the last result that wasn't the final word, for places `views` lets go of later. */
  private marks: { stages: Stages; position: number } | null = null;
  /** Each step's time in its last full run, by step id. */
  private fullMs: Record<string, number> = {};
  /** The recipe in flight, and that of the last full result: a drag's slider is on the first step that differs. */
  private inFlightRecipe: Recipe | null = null;
  private fullRecipe: Recipe | null = null;
  /** The first run id that can be of the current source. */
  private sourceSince = 1;
  /** The last run asked for was a drag preview: the canvas shows (or is about to show) a low-res picture. */
  previewing = false;
  /** Which stage the view shows; sent with every run. */
  inspect: InspectTarget = null;
  /** Compare stages: the stage each strip shows, drawn in the same run; null = not comparing. */
  compare: InspectTarget[] | null = null;
  /** Also render the page as it will export (not while comparing: the strips replace the canvas). */
  proof = false;
  /** Strip thumbnail size in pixels (long side of the paper); null = no strip on screen. */
  thumbs: number | null = null;
  /** Pass picture size for Plot mode's strip; null = not in Plot mode. */
  passes: number | null = null;
  private exports = new Map<number, { resolve: (f: { name: string; mime: string; data: Uint8Array | string; notes: string[] }) => void; reject: (e: Error) => void }>();
  private suggests = new Map<number, { resolve: (answer: unknown) => void; reject: (e: Error) => void }>();
  private pictures = new Map<number, (png: Blob | null) => void>();
  private gallerySeen: { id: number; onThumb: (key: string, png: Blob | null) => void } | null = null;
  state: RunState = EMPTY_RUN;

  constructor(private onChange: (s: RunState) => void, opts: { dragViews?: boolean } = {}) {
    this.views = opts.dragViews
      ? new ViewChannel({ view: (at, view) => this.showView(at, view), left: (places, id) => this.showMarks(places, id) })
      : null;
    this.listen();
  }

  private static spawn(): Worker {
    return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  }

  private listen(): void {
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.receive(e.data);
  }

  setSource(source: Source, key: string): void {
    // Answers about the old picture must not reach the new one's recipe.
    if (this.source && this.source.key !== key) this.dropSuggests("The picture changed, so Suggest stopped. Try it again.");
    this.source = { source, key };
    this.sourceSince = this.nextId;
    this.views?.forget();
    this.marks = null;
    const msg: ToWorker = { type: "source", source, key };
    this.worker.postMessage(msg);
  }

  /**
   * Stop what the worker is doing (#114): a slow step can't be interrupted mid-loop, so the
   * worker is stopped and a fresh one gets the source. What's on screen stays (the previous
   * result); an export in flight fails as cancelled; checkpoint pictures come back empty.
   * The fresh worker has no caches, so the next run redoes the fast steps. An edit made
   * during the run still runs, without its Run press. False when nothing was running.
   */
  cancel(): boolean {
    if (this.inFlight === null && this.exports.size === 0) return false;
    this.worker.terminate();
    this.restart();
    return true;
  }

  /**
   * Make sure there's a worker: after `dispose`, a fresh one; otherwise nothing changes. An effect
   * that disposes the runner calls this first, since in development StrictMode runs every effect,
   * cleans it up and runs it again.
   */
  start(): void {
    if (!this.disposed) return;
    this.disposed = false;
    this.restart();
  }

  /** A fresh worker with the source, in place of one that was stopped; whatever that one still owed is dropped. */
  private restart(): void {
    this.worker = Runner.spawn();
    this.listen();
    if (this.source) this.setSource(this.source.source, this.source.key);
    for (const p of this.exports.values()) p.reject(new Error("Export cancelled."));
    this.exports.clear();
    this.dropSuggests("Suggest was cancelled.");
    for (const done of this.pictures.values()) done(null);
    this.pictures.clear();
    this.gallerySeen = null;
    this.inFlight = null;
    this.thumbsFor = null;
    if (this.pending) this.pending = { ...this.pending, runOnDemand: false };
    this.set({ busy: false, progress: null, thumbsPending: false });
    this.pump();
  }

  /**
   * proxy = true while dragging; false on release. runOnDemand = also run on-demand steps
   * (the Run button); otherwise they keep their last output or wait.
   */
  request(recipe: Recipe, proxy: boolean, runOnDemand = false): void {
    // A pending Run press survives being superseded by a later edit.
    const keep = !proxy && (runOnDemand || (this.pending?.runOnDemand ?? false));
    const targets = this.compare ?? (this.inspect !== null ? [this.inspect] : null);
    // Letting go keeps the drag's picture until the full result, unless another stage is looked at.
    if (proxy && targets) this.position = this.views?.request(recipe, targets, this.fullMs, firstChanged(this.fullRecipe, recipe)) ?? 0;
    else if (proxy || !this.views?.isFor(targets)) this.views?.stop();
    this.pending = { recipe, proxy, runOnDemand: keep, position: this.position };
    this.previewing = proxy;
    this.pump();
  }

  private pump(): void {
    if (this.inFlight !== null || !this.pending) return;
    const { recipe, proxy, runOnDemand, position } = this.pending;
    this.pending = null;
    this.inFlightPosition = position;
    this.inFlightRecipe = recipe;
    const id = this.nextId++;
    this.inFlight = id;
    this.latestRun = id;
    this.inFlightThumbs = !!this.thumbs;
    const msg: ToWorker = { type: "run", id, recipe, proxy, inspect: this.inspect, compare: this.compare, runOnDemand, proof: this.proof && !this.compare, thumbs: this.thumbs, passes: this.passes, placed: this.views !== null && !proxy };
    this.worker.postMessage(msg);
    this.set({ busy: true, freshThumbs: [] });
  }

  /** A palette of `n` paints picked from the source picture, as the cell dither's palette text. */
  suggest(n: number, seed: number): Promise<string> {
    return this.ask({ type: "suggest", id: this.nextId++, n, seed }) as Promise<string>;
  }

  /** The library pens (`cellPens.ts` `penRequest`) that suit the picture as it reaches step `step`. */
  suggestPens(recipe: Recipe, step: string, pens: Array<{ id: string; paint: Paint }>, paper: Paint, n: number): Promise<PenChoice> {
    return this.ask({ type: "suggest-pens", id: this.nextId++, recipe, step, pens, paper, n }) as Promise<PenChoice>;
  }

  private dropSuggests(why: string): void {
    for (const p of this.suggests.values()) p.reject(new Error(why));
    this.suggests.clear();
  }

  private ask(msg: Extract<ToWorker, { type: "suggest" | "suggest-pens" }>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      this.suggests.set(msg.id, { resolve, reject });
      this.worker.postMessage(msg);
    });
  }

  /** Export files for the target. Runs after any run in flight (the worker handles messages in order). */
  export(recipe: Recipe, format: ExportFormat, stem: string): Promise<{ name: string; mime: string; data: Uint8Array | string; notes: string[] }> {
    const id = this.nextId++;
    const msg: ToWorker = { type: "export", id, recipe, format, stem };
    return new Promise((resolve, reject) => {
      this.exports.set(id, { resolve, reject });
      this.worker.postMessage(msg);
    });
  }

  /**
   * The end result of `recipe` as a PNG (a checkpoint's picture), from the strip's thumbnail
   * renderer in the worker. Drawn in the background at about `side` px, behind any run, and
   * without running on-demand steps.
   */
  thumbnail(recipe: Recipe, side: number): Promise<Blob | null> {
    const id = this.nextId++;
    const msg: ToWorker = { type: "thumbnail", id, recipe, side };
    return new Promise((resolve) => {
      this.pictures.set(id, resolve);
      this.worker.postMessage(msg);
    });
  }

  /** Preset gallery pictures, drawn in the background; each arrives through `onThumb`. Replaces an earlier request. */
  gallery(items: Array<{ key: string; recipe: Recipe }>, side: number, onThumb: (key: string, png: Blob | null) => void): void {
    const id = this.nextId++;
    this.gallerySeen = { id, onThumb };
    const msg: ToWorker = { type: "gallery", id, side, items };
    this.worker.postMessage(msg);
  }

  /** Stop listening for gallery pictures (the gallery closed); the worker drops what's left. */
  closeGallery(): void {
    if (this.gallerySeen) this.gallery([], 0, () => {});
    this.gallerySeen = null;
  }

  /** A stage from the view worker: straight onto the canvas. The rest of the drag's result is still to come. */
  private showView(at: number, view: InspectView): void {
    if (!this.compare) return this.set({ inspected: view, refining: true });
    const now = this.state.compared;
    const compared = now?.length === this.compare.length ? [...now] : this.compare.map(() => null);
    compared[at] = view;
    this.set({ compared, refining: true });
  }

  /** The view worker left these places to the marks at request `id`: show theirs, if marks that new have landed already. */
  private showMarks(places: number[], id: number): void {
    if (this.marks && this.marks.position >= id) this.set(mergeStages(this.state, this.marks.stages, (at) => !places.includes(at)));
  }

  private receive(m: FromWorker): void {
    if (m.type === "placed") {
      const { id, type: _t, ...picture } = m;
      if (id >= this.sourceSince) this.views?.take(picture);
      return;
    }
    if (m.type === "progress") {
      if (m.id === this.inFlight || this.exports.has(m.id)) this.set({ progress: { index: m.index, fraction: m.fraction } });
      return;
    }
    if (m.type === "thumbnail") {
      this.pictures.get(m.id)?.(m.png);
      this.pictures.delete(m.id);
      return;
    }
    if (m.type === "gallery-thumb") {
      if (this.gallerySeen?.id === m.id) this.gallerySeen.onThumb(m.key, m.png);
      return;
    }
    if (m.type === "exported" || m.type === "export-error") {
      const p = this.exports.get(m.id);
      this.exports.delete(m.id);
      if (m.type === "exported") p?.resolve(m);
      else p?.reject(new Error(m.message));
      if (this.state.progress && this.inFlight === null) this.set({ progress: null });
      return;
    }
    if (m.type === "suggested" || m.type === "suggested-pens") {
      const p = this.suggests.get(m.id);
      this.suggests.delete(m.id);
      const answer = m.type === "suggested" ? m.text : m.choice;
      if (answer !== null) p?.resolve(answer);
      else p?.reject(new Error(m.error ?? "Could not suggest colours"));
      return;
    }
    if (m.type === "pass-thumb") {
      const passThumbs: Record<string, Blob> = {};
      for (const k of m.keys) if (this.state.passThumbs[k]) passThumbs[k] = this.state.passThumbs[k]!;
      if (m.png) passThumbs[m.key] = m.png;
      this.set({ passThumbs });
      return;
    }
    if (m.type === "thumbs") {
      // Keep pictures not redrawn this time (cut short, or none drawn: keys null), drop those no
      // longer in the strip. An earlier run's pictures are still kept (they're newer than what's
      // shown), but count as fresh only for the run that drew them.
      const thumbs: Record<string, Blob> = m.keys ? {} : { ...this.state.thumbs };
      for (const k of m.keys ?? []) if (this.state.thumbs[k]) thumbs[k] = this.state.thumbs[k]!;
      for (const t of m.items) thumbs[t.key] = t.png;
      const latest = m.id === this.latestRun;
      const ended = m.id === this.thumbsFor;
      if (ended) this.thumbsFor = null;
      this.set({
        thumbs,
        ...(latest ? { freshThumbs: [...this.state.freshThumbs, ...m.items.map((t) => t.key)] } : {}),
        ...(ended ? { thumbsPending: false } : {}),
      });
      return;
    }
    this.inFlight = null;
    // A recipe that fails has no estimate: an earlier recipe's must not stay on screen (#85).
    if (m.type === "error") {
      this.thumbsFor = null;
      this.set({ error: { message: m.message, index: m.index }, estimate: null, busy: false, progress: null, freshThumbs: [], thumbsPending: false });
    } else {
      const { type: _t, id, proxy, working, inspected, compared, ...rest } = m;
      if (!proxy) {
        for (const s of m.steps) if (!s.cached) this.fullMs[s.id] = s.ms;
        this.fullRecipe = this.inFlightRecipe;
      }
      // The final word on a drag: a full result with no drag on, asked for after the last one's
      // latest position. Any other leaves the drag's pictures alone.
      const final = !proxy && !this.previewing && this.inFlightPosition === this.position;
      if (final) this.views?.stop();
      this.marks = final ? null : { stages: { inspected, compared }, position: this.inFlightPosition };
      const stages = mergeStages(this.state, { inspected, compared }, (at) => this.views?.holds(at) ?? false);
      // The strip stays stale until this run's thumbnails land (they come after the result).
      this.thumbsFor = this.inFlightThumbs ? id : null;
      // The readout describes full-resolution work; proxies would make it flicker.
      this.set({ ...rest, ...stages, ...(proxy ? {} : { working }), error: null, busy: false, refining: proxy || (this.views !== null && this.previewing), progress: null, thumbsPending: this.inFlightThumbs });
    }
    this.pump();
  }

  private set(p: Partial<RunState>): void {
    this.state = { ...this.state, ...p };
    this.onChange(this.state);
  }

  dispose(): void {
    this.disposed = true;
    this.views?.dispose();
    this.worker.terminate();
  }
}

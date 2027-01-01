import { placementKey, type PlacedStage, type Recipe } from "@plotlab/engine";
import type { FromViewWorker, PlacedPicture, ToViewWorker, ViewRequest } from "./dragProtocol.ts";
import type { InspectTarget, InspectView } from "./protocol.ts";
import type { RunState } from "./runner.ts";

/** The stages on the canvas: the one looked at, or Compare's strips. */
export type Stages = Pick<RunState, "inspected" | "compared">;

/**
 * The marks' stages, except the places the view worker holds (0 is also the single stage
 * looked at): its picture is newer and sharper. Where there's nothing to hold (no picture
 * yet, or one of something else), the marks' are used.
 */
export function mergeStages(now: Stages, marks: Stages, holds: (at: number) => boolean): Stages {
  const same = now.inspected !== null && now.inspected.step === marks.inspected?.step;
  const strips = now.compared?.length === marks.compared?.length ? now.compared : null;
  return {
    inspected: holds(0) && same ? now.inspected : marks.inspected,
    compared: marks.compared?.map((v, at) => (holds(at) && strips?.[at] && strips[at].step === v?.step ? strips[at] : v)) ?? null,
  };
}

/** The pixel buffers of a placed picture, to hand over instead of copying. */
function buffersOf(...stages: Array<PlacedStage | null>): ArrayBuffer[] {
  const all = stages.flatMap((s) => {
    if (s?.data.kind === "image") return [s.data.data.buffer];
    if (s?.data.kind === "layers") return s.data.layers.map((l) => l.values.data.buffer);
    return [];
  });
  return [...new Set(all)] as ArrayBuffer[];
}

/**
 * The main thread's end of the view worker, which draws the stage being looked at while a
 * slider moves (`dragViews.ts`). One request is out at a time and only the newest waits, so a
 * drag never builds a queue. From a drag's first request until `stop`, it *holds* its places
 * on the canvas: the marks, which land later and smaller, must not replace them.
 */
export class ViewChannel {
  private worker: Worker | null = null;
  /** The worker couldn't start: dragging then works as it does without one. */
  private broken = false;
  /** How the picture handed over lies on the paper; null when there is none. */
  private placement: string | null = null;
  private lastId = 0;
  /** The request being answered, whichever drag it's from: the worker takes one at a time. */
  private out: ViewRequest | null = null;
  private waiting: Omit<ViewRequest, "first"> | null = null;
  /** This drag's targets (as JSON), the places it holds, and whether its first request has gone. */
  private targets: string | null = null;
  private held = new Set<number>();
  private begun = false;
  /** The first step this drag has changed: it stays that one when the slider passes back through where it started. */
  private changed = Infinity;
  /** Answers to requests before this one are of an earlier drag. */
  private since = 1;

  constructor(private readonly on: { view(at: number, view: InspectView): void; left(places: number[], id: number): void }) {}

  /** Start the view worker if needed and hand it the picture (its pixels move there; the caller's copy is emptied). */
  take(p: PlacedPicture): void {
    if (this.broken) return;
    if (!this.worker) {
      this.worker = new Worker(new URL("./viewWorker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<FromViewWorker>) => this.receive(e.data);
      this.worker.onerror = () => {
        this.broken = true;
        this.forget();
        this.worker?.terminate();
      };
    }
    this.placement = p.placement;
    this.send({ type: "placed", ...p }, buffersOf(p.full, p.preview));
  }

  /**
   * Draw these stages of `recipe` (`fullMs` and `changed`: see ViewRequest); returns the request's number. When the picture handed over
   * doesn't fit the recipe (or there is none), nothing is sent and nothing is held.
   */
  request(recipe: Recipe, targets: InspectTarget[], fullMs: Record<string, number>, changed: number): number {
    const id = ++this.lastId;
    if (this.placement === null || this.placement !== placementKey(recipe)) {
      this.stop();
      return id;
    }
    if (!this.isFor(targets)) {
      this.stop();
      this.since = id;
      this.targets = JSON.stringify(targets);
      this.held = new Set(targets.keys());
    }
    this.changed = Math.min(this.changed, changed);
    this.waiting = { type: "view", id, recipe, targets, fullMs: { ...fullMs }, changed: this.changed };
    this.pump();
    return id;
  }

  /** True when the canvas shows this place from here: leave it alone. */
  holds(at: number): boolean {
    return this.held.has(at);
  }

  /** True when the drag in hand is of these targets. */
  isFor(targets: InspectTarget[] | null): boolean {
    return targets !== null && this.targets === JSON.stringify(targets);
  }

  /** The drag is over: let go of every place, and ignore answers still on their way. */
  stop(): void {
    this.targets = null;
    this.held.clear();
    this.waiting = null;
    this.begun = false;
    this.changed = Infinity;
    this.since = this.lastId + 1;
  }

  /** `stop`, and don't use the picture again (another photo is open). */
  forget(): void {
    this.stop();
    this.placement = null;
  }

  dispose(): void {
    this.forget();
    this.worker?.terminate();
    this.worker = null;
    this.out = null;
  }

  private pump(): void {
    if (this.out || !this.waiting) return;
    this.out = { ...this.waiting, first: !this.begun };
    this.waiting = null;
    this.begun = true;
    this.send(this.out);
  }

  private send(m: ToViewWorker, transfer: Transferable[] = []): void {
    this.worker!.postMessage(m, transfer);
  }

  private receive(m: FromViewWorker): void {
    const current = m.id >= this.since;
    if (m.type === "view") {
      if (!current) return;
      this.held.add(m.at);
      this.on.view(m.at, m.view);
      return;
    }
    this.out = null;
    if (current && m.left.length) {
      for (const at of m.left) this.held.delete(at);
      this.on.left(m.left, m.id);
    }
    this.pump();
  }
}

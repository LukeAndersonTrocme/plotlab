import { describe, expect, it, vi } from "vitest";
import { defaultParams, Pipeline, StepError, type Plot, type RawImage } from "@plotlab/engine";
import { createRegistry, levels } from "@plotlab/steps";
import { defaultRecipe } from "../src/defaults.ts";
import { staleThumbKeys } from "../src/strip.ts";
import type { FromWorker, ToWorker } from "../src/protocol.ts";

/** A stand-in for the pipeline worker: records what's sent, and lets the test answer. */
class FakeWorker {
  static last: FakeWorker;
  static made = 0;
  terminated = false;
  sent: ToWorker[] = [];
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  constructor() {
    FakeWorker.last = this;
    FakeWorker.made++;
  }
  postMessage(m: ToWorker) {
    this.sent.push(m);
  }
  reply(m: FromWorker) {
    this.onmessage?.({ data: m } as MessageEvent<FromWorker>);
  }
  terminate() {
    this.terminated = true;
  }
}
vi.stubGlobal("Worker", FakeWorker);
const { Runner } = await import("../src/runner.ts");

/** Threshold → Levels → Centerline → Stroke order (bug #85). */
function levelsRecipe() {
  const r = defaultRecipe();
  const lv = { id: "levels", step: "levels", version: levels.version, params: defaultParams(levels.params), enabled: true };
  return { ...r, steps: [r.steps[0]!, lv, ...r.steps.slice(1)] };
}

const plot: Plot = { kind: "plot", paper: { widthMm: 297, heightMm: 210 }, ordered: false, layers: [] } as unknown as Plot;
const estimate = { passes: [], penChanges: 0, penChangeS: 0, totalS: 1000 };
const result = (id: number): FromWorker => ({
  type: "result",
  id,
  proxy: false,
  plot,
  estimate,
  warnings: [],
  working: null,
  steps: [],
  stale: [],
  staleIds: [],
  rasterLayers: [],
  inspected: null,
  underlay: null,
  proof: null,
  compared: null,
});

describe("bug #85: Threshold → Levels → Centerline → Stroke order", () => {
  it("the recipe itself fails at Centerline: Levels makes categories, Centerline traces tone only", async () => {
    const img: RawImage = { width: 8, height: 8, channels: 1, data: Float32Array.from({ length: 64 }, (_, i) => (i % 8) / 8) };
    const run = new Pipeline(createRegistry()).run(img, levelsRecipe(), { runOnDemand: false });
    await expect(run).rejects.toBeInstanceOf(StepError);
    await expect(run).rejects.toMatchObject({ index: 2, message: expect.stringContaining("Centerline traces tone layers") });
  });

  it("a run that fails leaves no time estimate from an earlier recipe on screen", () => {
    const runner = new Runner(() => {});
    const w = FakeWorker.last;
    runner.request(defaultRecipe(), false);
    w.reply(result(1));
    expect(runner.state.estimate?.totalS).toBe(1000);

    runner.request(levelsRecipe(), false);
    w.reply({ type: "error", id: 2, index: 2, message: "Centerline traces tone layers…" });
    expect(runner.state.error?.index).toBe(2);
    // After a reload the same failing recipe shows no estimate; before it, neither should it.
    expect(runner.state.estimate).toBeNull();
  });
});

describe("progress and Cancel for slow steps (#114)", () => {
  const img: RawImage = { width: 1, height: 1, channels: 1, data: new Float32Array([0]) };
  const lastRun = (w: FakeWorker) => w.sent.filter((m) => m.type === "run").at(-1) as Extract<ToWorker, { type: "run" }>;

  it("shows a slow step's progress while it runs, and clears it when the run ends", () => {
    const states: Array<{ index: number; fraction: number } | null> = [];
    const runner = new Runner((s) => states.push(s.progress));
    runner.request(defaultRecipe(), false, true);
    const w = FakeWorker.last;
    const id = lastRun(w).id;
    w.reply({ type: "progress", id, index: 2, fraction: 0.4 });
    expect(runner.state.progress).toEqual({ index: 2, fraction: 0.4 });
    w.reply(result(id));
    expect(runner.state.progress).toBeNull();
  });

  it("ignores progress from a run that isn't the one in flight", () => {
    const runner = new Runner(() => {});
    runner.request(defaultRecipe(), false, true);
    FakeWorker.last.reply({ type: "progress", id: 999, index: 0, fraction: 0.5 });
    expect(runner.state.progress).toBeNull();
  });

  it("Cancel stops the worker, starts a fresh one with the source, and keeps the previous result", () => {
    const runner = new Runner(() => {});
    runner.setSource(img, "k");
    runner.request(defaultRecipe(), false);
    const first = FakeWorker.last;
    first.reply(result(lastRun(first).id));
    const before = runner.state.plot;
    runner.request(defaultRecipe(), false, true);
    first.reply({ type: "progress", id: lastRun(first).id, index: 1, fraction: 0.3 });
    const made = FakeWorker.made;
    expect(runner.cancel()).toBe(true);
    expect(first.terminated).toBe(true);
    expect(FakeWorker.made).toBe(made + 1);
    const fresh = FakeWorker.last;
    expect(fresh.sent[0]).toMatchObject({ type: "source", key: "k" });
    expect(runner.state).toMatchObject({ busy: false, progress: null, plot: before });
  });

  it("an edit made during the cancelled run still runs afterwards, but not its Run press", () => {
    const runner = new Runner(() => {});
    runner.setSource(img, "k");
    runner.request(defaultRecipe(), false, true);
    runner.request({ ...defaultRecipe(), machine: "other" }, false);
    runner.cancel();
    const run = lastRun(FakeWorker.last);
    expect(run.recipe.machine).toBe("other");
    expect(run.runOnDemand).toBe(false);
  });

  it("Cancel also ends an export in flight, with a message", async () => {
    const runner = new Runner(() => {});
    runner.setSource(img, "k");
    const exp = runner.export(defaultRecipe(), "svg", "plot");
    runner.cancel();
    await expect(exp).rejects.toThrow(/cancelled/i);
  });

  it("with nothing running, Cancel does nothing", () => {
    const runner = new Runner(() => {});
    const w = FakeWorker.last;
    expect(runner.cancel()).toBe(false);
    expect(w.terminated).toBe(false);
  });
});

describe("thumbnail freshness (#200)", () => {
  const png = () => new Blob(["x"]);
  it("tracks which thumbnails arrived since the run began", () => {
    const runner = new Runner(() => {});
    const w = FakeWorker.last;
    runner.request(defaultRecipe(), false);
    expect(runner.state.freshThumbs).toEqual([]);
    const old = png();
    w.reply({ type: "thumbs", id: 1, side: 64, keys: ["a", "b"], items: [{ key: "a", png: old }] });
    expect(runner.state.freshThumbs).toEqual(["a"]);
    w.reply(result(1));
    runner.request(defaultRecipe(), false);
    expect(runner.state.freshThumbs).toEqual([]);
    expect(runner.state.thumbs.a).toBe(old);
  });

  it("clears freshness when a run errors", () => {
    const runner = new Runner(() => {});
    const w = FakeWorker.last;
    runner.request(defaultRecipe(), false);
    w.reply({ type: "thumbs", id: 1, side: 64, keys: ["a"], items: [{ key: "a", png: png() }] });
    w.reply({ type: "error", id: 1, index: 0, message: "boom" });
    expect(runner.state.busy).toBe(false);
    expect(runner.state.freshThumbs).toEqual([]);
    expect(staleThumbKeys(["a", "b"], runner.state.busy, runner.state.freshThumbs)).toEqual(new Set());
  });
});

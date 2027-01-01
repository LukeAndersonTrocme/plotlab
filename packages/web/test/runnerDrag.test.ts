import { beforeEach, describe, expect, it, vi } from "vitest";
import { placementKey, type Image, type Plot, type RawImage, type Recipe } from "@plotlab/engine";
import { defaultRecipe } from "../src/defaults.ts";
import type { FromWorker, InspectView, ToWorker } from "../src/protocol.ts";
import { eye, FakeWorker, pipe } from "./fakeWorkers.ts";

vi.stubGlobal("Worker", FakeWorker);
const { Runner } = await import("../src/runner.ts");

const r = defaultRecipe();
const photo: RawImage = { width: 1, height: 1, channels: 1, data: new Float32Array([0]) };
const frame = { xMm: 0, yMm: 0, widthMm: 10, heightMm: 10 };
const image = (): Image => ({ kind: "image", width: 1, height: 1, channels: 1, data: new Float32Array(1), frame });

type Run = Extract<ToWorker, { type: "run" }>;
const runs = () => pipe().sent.filter((m): m is Run => m.type === "run");
const lastId = () => runs().at(-1)!.id;
const picture = (name: string, step = "threshold"): InspectView => ({ kind: "image", index: 0, step, rasters: [{ id: "image", name, color: null, mix: "normal", frame, png: new Blob() }], plot: null });
const linesOf = (name: string) => ({ kind: "plot", name }) as unknown as Plot;

let runner: InstanceType<typeof Runner>;
/** A run's result, its stages named so a test can tell whose picture shows. */
const result = (id: number, name: string, proxy: boolean): FromWorker => ({
  type: "result", id, proxy, plot: linesOf(name), estimate: null, warnings: [], working: null, stale: [], staleIds: [], rasterLayers: [], others: null, underlay: null, proof: null,
  steps: [{ index: 0, id: "threshold", step: "threshold", ms: 12, cached: false, layers: [], warnings: [] }, { index: 1, id: "centerline", step: "centerline", ms: 900, cached: true, layers: [], warnings: [] }],
  inspected: runner.inspect === null ? null : picture(name),
  compared: runner.compare?.map((_, k) => picture(`${name} ${k}`)) ?? null,
});
const marks = (id: number, name: string) => result(id, name, true);
const full = (id: number, name: string) => result(id, name, false);
const placed = (id: number, recipe: Recipe = r): FromWorker => ({
  type: "placed", id, sourceKey: "k", placement: placementKey(recipe), scale: 1,
  full: { data: image(), key: "full", frame: { xMm: 0, yMm: 0, widthMm: 1, heightMm: 1 }, warnings: [] }, preview: { data: image(), key: "small", frame: { xMm: 0, yMm: 0, widthMm: 1, heightMm: 1 }, warnings: [] },
});
const view = (id: number, at: number, name: string) => ({ type: "view" as const, id, at, view: picture(name) });
const viewed = (id: number, left: number[] = []) => ({ type: "viewed" as const, id, left });
const asked = () => eye().sent.filter((m) => m.type === "view");
const shown = () => runner.state.inspected?.rasters[0]!.name;
const strips = () => runner.state.compared?.map((v) => v?.rasters[0]!.name);

/** A runner looking at Threshold, with its first full result and the placed picture in. */
const start = (setup: () => void = () => {}) => {
  FakeWorker.made = [];
  runner = new Runner(() => {}, { dragViews: true });
  runner.setSource(photo, "k");
  runner.inspect = 0;
  setup();
  runner.request(r, false);
  pipe().reply(full(lastId(), "full"));
  pipe().reply(placed(lastId()));
};
beforeEach(() => start());

describe("while a slider moves, the picture comes from the view worker and the rest from the marks (#223)", () => {
  it("asks for the placed picture with full runs only", () => {
    runner.request(r, true);
    expect(runs().map((m) => [m.proxy, m.placed])).toEqual([[false, true], [true, false]]);
  });

  it("the sharp picture shows before the marks, and isn't dimmed", () => {
    runner.request(r, true);
    eye().reply(view(1, 0, "sharp"));
    expect(shown()).toBe("sharp");
    expect(runner.state).toMatchObject({ busy: true, refining: true });
  });

  it("tells the view worker how long each step took in its last full run, reused steps aside", () => {
    runner.request(r, true);
    expect(asked()[0]).toMatchObject({ targets: [0], fullMs: { threshold: 12 } });
    expect(Object.keys((asked()[0] as { fullMs: object }).fullMs)).toEqual(["threshold"]);
  });

  it("tells it which step the slider is on: the first that differs from the last full run", () => {
    const step = (k: number, params: object) => ({ ...r, steps: r.steps.map((s, i) => (i === k ? { ...s, params: { ...s.params, ...params } } : s)) }) as Recipe;
    runner.request(step(1, { simplify: 3 }), true);
    eye().reply(viewed(1));
    runner.request(step(0, { level: 0.1 }), true);
    expect(asked().map((m) => (m as { changed: number }).changed)).toEqual([1, 0]);
  });

  it("marks that land first never blur the picture, and still bring the lines and steps", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    expect(shown()).toBe("full");
    expect(runner.state.plot).toEqual(linesOf("small"));
    expect(runner.state.steps).toHaveLength(2);
    expect(runner.state).toMatchObject({ busy: false, refining: true });
  });

  it("marks that land after letting go never blur the picture", () => {
    runner.request(r, true);
    eye().reply(view(1, 0, "sharp"));
    runner.request(r, false);
    pipe().reply(marks(runs()[1]!.id, "small"));
    expect(shown()).toBe("sharp");
    pipe().reply(full(lastId(), "final"));
    expect(shown()).toBe("final");
    expect(runner.state).toMatchObject({ busy: false, refining: false });
  });

  it("a picture that lands after the full result is ignored", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    runner.request(r, false);
    pipe().reply(full(lastId(), "final"));
    eye().reply(view(1, 0, "late"));
    expect(shown()).toBe("final");
    expect(runner.state.refining).toBe(false);
  });

  it("an old full result doesn't replace the picture of a new drag", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    runner.request(r, false);
    const release = lastId();
    runner.request(r, true); // grabbed again before the full result
    eye().reply(viewed(1));
    eye().reply(view(2, 0, "second drag"));
    pipe().reply(full(release, "first drag"));
    expect(shown()).toBe("second drag");
    expect(runner.state.refining).toBe(true);
  });

  it("nor the picture of a newer release that still waits for its own", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    runner.request(r, false);
    const first = lastId();
    runner.request(r, true);
    eye().reply(viewed(1));
    eye().reply(view(2, 0, "second drag"));
    runner.request(r, false);
    pipe().reply(full(first, "first drag"));
    expect(shown()).toBe("second drag");
    pipe().reply(full(lastId(), "second release"));
    expect(shown()).toBe("second release");
  });

  it("a full result shows even when another edit already waits behind it", () => {
    runner.request(r, true);
    eye().reply(view(1, 0, "400 px"));
    pipe().reply(marks(lastId(), "small"));
    runner.request(r, false);
    runner.request(r, false, true); // Run pressed before the release's own result
    pipe().reply(full(lastId(), "release"));
    expect(shown()).toBe("release");
    expect(runner.state).toMatchObject({ busy: true, refining: false });
  });

  it("dragging the margin shows the marks' picture: the one handed over no longer fits", () => {
    const moved = { ...r, layout: { ...r.layout, marginMm: r.layout.marginMm + 5 } };
    runner.request(moved, true);
    expect(asked()).toEqual([]);
    pipe().reply(marks(lastId(), "small"));
    expect(shown()).toBe("small");
  });

  it("a step that fails lets go of the picture, and the error shows", () => {
    runner.request(r, true);
    eye().reply(viewed(1, [0]));
    pipe().reply({ type: "error", id: lastId(), index: 0, message: "can't" });
    expect(runner.state.error).toEqual({ message: "can't", index: 0 });
    runner.request(r, true);
    eye().reply(viewed(2, [0]));
    pipe().reply(marks(lastId(), "small"));
    expect(shown()).toBe("small");
    expect(runner.state.error).toBeNull();
  });

  it("nothing of the old photo shows after opening another", () => {
    runner.request(r, true);
    const old = lastId();
    runner.setSource(photo, "k"); // a project keeps its key when its image changes
    eye().reply(view(1, 0, "old photo"));
    pipe().reply(placed(old));
    expect(shown()).toBe("full");
    pipe().reply(marks(old, "small"));
    runner.request(r, true);
    expect(asked()).toHaveLength(1); // the old picture isn't used again
    pipe().reply(placed(lastId()));
    runner.request(r, true);
    eye().reply(viewed(1));
    expect(asked()).toHaveLength(2);
  });

  it("looking at another step stops the pictures of this one", () => {
    runner.request(r, true);
    runner.inspect = 1;
    runner.request(r, false);
    eye().reply(view(1, 0, "the other step"));
    expect(shown()).toBe("full");
  });

  it("looking at the end result asks the view worker for nothing", () => {
    start(() => (runner.inspect = null));
    runner.request(r, true);
    expect(asked()).toEqual([]);
    pipe().reply(marks(lastId(), "small"));
    expect(runner.state).toMatchObject({ inspected: null, plot: linesOf("small"), refining: true });
  });

  it("Cancel stops the pictures too, and the next full run hands one over again", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    runner.request(r, false);
    runner.cancel();
    eye().reply(view(1, 0, "late"));
    expect(shown()).toBe("full");
    runner.request(r, false);
    expect(runs().at(-1)!.placed).toBe(true);
  });

  it("dispose stops both workers", () => {
    runner.dispose();
    expect([pipe().terminated, eye().terminated]).toEqual([true, true]);
  });
});

describe("Compare while a slider moves (#223)", () => {
  beforeEach(() => start(() => (runner.compare = ["source", 0, 1])));

  it("each strip updates as its stage is ready, and the marks bring those left", () => {
    runner.request(r, true);
    expect(asked()[0]).toMatchObject({ targets: ["source", 0, 1] });
    eye().reply(view(1, 1, "sharp"));
    expect(strips()).toEqual(["full 0", "sharp", "full 2"]);
    eye().reply(viewed(1, [2]));
    pipe().reply(marks(lastId(), "small"));
    expect(strips()).toEqual(["full 0", "sharp", "small 2"]);
  });

  it("a strip left to the marks shows them even when they landed first", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    expect(strips()).toEqual(["full 0", "full 1", "full 2"]);
    eye().reply(viewed(1, [2]));
    expect(strips()).toEqual(["full 0", "full 1", "small 2"]);
  });

  it("but not marks older than the position it was left at", () => {
    runner.request(r, true);
    pipe().reply(marks(lastId(), "first position"));
    eye().reply(view(1, 2, "sharp"));
    eye().reply(viewed(1));
    runner.request(r, true);
    eye().reply(viewed(2, [2]));
    expect(strips()![2]).toBe("sharp");
    pipe().reply(marks(lastId(), "second position"));
    expect(strips()![2]).toBe("second position 2");
  });
});

describe("without the view worker (the phone layout)", () => {
  it("there is no second worker, and runs ask for no placed picture", () => {
    FakeWorker.made = [];
    runner = new Runner(() => {});
    runner.inspect = 0;
    runner.request(r, true);
    pipe().reply(marks(lastId(), "small"));
    runner.request(r, false);
    pipe().reply(full(lastId(), "full"));
    expect(shown()).toBe("full");
    expect(eye()).toBeUndefined();
    expect(runs().map((m) => m.placed)).toEqual([false, false]);
  });
});

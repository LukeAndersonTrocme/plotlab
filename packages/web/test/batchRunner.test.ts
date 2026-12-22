import { describe, expect, it, vi } from "vitest";
import { defaultRecipe } from "../src/defaults.ts";
import type { FromBatch, ToBatch } from "../src/batchProtocol.ts";
import type { FromWorker, ToWorker } from "../src/protocol.ts";

class FakeWorker {
  static last: FakeWorker;
  terminated = false;
  sent: Array<ToBatch | ToWorker> = [];
  onmessage: ((e: MessageEvent<FromBatch | FromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(m: ToBatch | ToWorker) {
    this.sent.push(m);
  }
  reply(m: FromBatch) {
    this.onmessage?.({ data: m } as MessageEvent<FromBatch>);
  }
  terminate() {
    this.terminated = true;
  }
}
vi.stubGlobal("Worker", FakeWorker);
const { BatchRunner } = await import("../src/batchRunner.ts");
const { Runner } = await import("../src/runner.ts");

const files = [new File(["a"], "a.png"), new File(["b"], "b.png")];
const make = (now = () => 0) => {
  const changes: unknown[] = [];
  const runner = new BatchRunner((s) => changes.push(s), now, () => new FakeWorker() as unknown as Worker);
  return { runner, changes };
};

describe("BatchRunner", () => {
  it("start sends the recipe as it was, and lists the images as waiting", () => {
    const { runner } = make();
    const recipe = defaultRecipe();
    const before = JSON.stringify(recipe);
    runner.start(recipe, "svg", files);
    recipe.steps.length = 0;
    const sent = FakeWorker.last.sent[0] as ToBatch;
    expect(JSON.stringify(sent.recipe)).toBe(before);
    expect(sent.files).toEqual(files);
    expect(runner.state.phase).toBe("running");
    expect(runner.state.items.map((i) => i.status)).toEqual(["waiting", "waiting"]);
  });

  it("sends and shows a picture from a folder by its path, so same-named ones can be told apart", () => {
    const { runner } = make();
    const inFolder = (path: string) => Object.defineProperty(new File(["a"], "a.png"), "webkitRelativePath", { value: path });
    runner.start(defaultRecipe(), "svg", [inFolder("pics/one/a.png"), inFolder("pics/two/a.png"), files[1]!]);
    const names = ["pics/one/a.png", "pics/two/a.png", "b.png"];
    expect((FakeWorker.last.sent[0] as ToBatch).names).toEqual(names);
    expect(runner.state.items.map((i) => i.name)).toEqual(names);
  });

  it("per-image progress, and time left only after the first image", () => {
    let t = 0;
    const { runner } = make(() => t);
    runner.start(defaultRecipe(), "svg", files);
    const w = FakeWorker.last;
    w.reply({ type: "image-start", index: 0 });
    expect(runner.state.items[0]!.status).toBe("working");
    expect(runner.state.current).toBe(0);
    expect(runner.state.left).toBeNull();
    w.reply({ type: "progress", index: 0, step: 1, fraction: 0.5 });
    expect(runner.state.items[0]!.fraction).toBe(0.5);
    expect(runner.state.left).toBeNull();
    t = 60000;
    w.reply({ type: "image-done", index: 0, ms: 60000, skipped: null });
    expect(runner.state.items[0]!.status).toBe("done");
    expect(runner.state.current).toBeNull();
    expect(runner.state.left).toBe("about 1 min left");
  });

  it("a skipped image shows its reason and does not count towards the estimate", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    const w = FakeWorker.last;
    w.reply({ type: "image-start", index: 0 });
    w.reply({ type: "image-done", index: 0, ms: 3, skipped: "couldn't read it (bad)" });
    expect(runner.state.items[0]).toMatchObject({ status: "skipped", reason: "couldn't read it (bad)" });
    expect(runner.state.left).toBeNull();
  });

  it("each change is a new state with a new items array", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    const a = runner.state;
    FakeWorker.last.reply({ type: "image-start", index: 0 });
    expect(runner.state).not.toBe(a);
    expect(runner.state.items).not.toBe(a.items);
  });

  it("done keeps the zip and stops the worker", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    const w = FakeWorker.last;
    const zip = new Blob(["z"]);
    w.reply({ type: "done", zip, name: "batch-svg.zip", done: 2, skipped: 0, hasNotes: true });
    expect(runner.state.phase).toBe("done");
    expect(runner.state.result).toEqual({ zip, name: "batch-svg.zip", done: 2, skipped: 0, hasNotes: true });
    expect(w.terminated).toBe(true);
  });

  it("failed message ends the batch", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    FakeWorker.last.reply({ type: "failed", message: "boom" });
    expect(runner.state).toMatchObject({ phase: "failed", error: "boom" });
    expect(FakeWorker.last.terminated).toBe(true);
  });

  it("a worker error fails the batch and stops the worker", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    const w = FakeWorker.last;
    w.onerror?.({ message: "script error" } as ErrorEvent);
    expect(runner.state).toMatchObject({ phase: "failed", error: "script error" });
    expect(w.terminated).toBe(true);
  });

  it("cancel terminates at once and keeps nothing", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    const w = FakeWorker.last;
    w.reply({ type: "image-start", index: 0 });
    expect(runner.cancel()).toBe(true);
    expect(w.terminated).toBe(true);
    expect(runner.state.phase).toBe("cancelled");
    expect(runner.state.result).toBeNull();
    w.reply({ type: "done", zip: new Blob(["z"]), name: "x.zip", done: 1, skipped: 0, hasNotes: false });
    expect(runner.state.phase).toBe("cancelled");
    expect(runner.state.result).toBeNull();
    expect(runner.cancel()).toBe(false);
  });

  it("start while running replaces the old worker, whose messages are ignored", () => {
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    const old = FakeWorker.last;
    runner.start(defaultRecipe(), "png", [files[0]!]);
    expect(old.terminated).toBe(true);
    expect(FakeWorker.last).not.toBe(old);
    old.reply({ type: "image-start", index: 0 });
    expect(runner.state.items).toHaveLength(1);
    expect(runner.state.items[0]!.status).toBe("waiting");
  });

  it("dispose terminates the worker and nothing changes after it", () => {
    const { runner, changes } = make();
    runner.start(defaultRecipe(), "svg", files);
    const w = FakeWorker.last;
    runner.dispose();
    const n = changes.length;
    w.reply({ type: "image-start", index: 0 });
    expect(w.terminated).toBe(true);
    expect(changes).toHaveLength(n);
  });

  it("the editor's runner is not touched", () => {
    const editor = new Runner(() => {});
    const editorWorker = FakeWorker.last;
    const before = editor.state;
    const { runner } = make();
    runner.start(defaultRecipe(), "svg", files);
    runner.cancel();
    expect(editorWorker.terminated).toBe(false);
    expect(editor.state).toBe(before);
  });
});

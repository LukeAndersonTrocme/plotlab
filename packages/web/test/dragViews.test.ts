import { beforeEach, describe, expect, it } from "vitest";
import { defineStep, loadRecipe, Pipeline, placementKey, StepRegistry, type Image, type RawGeometry, type RawImage, type Recipe } from "@plotlab/engine";
import { DragViews, placedPicture, type DrawnStage } from "../src/dragViews.ts";
import type { FromViewWorker } from "../src/dragProtocol.ts";
import type { InspectTarget, InspectView } from "../src/protocol.ts";

/** Steps that ran, in order; how long each really takes; which one fails. */
let ran: string[] = [];
let spin: Record<string, number> = {};
let throws: string | null = null;
const step = (id: string, cost: "live" | "on-demand" = "live") =>
  defineStep({
    id, version: 1, title: id.toUpperCase(), summary: "", input: "image", output: "image", cost, help: "",
    params: { k: { type: "number", label: "k", help: "", min: 0, max: 10, default: 0 } },
    run: (i, p): Image => {
      ran.push(id);
      if (throws === id) throw new Error(`${id} can't do that`);
      const until = performance.now() + (spin[id] ?? 0);
      while (performance.now() < until);
      return { ...i, data: i.data.map((v) => v * 0.9 + (p.k as number) / 100) };
    },
  });
const reg = new StepRegistry([step("a"), step("b"), step("c"), step("slow", "on-demand")]);

const noise = (width: number, height: number): RawImage => ({ width, height, channels: 3, data: Float32Array.from({ length: width * height * 3 }, (_, i) => ((i * 7919) % 1009) / 1009) });
const photo = noise(800, 800);
const load = (steps: string[], side = 200): Recipe =>
  loadRecipe({ schemaVersion: 3, paper: { widthMm: side, heightMm: side }, layout: { fit: "fit", position: [0.5, 0.5], marginMm: 0 }, inks: [{ id: "p", widthMm: 0.5, color: "#000" }], steps: steps.map((s) => ({ step: s })) }, reg).recipe;
const r = load(["a", "b", "c"]);
const withParam = (recipe: Recipe, id: string, k: number): Recipe => ({ ...recipe, steps: recipe.steps.map((s) => (s.id === id ? { ...s, params: { ...s.params, k } } : s)) });
const placed = (source: RawImage, recipe: Recipe, key = "k") => placedPicture(new Pipeline(reg), new Pipeline(reg), { source, key }, recipe)!;

let views: DragViews;
let drawn: DrawnStage[] = [];
beforeEach(() => {
  ran = [];
  spin = {};
  throws = null;
  drawn = [];
  views = new DragViews(reg);
  views.take(placed(photo, r));
});

const draw = async (s: DrawnStage): Promise<InspectView> => {
  drawn.push(s);
  const name = `${s.size} ${(s.data as Image).width}`;
  return { kind: "image", index: s.target, step: "", rasters: [{ id: "image", name, color: null, mix: "normal", frame: (s.data as Image).frame, png: new Blob() }], plot: null };
};
/** `changed`: the first step that differs from the last full run (0: as if every step did). */
const ask = async (recipe: Recipe, targets: InspectTarget[], fullMs: Record<string, number>, { first = false, changed = 0 } = {}): Promise<FromViewWorker[]> => {
  const out: FromViewWorker[] = [];
  await views.answer({ type: "view", id: 1, recipe, targets, fullMs, first, changed }, draw, (m) => out.push(m));
  return out;
};
/** Exactly the same pixels (toEqual takes seconds on pictures this size). */
const samePixels = (a: unknown, b: unknown) => {
  const x = a as Image, y = b as Image;
  return x.width === y.width && x.data.length === y.data.length && x.data.every((v, i) => v === y.data[i]);
};
const names = (ms: FromViewWorker[]) => ms.flatMap((m) => (m.type === "view" ? [m.view.rasters[0]!.name] : []));
const places = (ms: FromViewWorker[]) => ms.map((m) => (m.type === "view" ? m.at : m.left));

describe("while a slider moves: what the view worker draws, and how big (#223)", () => {
  it("a quick step is drawn at full size, bit for bit what the full run gives", async () => {
    expect(names(await ask(r, [0], { a: 10 }))).toEqual(["full 800"]);
    const whole = await new Pipeline(reg).run(photo, r);
    expect(samePixels(drawn[0]!.data, whole.results[0]!.output)).toBe(true);
  });

  it("a step over 25 ms, or never timed, is drawn at 400 px", async () => {
    expect(names(await ask(r, [0], { a: 25 }))).toEqual(["full 800"]);
    expect(names(await ask(withParam(r, "a", 1), [0], { a: 26 }))).toEqual(["preview 400"]);
    expect(names(await ask(withParam(r, "a", 2), [0], {}))).toEqual(["preview 400"]);
  });

  it("only the steps that changed count: moving b's slider doesn't pay for a again", async () => {
    expect(names(await ask(r, [1], { a: 20, b: 4 }))).toEqual(["full 800"]);
    expect(names(await ask(withParam(r, "b", 2), [1], { a: 24, b: 24 }))).toEqual(["full 800"]);
    expect(names(await ask(withParam(withParam(r, "a", 3), "b", 3), [1], { a: 24, b: 24 }))).toEqual(["preview 400"]);
  });

  it("when the steps are too slow together, none of them runs at full size", async () => {
    await ask(r, [1], { a: 20, b: 10 });
    expect(ran).toEqual(["a", "b"]); // once each, at 400 px
  });

  it("steps before the one that changed are paid for once: they don't count against its 25 ms", async () => {
    const ms = { a: 30, b: 3 };
    expect(names(await ask(withParam(r, "b", 1), [1], ms, { changed: 1 }))).toEqual(["full 800"]);
    expect(names(await ask(withParam(r, "b", 2), [1], ms, { changed: 1 }))).toEqual(["full 800"]);
    expect(ran).toEqual(["a", "b", "b"]);
    expect(names(await ask(withParam(r, "b", 3), [1], { a: 30, b: 26 }, { changed: 1 }))).toEqual(["preview 400"]);
  });

  it("unless they'd hold the first picture up for more than 200 ms", async () => {
    expect(names(await ask(withParam(r, "b", 1), [1], { a: 200, b: 3 }, { changed: 1 }))).toEqual(["full 800"]);
    views.take(placed(photo, r));
    expect(names(await ask(withParam(r, "b", 1), [1], { a: 201, b: 3 }, { changed: 1 }))).toEqual(["preview 400"]);
  });

  it("steps after the one looked at never run", async () => {
    await ask(r, [0], { a: 1 });
    expect(ran).toEqual(["a"]);
  });

  it("goes small once a step turns out slow, and tries full again after a new full-size time", async () => {
    spin.a = 200;
    expect(names(await ask(withParam(r, "a", 1), [0], { a: 5 }))).toEqual(["full 800"]);
    expect(names(await ask(withParam(r, "a", 2), [0], { a: 5 }))).toEqual(["preview 400"]);
    spin.a = 0;
    expect(names(await ask(withParam(r, "a", 3), [0], { a: 6 }))).toEqual(["full 800"]);
  });

  it("Compare: quick strips are drawn, a slow one is left to the marks and never runs", async () => {
    const m = await ask(r, ["source", 0, 2], { a: 5, b: 5, c: 900 }); // c at preview size: 225 ms
    expect(places(m)).toEqual([1, [2]]); // the source strip is already on screen, at full size
    expect(ran).not.toContain("c");
  });

  it("Compare: a strip that's quick enough at 400 px is drawn at 400 px", async () => {
    expect(names(await ask(r, [0, 1], { a: 5, b: 60 }))).toEqual(["full 800", "preview 400"]); // b at preview size: 15 ms
  });

  it("looking at one slow step still draws it, small", async () => {
    expect(names(await ask(r, [2], { a: 5, b: 5, c: 900 }))).toEqual(["preview 400"]);
  });

  it("a strip that didn't change isn't sent again during a drag", async () => {
    await ask(r, [0, 1], { a: 1, b: 1 });
    expect(places(await ask(withParam(r, "b", 5), [0, 1], { a: 1, b: 1 }))).toEqual([1, []]);
  });

  it("a new drag sends its first picture even when it's the last one drawn: other runs may have changed the canvas", async () => {
    await ask(r, [0], { a: 1 });
    expect(places(await ask(r, [0], { a: 1 }))).toEqual([[]]);
    expect(places(await ask(r, [0], { a: 1 }, { first: true }))).toEqual([0, []]);
  });

  it("a new ink colour counts as a change: layers are drawn in it", async () => {
    await ask(r, [0], { a: 1 });
    const red = { ...r, inks: [{ ...r.inks[0]!, color: "#f00" }] };
    expect(places(await ask(red, [0], { a: 1 }))).toEqual([0, []]);
  });

  it("an on-demand step doesn't run: its place shows what goes into it", async () => {
    const s = load(["a", "slow", "b"]);
    views.take(placed(photo, s));
    expect(names(await ask(s, [2], { a: 1, slow: 5000, b: 1 }))).toEqual(["full 800"]);
    expect(ran).toEqual(["a"]);
  });

  it("a step that fails is left to the marks, the other strips still come, and the request ends", async () => {
    throws = "b";
    expect(places(await ask(r, [1, 0], { a: 1, b: 1 }))).toEqual([1, [0]]);
  });

  it("a place with nothing to look at is left: no target, or a step that isn't in the recipe", async () => {
    expect(places(await ask(r, [null, 9, 0], { a: 1 }))).toEqual([2, [0, 1]]);
  });

  it("Compare: one slow moment at 400 px doesn't leave a strip to the marks after its next full run", async () => {
    spin.b = 300;
    expect(places(await ask(withParam(r, "b", 1), [0, 1], { a: 1, b: 60 }))).toEqual([0, 1, []]); // b at preview size: 15 ms, it says
    expect(places(await ask(withParam(r, "b", 2), [0, 1], { a: 1, b: 60 }))).toEqual([[1]]);
    spin.b = 0;
    expect(places(await ask(withParam(r, "b", 3), [0, 1], { a: 1, b: 61 }))).toEqual([1, []]);
  });

  it("a recipe that places the picture differently is left to the marks", async () => {
    expect(places(await ask({ ...r, layout: { ...r.layout, marginMm: 9 } }, ["source", 0], { a: 1 }))).toEqual([[0, 1]]);
    expect(ran).toEqual([]);
  });

  it("without a picture everything is left", async () => {
    views = new DragViews(reg);
    expect(places(await ask(r, [0], { a: 1 }))).toEqual([[0]]);
  });

  it("a new placed picture replaces the old one, cached steps included", async () => {
    await ask(r, [0], { a: 1 });
    const black: RawImage = { width: 800, height: 800, channels: 3, data: new Float32Array(800 * 800 * 3) };
    views.take(placed(black, r, "k2"));
    await ask(r, [0], { a: 1 });
    expect(samePixels(drawn[1]!.data, (await new Pipeline(reg).run(black, r)).results[0]!.output)).toBe(true);
  });
});

describe("the picture handed to the view worker", () => {
  it("comes at full and at preview size, with how it was placed", () => {
    const p = placed(photo, r);
    expect(p).toMatchObject({ sourceKey: "k", placement: placementKey(r), scale: 0.25 });
    expect([p.full!.data, p.preview.data]).toMatchObject([{ width: 800 }, { width: 400 }]);
  });
  it("leaves out a full size above 2,000,000 pixels", () => {
    const p = placed(noise(1500, 1500), load(["a"], 400)); // 2.25 million
    expect(p.full).toBeNull();
    expect(p.preview.data).toMatchObject({ width: 400 });
  });
  it("is nothing for a source of lines", () => {
    const lines: RawGeometry = { kind: "geometry", widthMm: 10, heightMm: 10, layers: [] };
    expect(placedPicture(new Pipeline(reg), new Pipeline(reg), { source: lines, key: "s" }, { ...r, input: "geometry", steps: [] })).toBeNull();
  });
});

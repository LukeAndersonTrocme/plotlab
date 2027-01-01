import { beforeEach, describe, expect, it, vi } from "vitest";
import { placementKey, type Image, type Recipe } from "@plotlab/engine";
import { defaultRecipe } from "../src/defaults.ts";
import type { PlacedPicture, ViewRequest } from "../src/dragProtocol.ts";
import type { InspectView } from "../src/protocol.ts";
import { eye, FakeWorker } from "./fakeWorkers.ts";

vi.stubGlobal("Worker", FakeWorker);
const { mergeStages, ViewChannel } = await import("../src/viewChannel.ts");

const r = defaultRecipe();
const frame = { xMm: 0, yMm: 0, widthMm: 10, heightMm: 10 };
const image = (width: number): Image => ({ kind: "image", width, height: 1, channels: 1, data: new Float32Array(width), frame });
const picture = (recipe: Recipe = r): PlacedPicture => ({
  sourceKey: "k", placement: placementKey(recipe), scale: 0.25,
  full: { data: image(4), key: "full", frame: { xMm: 0, yMm: 0, widthMm: 1, heightMm: 1 }, warnings: [] }, preview: { data: image(2), key: "small", frame: { xMm: 0, yMm: 0, widthMm: 1, heightMm: 1 }, warnings: [], preview: true },
});
const view = (name: string, step = "threshold"): InspectView => ({ kind: "image", index: 0, step, rasters: [{ id: "image", name, color: null, mix: "normal", frame, png: new Blob() }], plot: null });
const at = (k: number): Recipe => ({ ...r, title: `position ${k}` }) as Recipe;

const seen: Array<[number, string]> = [];
const left: Array<[number[], number]> = [];
let channel: InstanceType<typeof ViewChannel>;
const requests = () => eye().sent.filter((m): m is ViewRequest => m.type === "view");
beforeEach(() => {
  FakeWorker.made = [];
  seen.length = left.length = 0;
  channel = new ViewChannel({ view: (place, v) => seen.push([place, v.rasters[0]!.name]), left: (places, id) => left.push([places, id]) });
});

describe("the view worker's end on the main thread (#223)", () => {
  it("makes no worker until it's given a picture, and sends nothing before that", () => {
    channel.request(r, [0], {}, 0);
    expect(eye()).toBeUndefined();
    expect(channel.holds(0)).toBe(false);
    channel.take(picture());
    expect(eye().sent.map((m) => m.type)).toEqual(["placed"]);
  });

  it("transfers the picture's pixels instead of copying them", () => {
    const p = picture();
    channel.take(p);
    expect(eye().transferred[0]).toEqual([(p.full!.data as Image).data.buffer, (p.preview.data as Image).data.buffer]);
  });

  it("sends one request at a time, and only the newest waits", () => {
    channel.take(picture());
    for (const k of [1, 2, 3]) expect(channel.request(at(k), [0], { threshold: k }, k)).toBe(k);
    expect(requests()).toEqual([{ type: "view", id: 1, recipe: at(1), targets: [0], fullMs: { threshold: 1 }, changed: 1, first: true }]);
    eye().reply({ type: "view", id: 1, at: 0, view: view("one") });
    expect(requests()).toHaveLength(1);
    eye().reply({ type: "viewed", id: 1, left: [] });
    expect(requests()[1]).toMatchObject({ id: 3, recipe: at(3), first: false });
    expect(seen).toEqual([[0, "one"]]);
  });

  it("holds every place from the first request, and lets go of those left", () => {
    channel.take(picture());
    channel.request(r, [0, 1], {}, 0);
    expect([channel.holds(0), channel.holds(1), channel.holds(2)]).toEqual([true, true, false]);
    eye().reply({ type: "viewed", id: 1, left: [1] });
    expect([channel.holds(0), channel.holds(1)]).toEqual([true, false]);
    expect(left).toEqual([[[1], 1]]);
    channel.request(r, [0, 1], {}, 0);
    eye().reply({ type: "view", id: 2, at: 1, view: view("quick again") });
    expect(channel.holds(1)).toBe(true);
  });

  it("sends nothing and holds nothing when the picture lands elsewhere on the paper", () => {
    channel.take(picture());
    channel.request(r, [0], {}, 0);
    eye().reply({ type: "viewed", id: 1, left: [] });
    channel.request({ ...r, layout: { ...r.layout, marginMm: r.layout.marginMm + 1 } }, [0], {}, 0);
    expect(requests()).toHaveLength(1);
    expect(channel.holds(0)).toBe(false);
  });

  it("a slider passing back through where it started is still on the same step, until the drag is over", () => {
    channel.take(picture());
    const changed = [1, 3, 0, 2].map((k, i) => {
      channel.request(r, [0], {}, k);
      eye().reply({ type: "viewed", id: i + 1, left: [] });
      return requests().at(-1)!.changed;
    });
    expect(changed).toEqual([1, 1, 0, 0]);
    channel.stop();
    channel.request(r, [0], {}, 2);
    expect(requests().at(-1)!.changed).toBe(2);
  });

  it("other targets start over", () => {
    channel.take(picture());
    channel.request(r, [0], {}, 0);
    channel.request(r, [1, 0], {}, 0);
    eye().reply({ type: "view", id: 1, at: 0, view: view("the other step") });
    eye().reply({ type: "viewed", id: 1, left: [0] });
    expect([seen, left]).toEqual([[], []]);
    expect(requests()[1]).toMatchObject({ id: 2, targets: [1, 0], first: true });
    expect(channel.isFor([1, 0])).toBe(true);
    expect(channel.isFor([0])).toBe(false);
  });

  it.each(["stop", "forget"] as const)("after %s(), an answer still on its way is ignored, and nothing is held", (how) => {
    channel.take(picture());
    channel.request(at(1), [0], {}, 0);
    channel.request(at(2), [0], {}, 0);
    channel[how]();
    eye().reply({ type: "view", id: 1, at: 0, view: view("late") });
    eye().reply({ type: "viewed", id: 1, left: [0] });
    expect([seen, left, channel.holds(0)]).toEqual([[], [], false]);
    expect(requests()).toHaveLength(1); // position 2 was dropped
    channel.request(at(3), [0], {}, 0);
    expect(requests().slice(1).map((m) => [m.id, m.first])).toEqual(how === "stop" ? [[3, true]] : []); // forget: no picture
  });

  it("gives up for good when the worker can't start, so dragging works as it did without it", () => {
    channel.take(picture());
    channel.request(r, [0], {}, 0);
    eye().onerror?.({});
    expect(channel.holds(0)).toBe(false);
    channel.take(picture());
    channel.request(r, [0], {}, 0);
    expect(channel.holds(0)).toBe(false);
    expect(FakeWorker.made).toHaveLength(1);
  });
});

describe("mergeStages: the marks' stages, except the places held", () => {
  const now = { inspected: view("sharp"), compared: [view("sharp 0"), null, view("sharp 2")] };
  const marks = { inspected: view("small"), compared: [view("small 0"), view("small 1"), view("small 2")] };
  const names = (s: ReturnType<typeof mergeStages>) => [s.inspected?.rasters[0]!.name, ...(s.compared ?? []).map((v) => v?.rasters[0]!.name)];
  it("keeps what's held, and takes the rest", () => {
    expect(names(mergeStages(now, marks, () => false))).toEqual(["small", "small 0", "small 1", "small 2"]);
    expect(names(mergeStages(now, marks, (k) => k === 0))).toEqual(["sharp", "sharp 0", "small 1", "small 2"]);
  });
  it("takes the marks where there's nothing to hold: no picture yet, another step, or another number of strips", () => {
    expect(names(mergeStages(now, marks, () => true))).toEqual(["sharp", "sharp 0", "small 1", "sharp 2"]);
    expect(mergeStages({ inspected: null, compared: null }, marks, () => true)).toEqual(marks);
    expect(mergeStages({ ...now, inspected: view("sharp", "adjust") }, marks, () => true).inspected).toBe(marks.inspected);
    expect(mergeStages({ ...now, compared: [view("sharp 0")] }, marks, () => true).compared).toEqual(marks.compared);
    expect(names(mergeStages({ ...now, compared: [view("sharp 0", "source"), null, view("sharp 2")] }, marks, () => true)).slice(1)).toEqual(["small 0", "small 1", "sharp 2"]);
    expect(mergeStages(now, { inspected: null, compared: null }, () => true)).toEqual({ inspected: null, compared: null });
  });
});

it("after dispose, a new picture gets a fresh worker, and an unanswered request doesn't block it", () => {
  channel.take(picture());
  channel.request(r, [0], {}, 0);
  const old = eye();
  channel.dispose();
  channel.take(picture());
  expect(eye()).not.toBe(old);
  channel.request(r, [0], {}, 0);
  expect(eye().sent.map((m) => m.type)).toEqual(["placed", "view"]);
});

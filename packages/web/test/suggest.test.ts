import { describe, expect, it, vi } from "vitest";
import { describeLayers, parsePalette, type Layers, type RawImage } from "@plotlab/engine";
import type { FromWorker, ToWorker } from "../src/protocol.ts";

class FakeWorker {
  static last: FakeWorker;
  sent: ToWorker[] = [];
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(m: ToWorker) {
    this.sent.push(m);
  }
  reply(m: FromWorker) {
    this.onmessage?.({ data: m } as MessageEvent<FromWorker>);
  }
  terminate() {}
}
vi.stubGlobal("Worker", FakeWorker);
const { Runner } = await import("../src/runner.ts");
const { suggestText, suggestTarget } = await import("../src/suggest.ts");

/** Three flat colour bands: red, green, blue. */
function threeColours(): RawImage {
  const width = 30, height = 10;
  const data = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data[(y * width + x) * 3 + Math.floor(x / 10)] = 1;
  return { width, height, channels: 3, data, frame: { xMm: 0, yMm: 0, widthMm: 30, heightMm: 10 } } as RawImage;
}

describe("suggest from picture", () => {
  it("writes palette text holding the picture's three colours, which parsePalette accepts", () => {
    const text = suggestText(threeColours(), 3, 1);
    expect(parsePalette(text).map((p) => p.hex).sort()).toEqual(["#0000ff", "#00ff00", "#ff0000"]);
  });

  it("a one-colour picture: a clear error, not a one-paint palette", () => {
    const flat = { width: 8, height: 8, channels: 3, data: new Float32Array(8 * 8 * 3).fill(0.5), frame: { xMm: 0, yMm: 0, widthMm: 8, heightMm: 8 } } as RawImage;
    expect(() => suggestText(flat, 4, 1)).toThrow(/only one colour/);
  });

  it("the suggestion goes to the step it was asked for, found by id after the round trip", () => {
    const step = (id: string, name: string) => ({ id, step: name, version: 1, params: {} });
    const recipe = { steps: [step("fill", "fill"), step("cell-dither", "cell-dither")] } as never;
    expect(suggestTarget(recipe, "cell-dither")).toBe(1);
    // Moved while the worker was busy: still found.
    expect(suggestTarget({ steps: [step("cell-dither", "cell-dither"), step("fill", "fill")] } as never, "cell-dither")).toBe(0);
    // Removed, or its place taken by another step: nowhere to write.
    expect(suggestTarget({ steps: [step("fill", "fill")] } as never, "cell-dither")).toBeNull();
    expect(suggestTarget({ steps: [step("cell-dither", "fill")] } as never, "cell-dither")).toBeNull();
  });

  it("refuses a source that is not a picture", () => {
    expect(() => suggestText({ kind: "geometry" } as never, 3, 1)).toThrow(/picture/);
  });

  it("the runner asks the worker and resolves with its text; an error rejects", async () => {
    const r = new Runner(() => {});
    const w = FakeWorker.last;
    const ok = r.suggest(4, 7);
    const sent = w.sent.find((m) => m.type === "suggest")!;
    expect(sent).toMatchObject({ type: "suggest", n: 4, seed: 7 });
    w.reply({ type: "suggested", id: (sent as { id: number }).id, text: "#111111, #eeeeee", error: null });
    expect(await ok).toBe("#111111, #eeeeee");
    const bad = r.suggest(4, 7);
    const sent2 = w.sent.filter((m) => m.type === "suggest")[1] as { id: number };
    w.reply({ type: "suggested", id: sent2.id, text: null, error: "No picture" });
    await expect(bad).rejects.toThrow("No picture");
  });

  it("pens are asked for the same way; cancelling a run answers what was waiting", async () => {
    const r = new Runner(() => {}), w = FakeWorker.last, recipe = { steps: [] } as never, paint = {} as never;
    const ok = r.suggestPens(recipe, "s1", [{ id: "p", paint }], paint, 3);
    const sent = w.sent.find((m) => m.type === "suggest-pens")!;
    expect(sent).toMatchObject({ step: "s1", n: 3, pens: [{ id: "p" }] });
    w.reply({ type: "suggested-pens", id: (sent as { id: number }).id, choice: { ids: ["p"], darker: 0 }, error: null });
    expect(await ok).toEqual({ ids: ["p"], darker: 0 });
    const waiting = r.suggestPens(recipe, "s1", [], paint, 3);
    void r.export(recipe, "svg", "x").catch(() => {});
    expect(r.cancel()).toBe(true);
    await expect(waiting).rejects.toThrow(/cancelled/);
    r.setSource(threeColours(), "one");
    const old = r.suggestPens(recipe, "s1", [], paint, 3);
    r.setSource(threeColours(), "two");
    await expect(old).rejects.toThrow(/picture changed/);
  });
});

describe("paint inks in the ink list", () => {
  it("describeLayers carries a layer's own ink so the app can show it read-only", () => {
    const ink = { id: "paint-1", name: "red", color: "#c8102e", mix: "multiply" as const, widthMm: 0.5 };
    const ls: Layers = {
      kind: "layers", width: 1, height: 1, frame: { xMm: 0, yMm: 0, widthMm: 1, heightMm: 1 },
      layers: [
        { id: "paint-1", name: "red", ink, values: { kind: "tone", data: new Float32Array(1) } },
        { id: "other", name: "Other", values: { kind: "tone", data: new Float32Array(1) } },
      ],
    } as Layers;
    const info = describeLayers(ls);
    expect(info[0]!.ink).toEqual(ink);
    expect(info[1]!.ink).toBeUndefined();
  });
});

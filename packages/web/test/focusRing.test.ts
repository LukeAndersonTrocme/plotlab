import { describe, expect, it } from "vitest";
import type { Ink, PlotLayer, Position } from "@plotlab/engine";
import { focusPaths } from "../src/StageView.tsx";

const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.3 };
const p = (x: number): Position[] => [[x, 0], [x, 1]];
const layer: PlotLayer = { id: "k", name: "k", ink, paths: [p(0), p(1), p(2), p(3)], levels: [1, 2, 0, 3] };

describe("focusPaths (#216)", () => {
  it("returns only the strokes of the given bands, in order", () => {
    expect(focusPaths(layer, [2, 3])).toEqual([p(1), p(3)]);
    expect(focusPaths(layer, [1])).toEqual([p(0)]);
  });
  it("returns nothing for no bands, a band with no strokes, or a layer without levels", () => {
    expect(focusPaths(layer, [])).toEqual([]);
    expect(focusPaths(layer, [5])).toEqual([]);
    expect(focusPaths({ ...layer, levels: undefined }, [1, 2])).toEqual([]);
  });
  it("returns nothing when a later step changed the stroke count but kept levels", () => {
    expect(focusPaths({ ...layer, paths: [p(0), p(1), p(2)] }, [1, 2])).toEqual([]);
    expect(focusPaths({ ...layer, paths: [...layer.paths, p(4)] }, [1, 2])).toEqual([]);
  });
});

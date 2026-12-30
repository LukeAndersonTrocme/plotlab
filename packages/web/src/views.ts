import { imageToRGBA, inkFor, layerToRGBA, toPlot, type Image, type Layers, type Recipe, type StageData } from "@plotlab/engine";
import type { InspectView, RasterView } from "./protocol.ts";

// Stage data as pictures and lines for the canvas. Runs in the workers (it needs OffscreenCanvas).

/** Encoded PNGs keyed by the pixel buffer they came from (outputs are cached by the pipeline, so identity is stable). */
let pngCache = new WeakMap<object, Map<string, Promise<Blob>>>();

/** Forget every PNG (a new source). */
export function resetPngs(): void {
  pngCache = new WeakMap();
}

function png(key: object, tint: string, width: number, height: number, rgba: () => Uint8ClampedArray): Promise<Blob> {
  let m = pngCache.get(key);
  if (!m) pngCache.set(key, (m = new Map()));
  let p = m.get(tint);
  if (!p) {
    const c = new OffscreenCanvas(width, height);
    c.getContext("2d")!.putImageData(new ImageData(rgba(), width, height), 0, 0);
    p = c.convertToBlob({ type: "image/png" });
    m.set(tint, p);
  }
  return p;
}

export async function imageView(img: Image, id: string, name: string): Promise<RasterView> {
  return { id, name, color: null, mix: "normal", frame: img.frame, png: await png(img.data, "", img.width, img.height, () => imageToRGBA(img)) };
}

export async function layerViews(ls: Layers | undefined, recipe: Recipe): Promise<RasterView[]> {
  if (!ls) return [];
  return Promise.all(
    ls.layers.map(async (l) => {
      const ink = l.ink ?? inkFor(recipe, l.id, l.inkId);
      const blob = await png(l.values.data, ink.color, ls.width, ls.height, () => layerToRGBA(l, ls.width, ls.height, ink.color));
      return { id: l.id, name: l.name, color: ink.color, mix: ink.mix, frame: ls.frame, png: blob };
    }),
  );
}

/** A stage's data as the app draws it; `index` is its step's place in the chain, -1 for the source. */
export async function stageView(data: StageData, index: number, recipe: Recipe): Promise<InspectView> {
  const step = index < 0 ? "source" : recipe.steps[index]!.id;
  const settings = { paper: recipe.paper, inkFor: (id: string, inkId?: string) => inkFor(recipe, id, inkId), passOrder: recipe.passOrder };
  switch (data.kind) {
    case "image":
      return { kind: index < 0 ? "source" : "image", index, step, rasters: [await imageView(data, "image", "Image")], plot: null };
    case "layers":
      return { kind: "layers", index, step, rasters: await layerViews(data, recipe), plot: null };
    case "geometry":
      return { kind: "geometry", index, step, rasters: await layerViews(data.rasterLayers, recipe), plot: toPlot(data, settings) };
    case "plot":
      return { kind: "plot", index, step, rasters: await layerViews(data.rasterLayers, recipe), plot: data };
  }
}

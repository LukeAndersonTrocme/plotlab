import { enterAt } from "./chain.ts";
import { leftoverRasters } from "./layers.ts";
import { resolveMask, type Mask } from "./mask.ts";
import { inkFor, sortPasses, withoutBudget, type PassOrder } from "./project.ts";
import type { Recipe, RecipeStep } from "./recipe.ts";
import type { StepRegistry } from "./step.ts";
import type { Layer, Layers, Plot, PlotLayer, StageData, StageKind } from "./types.ts";

/**
 * Drawings (ADR 0021): several recipes' worth of steps over one source, on one page. The
 * drawing being worked on is the recipe's own `steps`, so everything that reads a recipe
 * keeps working; the others wait in `drawings` with theirs. Paper, pens, output and pass
 * order belong to the page and are shared.
 */

/** What a drawing has of its own. */
export interface DrawingChain {
  steps: RecipeStep[];
  layerInks: Record<string, string>;
  screenAngles?: boolean;
  /** Where on the page it goes (ADR 0022). */
  mask?: Mask;
}

export interface Drawing {
  id: string;
  name: string;
  /** Left off the page and out of exports. Never set on the drawing being worked on. */
  hidden?: boolean;
  /** Null for the drawing being worked on: its steps are the recipe's own. */
  chain: DrawingChain | null;
}

/** The id of a page's first drawing, and of the only one on a page without `drawings`. */
export const FIRST_DRAWING = "d1";

/** The drawing being worked on; null while the page has only one. */
export const activeDrawing = (r: Recipe): Drawing | null => r.drawings?.find((d) => d.chain === null) ?? null;

/** A layer of a drawing that isn't being worked on, as an id on the page. */
const onPage = (drawing: string, layer: string) => `${drawing}/${layer}`;

/** The drawing a layer id on the page belongs to, and its id there. */
function ownerOf(r: Recipe, layer: string): { drawing: string | null; layer: string } {
  const d = r.drawings?.find((x) => x.chain && layer.startsWith(`${x.id}/`));
  return d ? { drawing: d.id, layer: layer.slice(d.id.length + 1) } : { drawing: activeDrawing(r)?.id ?? null, layer };
}

/** The page's pass order as one drawing sees it: its own layers only. */
function ownOrder(r: Recipe, id: string): PassOrder {
  if (!Array.isArray(r.passOrder)) return r.passOrder;
  const own = r.passOrder.map((l) => ownerOf(r, l)).filter((x) => x.drawing === id).map((x) => x.layer);
  return own.length ? own : "light-to-dark";
}

/** One drawing as a recipe by itself: the page's settings with that drawing's steps. */
export function standalone(r: Recipe, id: string): Recipe {
  const d = r.drawings?.find((x) => x.id === id);
  if (!d) return r;
  const { drawings: _d, title: _t, preset: _p, edited: _e, ...page } = r;
  if (d.chain) delete page.mask; // the mask of the one being worked on
  return { ...page, ...(d.chain ?? {}), passOrder: ownOrder(r, id) };
}

/** Everything a drawing's output depends on, for reusing it: the same whether it is alone on the page or not. */
export function drawingKey(sourceKey: string, own: Recipe): string {
  const { drawings: _d, title: _t, preset: _p, edited: _e, ...r } = own;
  const entries = Object.entries({ ...r, screenAngles: r.screenAngles ?? false, target: withoutBudget(r.target) });
  return JSON.stringify([sourceKey, entries.sort(([a], [b]) => (a < b ? -1 : 1))]);
}

/** Drawing `id` as it was in another version of the page, by itself; null if it wasn't there. A page with one drawing is its first. */
export function drawingIn(r: Recipe, id: string): Recipe | null {
  if (!r.drawings) return id === FIRST_DRAWING ? r : null;
  return r.drawings.some((d) => d.id === id) ? standalone(r, id) : null;
}

/** The drawing being worked on takes another's steps and pens; its own mask, the page and the other drawings stay. Pens the page lacks come along. */
export function withChainOf(page: Recipe, own: Recipe): Recipe {
  const { screenAngles: _s, ...rest } = page;
  const { mask: _m, ...chain } = chainOf(own);
  return { ...rest, ...chain, inks: [...page.inks, ...own.inks.filter((i) => !page.inks.some((k) => k.id === i.id))] };
}

/** What a page's layer id becomes after switching, adding or removing (`removed`) a drawing; null when its drawing is gone. */
export function followLayer(before: Recipe, after: Recipe, layer: string, removed?: string): string | null {
  const o = ownerOf(before, layer);
  const id = o.drawing ?? FIRST_DRAWING;
  if (id === removed) return null;
  if (!after.drawings) return o.layer;
  const d = after.drawings.find((x) => x.id === id);
  return d ? (d.chain ? onPage(id, o.layer) : o.layer) : null;
}

const chainOf = (r: Recipe): DrawingChain => ({ steps: r.steps, layerInks: r.layerInks, ...(r.screenAngles !== undefined && { screenAngles: r.screenAngles }), ...(r.mask && { mask: r.mask }) });

/** Work on another drawing: the one so far is put away with its steps. A hidden drawing is shown again. */
export function switchDrawing(r: Recipe, id: string): Recipe {
  const from = activeDrawing(r);
  const to = r.drawings?.find((d) => d.id === id);
  if (!from || !to?.chain) return r;
  const drawings = r.drawings!.map((d): Drawing => {
    if (d.id === from.id) return { ...d, chain: chainOf(r) };
    if (d.id !== id) return d;
    const { hidden: _h, ...rest } = d;
    return { ...rest, chain: null };
  });
  // The pass order names layers by drawing, except the one being worked on: rename both.
  const passOrder = Array.isArray(r.passOrder)
    ? r.passOrder.map((l) => {
        const o = ownerOf(r, l);
        return o.drawing === id ? o.layer : onPage(o.drawing!, o.layer);
      })
    : r.passOrder;
  const { screenAngles: _s, mask: _m, ...page } = r;
  return { ...page, ...to.chain, passOrder, drawings };
}

/** Put a new drawing on the page and work on it. The first one added also names the drawing there already. */
export function addDrawing(r: Recipe, chain: DrawingChain, name?: string): Recipe {
  const have: Drawing[] = r.drawings ?? [{ id: FIRST_DRAWING, name: "Drawing 1", chain: null }];
  let n = 1;
  while (have.some((d) => d.id === `d${n}`)) n++;
  let k = have.length + 1;
  while (have.some((d) => d.name === `Drawing ${k}`)) k++;
  const id = `d${n}`;
  return switchDrawing({ ...r, drawings: [...have, { id, name: name?.trim() || `Drawing ${k}`, chain }] }, id);
}

/** Take a drawing off the page. The last one left is an ordinary recipe again. */
export function removeDrawing(r: Recipe, id: string): Recipe {
  const have = r.drawings;
  const at = have?.findIndex((d) => d.id === id) ?? -1;
  if (!have || at < 0 || have.length < 2) return r;
  // A drawing that is its opposite keeps the mask that gave it.
  const settled = <C extends { mask?: Mask }>(c: C, drawing: string): C => {
    if (c.mask?.kind !== "opposite" || c.mask.of !== id) return c;
    const { mask } = resolveMask(r, drawing);
    const { mask: _m, ...rest } = c;
    return { ...rest, ...(mask && { mask }) } as C;
  };
  const next = have[at]!.chain === null ? switchDrawing(r, (have[at - 1] ?? have[at + 1]!).id) : r;
  const left = next.drawings!.filter((d) => d.id !== id).map((d) => (d.chain ? { ...d, chain: settled(d.chain, d.id) } : d));
  const kept = Array.isArray(next.passOrder) ? next.passOrder.filter((l) => ownerOf(next, l).drawing !== id) : next.passOrder;
  const { drawings: _d, ...page } = settled(next, activeDrawing(next)!.id);
  const passOrder: PassOrder = Array.isArray(kept) && !kept.length ? "light-to-dark" : kept;
  return { ...page, passOrder, ...(left.length > 1 && { drawings: left }) };
}

/** Give the drawing being worked on a mask, or none. */
export function setMask(r: Recipe, mask: Mask | null): Recipe {
  const { mask: _m, ...rest } = r;
  return { ...rest, ...(mask && { mask }) };
}

export function renameDrawing(r: Recipe, id: string, name: string): Recipe {
  const t = name.trim();
  if (!t || !r.drawings?.some((d) => d.id === id && d.name !== t)) return r;
  return { ...r, drawings: r.drawings.map((d) => (d.id === id ? { ...d, name: t } : d)) };
}

/** Show or hide a drawing; the one being worked on always shows. */
export function hideDrawing(r: Recipe, id: string, hidden: boolean): Recipe {
  if (!r.drawings?.some((d) => d.id === id && d.chain && !!d.hidden !== hidden)) return r;
  return {
    ...r,
    drawings: r.drawings.map((d) => {
      if (d.id !== id) return d;
      const { hidden: _h, ...rest } = d;
      return hidden ? { ...rest, hidden: true } : rest;
    }),
  };
}

/** The waiting drawings, fitted to where a new source enters (`enterAt`). */
export function drawingsEnterAt(r: Recipe, stage: StageKind, registry: StepRegistry): Pick<Recipe, "drawings"> {
  if (!r.drawings) return {};
  return {
    drawings: r.drawings.map((d) => (d.chain ? { ...d, chain: { ...d.chain, steps: enterAt(standalone(r, d.id), stage, registry).recipe.steps } } : d)),
  };
}

/** What one drawing puts on the page. */
export interface DrawingOutput {
  id: string;
  output: StageData;
  plot: Plot | null;
}

/**
 * The drawings on one page. Strokes keep the pen their own drawing gave them, and all the
 * passes follow the page's pass order. Lines when any drawing has lines, else layers.
 */
export function mergeDrawings(r: Recipe, outs: DrawingOutput[]): { output: StageData; plot: Plot | null; warnings: string[] } {
  const warnings: string[] = [];
  const passes: PlotLayer[] = [];
  const rasters: Layer[] = [];
  let grid: Layers | null = null;
  let ordered = true;
  // In the page's own order, so switching drawings never moves a pass.
  const at = (o: DrawingOutput) => r.drawings!.findIndex((d) => d.id === o.id);
  for (const o of [...outs].sort((a, b) => at(a) - at(b))) {
    const d = r.drawings!.find((x) => x.id === o.id)!;
    const own = standalone(r, o.id);
    const { image, layers } = leftoverRasters(o.output);
    const count = (o.plot?.layers.length ?? 0) + (layers?.layers.length ?? 0);
    const label = (name: string) => (count > 1 ? `${d.name}: ${name}` : d.name);
    const idOf = (l: string) => (d.chain ? onPage(d.id, l) : l);
    if (image) warnings.push(`“${d.name}” is still a picture, so it isn't on the page yet. Add Ink density (or another step that makes layers) to it.`);
    if (o.plot) {
      ordered &&= o.plot.ordered;
      // Another drawing's pen isn't this one's to choose: it goes along with the strokes.
      for (const l of o.plot.layers) passes.push({ ...l, id: idOf(l.id), name: label(l.name), ...(d.chain && { inkId: l.inkId ?? l.ink.id }) });
    }
    if (!layers) continue;
    grid ??= layers;
    if (layers.width !== grid.width || layers.height !== grid.height || JSON.stringify(layers.frame) !== JSON.stringify(grid.frame)) {
      warnings.push(`“${d.name}” has layers of a different size, so they are left out here.`);
      continue;
    }
    for (const l of layers.layers) rasters.push({ ...l, id: idOf(l.id), name: label(l.name), ...(d.chain && !l.ink && { inkId: l.inkId ?? inkFor(own, l.id).id }) });
  }
  const rasterLayers = grid && rasters.length ? { ...grid, layers: rasters } : undefined;
  if (!outs.some((o) => o.plot) && rasterLayers) return { output: rasterLayers, plot: null, warnings };
  const plot: Plot = { kind: "plot", paper: r.paper, layers: sortPasses(passes, r.passOrder), ordered: ordered && passes.length > 0, ...(rasterLayers && { rasterLayers }) };
  return { output: plot, plot: outs.some((o) => o.plot) ? plot : null, warnings };
}

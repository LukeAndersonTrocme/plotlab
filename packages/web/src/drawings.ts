import { addDrawing, ANY_LAYER, resolveMask, enterAt, renameDrawing, standalone, type DrawingChain, type Ink, type Mask, type Recipe, type StepRegistry } from "@plotlab/engine";
import { penLayerId, presets, starterSteps } from "@plotlab/steps";

/** What the app does with a page's drawings (ADR 0021): the engine's edits, plus where a new one starts from. */

/** The id of the drawing being worked on, "" on a page with one drawing. */
export const activeId = (r: Recipe): string => r.drawings?.find((d) => d.chain === null)?.id ?? "";

/** A fresh drawing: Ink density alone (switched off for a source that enters after it, as an SVG does), in the page's first pen. */
export function addFresh(r: Recipe, registry: StepRegistry): Recipe {
  const { drawings: _d, ...page } = r;
  const { steps } = enterAt({ ...page, input: "image", steps: starterSteps() }, r.input, registry).recipe;
  return addDrawing(r, { steps, layerInks: {}, screenAngles: false });
}

/** A copy of the drawing being worked on, to change into something else. */
export const addCopy = (r: Recipe): Recipe => addDrawing(r, structuredClone({ steps: r.steps, layerInks: r.layerInks, screenAngles: r.screenAngles ?? false, ...(r.mask && { mask: r.mask }) }));

const samePen = (a: Ink, b: Ink) => a.name === b.name && a.color.toLowerCase() === b.color.toLowerCase() && a.widthMm === b.widthMm && JSON.stringify(a.tip) === JSON.stringify(b.tip);

/**
 * A checkpoint's steps as a new drawing on this page. The page (paper, margin, output) stays;
 * pens the checkpoint's layers name come along when the page doesn't have them.
 */
export function addFromCheckpoint(page: Recipe, saved: Recipe, name: string): Recipe {
  const from = standalone(saved, activeId(saved));
  const inks = [...page.inks];
  const to = new Map<string, string>();
  const bring = (id: string): string => {
    const done = to.get(id);
    if (done) return done;
    const ink = from.inks.find((i) => i.id === id);
    if (!ink) return id;
    let there = inks.find((i) => samePen(i, ink));
    if (!there) {
      let free = ink.id;
      for (let n = 2; inks.some((i) => i.id === free); n++) free = `${ink.id}-${n}`;
      inks.push((there = { ...ink, id: free }));
    }
    to.set(id, there.id);
    return there.id;
  };
  const layerInks = Object.fromEntries(Object.entries(from.layerInks).map(([layer, id]) => [layer, bring(id)]));
  // Layers that aren't listed are drawn in the saved page's first pen, which may not be this page's.
  const usual = bring(from.layerInks[ANY_LAYER] ?? from.inks[0]!.id);
  if (usual !== inks[0]!.id) layerInks[ANY_LAYER] = usual;
  const chain: DrawingChain = {
    layerInks,
    steps: structuredClone(from.steps).map((s) => (Array.isArray(s.params.pens) ? { ...s, params: { ...s.params, pens: s.params.pens.map((id) => (typeof id === "string" ? bring(id) : id)) } } : s)),
    screenAngles: from.screenAngles ?? false,
  };
  const { mask } = resolveMask(saved, activeId(saved));
  if (mask) chain.mask = mask;
  // Cell dither names its layers after the pens, and later steps name those layers.
  const renamed = new Map([...to].filter(([a, b]) => a !== b).map(([a, b]) => [penLayerId(a), penLayerId(b)]));
  const layer = (id: string) => renamed.get(id) ?? id;
  chain.layerInks = Object.fromEntries(Object.entries(chain.layerInks).map(([id, ink]) => [layer(id), ink]));
  chain.steps = chain.steps.map((s) => ({
    ...s,
    ...(Array.isArray(s.layers) && { layers: s.layers.map(layer) }),
    ...(s.layerParams && { layerParams: Object.fromEntries(Object.entries(s.layerParams).map(([id, p]) => [layer(id), p])) }),
  }));
  return addDrawing({ ...page, inks }, chain, name);
}

/** A drawing still called "Drawing 2", or after an earlier preset, takes the name of the preset picked for it. */
export function nameAfterPreset(r: Recipe, title: string): Recipe {
  const d = r.drawings?.find((x) => x.chain === null);
  return d && (/^Drawing \d+$/.test(d.name) || presets.some((p) => p.title === d.name)) ? renameDrawing(r, d.id, title) : r;
}

/** A drawing's mask (the one being worked on, or one given) in a few words. */
export function maskLabel(r: Recipe, m: Mask | undefined = r.mask): string {
  if (!m) return "everywhere";
  if (m.kind === "opposite") return `opposite of ${r.drawings?.find((d) => d.id === m.of)?.name ?? "another drawing"}`;
  if (m.kind === "fade") return m.softness > 0 ? "fade" : "one side";
  return m.keep === "dark" === !m.invert ? "dark parts" : "light parts";
}

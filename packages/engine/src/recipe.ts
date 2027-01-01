import { readMeasured } from "./cellmap/measured.ts";
import { readTip } from "./chisel.ts";
import type { Drawing } from "./drawings.ts";
import { DEFAULT_LAYOUT, type Layout } from "./layout.ts";
import { readMask, type Mask } from "./mask.ts";
import { resolveParams } from "./params.ts";
import { stageAfter, stageMismatch, stageOf } from "./stages.ts";
import { TARGET_KINDS, type PassOrder, type Target } from "./project.ts";
import type { StepRegistry } from "./step.ts";
import type { Ink, Paper, StageKind } from "./types.ts";

/** Bump when the recipe envelope changes shape. Add an upgrader to `UPGRADERS`. */
export const RECIPE_SCHEMA_VERSION = 8;

export interface RecipeStep {
  /**
   * Stable within the recipe: survives reordering, setting changes, undo and save/load, so
   * the UI can refer to "this step" (pins, comparisons) while the chain changes. Made from
   * the step name ("fill", then "fill-2"), so recipes and golden files stay deterministic.
   */
  id: string;
  step: string;
  version: number;
  params: Record<string, unknown>;
  /** Disabled steps are skipped but kept in the recipe. */
  enabled?: boolean;
  /**
   * Set (with enabled: false) when the step was switched off automatically because the
   * source enters after it (an SVG skips the image steps). Only such steps are switched
   * back on when a source enters earlier again; steps switched off by hand stay off.
   * Optional and ignored by older builds, so no schema bump (ADR 0002).
   */
  offForEntry?: boolean;
  /** Layer-acting steps: which layers to transform ("all" when absent). */
  layers?: "all" | string[];
  /** Layer-acting steps: per-layer overrides of `params`, by layer id. */
  layerParams?: Record<string, Record<string, unknown>>;
}

/**
 * The central artifact. The pipeline is a pure function of (source, recipe).
 * Project settings (target, paper, layout, inks…) live in the envelope; steps are the chain.
 */
export interface Recipe {
  schemaVersion: number;
  /**
   * Which stage the source enters at: "image" (photos, scans), "layers" (multi-page TIFF
   * separations) or "geometry" (SVG). Set from the source when it is opened.
   */
  input: StageKind;
  target: Target;
  paper: Paper;
  layout: Layout;
  /** Working resolution override; null = derive from the target (ADR 0005). */
  workingMmPerPx: number | null;
  inks: Ink[];
  /** Layer id → ink id. Unlisted layers use the first ink. */
  layerInks: Record<string, string>;
  passOrder: PassOrder;
  /** Machine profile id (plotter target). */
  machine: string;
  /**
   * Print screen angles (#66): turn each ink's Fill lattice by its print angle (C 15°, M 75°,
   * Y 0°, K 45°; `printScreenAngle`) so the inks don't all hatch the same way. Only applies
   * while the chain is split into lanes (`lanesOf`). On by default after a split; recipes from before v4 load with it off, so their output doesn't change.
   * Absent counts as off; `loadRecipe` always writes it.
   */
  screenAngles?: boolean;
  /**
   * The work's title, the preset it started from, and whether it changed since (#108).
   * Labels only: output never depends on them, so they need no schema bump. Absent when unset.
   */
  title?: string;
  preset?: string;
  edited?: boolean;
  steps: RecipeStep[];
  /** Where on the page the drawing goes (ADR 0022). Absent: everywhere. */
  mask?: Mask;
  /**
   * All the drawings on the page, when there is more than one (ADR 0021). Exactly one has no
   * chain of its own: the one being worked on, whose steps are `steps` above.
   */
  drawings?: Drawing[];
}

/** Stages a source can enter the chain at. */
export const ENTRY_STAGES: StageKind[] = ["image", "layers", "geometry"];

export interface RecipeWarning {
  /** Step index, or -1 for the recipe envelope. */
  index: number;
  message: string;
}

export class RecipeError extends Error {
  constructor(
    message: string,
    public readonly issues: RecipeWarning[] = [],
  ) {
    super(issues.length ? `${message}\n${issues.map((i) => `  - [${i.index}] ${i.message}`).join("\n")}` : message);
  }
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Raw) : {});

/** A step id that isn't in `taken`: the step name, or the name with the next free number. */
export function newStepId(taken: Iterable<string>, step: string): string {
  const used = new Set(taken);
  if (!used.has(step)) return step;
  let n = 2;
  while (used.has(`${step}-${n}`)) n++;
  return `${step}-${n}`;
}

/**
 * The steps with a unique id each: the first step to claim an id keeps it; steps without
 * one, or repeating one, get a new one (in chain order).
 */
export function withStepIds<S extends { step: string; id?: unknown }>(steps: S[]): Array<S & { id: string }> {
  const kept = new Set<number>();
  const taken = new Set<string>();
  steps.forEach((s, i) => {
    if (typeof s.id === "string" && s.id !== "" && !taken.has(s.id)) {
      taken.add(s.id);
      kept.add(i);
    }
  });
  return steps.map((s, i) => {
    if (kept.has(i)) return s as S & { id: string };
    const id = newStepId(taken, s.step);
    taken.add(id);
    const { id: _repeated, ...rest } = s;
    return { id, ...rest } as unknown as S & { id: string };
  });
}

/**
 * Upgrades (by the version they start from) that lose and change nothing the person made,
 * so there is nothing to tell them: v2 → v3 only adds step ids; v3 → v4 adds print screen
 * angles, switched off; v4 → v5 only lets a pen name its library pen;
 * v5 → v6 only lets a pen carry its measurement; v6 → v7 only lets a page hold several drawings.
 */
const SILENT_UPGRADES = new Set([2, 3, 4, 5, 6, 7]);

const UPGRADERS: Record<number, (r: Raw) => Raw> = {
  // v1 → v2: pens become inks; the plot step's margin moves to the project layout and
  // the step itself becomes Stroke order (ADR 0005, 0008, 0011).
  1: (r) => {
    const pens = Array.isArray(r.pens) ? (r.pens as Raw[]) : [];
    let marginMm = DEFAULT_LAYOUT.marginMm;
    const steps = (Array.isArray(r.steps) ? (r.steps as Raw[]) : []).map((s) => {
      if (s.step !== "plot") return s;
      const p = obj(s.params);
      if (typeof p.margin === "number") marginMm = p.margin;
      const params: Raw = { method: p.order ?? "nearest" };
      if (p.allowReverse !== undefined) params.allowReverse = p.allowReverse;
      return { step: "order", version: 1, params, enabled: s.enabled };
    });
    const { pens: _pens, ...rest } = r;
    return {
      ...rest,
      schemaVersion: 2,
      target: { kind: "plotter" },
      layout: { ...DEFAULT_LAYOUT, marginMm },
      inks: pens.map((p) => ({ id: p.id, name: p.id, color: p.color, mix: "multiply", widthMm: p.widthMm })),
      steps,
    };
  },
  // v2 → v3: every step gets a stable id (pins and comparisons refer to steps by id).
  2: (r) => ({ ...r, schemaVersion: 3, steps: withStepIds((Array.isArray(r.steps) ? (r.steps as Raw[]) : []).map((s) => ({ ...s, step: String(s.step) }))) }),
  // v3 → v4: the print screen angles switch, off, so older recipes plot exactly as before.
  3: (r) => ({ ...r, schemaVersion: 4, screenAngles: false }),
  // v4 → v5: an ink may carry `penId`, the library pen it was copied from. None did before.
  4: (r) => ({ ...r, schemaVersion: 5 }),
  // v5 → v6: an ink may carry `measured`, what a swatch sheet said about it. None did before.
  5: (r) => ({ ...r, schemaVersion: 6 }),
  // v6 → v7: a page may hold several `drawings`. None did before.
  6: (r) => ({ ...r, schemaVersion: 7 }),
  // v7 → v8: a drawing may have a mask (ADR 0022).
  7: (r) => ({ ...r, schemaVersion: 8 }),
};

function readTarget(v: unknown, errors: RecipeWarning[], warnings: RecipeWarning[]): Target {
  if (v === undefined) return { kind: "plotter" };
  const t = obj(v);
  if (!TARGET_KINDS.includes(t.kind as never)) {
    errors.push({ index: -1, message: `target.kind must be one of ${TARGET_KINDS.join(", ")}` });
    return { kind: "plotter" };
  }
  const dpi = typeof t.dpi === "number" && t.dpi > 0 ? t.dpi : 300;
  const fin = { ...(t.mirror === true ? { mirror: true } : {}), ...(t.registration === true ? { registration: true } : {}) };
  if (t.kind === "raster") return { kind: "raster", dpi };
  if (t.kind === "print") {
    const h = obj(t.halftone);
    const angles: Record<string, number> = {};
    for (const [k, a] of Object.entries(obj(h.angles))) if (typeof a === "number") angles[k] = a;
    const halftone = t.halftone ? { lpi: typeof h.lpi === "number" && h.lpi > 0 ? h.lpi : 45, angles } : null;
    return { kind: "print", dpi, mode: t.mode === "gray" ? "gray" : "bitmap", halftone, negative: t.negative === true, ...fin };
  }
  if (t.kind === "plotter") {
    // Optional and advisory, so no schema bump: older builds just ignore it (ADR 0002).
    const b = t.budgetMin;
    const ok = typeof b === "number" && Number.isFinite(b) && b > 0;
    if (b !== undefined && !ok) warnings.push({ index: -1, message: `target.budgetMin must be a positive number of minutes; ignoring ${JSON.stringify(b)}` });
    return { kind: "plotter", ...fin, ...(ok ? { budgetMin: b } : {}) };
  }
  return { kind: "vector" };
}

function readLayout(v: unknown, warnings: RecipeWarning[]): Layout {
  const l = obj(v);
  const out: Layout = { ...DEFAULT_LAYOUT, position: [...DEFAULT_LAYOUT.position] };
  if (l.fit === "fit" || l.fit === "fill") out.fit = l.fit;
  else if (l.fit !== undefined) warnings.push({ index: -1, message: `layout.fit must be "fit" or "fill"; using "fit"` });
  if (typeof l.marginMm === "number" && l.marginMm >= 0) out.marginMm = l.marginMm;
  const p = l.position;
  if (Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "number")) {
    out.position = [Math.min(1, Math.max(0, p[0] as number)), Math.min(1, Math.max(0, p[1] as number))];
  }
  return out;
}

function readInks(v: unknown, errors: RecipeWarning[]): Ink[] {
  const raw = Array.isArray(v) ? (v as unknown[]) : [];
  if (raw.length === 0) errors.push({ index: -1, message: "at least one ink is required" });
  const inks: Ink[] = [];
  raw.forEach((x, i) => {
    const k = obj(x);
    if (typeof k.id !== "string" || typeof k.color !== "string") {
      errors.push({ index: -1, message: `ink ${i + 1} needs an id and a color` });
      return;
    }
    if (inks.some((o) => o.id === k.id)) errors.push({ index: -1, message: `ink id "${k.id}" is used twice` });
    inks.push({
      id: k.id,
      name: typeof k.name === "string" ? k.name : k.id,
      color: k.color,
      mix: k.mix === "normal" ? "normal" : "multiply",
      widthMm: typeof k.widthMm === "number" && k.widthMm > 0 ? k.widthMm : 0.5,
      ...(readTip(k.tip) && { tip: readTip(k.tip) }),
      ...(typeof k.penId === "string" && k.penId !== "" && { penId: k.penId }),
      ...(readMeasured(k.measured) && { measured: readMeasured(k.measured) }),
    });
  });
  return inks;
}

/**
 * Parse and validate a recipe. Old schema/step versions are upgraded with a warning;
 * unknown steps, future versions and type mismatches between steps are errors.
 */
export function loadRecipe(raw: unknown, registry: StepRegistry): { recipe: Recipe; warnings: RecipeWarning[] } {
  if (typeof raw !== "object" || raw === null) throw new RecipeError("recipe must be a JSON object");
  let r = raw as Raw;
  const warnings: RecipeWarning[] = [];
  const errors: RecipeWarning[] = [];

  let v = r.schemaVersion;
  if (typeof v !== "number") throw new RecipeError("recipe is missing a numeric schemaVersion");
  if (v > RECIPE_SCHEMA_VERSION) {
    throw new RecipeError(`recipe schemaVersion ${v} is newer than this build supports (${RECIPE_SCHEMA_VERSION})`);
  }
  while (v < RECIPE_SCHEMA_VERSION) {
    const up = UPGRADERS[v];
    if (!up) throw new RecipeError(`no upgrade path from recipe schemaVersion ${v}`);
    r = up(r);
    if (!SILENT_UPGRADES.has(v)) warnings.push({ index: -1, message: `upgraded recipe from schemaVersion ${v} to ${v + 1}` });
    v += 1;
  }

  const paper = r.paper as Paper | undefined;
  if (!paper || typeof paper.widthMm !== "number" || typeof paper.heightMm !== "number") {
    errors.push({ index: -1, message: "paper must be { widthMm, heightMm }" });
  }
  const target = readTarget(r.target, errors, warnings);
  const layout = readLayout(r.layout, warnings);
  const inks = readInks(r.inks, errors);
  const layerInks: Record<string, string> = {};
  for (const [layer, ink] of Object.entries(obj(r.layerInks))) {
    if (inks.some((i) => i.id === ink)) layerInks[layer] = ink as string;
    else warnings.push({ index: -1, message: `layer "${layer}" points at unknown ink "${String(ink)}"; using the first ink` });
  }
  const passOrder: PassOrder =
    Array.isArray(r.passOrder) && r.passOrder.every((x) => typeof x === "string") ? (r.passOrder as string[]) : "light-to-dark";
  const workingMmPerPx = typeof r.workingMmPerPx === "number" && r.workingMmPerPx > 0 ? r.workingMmPerPx : null;
  const input = (r.input ?? "image") as StageKind;
  if (!ENTRY_STAGES.includes(input)) errors.push({ index: -1, message: `input must be one of ${ENTRY_STAGES.join(", ")}` });
  const rawSteps = Array.isArray(r.steps) ? (r.steps as unknown[]) : [];
  // Ids: kept when unique, filled in when missing; a repeated id is replaced (with a warning).
  const seen = new Set<string>();
  rawSteps.forEach((rs, index) => {
    const id = obj(rs).id;
    if (typeof id !== "string" || id === "") return;
    if (seen.has(id)) warnings.push({ index, message: `step id "${id}" is used twice; giving this step a new one` });
    seen.add(id);
  });
  const ids = withStepIds(rawSteps.map((rs) => ({ step: String(obj(rs).step), id: obj(rs).id }))).map((s) => s.id);

  const steps: RecipeStep[] = [];
  let at = stageOf(input);
  rawSteps.forEach((rs, index) => {
    const s = rs as Partial<RecipeStep>;
    const def = s.step ? registry.get(s.step) : undefined;
    if (!def) {
      errors.push({ index, message: `unknown step "${String(s.step)}"` });
      return;
    }
    let params = (s.params ?? {}) as Record<string, unknown>;
    let version = typeof s.version === "number" ? s.version : def.version;
    if (version > def.version) {
      errors.push({ index, message: `${def.id} v${version} is newer than this build (v${def.version})` });
      return;
    }
    let layerParams = s.layerParams;
    if (version < def.version) {
      if (def.migrate) {
        const m = def.migrate(params, version, "step");
        params = m.params;
        if (layerParams) {
          layerParams = Object.fromEntries(Object.entries(layerParams).map(([k, lp]) => [k, def.migrate!(lp, version, "layer").params]));
        }
        warnings.push({ index, message: `${def.id}: upgraded v${version} → v${def.version}. ${m.note}` });
      } else {
        warnings.push({
          index,
          message: def.experimental
            ? `${def.id} is experimental: recipe was written for v${version}, running v${def.version}; settings and output may differ`
            : `${def.id}: recipe was written for v${version}, running v${def.version}; output may differ`,
        });
      }
      version = def.version;
    }
    const { values, issues } = resolveParams(def.params, params);
    for (const i of issues) warnings.push({ index, message: `${def.id}.${i.param}: ${i.message}` });
    const enabled = s.enabled !== false;
    if (enabled) {
      const sel = { layers: Array.isArray(s.layers) ? (s.layers as string[]) : undefined };
      const miss = stageMismatch(at, def, sel);
      if (miss === "kind") errors.push({ index, message: `${def.id} expects ${def.input} but receives ${at.kind}` });
      else if (miss) errors.push({ index, message: `${def.id}: ${miss.reason}` });
      at = stageAfter(at, def, sel);
    }
    const out: RecipeStep = { id: ids[index]!, step: def.id, version, params: values, enabled };
    if (!enabled && s.offForEntry === true) out.offForEntry = true;
    if (Array.isArray(s.layers) && s.layers.every((x) => typeof x === "string")) out.layers = s.layers;
    if (layerParams && typeof layerParams === "object") {
      out.layerParams = {};
      for (const [layer, lp] of Object.entries(layerParams)) {
        // Overrides keep only the keys they set; validate them against the merged values.
        const merged = resolveParams(def.params, { ...values, ...obj(lp) });
        for (const i of merged.issues) warnings.push({ index, message: `${def.id}.${i.param} (layer "${layer}"): ${i.message}` });
        out.layerParams[layer] = Object.fromEntries(
          Object.keys(obj(lp)).filter((k) => k in def.params).map((k) => [k, (merged.values as Raw)[k]]),
        );
      }
    }
    steps.push(out);
  });

  const mask = readMask(r.mask, (message) => warnings.push({ index: -1, message }));
  const drawings = readDrawings(r, registry, errors, warnings);
  if (errors.length) throw new RecipeError("invalid recipe", errors);
  return {
    recipe: {
      schemaVersion: RECIPE_SCHEMA_VERSION,
      input,
      target,
      paper: paper as Paper,
      layout,
      workingMmPerPx,
      inks,
      layerInks,
      passOrder,
      machine: typeof r.machine === "string" ? r.machine : "generic",
      screenAngles: r.screenAngles === true,
      ...(typeof r.title === "string" && r.title.trim() && { title: r.title }),
      ...(typeof r.preset === "string" && r.preset && { preset: r.preset }),
      ...(typeof r.edited === "boolean" && { edited: r.edited }),
      steps,
      ...(mask && { mask }),
      ...(drawings && { drawings }),
    },
    warnings,
  };
}

/** The page's drawings, each checked as a recipe of its own; undefined when there is only the one. */
function readDrawings(r: Raw, registry: StepRegistry, errors: RecipeWarning[], warnings: RecipeWarning[]): Drawing[] | undefined {
  if (r.drawings === undefined) return undefined;
  const raw = Array.isArray(r.drawings) ? r.drawings.map(obj) : [];
  const ids = raw.map((d) => d.id);
  const sound = raw.length > 1 && raw.filter((d) => d.chain === null).length === 1 && ids.every((id) => typeof id === "string" && /^[\w-]+$/.test(id)) && new Set(ids).size === ids.length;
  if (!sound) {
    errors.push({ index: -1, message: "drawings must be two or more, each with its own id, and exactly one of them without a chain" });
    return undefined;
  }
  return raw.map((d, i): Drawing => {
    const name = typeof d.name === "string" && d.name.trim() ? d.name : `Drawing ${i + 1}`;
    const head = { id: d.id as string, name };
    if (d.chain === null) return { ...head, chain: null };
    const c = obj(d.chain);
    const { drawings: _d, ...page } = r;
    let chain: Drawing["chain"] = { steps: [], layerInks: {} };
    try {
      const own = loadRecipe({ ...page, passOrder: "light-to-dark", steps: c.steps, layerInks: c.layerInks, screenAngles: c.screenAngles, mask: c.mask }, registry);
      chain = { steps: own.recipe.steps, layerInks: own.recipe.layerInks, screenAngles: own.recipe.screenAngles, ...(own.recipe.mask && { mask: own.recipe.mask }) };
      // Index -1: a step's place in another drawing means nothing in this one.
      for (const w of own.warnings) if (w.index >= 0 || /^(layer "|(the )?mask)/.test(w.message)) warnings.push({ index: -1, message: `${name}: ${w.message}` });
    } catch (e) {
      const issues = e instanceof RecipeError && e.issues.length ? e.issues.map((x) => x.message) : [e instanceof Error ? e.message : String(e)];
      for (const m of issues) errors.push({ index: -1, message: `${name}: ${m}` });
    }
    return { ...head, ...(d.hidden === true && { hidden: true }), chain };
  });
}

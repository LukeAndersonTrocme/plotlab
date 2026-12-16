import { defineStep, type GeoFeature, type TableValue, type Geometry, type Position } from "@plotlab/engine";
import { help } from "../help.generated.ts";
import { dots, hatch } from "./lattice.ts";
import { shapeBands, shapeCentre, shapeTone } from "./shapes.ts";
import { singleDot, solid } from "./textures.ts";

export interface FillParams {
  kind: string;
  mapping: string;
  minSpacing: number;
  maxSpacing: number;
  angle: number;
  angleSpread: number;
  turnCurve: number;
  dotSize: number;
  overrides: TableValue;
  cumulative: boolean;
  skipLightest: boolean;
  outline: boolean;
  alignToShape: boolean;
  largestDot: number;
}

const CYCLE = [0, 90, 45, 135];

/**
 * The pattern for one band. Continuous: spacing shrinks and the angle turns as the band
 * gets darker. Cycle (the old R prototype): horizontal, vertical, then the two diagonals,
 * getting denser band by band. In both, "turn with darkness" adds up to `angleSpread`
 * degrees, shaped by `turnCurve` (0 = steady; higher = most of the turn in the darkest
 * bands). A per-band override wins over all of it.
 */
export function bandPattern(level: number, tone: number, count: number, p: FillParams): { spacing: number; angle: number } {
  const first = p.skipLightest ? 2 : 1;
  const inked = Math.max(1, count - first + 1);
  const idx = Math.max(0, level - first);
  let spacing: number, angle: number;
  const turn = p.angleSpread * Math.pow(Math.min(1, Math.max(0, tone)), 1 + 4 * (p.turnCurve ?? 0));
  if (p.mapping === "cycle") {
    spacing = p.maxSpacing + ((p.minSpacing - p.maxSpacing) * idx) / Math.max(1, inked - 1);
    angle = (p.angle - 45 + CYCLE[idx % 4]! + turn) % 180;
    if (angle < 0) angle += 180;
  } else {
    spacing = p.maxSpacing + (p.minSpacing - p.maxSpacing) * tone;
    angle = p.angle + turn;
  }
  const o = p.overrides[String(level)];
  return { spacing: typeof o?.spacing === "number" ? o.spacing : spacing, angle: typeof o?.angle === "number" ? o.angle : angle };
}

const line = (coordinates: Position[], level: number): GeoFeature => ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: { level } });

export const fill = defineStep({
  id: "fill",
  // v2: "Turn with darkness" also works in Cycle mode (#112); v1 cycle recipes get 0 turn.
  // v3: any shapes (Grid cells too), single dot and solid textures, line up with each shape (#117).
  // v4: Solid stops half a pen inside each shape, so its ink no longer spreads past the edge.
  version: 4,
  title: "Fill",
  summary: "Fill each band with lines or dots: darker bands get denser patterns.",
  input: "geometry",
  output: "geometry",
  cost: "live",
  usesScreenAngles: true,
  usesInkWidths: true,
  linesPerLayer: true,
  params: {
    kind: {
      type: "enum",
      label: "Fill with",
      help: "Lines are hatching. Dots suit screen printing and letterpress. Single dot: one dot per shape, bigger where darker (a halftone on Grid cells). Solid: fills each shape with ink at your pen's width.",
      options: [
        { value: "lines", label: "Lines (hatching)" },
        { value: "dots", label: "Dots" },
        { value: "single", label: "Single dot (experimental)" },
        { value: "solid", label: "Solid (experimental)" },
      ],
      default: "lines",
    },
    mapping: {
      type: "enum",
      label: "Pattern",
      help: "Smooth: spacing and angle change gradually with darkness. Cycle: each band switches direction (horizontal, vertical, diagonals) and gets denser.",
      options: [
        { value: "continuous", label: "Smooth with darkness" },
        { value: "cycle", label: "Cycle directions" },
      ],
      default: "continuous",
      visibleWhen: { param: "kind", equals: ["lines", "dots"] },
    },
    minSpacing: { type: "number", label: "Darkest spacing", help: "Distance between lines (or dots) in the darkest band.", min: 0.1, max: 10, step: 0.05, default: 0.6, unit: "mm", visibleWhen: { param: "kind", equals: ["lines", "dots"] } },
    maxSpacing: { type: "number", label: "Lightest spacing", help: "Distance between lines (or dots) in the lightest inked band.", min: 0.1, max: 20, step: 0.1, default: 3, unit: "mm", visibleWhen: { param: "kind", equals: ["lines", "dots"] } },
    angle: { type: "number", label: "Angle", help: "Direction of the lines.", min: 0, max: 180, step: 1, default: 45, unit: "deg", visibleWhen: { param: "kind", equals: ["lines", "dots", "solid"] } },
    angleSpread: {
      type: "number",
      label: "Turn with darkness",
      help: "How much the angle turns from the lightest to the darkest band. In Cycle mode it adds to each band's direction.",
      min: 0,
      max: 180,
      step: 1,
      default: 0,
      unit: "deg",
      visibleWhen: { param: "kind", equals: ["lines", "dots"] },
    },
    turnCurve: {
      type: "number",
      label: "Turn mostly in the dark",
      help: "0 turns the same amount from band to band. Higher keeps the light bands near the Angle and does most of the turning in the darkest bands.",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0,
      unit: "",
      visibleWhen: { param: "kind", equals: ["lines", "dots"] },
    },
    overrides: {
      type: "table",
      label: "Per-band settings",
      help: "Give one band its own spacing or angle. Bands are numbered from the lightest (1).",
      rowLabel: "Band",
      columns: { spacing: { label: "Spacing", min: 0.1, max: 20, step: 0.05, unit: "mm" }, angle: { label: "Angle", min: 0, max: 180, step: 1, unit: "deg" } },
      default: {},
      visibleWhen: { param: "kind", equals: ["lines", "dots"] },
    },
    dotSize: { type: "number", label: "Dot size", help: "Largest dot, in the darkest band. Lighter bands get smaller dots.", min: 0.1, max: 3, step: 0.05, default: 0.6, unit: "mm", visibleWhen: { param: "kind", equals: ["dots"] } },
    cumulative: { type: "boolean", label: "Cross-hatch (cumulative)", help: "Darker bands also get the lighter bands' lines, so patterns build up like layered hatching.", default: false, visibleWhen: { param: "kind", equals: ["lines", "dots"] } },
    skipLightest: { type: "boolean", label: "Leave the lightest band as paper", help: "No lines in band 1.", default: true },
    outline: { type: "boolean", label: "Draw band outlines", help: "Also draw the border of each band.", default: false },
    largestDot: {
      type: "number",
      label: "Largest dot",
      help: "The darkest shape's dot, as a share of the room in the shape.",
      min: 10,
      max: 100,
      step: 1,
      default: 100,
      unit: "%",
      visibleWhen: { param: "kind", equals: ["single"] },
    },
    alignToShape: {
      type: "boolean",
      label: "Line up with each shape",
      help: "Off: one grid across the whole page, so neighbouring shapes line up. On: each shape's lines or dots are centred in it (good for squares).",
      default: false,
    },
  },
  help: help.fill ?? "",
  migrate(params, fromVersion) {
    // v1 ignored "Turn with darkness" in Cycle mode; keep those recipes' look.
    if (fromVersion < 2 && params.mapping === "cycle" && Number(params.angleSpread)) {
      return { params: { ...params, angleSpread: 0 }, note: "Turn with darkness now also works in Cycle mode; it was set to 0 to keep this recipe's look." };
    }
    if (fromVersion < 2) return { params, note: "Turn with darkness now also works in Cycle mode; nothing changes for this recipe." };
    if (fromVersion < 3) return { params, note: "Fill can now also fill Grid cells; nothing changes for this recipe." };
    if (params.kind === "solid") return { params, note: "Solid now stops half a pen inside each shape, so the ink no longer spreads past its edge." };
    return { params, note: "Solid fill changed; nothing changes for this recipe." };
  },
  run(geo, p, ctx): Geometry {
    const params = p as unknown as FillParams;
    return {
      ...geo,
      layers: geo.layers.map((l, li) => {
        // Print screen angles (when on) turn each ink's lattice, so the inks don't hatch alike.
        const turn = ctx.screenAngle?.(l.id, li) ?? 0;
        // Solid and single dot draw at the pen's width: this layer's ink (ADR 0016).
        const penMm = ctx.inkFor(l.id)?.widthMm || 0.5;
        const polys = l.features.features.filter((f) => f.geometry.type === "Polygon");
        const { levelOf, count } = shapeBands(polys);
        const toneOf = (f: GeoFeature) => shapeTone(f, count);
        // The tone of each level, for cumulative fills that borrow lighter bands' patterns.
        const levelTone = new Map<number, number>();
        for (const f of polys) if (!levelTone.has(levelOf(f))) levelTone.set(levelOf(f), toneOf(f));
        const out: GeoFeature[] = [];
        for (const f of l.features.features) {
          if (f.geometry.type !== "Polygon") {
            out.push(f);
            continue;
          }
          const level = levelOf(f);
          if (params.outline) out.push(f);
          if (params.skipLightest && level <= 1) continue;
          const rings = f.geometry.coordinates;
          if (params.kind === "single" || params.kind === "solid") {
            const origin: Position = params.alignToShape ? shapeCentre(rings) : [0, 0];
            const paths = params.kind === "single" ? singleDot(rings, toneOf(f), penMm, params.largestDot / 100) : solid(rings, penMm, params.angle + turn, origin);
            for (const path of paths) out.push(line(path, level));
            continue;
          }
          const levelsToDraw = params.cumulative ? [...levelTone.keys()].filter((j) => j <= level && !(params.skipLightest && j <= 1)) : [level];
          for (const j of levelsToDraw) {
            const t = j === level ? toneOf(f) : (levelTone.get(j) ?? toneOf(f));
            const { spacing, angle: own } = bandPattern(j, t, count, params);
            const angle = own + turn;
            const origin: Position = params.alignToShape ? shapeCentre(rings) : [0, 0];
            const paths = params.kind === "dots" ? dots(rings, spacing, angle, (params.dotSize / 2) * Math.sqrt(t), origin) : hatch(rings, spacing, angle, origin);
            for (const path of paths) out.push(line(path, level));
          }
        }
        return { ...l, features: { type: "FeatureCollection" as const, features: out } };
      }),
    };
  },
});

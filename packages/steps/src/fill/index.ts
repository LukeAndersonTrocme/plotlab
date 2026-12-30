import { defineStep, seedParam, valueAtTone, type GeoFeature, type RangesValue, type TableValue, type Geometry, type Position } from "@plotlab/engine";
import { help } from "../help.generated.ts";
import { dots, hatch } from "./lattice.ts";
import { shapeBands, shapeCentre, shapeTone } from "./shapes.ts";
import { discPath } from "./disc.ts";
import { ditherMarks, shapeArea, stippleMarks, type Shape } from "./raster.ts";
import { MAX_DOTS } from "../stipple/index.ts";
import { insidePoint, singleDot, solid } from "./textures.ts";
import type { DitherMethod } from "../dither/index.ts";

export interface FillParams {
  kind: string;
  textureRanges: RangesValue;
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
  ditherMethod: string;
  ditherCell: number;
  stippleSpacing: number;
  stippleRounds: number;
  seed: number;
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

export type Texture = "lines" | "dots" | "single" | "solid" | "paper" | "dither" | "stipple";

/** The texture one band uses: its row's Texture in "Per-band settings", or else "Fill with". */
export function bandTexture(level: number, p: FillParams): Texture {
  const t = p.overrides[String(level)]?.texture;
  return (typeof t === "string" ? t : p.kind) as Texture;
}

/**
 * The texture one shape uses. Mixed by tone: the texture of the range that holds the shape's
 * own tone, so it doesn't depend on how many bands Levels makes (a row's Texture doesn't win).
 * Otherwise as `bandTexture`.
 */
export function shapeTexture(level: number, tone: number, p: FillParams): Texture {
  return p.kind === "mixed" ? (valueAtTone(p.textureRanges, tone) as Texture) : bandTexture(level, p);
}

/** Lines and dots stack in cross-hatch; the other textures draw only their own band. */
const stacks = (t: Texture) => t === "lines" || t === "dots";

/** The min corner of a shape's outer ring's bounding box: where a lined-up dither grid starts. */
function cornerOf(rings: Position[][]): Position {
  let x0 = Infinity, y0 = Infinity;
  for (const [x, y] of rings[0] ?? []) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y));
  return Number.isFinite(x0) ? [x0, y0] : [0, 0];
}

const line = (coordinates: Position[], level: number): GeoFeature => ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: { level } });

export const fill = defineStep({
  id: "fill",
  // v2: "Turn with darkness" also works in Cycle mode (#112); v1 cycle recipes get 0 turn.
  // v3: any shapes (Grid cells too), single dot and solid textures, line up with each shape (#117).
  // v4: Solid stops half a pen inside each shape, so its ink no longer spreads past the edge.
  // v5: each band can have its own texture in "Per-band settings" (#119).
  // v6: dither and stipple textures (#120).
  // v7: Mixed by tone, a texture per range of tones (#216).
  version: 7,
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
      help: "Mixed by tone: a texture per range of tones, set in Texture by tone. Lines are hatching. Dots suit screen printing and letterpress. Single dot: one dot per shape, bigger where darker (a halftone on Grid cells). Solid: fills each shape with ink at your pen's width.",
      options: [
        { value: "mixed", label: "Mixed by tone" },
        { value: "lines", label: "Lines (hatching)" },
        { value: "dots", label: "Dots" },
        { value: "single", label: "Single dot (experimental)" },
        { value: "solid", label: "Solid (experimental)" },
        { value: "dither", label: "Dither (experimental)" },
        { value: "stipple", label: "Stipple (experimental)" },
      ],
      default: "lines",
    },
    textureRanges: {
      type: "ranges",
      label: "Texture by tone",
      help: "Which texture fills which range of tones, from Light to Dark. Each shape takes the texture of its own tone, so changing the bands in Levels keeps them.",
      options: [
        { value: "paper", label: "Paper" },
        { value: "lines", label: "Lines" },
        { value: "dots", label: "Dots" },
        { value: "single", label: "Single dot" },
        { value: "solid", label: "Solid" },
        { value: "dither", label: "Dither" },
        { value: "stipple", label: "Stipple" },
      ],
      default: [
        { to: 0.15, value: "paper" },
        { to: 0.45, value: "stipple" },
        { to: 0.8, value: "lines" },
        { to: 1, value: "solid" },
      ],
      visibleWhen: { param: "kind", equals: ["mixed"] },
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
      visibleWhen: { param: "kind", equals: ["lines", "dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" },
    },
    minSpacing: { type: "number", label: "Darkest spacing", help: "Distance between lines (or dots) in the darkest band.", min: 0.1, max: 10, step: 0.05, default: 0.6, unit: "mm", visibleWhen: { param: "kind", equals: ["lines", "dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    maxSpacing: { type: "number", label: "Lightest spacing", help: "Distance between lines (or dots) in the lightest inked band.", min: 0.1, max: 20, step: 0.1, default: 3, unit: "mm", visibleWhen: { param: "kind", equals: ["lines", "dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    angle: { type: "number", label: "Angle", help: "Direction of the lines.", min: 0, max: 180, step: 1, default: 45, unit: "deg", visibleWhen: { param: "kind", equals: ["lines", "dots", "solid"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    angleSpread: {
      type: "number",
      label: "Turn with darkness",
      help: "How much the angle turns from the lightest to the darkest band. In Cycle mode it adds to each band's direction.",
      min: 0,
      max: 180,
      step: 1,
      default: 0,
      unit: "deg",
      visibleWhen: { param: "kind", equals: ["lines", "dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" },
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
      visibleWhen: { param: "kind", equals: ["lines", "dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" },
    },
    overrides: {
      type: "table",
      label: "Per-band settings",
      help: "Give one band its own texture, spacing or angle. Bands are numbered from the lightest (1). A texture here wins over Leave the lightest band as paper.",
      rowLabel: "Band",
      columns: {
        spacing: { label: "Spacing", min: 0.1, max: 20, step: 0.05, unit: "mm" },
        angle: { label: "Angle", min: 0, max: 180, step: 1, unit: "deg" },
        texture: {
          type: "choice",
          label: "Texture",
          options: [
            { value: "lines", label: "Lines" },
            { value: "dots", label: "Dots" },
            { value: "single", label: "Single dot" },
            { value: "solid", label: "Solid" },
            { value: "dither", label: "Dither" },
            { value: "stipple", label: "Stipple" },
            { value: "paper", label: "Paper" },
          ],
        },
      },
      default: {},
    },
    dotSize: { type: "number", label: "Dot size", help: "Largest dot, in the darkest band. Lighter bands get smaller dots.", min: 0.1, max: 3, step: 0.05, default: 0.6, unit: "mm", visibleWhen: { param: "kind", equals: ["dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    cumulative: { type: "boolean", label: "Cross-hatch (cumulative)", help: "Darker bands also get the lighter bands' lines, so patterns build up like layered hatching.", default: false, visibleWhen: { param: "kind", equals: ["lines", "dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] } } },
    skipLightest: { type: "boolean", label: "Leave the lightest band as paper", help: "No lines in band 1.", default: true, visibleWhen: { param: "kind", equals: ["lines", "dots", "single", "solid", "dither", "stipple"] } },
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
      visibleWhen: { param: "kind", equals: ["single"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" },
    },
    alignToShape: {
      type: "boolean",
      label: "Line up with each shape",
      help: "Off: one grid across the whole page, so neighbouring shapes line up. On: each shape gets its own: lines and dots centred in it, a dither grid starting at its corner, its own stipple scatter (good for squares).",
      default: false,
    },
    ditherMethod: {
      type: "enum",
      label: "Dither method",
      help: "Ordered gives a regular pattern, the same in every shape of one darkness. Floyd–Steinberg and Atkinson pass each dot's error on to its neighbours; random and blue noise scatter the dots, with a seed.",
      options: [
        { value: "bayer4", label: "Ordered 4 × 4" },
        { value: "bayer8", label: "Ordered 8 × 8" },
        { value: "floyd-steinberg", label: "Floyd–Steinberg" },
        { value: "atkinson", label: "Atkinson" },
        { value: "random", label: "Random" },
        { value: "blue-noise", label: "Blue noise" },
      ],
      default: "bayer4",
      visibleWhen: { param: "kind", equals: ["dither"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" },
    },
    ditherCell: { type: "number", label: "Dither cell", help: "Width of one dither dot on the paper.", min: 0.3, max: 5, step: 0.05, default: 1, unit: "mm", scale: "log", visibleWhen: { param: "kind", equals: ["dither"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    stippleSpacing: { type: "number", label: "Stipple spacing", help: "Distance between dots in the darkest shapes.", min: 0.3, max: 10, step: 0.05, default: 1, unit: "mm", scale: "log", visibleWhen: { param: "kind", equals: ["stipple"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    stippleRounds: { type: "number", label: "Even out", help: "Rounds of relaxation that spread the stipple dots evenly. 0 keeps the first even scatter (grainier).", min: 0, max: 20, step: 1, default: 5, unit: "", visibleWhen: { param: "kind", equals: ["stipple"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
    seed: { ...seedParam(), visibleWhen: { param: "kind", equals: ["dither", "stipple"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["mixed"] }, orRanges: "textureRanges" } },
  },
  help: help.fill ?? "",
  migrate(params, fromVersion) {
    // Each upgrade runs in turn, so an old recipe gets all of them.
    const notes: string[] = [];
    if (fromVersion < 2) {
      // v1 ignored "Turn with darkness" in Cycle mode; keep those recipes' look.
      if (params.mapping === "cycle" && Number(params.angleSpread)) {
        params = { ...params, angleSpread: 0 };
        notes.push("Turn with darkness now also works in Cycle mode; it was set to 0 to keep this recipe's look.");
      } else notes.push("Turn with darkness now also works in Cycle mode; nothing changes for this recipe.");
    }
    if (fromVersion < 3) notes.push("Fill can now also fill Grid cells; nothing changes for this recipe.");
    if (fromVersion < 4) notes.push(params.kind === "solid" ? "Solid now stops half a pen inside each shape, so the ink no longer spreads past its edge." : "Solid fill changed; nothing changes for this recipe.");
    if (fromVersion < 5) {
      // Per-band settings were hidden for Solid, so a band angle left there did nothing. Solid
      // now follows a band's angle; drop the leftovers to keep this recipe's look.
      const rows = params.overrides as TableValue | undefined;
      const stale = params.kind === "solid" && rows && typeof rows === "object" && Object.values(rows).some((r) => r && "angle" in r);
      if (stale) {
        const kept: TableValue = {};
        for (const [band, { angle: _, ...rest }] of Object.entries(rows)) if (Object.keys(rest).length) kept[band] = rest;
        params = { ...params, overrides: kept };
        notes.push("Fill can now use a different texture per band. Solid now follows a band's own angle, so the band angles this recipe had hidden were removed to keep its look.");
      } else notes.push("Fill can now use a different texture per band; nothing changes for this recipe.");
    }
    if (fromVersion < 6) notes.push("Fill can now dither or stipple inside shapes; nothing changes for this recipe.");
    if (fromVersion < 7) notes.push('Fill can now mix textures by tone ("Mixed by tone"); nothing changes for this recipe.');
    return { params, note: notes.join(" ") };
  },
  run(geo, p, ctx): Geometry {
    // Mixed by tone ignores cross-hatch and Leave the lightest band as paper (a Paper range does that job).
    const given = p as unknown as FillParams;
    const params: FillParams = given.kind === "mixed" ? { ...given, cumulative: false, skipLightest: false } : given;
    return {
      ...geo,
      layers: geo.layers.map((l, li) => {
        // Print screen angles (when on) turn each ink's lattice, so the inks don't hatch alike.
        const turn = ctx.screenAngle?.(l.id, li) ?? 0;
        // Solid and single dot draw at the pen's width: this layer's ink (ADR 0016).
        const penMm = ctx.inkFor(l.id, l.inkId)?.widthMm || 0.5;
        const polys = l.features.features.filter((f) => f.geometry.type === "Polygon");
        const { levelOf, count } = shapeBands(polys);
        const toneOf = (f: GeoFeature) => shapeTone(f, count);
        // The tone of each level, for cumulative fills that borrow lighter bands' patterns.
        const levelTone = new Map<number, number>();
        for (const f of polys) if (!levelTone.has(levelOf(f))) levelTone.set(levelOf(f), toneOf(f));
        // Band 1 stays paper when asked, unless its own row picks a texture.
        const skipped = (j: number) => params.skipLightest && j <= 1 && typeof params.overrides[String(j)]?.texture !== "string";
        // Dither and stipple are computed over all their shapes at once (or one shape at a
        // time when lined up), then each shape draws its own marks.
        const marks = new Map<GeoFeature, Position[][]>();
        for (const tex of ["dither", "stipple"] as const) {
          const fs = polys.filter((f) => !skipped(levelOf(f)) && shapeTexture(levelOf(f), toneOf(f), params) === tex);
          if (fs.length === 0) continue;
          const shapes: Shape[] = fs.map((f) => ({ rings: f.geometry.type === "Polygon" ? f.geometry.coordinates : [], tone: toneOf(f) }));
          // One dot budget for the whole layer, page-wide or lined up: past it, every shape's
          // dots spread wider by the same factor, with one warning.
          let spacing = params.stippleSpacing;
          if (tex === "stipple") {
            const wanted = shapes.reduce((n, s) => n + (s.tone * shapeArea(s.rings)) / (spacing * spacing), 0);
            if (wanted > MAX_DOTS) {
              spacing *= Math.sqrt(wanted / MAX_DOTS);
              const k = (n: number) => Math.round(n).toLocaleString("en-US");
              ctx.warn?.(`Stopped at about ${k(MAX_DOTS)} dots (this would need about ${k(wanted)}), so the dots are spread wider than asked. A larger Stipple spacing gives fewer dots.`);
            }
          }
          const compute = (group: Shape[], seed: number, origin: Position): Position[][][] => {
            if (tex === "stipple") return stippleMarks(group, { spacing, iterations: params.stippleRounds, seed }).map((ps) => ps.map((c) => [c, c]));
            const bayer = /^bayer(\d+)$/.exec(params.ditherMethod);
            const method = (bayer ? "bayer" : params.ditherMethod) as DitherMethod;
            const r = params.ditherCell / 2;
            return ditherMarks(group, { method, matrix: bayer ? Number(bayer[1]) : 4, cellMm: params.ditherCell, seed, origin }).map((ps) => ps.map((c) => discPath(c, r, penMm, "rings")));
          };
          const groups = params.alignToShape
            ? shapes.map((s, i) => compute([s], (params.seed + 7919 * i) >>> 0, cornerOf(s.rings))[0]!)
            : compute(shapes, params.seed, [0, 0]);
          fs.forEach((f, i) => marks.set(f, groups[i]!));
          // Shapes narrower than one and a half texture cells get at most a dot or two.
          const cell = tex === "dither" ? params.ditherCell : params.stippleSpacing;
          const small = shapes.filter((s) => 2 * insidePoint(s.rings).room < 1.5 * cell).length;
          if (small > 0) {
            const [name, label] = tex === "dither" ? ["dither cell", "Dither cell"] : ["stipple spacing", "Stipple spacing"];
            ctx.warn?.(`${small} of ${shapes.length} shapes are too small for a ${cell} mm ${name} and get at most a dot or two. Try a smaller ${label}, or bigger shapes.`);
          }
        }
        const out: GeoFeature[] = [];
        for (const f of l.features.features) {
          if (f.geometry.type !== "Polygon") {
            out.push(f);
            continue;
          }
          const level = levelOf(f);
          if (params.outline) out.push(f);
          if (skipped(level)) continue;
          const tex = shapeTexture(level, toneOf(f), params);
          if (tex === "paper") continue;
          if (tex === "dither" || tex === "stipple") {
            for (const path of marks.get(f) ?? []) out.push(line(path, level));
            continue;
          }
          const rings = f.geometry.coordinates;
          const origin: Position = params.alignToShape ? shapeCentre(rings) : [0, 0];
          if (tex === "single" || tex === "solid") {
            // Solid's zigzag takes the band's own angle override, but not Turn with darkness.
            const own = params.overrides[String(level)]?.angle;
            const paths = tex === "single" ? singleDot(rings, toneOf(f), penMm, params.largestDot / 100) : solid(rings, penMm, (typeof own === "number" ? own : params.angle) + turn, origin);
            for (const path of paths) out.push(line(path, level));
            continue;
          }
          const levelsToDraw = params.cumulative ? [...levelTone.keys()].filter((j) => j === level || (j < level && !skipped(j) && stacks(bandTexture(j, params)))) : [level];
          for (const j of levelsToDraw) {
            const t = j === level ? toneOf(f) : (levelTone.get(j) ?? toneOf(f));
            const { spacing, angle: own } = bandPattern(j, t, count, params);
            const angle = own + turn;
            const paths = (j === level ? tex : bandTexture(j, params)) === "dots" ? dots(rings, spacing, angle, (params.dotSize / 2) * Math.sqrt(t), origin) : hatch(rings, spacing, angle, origin);
            for (const path of paths) out.push(line(path, level));
          }
        }
        return { ...l, features: { type: "FeatureCollection" as const, features: out } };
      }),
    };
  },
});

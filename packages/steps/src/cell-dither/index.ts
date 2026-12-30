import { cellDitherColour, cellDitherMono, defineStep, linearLuminance, linearRgbFromImage, luminance, DEFAULT_MOIRE, DEFAULT_PATTERN, DEFAULT_TILING, PATTERNS, TILINGS, parsePalette, parseHex, penPaint, type CellMark, type Ink, type Paint, type RawImage, ownerRaster, seedParam, type CellDitherOptions, type MoireOptions, type PatternName, type TilingName, type CellFamily, type CellOrder, type CellTransfer, type CellWeights, type Layer, type Layers, type OffsetKernelName, type ParamValues } from "@plotlab/engine";
import { help } from "../help.generated.ts";

const FAMILIES = ["square", "hex", "triangle", "voronoi", "tiling", "pattern", "moire", "dots"];
/** The families cut by shape rather than a square grid: they pass error on by shape, so the kernel settings apply. */
const SHAPED = ["hex", "triangle", "voronoi", "tiling", "pattern", "moire", "dots"];
/** Every family but moiré, whose ring spacing sets the cell size instead. */
const SIZED = FAMILIES.filter((f) => f !== "moire");
/** bosny's patterns first, labelled as his, then ours. */
const PATTERN_OPTIONS = [...PATTERNS.filter((t) => t.by === "bosny").map((t) => ({ value: t.name, label: `bosny: ${t.label}` })), ...PATTERNS.filter((t) => t.by !== "bosny").map((t) => ({ value: t.name, label: t.label }))];
type VisibleWhen = { param: string; equals: Array<string | number | boolean> };
const onlyMoire: VisibleWhen = { param: "family", equals: ["moire"] };
const onlyThird: VisibleWhen = { param: "moireThird", equals: [true] };
/** A centre's x or y, as % of the picture. */
const centreParam = (label: string, help: string, def: number, visibleWhen = onlyMoire) => ({ type: "number" as const, label, help, min: 0, max: 100, step: 1, default: def, unit: "%" as const, visibleWhen });
const ORDERS = ["scan", "hilbert", "priority", "warnsdorff"];

const V8_NOTE = "Adds 'Pens on the page'";
const onlyPens: VisibleWhen = { param: "use", equals: ["pens"] };
const onlyOne: VisibleWhen = { param: "use", equals: ["one"] };
const V7_NOTE = "From v7, new recipes share error by shared edge; this recipe keeps \"By shape\".";
/** What changed before v7, by the version a recipe was saved at; v6 had nothing to say. */
function earlierNote(from: number): string {
  // v2 sent error with nowhere to go to the nearest cells, so only a v2 recipe keeps its picture.
  if (from >= 6) return "";
  if (from >= 5) return "Adds the experimental Pattern, Moiré and Random dots families and their settings; output is unchanged.";
  if (from >= 4) return "Adds the experimental Tiling, Pattern, Moiré and Random dots families and their settings; output is unchanged.";
  if (from < 2) return "Adds 'Palette', empty by default. Settings and output may differ: since v2, error a cell cannot pass to its neighbours goes to the nearest cells.";
  if (from < 3) return "Adds 'Palette', empty by default, and experimental weights, transfer, zeta and linear tone; output is unchanged.";
  return "Adds experimental weights, transfer, zeta and linear tone; output is unchanged.";
}

export const cellDither = defineStep({
  id: "cell-dither",
  version: 8,
  title: "Cell dither (mosaic)",
  summary: "Dither the image over cells of any shape (squares, hexagons, triangles, irregular Voronoi tiles or, experimentally, named tilings, patterns, moiré and random dots): each cell becomes full ink or bare paper, or one of the pens on your page.",
  experimental: true,
  input: "image",
  output: "layers",
  cost: "on-demand",
  params: {
    use: {
      type: "enum",
      label: "Draw with",
      help: "One ink: each cell is full ink or bare paper. Pens on the page: each cell becomes one of the pens you tick, whichever reproduces the picture best together with its neighbours. Add pens under Page.",
      options: [
        { value: "one", label: "One ink" },
        { value: "pens", label: "Pens on the page" },
      ],
      default: "one",
    },
    pens: { type: "inks", label: "Pens", help: "Which of the pens on the page the cells may use. Change a pen's colour or width under Page.", default: [], visibleWhen: onlyPens },
    paper: { type: "boolean", label: "Bare paper", help: "Cells may also be left as paper. Nothing is drawn there.", default: true, visibleWhen: onlyPens },
    paperColour: { type: "text", colour: true, label: "Paper colour", help: "The colour of your paper. It counts as a paint when paper is ticked, and it shows between the lines of a hatch.", default: "#ffffff", visibleWhen: onlyPens },
    cells: {
      type: "enum",
      label: "Cells will be",
      help: "How the cells will be drawn. Solid: matched by the pen's own colour. Hatched: matched by the lighter colour its lines give on this paper. This only changes which pen each cell gets; Fill does the drawing.",
      options: [
        { value: "solid", label: "Solid" },
        { value: "hatched", label: "Hatched" },
      ],
      default: "solid",
      visibleWhen: onlyPens,
    },
    hatchMm: { type: "number", label: "Lines every", help: "The distance between the lines the cells will be hatched with. Set it to the spacing Fill draws.", min: 0.1, max: 20, step: 0.05, default: 0.6, unit: "mm", scale: "log", visibleWhen: { param: "cells", equals: ["hatched"] } },
    penCount: { type: "number", label: "Pens to use", help: "At most how many pens the suggest buttons pick, not counting paper.", min: 1, max: 8, step: 1, default: 4, unit: "", visibleWhen: onlyPens },
    family: {
      type: "enum",
      label: "Cell shape",
      help: "The shape every cell has. Squares are the classic dither grid; hexagons and triangles tile the paper regularly; irregular (Voronoi) tiles look like a mosaic of uneven stones. Tiling, Pattern, Moiré and Random dots are experimental: a gallery of named tilings; line patterns, bosny's and ours; two or three sets of rings crossing; and overlapping discs.",
      options: [
        { value: "square", label: "Squares" },
        { value: "hex", label: "Hexagons" },
        { value: "triangle", label: "Triangles" },
        { value: "voronoi", label: "Irregular (Voronoi)" },
        { value: "tiling", label: "Tiling" },
        { value: "pattern", label: "Pattern" },
        { value: "moire", label: "Moiré" },
        { value: "dots", label: "Random dots" },
      ],
      default: "hex",
    },
    cellMm: {
      type: "number",
      label: "Cell size",
      help: "The side of a square with the same area as one cell, so every shape at the same size has about the same number of cells. Very small sizes on a big picture are refused.",
      min: 0.2,
      max: 20,
      step: 0.1,
      default: 1,
      unit: "mm",
      visibleWhen: { param: "family", equals: SIZED },
    },
    tiling: {
      type: "enum",
      label: "Tiling",
      help: "Experimental. Which tiling cuts the picture: the shape and arrangement of the cells, such as the pentagons of Cairo or the offset bricks of herringbone. Penrose rhombs, Penrose kites and darts, Ammann–Beenker and the hat never repeat themselves, so the grain has no regular rows. The last four are jigsaw pieces, L-trominoes (L shapes of three squares), plus pentominoes (plus shapes of five squares) and a quadtree: squares split into quarters at random, so big and small squares mix. The jigsaw, L-trominoes and quadtree change with the seed. Cell size still sets roughly how many cells there are.",
      options: TILINGS.map((t) => ({ value: t.name, label: t.label })),
      default: DEFAULT_TILING,
      visibleWhen: { param: "family", equals: ["tiling"] },
    },
    pattern: {
      type: "enum",
      label: "Pattern",
      help: "Experimental. Which pattern cuts the picture: bosny's own patterns first, then ours in his manner, such as Truchet tiles, spirals and stacked shapes. Cell size still sets roughly how many cells there are.",
      options: PATTERN_OPTIONS,
      default: DEFAULT_PATTERN,
      visibleWhen: { param: "family", equals: ["pattern"] },
    },
    moireAx: centreParam("Centre A across", "Experimental. Where the first set of rings is centred, from the picture's left edge (0%) to its right (100%). The cells are smallest where the sets cross at right angles, so moving a centre moves the fine detail.", DEFAULT_MOIRE.a[0]),
    moireAy: centreParam("Centre A down", "Experimental. Where the first set of rings is centred, from the picture's top (0%) to its bottom (100%).", DEFAULT_MOIRE.a[1]),
    moireBx: centreParam("Centre B across", "Experimental. Where the second set of rings is centred, from left (0%) to right (100%). Not used when crossing with straight lines.", DEFAULT_MOIRE.b[0]),
    moireBy: centreParam("Centre B down", "Experimental. Where the second set of rings is centred, from top (0%) to bottom (100%). Not used when crossing with straight lines.", DEFAULT_MOIRE.b[1]),
    moireThird: { type: "boolean", label: "Third centre", help: "Experimental. Add a third set of rings, with A's spacing, for more crossings and smaller cells where all three meet. It adds rings in straight-lines mode too.", default: false, visibleWhen: onlyMoire },
    moireCx: centreParam("Centre C across", "Experimental. Where the third set of rings is centred, from left (0%) to right (100%).", 50, onlyThird),
    moireCy: centreParam("Centre C down", "Experimental. Where the third set of rings is centred, from top (0%) to bottom (100%).", 25, onlyThird),
    moireCross: {
      type: "enum",
      label: "Cross with",
      help: "Experimental. What crosses the rings round A: the rings round B, or straight horizontal lines.",
      options: [
        { value: "rings", label: "Rings" },
        { value: "lines", label: "Straight lines" },
      ],
      default: DEFAULT_MOIRE.cross,
      visibleWhen: onlyMoire,
    },
    moireSpacing: { type: "number", label: "Ring spacing", help: "Experimental. The distance between neighbouring rings round A (and C). It sets the cell size: smaller spacing gives smaller, more numerous cells. Very fine spacing on a big picture is refused.", min: 0.2, max: 20, step: 0.1, default: DEFAULT_MOIRE.spacingMm, unit: "mm", visibleWhen: onlyMoire },
    moireSpacingB: { type: "number", label: "Spacing for B", help: "Experimental. The distance between B's rings, or between the straight lines when crossing with lines. 0 uses the ring spacing.", min: 0, max: 20, step: 0.1, default: 0, unit: "mm", visibleWhen: onlyMoire },
    moireRings: { type: "number", label: "Number of rings", help: "Experimental. At most this many rings round each centre, counting out from it; past the last ring the cells get big. 0 draws enough rings to cover the picture.", min: 0, max: 1000, step: 1, default: 0, unit: "", visibleWhen: onlyMoire },
    relax: {
      type: "number",
      label: "Evenness",
      help: "How much the irregular tiles are smoothed towards equal sizes. 0 leaves them wild; higher numbers make them more even and more like hexagons.",
      min: 0,
      max: 30,
      step: 1,
      default: 8,
      unit: "",
      visibleWhen: { param: "family", equals: ["voronoi"] },
    },
    seed: { ...seedParam(), help: "Voronoi, the random tilings (jigsaw, L-trominoes, quadtree), random dots and the random patterns: a different seed gives a different arrangement of cells. Most certain first: it breaks ties between equally certain cells. The same seed always gives the same result." },
    squareKernel: {
      type: "enum",
      label: "How error is passed on",
      help: "Floyd–Steinberg and Atkinson are the classic recipes for square pixels; Jarvis–Judice–Ninke, Stucki, Burkes and the three Sierras spread the error wider, from wide and soft to narrow and quick. 'By shape' works out the neighbours from the cells' touching edges, as the other shapes do. Ostromoukhov (its weights change with the tone, which a fixed recipe cannot see) and Riemersma (it walks a Hilbert curve) are not offered; for the nearest thing, set Visit order to Hilbert curve.",
      options: [
        { value: "floyd-steinberg", label: "Floyd–Steinberg" },
        { value: "atkinson", label: "Atkinson" },
        { value: "jarvis-judice-ninke", label: "Jarvis–Judice–Ninke" },
        { value: "stucki", label: "Stucki" },
        { value: "burkes", label: "Burkes" },
        { value: "sierra", label: "Sierra" },
        { value: "sierra-2", label: "Two-row Sierra" },
        { value: "sierra-lite", label: "Sierra Lite" },
        { value: "geometric", label: "By shape" },
      ],
      default: "floyd-steinberg",
      visibleWhen: { param: "family", equals: ["square"] },
    },
    spread: {
      type: "number",
      label: "Error passed on",
      help: "How much of each cell's rounding error is handed on to its neighbours. 100% keeps the tones most faithful; less gives cleaner, higher-contrast highlights and shadows.",
      min: 50,
      max: 100,
      step: 1,
      default: 100,
      unit: "%",
      visibleWhen: { param: "family", equals: SHAPED },
    },
    angle: {
      type: "number",
      label: "Scan direction",
      help: "The direction the dither sweeps across the picture. 0 works along rows from the left. It changes the grain slightly, not the tones. Squares always scan along rows, so this applies to the other shapes.",
      min: 0,
      max: 180,
      step: 1,
      default: 0,
      unit: "deg",
      visibleWhen: { param: "family", equals: SHAPED },
    },
    order: {
      type: "enum",
      label: "Visit order",
      help: "The order the cells are dithered in. 'Rows' sweeps across the picture. 'Hilbert curve' wanders through it in small loops. 'Most certain first' does the clearest light and dark cells first and leaves the in-between ones to absorb their error. 'Fewest open neighbours first' (experimental, after Alexa & Kyprianidis 2015) always takes next the cell with the fewest undone neighbours. The last three pass error on by shape, even for squares, and ignore Scan direction and Serpentine scan.",
      options: [
        { value: "scan", label: "Rows" },
        { value: "hilbert", label: "Hilbert curve" },
        { value: "priority", label: "Most certain first" },
        { value: "warnsdorff", label: "Fewest open neighbours first" },
      ],
      default: "scan",
    },
    shareByArea: { type: "boolean", label: "Share error by cell area", help: "Give bigger neighbours a bigger share of each cell's error, so small cells stop collecting most of the dots in light areas. Helps tilings whose cells differ a little in size; can make very mixed sizes grainier.", default: false },
    serpentine: { type: "boolean", label: "Serpentine scan", help: "Sweep alternate rows in opposite directions, which breaks up diagonal worm patterns. Only for the 'Rows' visit order.", default: true },
    invert: { type: "boolean", label: "Invert", help: "Put ink on the light areas instead of the dark ones. Not used when there is a palette.", default: false, visibleWhen: { param: "palette", equals: [""] } },
    palette: {
      type: "text",
      label: "Palette",
      help: "The paints for this piece, written as a hex colour and a name, separated by commas. Every cell gets exactly one of them, white included, and each paint becomes its own layer. Leave empty for one ink on bare paper. Kept for recipes made with it: new ones use Pens on the page.",
      default: "",
      placeholder: "#f4f1ea white, #1d1d1b black, #c8102e red",
      visibleWhen: onlyOne,
      shownWith: "palette",
    },
    weights: {
      type: "enum",
      label: "Error shares",
      help: "Experimental. How each cell's error is split among its neighbours. 'By shared edge' is the default because it was the most even choice across pictures, weighting by the length of edge two cells share (Alliez et al. 2003). 'By shape' is the earlier default. On squares, any of the square recipes (Floyd–Steinberg, Atkinson and the others) keeps its classic weights under both. 'Distance falloff' weights by distance (Alexa & Kyprianidis 2015). 'None' passes no error on, so every cell is simply rounded on its own.",
      options: [
        { value: "shape", label: "By shape" },
        { value: "edge", label: "By shared edge" },
        { value: "ak", label: "Distance falloff" },
        { value: "none", label: "None (round each cell alone)" },
      ],
      default: "edge",
    },
    transfer: {
      type: "enum",
      label: "Error carried as",
      help: "Experimental. Whether the error handed on is the cell's ink mass (the default, so big cells pass on more) or its tone (the same for any cell size).",
      options: [
        { value: "mass", label: "Ink mass" },
        { value: "tone", label: "Tone" },
      ],
      default: "mass",
    },
    zeta: { type: "number", label: "Error kept back", help: "Experimental. The share of each cell's error that is not passed on and is held in the cell instead (the zeta of Alexa & Kyprianidis 2015). 0 passes it all on.", min: 0, max: 100, step: 1, default: 0, unit: "%" },
    linear: { type: "boolean", label: "Linear tone", help: "Experimental. Measure the picture's brightness in linear light rather than as stored, which makes midtones lighter. Off keeps the usual behaviour. Not used when there is a palette, which already reads the picture's colours in linear light.", default: false, visibleWhen: { param: "palette", equals: [""] } },
    suggestColours: { type: "number", label: "Colours to suggest", help: "How many paints the suggest action picks from the picture.", min: 2, max: 16, step: 1, default: 6, unit: "", visibleWhen: onlyOne, shownWith: "palette" },
  },
  migrate: (params, from, scope) => ({
    // v7 made "edge" the default; an older step recipe that never chose keeps "shape". Layer params are partial overrides that inherit from the step, so they get nothing forced.
    params: scope === "layer" || from >= 7 || params.weights !== undefined ? params : { ...params, weights: "shape" },
    note: [earlierNote(from), from < 7 ? `${V7_NOTE} ${V8_NOTE}.` : `${V8_NOTE}; output is unchanged.`].filter(Boolean).join(" "),
  }),
  help: help["cell-dither"] ?? "",
  // A pen's name is on its layer, and its width matters only for a hatch.
  inkKey: (p, inks) => (p.use === "pens" ? tickedPens(p.pens, inks).map((i) => [i.id, i.name, i.color, ...(p.cells === "hatched" ? [i.tip ? "chisel" : i.widthMm] : []), i.measured]) : undefined),
  run(img, p, ctx): Layers {
    const { width: w, height: h } = img;
    if (p.use === "pens") {
      const pens = tickedPens(p.pens, ctx.inks), paints = cellPaints(p, pens);
      if (paints.length < 2) throw new Error(pens.length ? "One pen and no paper leaves nothing to choose between. Tick another pen, or Bare paper." : `Tick ${p.paper ? "a pen" : "two pens"} for the cells to use. Pens are added under Page.`);
      const grid = { width: w, height: h, frame: img.frame };
      const { map, assignment } = cellDitherColour(linearRgbFromImage(img), grid, cellDitherOptions(p), paints);
      const owner = ownerRaster(map, grid);
      // Whole cells, the darker of two bands: Bands traces them as they are, and Fill's paper band
      // (the lightest, band 1) is never one of them. Paper cells make no layer.
      const layers = pens.map((pen, k): Layer => {
        const data = new Uint16Array(w * h);
        for (let i = 0; i < data.length; i++) if (owner[i]! >= 0 && assignment[owner[i]!] === k) data[i] = 2;
        return { id: penLayerId(pen.id), name: pen.name, inkId: pen.id, values: { kind: "categories", data, count: 2, bands: [{ lo: 0, hi: 0 }, { lo: 1, hi: 1 }] } };
      });
      return { kind: "layers", width: w, height: h, frame: img.frame, layers };
    }
    const paints = parsePalette(p.palette);
    if (paints.length > 0) {
      const grid = { width: w, height: h, frame: img.frame };
      const { map, assignment } = cellDitherColour(linearRgbFromImage(img), grid, cellDitherOptions(p), paints);
      const owner = ownerRaster(map, grid);
      const layers: Layer[] = paints.map((paint, k) => {
        const data = new Float32Array(w * h);
        for (let i = 0; i < data.length; i++) if (owner[i]! >= 0 && assignment[owner[i]!] === k) data[i] = 1;
        const id = `paint-${k + 1}`;
        return { id, name: paint.name, values: { kind: "tone", data }, ink: { id, name: paint.name, color: paint.hex, mix: "normal", widthMm: 0.3 } };
      });
      return { kind: "layers", width: w, height: h, frame: img.frame, layers };
    }
    const inkDensity = cellDitherInk(img, p.invert, p.linear);
    const grid = { width: w, height: h, frame: img.frame };
    const { map, assignment } = cellDitherMono(inkDensity, grid, cellDitherOptions(p));
    const owner = ownerRaster(map, grid);
    // A 1-bit tone layer: 1 = ink, 0 = paper (ADR 0009). Pixels no cell covers stay paper.
    const data = new Float32Array(w * h);
    for (let i = 0; i < data.length; i++) data[i] = owner[i]! >= 0 ? assignment[owner[i]!]! : 0;
    return { kind: "layers", width: w, height: h, frame: img.frame, layers: [{ id: "cell-dither", name: "Cell dither", values: { kind: "tone", data } }] };
  },
});

type CellDitherParams = ParamValues<typeof cellDither.params>;

/** The layer a pen's cells are on. From the pen's id, so ticking another pen doesn't move a layer's settings. */
export const penLayerId = (inkId: string): string => `pen-${inkId}`;

/** The ticked pens the page still has, in page order. */
export const tickedPens = (ticked: string[], inks: Ink[]): Ink[] => inks.filter((i) => ticked.includes(i.id));

/** How the settings say the cells will be drawn. */
export const cellMarkOf = (p: Pick<CellDitherParams, "cells" | "hatchMm">): CellMark => (p.cells === "hatched" ? { kind: "lines", spacingMm: p.hatchMm } : { kind: "solid" });

/** What each cell can be: the pens' colours as they will be drawn, then paper when it's ticked. */
export function cellPaints(p: Pick<CellDitherParams, "cells" | "hatchMm" | "paper" | "paperColour">, pens: Ink[]): Paint[] {
  const colour = parseHex(p.paperColour) ? p.paperColour : "#ffffff", mark = cellMarkOf(p);
  return [...pens.map((i) => penPaint(i, colour, mark)), ...(p.paper ? [paperPaint(colour)] : [])];
}

export const paperPaint = (colour: string): Paint => penPaint({ name: "Paper", color: colour, widthMm: 0 }, colour, { kind: "solid" });

/** Ink density per pixel (0..1): 1 - luminance, or the luminance itself when inverted. `linear` takes the luminance of sRGB-decoded channels (experimental). Shared with the command line. */
export function cellDitherInk(img: RawImage, invert: boolean, linear = false): Float64Array {
  const lum = linear ? linearLuminance(img) : luminance(img);
  const ink = new Float64Array(img.width * img.height);
  for (let i = 0; i < ink.length; i++) ink[i] = invert ? lum[i]! : 1 - lum[i]!;
  return ink;
}

/** Step parameters as engine options (shared with the command line). */
export function cellDitherOptions(p: ParamValues<typeof cellDither.params>): CellDitherOptions {
  const family = FAMILIES.includes(p.family) ? (p.family as CellFamily) : "hex";
  const tiling = TILINGS.some((t) => t.name === p.tiling) ? (p.tiling as TilingName) : DEFAULT_TILING;
  const pattern = PATTERNS.some((t) => t.name === p.pattern) ? (p.pattern as PatternName) : DEFAULT_PATTERN;
  const order = ORDERS.includes(p.order) ? (p.order as CellOrder) : "scan";
  return {
    family,
    tiling,
    pattern,
    moire: moireOptions(p),
    cellMm: p.cellMm,
    relax: p.relax,
    seed: p.seed,
    kernel: p.squareKernel as "geometric" | OffsetKernelName,
    spread: p.spread / 100,
    angleDeg: p.angle,
    serpentine: p.serpentine,
    order,
    shareByArea: p.shareByArea,
    weights: p.weights as CellWeights,
    transfer: p.transfer as CellTransfer,
    zeta: p.zeta / 100,
  };
}

/** The moiré settings as engine options. Spacing for B 0, rings 0 and the third centre off mean unset. */
function moireOptions(p: ParamValues<typeof cellDither.params>): Partial<MoireOptions> {
  const o: Partial<MoireOptions> = { a: [p.moireAx, p.moireAy], b: [p.moireBx, p.moireBy], cross: p.moireCross === "lines" ? "lines" : "rings", spacingMm: p.moireSpacing };
  if (p.moireThird) o.c = [p.moireCx, p.moireCy];
  if (p.moireSpacingB > 0) o.spacingBMm = p.moireSpacingB;
  if (p.moireRings > 0) o.rings = p.moireRings;
  return o;
}

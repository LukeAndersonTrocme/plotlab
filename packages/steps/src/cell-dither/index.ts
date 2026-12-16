import { cellDitherColour, cellDitherMono, defineStep, linearLuminance, linearRgbFromImage, luminance, DEFAULT_TILING, TILINGS, parsePalette, type RawImage, ownerRaster, seedParam, type CellDitherOptions, type TilingName, type CellFamily, type CellOrder, type CellTransfer, type CellWeights, type Layer, type Layers, type OffsetKernelName, type ParamValues } from "@plotlab/engine";
import { help } from "../help.generated.ts";

const FAMILIES = ["square", "hex", "triangle", "voronoi", "tiling"];
const ORDERS = ["scan", "hilbert", "priority", "warnsdorff"];

export const cellDither = defineStep({
  id: "cell-dither",
  version: 5,
  title: "Cell dither",
  summary: "Dither the image over cells of any shape (squares, hexagons, triangles, irregular Voronoi tiles or, experimentally, named tilings): each cell becomes full ink or bare paper, or, with a palette, one of your paints.",
  experimental: true,
  input: "image",
  output: "layers",
  cost: "on-demand",
  params: {
    family: {
      type: "enum",
      label: "Cell shape",
      help: "The shape every cell has. Squares are the classic dither grid; hexagons and triangles tile the paper regularly; irregular (Voronoi) tiles look like a mosaic of uneven stones. Tiling (experimental) cuts the picture into one of a gallery of named tilings.",
      options: [
        { value: "square", label: "Squares" },
        { value: "hex", label: "Hexagons" },
        { value: "triangle", label: "Triangles" },
        { value: "voronoi", label: "Irregular (Voronoi)" },
        { value: "tiling", label: "Tiling" },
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
    },
    tiling: {
      type: "enum",
      label: "Tiling",
      help: "Experimental. Which tiling cuts the picture: the shape and arrangement of the cells, such as the pentagons of Cairo or the offset bricks of herringbone. Cell size still sets roughly how many cells there are.",
      options: TILINGS.map((t) => ({ value: t.name, label: t.label })),
      default: DEFAULT_TILING,
      visibleWhen: { param: "family", equals: ["tiling"] },
    },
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
    seed: { ...seedParam(), help: "Voronoi and random tilings: a different seed gives a different arrangement of tiles. Most certain first: it breaks ties between equally certain cells. The same seed always gives the same result." },
    squareKernel: {
      type: "enum",
      label: "How error is passed on",
      help: "Floyd–Steinberg and Atkinson are the classic recipes for square pixels. 'By shape' works out the neighbours from the cells' touching edges, as the other shapes do.",
      options: [
        { value: "floyd-steinberg", label: "Floyd–Steinberg" },
        { value: "atkinson", label: "Atkinson" },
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
      visibleWhen: { param: "family", equals: ["hex", "triangle", "voronoi", "tiling"] },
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
      visibleWhen: { param: "family", equals: ["hex", "triangle", "voronoi", "tiling"] },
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
      help: "The paints for this piece, written as a hex colour and a name, separated by commas. Every cell gets exactly one of them, white included, and each paint becomes its own layer. Leave empty for one ink on bare paper.",
      default: "",
      placeholder: "#f4f1ea white, #1d1d1b black, #c8102e red",
    },
    weights: {
      type: "enum",
      label: "Error shares",
      help: "Experimental. How each cell's error is split among its neighbours. 'By shape' is the default. 'By shared edge' weights by the length of edge two cells share (Alliez et al. 2003). 'Distance falloff' weights by distance (Alexa & Kyprianidis 2015). 'None' passes no error on, so every cell is simply rounded on its own.",
      options: [
        { value: "shape", label: "By shape" },
        { value: "edge", label: "By shared edge" },
        { value: "ak", label: "Distance falloff" },
        { value: "none", label: "None (round each cell alone)" },
      ],
      default: "shape",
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
    suggestColours: { type: "number", label: "Colours to suggest", help: "How many paints the suggest action picks from the picture.", min: 2, max: 16, step: 1, default: 6, unit: "" },
  },
  migrate: (params, from) => ({
    params,
    // v2 sent error with nowhere to go to the nearest cells, so only a v2 recipe keeps its picture.
    note: from >= 4
      ? "Adds the experimental Tiling family and its Tiling setting; output is unchanged."
      : from < 2
      ? "Adds 'Palette', empty by default. Settings and output may differ: since v2, error a cell cannot pass to its neighbours goes to the nearest cells."
      : from < 3
        ? "Adds 'Palette', empty by default, and experimental weights, transfer, zeta and linear tone; output is unchanged."
        : "Adds experimental weights, transfer, zeta and linear tone; output is unchanged.",
  }),
  help: help["cell-dither"] ?? "",
  run(img, p): Layers {
    const { width: w, height: h } = img;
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
  const order = ORDERS.includes(p.order) ? (p.order as CellOrder) : "scan";
  return {
    family,
    tiling,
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

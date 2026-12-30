import type { MeasuredPen } from "./cellmap/measured.ts";
import type { ChiselTip } from "./chisel.ts";
/**
 * Typed stage data. Every step declares which of these it consumes and produces.
 * See GLOSSARY.md for the canonical terms.
 *
 * Coordinates (ADR 0005): the source is placed on the paper before any step runs.
 * Rasters carry a `Frame` (their rectangle on the paper, in mm); geometry and plots
 * are in paper mm, top-left origin, y down. A low-res proxy has fewer pixels but the
 * same frame, so it lands in the same place.
 */

export interface Paper {
  widthMm: number;
  heightMm: number;
}

/** Where a raster sits on the paper, in mm. Pixel (0,0)'s top-left corner is at (xMm, yMm). */
export interface Frame {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

/** Decoded pixels before they are placed on paper (what file readers return). */
export interface RawImage {
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  /** Row-major, interleaved channels, 0..1 (0 = black). */
  data: Float32Array;
}

/** A raster on the paper: a grid of pixels with one or more channels (the Z-axis). */
export interface Image extends RawImage {
  kind: "image";
  frame: Frame;
}

/** A layer value is ink density (tone, 0..1) or a label (categories, 1..count; 0 = no ink). */
export type LayerValueKind = "tone" | "categories";
export type LayerValues =
  | { kind: "tone"; data: Float32Array }
  | {
      kind: "categories";
      data: Uint16Array;
      count: number;
      /** Tone range of each label (index 0 = label 1), when the labels came from cutting tone. */
      bands?: Array<{ lo: number; hi: number }>;
    };

/** One ink pass/plate (ADR 0009). The ink is assigned by the recipe's `layerInks`. */
export interface Layer {
  id: string;
  name: string;
  /** The layer's own ink; it wins over the recipe's `layerInks` and is read-only in the app (ADR 0016). */
  ink?: Ink;
  /** The page ink this layer is drawn in, by id: looked up when it's drawn, and kept when the layer becomes lines (ADR 0019). */
  inkId?: string;
  values: LayerValues;
}

/** Layers share one pixel grid laid over `frame`. */
export interface Layers {
  kind: "layers";
  width: number;
  height: number;
  frame: Frame;
  layers: Layer[];
}

/** A position, GeoJSON order: [x, y], in paper mm. */
export type Position = [number, number];

/** GeoJSON-compatible line feature. */
export interface LineFeature {
  type: "Feature";
  geometry: { type: "LineString"; coordinates: Position[] };
  properties: Record<string, unknown>;
}

/** GeoJSON polygon: first ring is the outline, the rest are holes. Rings need not repeat their first point. */
export interface PolygonFeature {
  type: "Feature";
  geometry: { type: "Polygon"; coordinates: Position[][] };
  properties: Record<string, unknown>;
}

export type GeoFeature = LineFeature | PolygonFeature;

export interface GeometryLayer {
  id: string;
  name: string;
  /** As on `Layer` (ADR 0019). */
  inkId?: string;
  /** GeoJSON FeatureCollection, so geometry can round-trip to R/QGIS. */
  features: { type: "FeatureCollection"; features: GeoFeature[] };
}

export interface Geometry {
  kind: "geometry";
  paper: Paper;
  layers: GeometryLayer[];
  /** Layers whose chain stopped before becoming lines (ADR 0009). Digital targets still show them. */
  rasterLayers?: Layers;
}

/** A layer's colour, how it mixes with the layers under it, and its stroke width (ADR 0008). */
export interface Ink {
  id: string;
  name: string;
  color: string;
  mix: "multiply" | "normal";
  /** Stroke width; for a chisel tip, the thinnest line (along the tip's edge). */
  widthMm: number;
  /** A flat chisel tip held at a fixed angle (#122): lines are wider or thinner by direction. Preview only. */
  tip?: ChiselTip;
  /** The library pen this one was copied from. A link only: output never depends on it. */
  penId?: string;
  /** What a scanned swatch sheet says about this pen (#221), copied from the library. Only Cell dither reads it. */
  measured?: MeasuredPen;
}

/** One pass of the plot: one ink's ordered strokes. */
export interface PlotLayer {
  id: string;
  name: string;
  ink: Ink;
  /** Set when the ink came with the layer (ADR 0019), so it isn't the page's to choose. */
  inkId?: string;
  paths: Position[][];
  /**
   * Each path's band (its feature's `properties.level`; 0 for none), parallel to `paths`.
   * Only while the strokes are still in traced order (`toPlot` without `paths`) and some
   * feature has a level: the canvas rings a texture range's bands with it (#216).
   */
  levels?: number[];
}

/**
 * Lines on paper, one layer per pass, in pass order. Machine-agnostic: time comes
 * from `estimatePlot(plot, machine)` in @plotlab/machines.
 */
export interface Plot {
  kind: "plot";
  paper: Paper;
  layers: PlotLayer[];
  /** False while strokes are still in traced order (no Stroke order step yet). */
  ordered: boolean;
  rasterLayers?: Layers;
}

export type StageData = Image | Layers | Geometry | Plot;

/** Decoded separations before they are placed on paper (a multi-page TIFF: one layer per page). */
export interface RawLayers {
  kind: "layers";
  width: number;
  height: number;
  layers: Layer[];
}

/** Decoded vector source before it is placed on paper (SVG), in the document's own mm, top-left origin. */
export interface RawGeometry {
  kind: "geometry";
  widthMm: number;
  heightMm: number;
  layers: GeometryLayer[];
}

/** What a file reader returns. The source's kind is the recipe's entry stage (`Recipe.input`). */
export type Source = RawImage | RawLayers | RawGeometry;

/** How to name a source in messages: "scan.tif (3 pages, one layer each)". */
export function sourceLabel(name: string, s: Source): string {
  return "kind" in s && s.kind === "layers" ? `${name} (${s.layers.length} pages, one layer each)` : name;
}

/** The stage a source enters the chain at. */
export function sourceStage(s: Source): "image" | "layers" | "geometry" {
  return "kind" in s && (s.kind === "layers" || s.kind === "geometry") ? s.kind : "image";
}
export type StageKind = StageData["kind"];

export type StageDataOf<K extends StageKind> = Extract<StageData, { kind: K }>;

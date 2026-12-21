import { describe, expect, it } from "vitest";
import { featurePaths, toPlot, type Geometry, type Ink, type PolygonFeature, type Position } from "../src/index.ts";

const square = (x: number, y: number, s: number): Position[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const poly: PolygonFeature = { type: "Feature", geometry: { type: "Polygon", coordinates: [square(0, 0, 10), square(3, 3, 4)] }, properties: { level: 2 } };
const ink: Ink = { id: "k", name: "k", color: "#000", mix: "multiply", widthMm: 0.3 };

describe("featurePaths", () => {
  it("returns each polygon ring closed", () => {
    const ps = featurePaths(poly);
    expect(ps).toHaveLength(2);
    for (const p of ps) expect(p[0]).toEqual(p[p.length - 1]);
  });
  it("returns a line's coordinates as one path", () => {
    expect(featurePaths({ type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] }, properties: {} })).toEqual([[[0, 0], [1, 1]]]);
  });
});

describe("toPlot with polygons", () => {
  it("draws polygon outlines", () => {
    const geo: Geometry = { kind: "geometry", paper: { widthMm: 20, heightMm: 20 }, layers: [{ id: "b", name: "Bands", features: { type: "FeatureCollection", features: [poly] } }] };
    const p = toPlot(geo, { paper: geo.paper, inkFor: () => ink, passOrder: "light-to-dark" });
    expect(p.layers[0]!.paths).toHaveLength(2);
  });
});

describe("toPlot levels (#216)", () => {
  const line = (level?: number) => ({ type: "Feature" as const, geometry: { type: "LineString" as const, coordinates: [[0, 0], [1, 1]] as Position[] }, properties: level === undefined ? {} : { level } });
  const geoOf = (features: Geometry["layers"][number]["features"]["features"]): Geometry => ({ kind: "geometry", paper: { widthMm: 20, heightMm: 20 }, layers: [{ id: "b", name: "Bands", features: { type: "FeatureCollection", features } }] });
  const s = { paper: { widthMm: 20, heightMm: 20 }, inkFor: () => ink, passOrder: "light-to-dark" as const };
  it("keeps each traced stroke's band, one per path (a polygon's rings share it; none is 0)", () => {
    const l = toPlot(geoOf([line(3), poly, line()]), s).layers[0]!;
    expect(l.levels).toEqual([3, 2, 2, 0]);
    expect(l.levels).toHaveLength(l.paths.length);
  });
  it("leaves levels out when no feature has a band, or once the strokes are ordered", () => {
    expect(toPlot(geoOf([line(), line()]), s).layers[0]!.levels).toBeUndefined();
    expect(toPlot(geoOf([line(1)]), s, [[[[0, 0], [1, 1]]]]).layers[0]!.levels).toBeUndefined();
  });
});

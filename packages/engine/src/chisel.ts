import type { Position } from "./types.ts";

/**
 * Chisel-tip pens (#122): a broad, flat tip held at a fixed angle for the whole plot, so a
 * line's width depends on its direction. Wide across the tip, as thin as the pen's own width
 * along its edge. Preview only: the plot files are the same paths, and the plotter's real
 * tip makes the widths.
 */
export interface ChiselTip {
  /** Width of the flat tip, in mm. */
  widthMm: number;
  /** Direction of the tip's edge on the paper, in degrees (0 = horizontal, y down), 0..180. */
  angleDeg: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A stroke's width going in direction `directionDeg`: the tip seen across the stroke, at least the pen's width. */
export function chiselWidth(tip: ChiselTip, minWidthMm: number, directionDeg: number): number {
  return Math.max(minWidthMm, tip.widthMm * Math.abs(Math.sin(rad(tip.angleDeg - directionDeg))));
}

/**
 * What the tip covers along a stroke: for each segment, the parallelogram it sweeps (the
 * segment moved half the tip each way). Drawn filled, with the stroke itself at the pen's
 * width on top, it gives the chisel line. A single point gives the tip itself.
 */
export function sweptQuads(path: readonly Position[], tip: ChiselTip): Position[][] {
  const hx = (tip.widthMm / 2) * Math.cos(rad(tip.angleDeg));
  const hy = (tip.widthMm / 2) * Math.sin(rad(tip.angleDeg));
  const quad = (a: Position, b: Position): Position[] => [
    [a[0] - hx, a[1] - hy],
    [b[0] - hx, b[1] - hy],
    [b[0] + hx, b[1] + hy],
    [a[0] + hx, a[1] + hy],
  ];
  if (path.length === 1) return [quad(path[0]!, path[0]!)];
  const out: Position[][] = [];
  for (let i = 1; i < path.length; i++) out.push(quad(path[i - 1]!, path[i]!));
  return out;
}

/** A tip as read from a recipe: a positive width and a finite angle, folded into 0..180; else none. */
export function readTip(v: unknown): ChiselTip | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const { widthMm, angleDeg } = v as Record<string, unknown>;
  if (typeof widthMm !== "number" || !(widthMm > 0) || typeof angleDeg !== "number" || !Number.isFinite(angleDeg)) return undefined;
  return { widthMm, angleDeg: ((angleDeg % 180) + 180) % 180 };
}

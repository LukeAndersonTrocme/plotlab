import type { Position } from "@plotlab/engine";

/**
 * A filled dot for the plotter (#144): a disc of ink drawn as one pen-down path. Used by sized
 * stipple dots (#145), and later by General Fill's dot texture (#117).
 *
 * - `spiral`: out from the centre, then once round the rim.
 * - `rings`: the rim, then rings inwards, each joined to the next by a short pen-down step.
 *
 * Neighbouring turns or rings are at most `PITCH_SHARE` × the pen width apart, so the lines
 * overlap and the fill is solid (spike #124). The pen's centre stays inside `r - pen/2`, so the
 * ink stays inside the disc of radius `r`. A dot too small to fill is a tap.
 */
export type DiscFill = "spiral" | "rings";

/** Spacing between turns or rings, as a share of the pen width. 0.8 filled solidly in the spike. */
export const PITCH_SHARE = 0.8;
/** Longest chord, mm; how far a chord may sag inside the curve, mm; the widest angle a chord turns through. */
const CHORD = 0.3;
const SAG = 0.002;
const MAX_STEP = 0.6;
/** The angle one chord spans at radius `rho`: no longer than CHORD, no deeper than SAG. */
const stepAt = (rho: number) => Math.min(MAX_STEP, CHORD / rho, Math.sqrt((8 * SAG) / rho));
/** Below this pen-centre radius, mm, the dot is a tap. */
const TAP_BELOW = 0.05;

const tap = (c: Position): Position[] => [c, c];

/** One full ring of radius `rho` round `c`, from angle `a0`, closed. */
function ring([x, y]: Position, rho: number, a0: number, out: Position[]) {
  const seg = Math.max(8, Math.ceil((2 * Math.PI) / stepAt(rho)));
  for (let j = 0; j <= seg; j++) {
    const a = a0 + (j / seg) * 2 * Math.PI;
    out.push([x + rho * Math.cos(a), y + rho * Math.sin(a)]);
  }
}

/** The path for a filled dot of radius `r` (to the ink's edge) drawn with a pen `penMm` wide. */
export function discPath(centre: Position, r: number, penMm: number, fill: DiscFill): Position[] {
  const R = r - penMm / 2;
  if (R <= TAP_BELOW) return tap(centre);
  const pitch = PITCH_SHARE * penMm;
  const [x, y] = centre;
  const out: Position[] = [];
  if (fill === "spiral") {
    // Whole turns, so the spiral ends on the rim at angle 0 and the rim ring carries on from there.
    const turns = Math.max(1, Math.ceil(R / pitch));
    const step = R / turns; // ≤ pitch
    const thMax = turns * 2 * Math.PI;
    out.push([x, y]);
    for (let th = 0; th < thMax; ) {
      const rho = (step * th) / (2 * Math.PI);
      th = Math.min(thMax, th + stepAt(Math.max(rho, 1e-6)));
      const rr = (step * th) / (2 * Math.PI);
      out.push([x + rr * Math.cos(th), y + rr * Math.sin(th)]);
    }
    ring(centre, R, 0, out);
    return dedupe(out);
  }
  // Rings from the rim in, evenly spaced, the last at pen/2 or less so it covers the centre.
  const k = Math.max(0, Math.ceil((R - penMm / 2) / pitch));
  const step = k > 0 ? (R - penMm / 2) / k : 0;
  for (let i = 0; i <= k; i++) ring(centre, Math.max(R - i * step, 0), 0, out);
  return dedupe(out);
}

/** Drop repeated points (where the spiral meets the rim, and where rings join). */
function dedupe(path: Position[]): Position[] {
  const out: Position[] = [];
  for (const p of path) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9) out.push(p);
  }
  return out;
}

import { chiselWidth, sweptQuads, type ChiselTip, type Ink } from "@plotlab/engine";

/** A new chisel tip: a common broad marker, held at the calligrapher's 45°. */
export const NEW_TIP: ChiselTip = { widthMm: 3, angleDeg: 45 };

/** The ink with its tip set, or without one (a round pen again). */
export function withTip(ink: Ink, tip: ChiselTip | null): Ink {
  const { tip: _old, ...round } = ink;
  return tip ? { ...round, tip } : round;
}

/**
 * Line width against direction for a tip (#122): spokes in every direction, each drawn with
 * the tip as the canvas draws it, so the wide and thin directions show at a glance.
 */
export function ChiselHelper(props: { tip: ChiselTip; minWidthMm: number; color: string }) {
  const { tip } = props;
  // Spokes 4..11 mm from the middle, every 30°, at the tip's real size (mm).
  const spokes = Array.from({ length: 12 }, (_, k) => (k * 30 * Math.PI) / 180);
  const d = spokes
    .flatMap((a) =>
      sweptQuads(
        [
          [4 * Math.cos(a), 4 * Math.sin(a)],
          [11 * Math.cos(a), 11 * Math.sin(a)],
        ],
        tip,
      ),
    )
    .map((q) => `M${q.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`)
    .join("");
  const line = spokes.map((a) => `M${(4 * Math.cos(a)).toFixed(2)} ${(4 * Math.sin(a)).toFixed(2)}L${(11 * Math.cos(a)).toFixed(2)} ${(11 * Math.sin(a)).toFixed(2)}`).join("");
  const thin = chiselWidth(tip, props.minWidthMm, tip.angleDeg).toFixed(1);
  const wide = chiselWidth(tip, props.minWidthMm, tip.angleDeg + 90).toFixed(1);
  return (
    <svg className="chisel-helper" viewBox="-14 -14 28 28" role="img" aria-label={`Line width by direction: ${thin} mm along the tip, ${wide} mm across it`}>
      <title>{`Line width by direction: ${thin} mm along the tip's edge, ${wide} mm across it`}</title>
      <path d={d} fill={props.color} />
      <path d={line} fill="none" stroke={props.color} strokeWidth={props.minWidthMm} strokeLinecap="round" />
    </svg>
  );
}

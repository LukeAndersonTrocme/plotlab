import { useId } from "react";

/** One tile of a texture at a middle tone: its size, turn, and the marks in it. */
interface Tile {
  size: number;
  turn: number;
  rects: Array<[x: number, y: number, w: number, h: number]>;
  dots: Array<[cx: number, cy: number, r: number]>;
}

const TONE = 0.55;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A fixed scatter for Stipple, so every swatch looks the same. */
function scatter(n: number, size: number): Array<[number, number, number]> {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, () => [Math.round(rnd() * size * 10) / 10, Math.round(rnd() * size * 10) / 10, 0.75] as [number, number, number]);
}

const TILES: Record<string, Tile> = {
  lines: { size: 2.6 + (1 - TONE) * 8, turn: 45, rects: [[0, 0, 2.6 + (1 - TONE) * 8, 1.1]], dots: [] },
  dots: { size: 6, turn: 45, rects: [], dots: [[3, 3, 0.5 + TONE * 2.2]] },
  single: { size: 14, turn: 0, rects: [], dots: [[7, 7, 3]] },
  solid: { size: 10, turn: 0, rects: [[0, 0, 10, 10]], dots: [] },
  dither: { size: 8, turn: 0, rects: BAYER4.flatMap((v, k) => ((v + 0.5) / 16 < TONE ? [[(k % 4) * 2, Math.floor(k / 4) * 2, 2, 2] as [number, number, number, number]] : [])), dots: [] },
  stipple: { size: 24, turn: 0, rects: [], dots: scatter(Math.round(3 + TONE * 70), 24) },
};

/**
 * A small static picture of a Fill texture at a middle tone, in print colours (paper and ink,
 * in dark mode too). Paper, or a texture it doesn't know, is an empty paper rectangle.
 */
export function TextureSwatch(props: { value: string; width: number; height: number }) {
  const id = `sw${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const t = TILES[props.value];
  return (
    <svg className="texture-swatch" width={props.width} height={props.height} aria-hidden="true">
      {t && (
        <defs>
          <pattern id={id} patternUnits="userSpaceOnUse" width={t.size} height={t.size} patternTransform={`rotate(${t.turn})`}>
            {t.rects.map(([x, y, w, h], i) => (
              <rect key={`r${i}`} x={x} y={y} width={w} height={h} style={{ fill: "var(--swatch-ink)" }} />
            ))}
            {t.dots.map(([cx, cy, r], i) => (
              <circle key={`c${i}`} cx={cx} cy={cy} r={r} style={{ fill: "var(--swatch-ink)" }} />
            ))}
          </pattern>
        </defs>
      )}
      <rect width={props.width} height={props.height} style={{ fill: "var(--paper)" }} />
      {t && <rect width={props.width} height={props.height} fill={`url(#${id})`} />}
    </svg>
  );
}

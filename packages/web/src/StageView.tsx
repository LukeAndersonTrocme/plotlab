import { createContext, memo, useContext, useEffect, useState } from "react";
import { sweptQuads, type ChiselTip, type Paper, type Plot, type PlotLayer, type Position } from "@plotlab/engine";
import type { RasterView } from "./protocol.ts";
import { drawOrder, type DrawOptions } from "./inkview.ts";
import { FIT, viewBoxOf, type Zoom } from "./zoom.ts";

/** An object URL for a PNG blob, revoked when it changes or unmounts. */
export function useBlobUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

function Raster(props: { view: RasterView; opacity?: number; mix?: "multiply" | "normal"; faint?: boolean }) {
  const { view: v } = props;
  const url = useBlobUrl(v.png);
  if (!url) return null;
  return (
    <image
      href={url}
      x={v.frame.xMm}
      y={v.frame.yMm}
      width={v.frame.widthMm}
      height={v.frame.heightMm}
      preserveAspectRatio="none"
      opacity={props.opacity ?? 1}
      data-ink={v.color !== null ? v.id : undefined}
      data-faint={props.faint || undefined}
      // Working pixels stay crisp; the export proof is finer than the screen, so it is smoothed.
      style={{ mixBlendMode: (props.mix ?? v.mix) === "multiply" ? "multiply" : "normal", imageRendering: v.id === "proof" ? "auto" : "pixelated" }}
    />
  );
}

/**
 * A stroke's SVG path, kept per stroke array: the plot-order animation redraws every frame,
 * and the strokes it has finished are the plot's own arrays, so only the cut one is new.
 */
const dCache = new WeakMap<Position[], string>();
const pathD = (p: Position[]) => {
  let d = dCache.get(p);
  if (d === undefined) dCache.set(p, (d = p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join("")));
  return d;
};

/**
 * Chisel-tip pens (#122), by ink id, from the current recipe: the canvas draws their lines
 * as the shape the tip sweeps. Read here rather than from the plot's inks, so turning a tip
 * only redraws; it never runs a step again (the tip is left out of the plot's cache key).
 */
export const InkTips = createContext<ReadonlyMap<string, ChiselTip>>(new Map());

/** What a chisel tip covers along a stroke (`sweptQuads`), as SVG path data; kept per stroke and tip. */
const tipCache = new WeakMap<Position[], { key: string; d: string }>();
const sweptD = (p: Position[], tip: ChiselTip) => {
  const key = `${tip.widthMm}|${tip.angleDeg}`;
  const hit = tipCache.get(p);
  if (hit?.key === key) return hit.d;
  const d = sweptQuads(p, tip)
    .map((q) => `M${q.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`)
    .join("");
  tipCache.set(p, { key, d });
  return d;
};

/** The CMYK views' drawing options (`inkview.ts`): one ink on top with the others faint, opaque inks in pass order. */
export type InkDraw = Omit<DrawOptions, "hidden">;

/** How faint the other inks are under the one being looked at. */
const FAINT = 0.22;

/** How faint the page's other drawings are around the step being looked at. */
const AROUND = 0.35;

/** What's on the paper (mm units): optional dimmed source, then rasters, then lines (`drawOrder`). Compare stages draws one per strip. */
export function StageLayers(props: { rasters: RasterView[]; plot: Plot | null; showTravel: boolean; underlay: RasterView | null; hidden: ReadonlySet<string>; inks?: InkDraw }) {
  const { plot } = props;
  const lines = plot?.layers.map((l) => ({ id: l.id, mix: l.ink.mix === "multiply" ? ("multiply" as const) : ("normal" as const) })) ?? [];
  const items = drawOrder(props.rasters, lines, { ...props.inks, hidden: props.hidden });
  const tips = useContext(InkTips);
  return (
    <>
      {props.underlay && <Raster view={props.underlay} opacity={0.25} />}
      <g style={{ isolation: "isolate" }}>
        {items.map((d) => {
          const opacity = d.faint ? FAINT : undefined;
          if (d.kind === "raster") {
            const r = props.rasters.find((x) => x.id === d.id)!;
            return <Raster key={`r:${d.id}`} view={r} opacity={opacity} mix={d.mix} faint={d.faint} />;
          }
          const l = plot!.layers.find((x) => x.id === d.id)!;
          const tip = tips.get(l.ink.id);
          return (
            <g key={`l:${d.id}`} data-ink={d.id} data-faint={d.faint || undefined} opacity={opacity} style={{ mixBlendMode: d.mix }}>
              {tip && <path className="chisel" d={l.paths.map((p) => sweptD(p, tip)).join("")} fill={l.ink.color} stroke="none" />}
              <path d={l.paths.map(pathD).join("")} fill="none" stroke={l.ink.color} strokeWidth={l.ink.widthMm} strokeLinecap="round" strokeLinejoin="round" />
              {props.showTravel && !d.faint && (
                <path
                  d={l.paths
                    .map((p, i) => {
                      const from = i === 0 ? ([0, 0] as Position) : l.paths[i - 1]![l.paths[i - 1]!.length - 1]!;
                      return `M${from[0]} ${from[1]}L${p[0]![0]} ${p[0]![1]}`;
                    })
                    .join("")}
                  className="travel"
                />
              )}
            </g>
          );
        })}
      </g>
    </>
  );
}

/**
 * The strokes of `levels`' bands (`PlotLayer.levels`): what the canvas rings while a texture
 * range is picked (#216). None when the layer's strokes don't carry their band, or when a later
 * step changed the stroke count but kept `levels` (so they no longer line up).
 */
export function focusPaths(layer: PlotLayer, levels: readonly number[]): Position[][] {
  const lv = layer.levels;
  if (!lv || lv.length !== layer.paths.length || !levels.length) return [];
  const want = new Set(levels);
  return layer.paths.filter((_, i) => want.has(lv[i]!));
}

/** The picked texture range's strokes, again on top: accent, twice the ink width, dashed. `levels`: each layer's own bands. */
const FocusRing = memo(function FocusRing(props: { plot: Plot; levels: ReadonlyMap<string, readonly number[]>; hidden: ReadonlySet<string> }) {
  return (
    <g aria-hidden="true">
      {props.plot.layers.map((l) => {
        if (props.hidden.has(l.id)) return null;
        const ps = focusPaths(l, props.levels.get(l.id) ?? []);
        return ps.length ? (
          <path
            key={l.id}
            className="focus-ring"
            d={ps.map(pathD).join("")}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2 * l.ink.widthMm}
            strokeDasharray="3 2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null;
      })}
    </g>
  );
});

/**
 * The paper in mm: optional dimmed source underneath, then rasters (image or layers,
 * composited with each ink's mix mode), then lines at their real ink width.
 */
/** The live view's grey copy of the whole plot (#188), drawn once per plot, not every frame. */
const Ghost = memo(function Ghost(props: { plot: Plot }) {
  return (
    <g className="ghost" aria-hidden="true">
      {props.plot.layers.map((l) => (
        <path key={l.id} d={l.paths.map(pathD).join("")} fill="none" strokeWidth={l.ink.widthMm} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </g>
  );
});

export function StageView(props: {
  paper: Paper;
  rasters: RasterView[];
  plot: Plot | null;
  showTravel: boolean;
  underlay: RasterView | null;
  hidden: ReadonlySet<string>;
  inks?: InkDraw;
  empty?: string;
  /** Where the pen is in the plot-order animation, in its ink's colour; hollow while it's up. */
  head?: { at: Position; color: string; down?: boolean } | null;
  /** The whole plot in light grey under the lines, for the live plot view (#188). */
  ghost?: Plot | null;
  /** The page's other drawings, faintly under the step being looked at (ADR 0021). */
  around?: { rasters: RasterView[]; plot: Plot | null } | null;
  /** While set, a click on the page reports where, in paper mm (the live view's It's here). */
  onPick?: (at: Position) => void;
  /** The canvas zoom (#107); the whole page without one. */
  zoom?: Zoom;
  /** Bands to ring per layer id (the Fill card's picked texture range, #216); null for none. */
  focus?: ReadonlyMap<string, readonly number[]> | null;
}) {
  const { paper, plot } = props;
  const { widthMm: w, heightMm: h } = paper;
  const nothing = !props.rasters.length && !plot;
  const zoom = props.zoom ?? FIT;
  return (
    <svg
      className={props.onPick ? "preview picking" : "preview"}
      viewBox={viewBoxOf({ x: -5, y: -5, w: w + 10, h: h + 10 }, zoom)}
      preserveAspectRatio="xMidYMid meet"
      onClick={
        props.onPick &&
        ((ev) => {
          const svg = ev.currentTarget;
          const m = svg.getScreenCTM();
          if (!m) return;
          const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
          props.onPick!([pt.x, pt.y]);
        })
      }
    >
      <rect x={0} y={0} width={w} height={h} className="paper" />
      {props.ghost && <Ghost plot={props.ghost} />}
      {props.around && (
        <g className="around" opacity={AROUND}>
          <StageLayers rasters={props.around.rasters} plot={props.around.plot} showTravel={false} underlay={null} hidden={props.hidden} />
        </g>
      )}
      <StageLayers rasters={props.rasters} plot={plot} showTravel={props.showTravel} underlay={props.underlay} hidden={props.hidden} inks={props.inks} />
      {plot && props.focus && <FocusRing plot={plot} levels={props.focus} hidden={props.hidden} />}
      {props.head && (
        <circle
          className="pen-head"
          data-up={props.head.down === false || undefined}
          cx={props.head.at[0]}
          cy={props.head.at[1]}
          r={Math.max(1.5, Math.min(w, h) / 120) / zoom.scale}
          fill={props.head.color}
          // Pen up (live view): a ring in the ink's colour. Inline, so it beats .pen-head's white edge.
          style={props.head.down === false ? { fill: "none", stroke: props.head.color, strokeWidth: Math.max(0.3, Math.min(w, h) / 600) / zoom.scale } : undefined}
        />
      )}
      {nothing && props.empty && (
        <text x={w / 2} y={h / 2} textAnchor="middle" className="empty-text">
          {props.empty}
        </text>
      )}
    </svg>
  );
}

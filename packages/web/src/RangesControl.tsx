import { useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_RANGES, MIN_RANGE, type RangesParam, type RangesValue } from "@plotlab/engine";
import { bandEdges, bandsInRange, mergeWithNext, moveEdge, setValue, splitRange, type RangeFocus } from "./ranges.ts";
import { TextureSwatch } from "./TextureSwatch.tsx";

type Bands = Array<{ lo: number; hi: number }>;

const pct = (x: number) => Math.round(x * 100);
/** Wider than any strip: a range's swatch is cut to its button, so the pattern keeps its scale. */
const STRIP_SWATCH_W = 600;

/**
 * Texture by tone (#216): a light-to-dark strip split into texture ranges. Pick a range, then
 * its texture; drag an edge (or ←/→ on it) to move it. With the input's bands, their numbers sit
 * above the strip and edges snap to band edges (Alt places one freely).
 */
export function RangesControl(props: {
  decl: RangesParam;
  value: RangesValue;
  bands?: Bands;
  onDrag: (v: RangesValue) => void;
  onCommit: (v: RangesValue) => void;
  onShowSettings?: (value: string) => void;
  label: ReactNode;
  /** The param's name, for `data-param` on the root. */
  name?: string;
  /** The picked range, for the canvas to ring its strokes in every ink; null when the strip goes away. */
  onFocus?: (focus: RangeFocus | null) => void;
}) {
  const { decl: d, bands } = props;
  // A recipe's list is checked on load; this only keeps a bad value from breaking the card.
  const value = Array.isArray(props.value) && props.value.length ? props.value : d.default;
  const [picked, setPicked] = useState(0);
  const k = Math.min(picked, value.length - 1);
  const strip = useRef<HTMLDivElement>(null);
  /** The edge being dragged, and what it was moved to so far. */
  const drag = useRef<{ edge: number; now: RangesValue | null } | null>(null);
  const textureLabel = (v: string) => d.options.find((o) => o.value === v)?.label ?? v;
  const from = (i: number) => (i === 0 ? 0 : value[i - 1]!.to);
  const inPicked = bandsInRange(value, k, bands);
  const onFocus = useRef(props.onFocus);
  onFocus.current = props.onFocus;
  // Ranges and pick, not band numbers: each ink's Levels has its own cuts, so the canvas works
  // out each layer's bands itself.
  const focusKey = JSON.stringify({ ranges: value, k });
  useEffect(() => {
    onFocus.current?.(JSON.parse(focusKey) as RangeFocus);
  }, [focusKey]);
  // Unmounting: the card closed, or Fill is no longer Mixed by tone.
  useEffect(() => () => onFocus.current?.(null), []);
  /** The drag ended (pointer up, cancelled, or capture lost): keep what moved. */
  const endDrag = () => {
    const moved = drag.current?.now;
    drag.current = null;
    if (moved) props.onCommit(moved);
  };
  const cur = value[k]!;
  const canSplit = value.length < MAX_RANGES && cur.to - from(k) >= 2 * MIN_RANGE - 1e-9;
  return (
    <div className="param ranges" data-param={props.name} title={d.help} role="group" aria-label={d.label}>
      {props.label}
      <p className="hint">Pick a range of tones, then its texture. Drag an edge to move it.</p>
      {bands && (
        <div className="ranges-nums" aria-hidden="true">
          {bands.map((b, i) =>
            Number.isFinite(b.lo) && Number.isFinite(b.hi) ? (
              <span key={i} className={inPicked.includes(i + 1) ? "on" : undefined} style={{ left: `${((b.lo + b.hi) / 2) * 100}%` }}>
                {i + 1}
              </span>
            ) : null,
          )}
        </div>
      )}
      <div className="ranges-strip" ref={strip}>
        {value.map((r, i) => (
          <button
            key={`r${i}`}
            className={`range${i === k ? " sel" : ""}`}
            aria-pressed={i === k}
            aria-label={`Range ${i + 1}, ${pct(from(i))}–${pct(r.to)} % dark, ${textureLabel(r.value)}`}
            style={{ left: `${from(i) * 100}%`, width: `${(r.to - from(i)) * 100}%` }}
            onClick={() => setPicked(i)}
          >
            <TextureSwatch value={r.value} width={STRIP_SWATCH_W} height={56} />
          </button>
        ))}
        {value.slice(0, -1).map((r, i) => (
          <button
            key={`e${i}`}
            className="edge"
            aria-label={`Edge between range ${i + 1} and ${i + 2}, at ${pct(r.to)} % dark`}
            title="Drag to move this edge (hold Alt to place it freely, off the band edges); ←/→ move it by 1 %"
            style={{ left: `${r.to * 100}%` }}
            onPointerDown={(e) => {
              // Main button only: a right- or Ctrl-click on macOS can swallow its pointerup.
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { edge: i, now: null };
            }}
            onPointerMove={(e) => {
              const box = strip.current?.getBoundingClientRect();
              if (drag.current?.edge !== i || !(e.buttons & 1) || !box?.width) return;
              const next = moveEdge(value, i, (e.clientX - box.left) / box.width, e.altKey ? null : bandEdges(bands));
              drag.current.now = next;
              props.onDrag(next);
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onKeyDown={(e) => {
              const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (dir === undefined) return;
              e.preventDefault();
              props.onCommit(moveEdge(value, i, r.to + dir * 0.01, null));
            }}
          />
        ))}
      </div>
      {bands && (
        <div className="ranges-ticks" aria-hidden="true">
          {bandEdges(bands).map((t) => (
            <span key={t} style={{ left: `${t * 100}%` }} />
          ))}
        </div>
      )}
      <div className="ranges-ends" aria-hidden="true">
        <span>Light</span>
        {bands && <span>Band edges</span>}
        <span>Dark</span>
      </div>
      <div className="ranges-sel">
        <div className="ranges-sel-head">
          <strong>
            Range {k + 1} · {pct(from(k))}–{pct(cur.to)} % dark
          </strong>
          {bands && (
            <span className="hint">
              {inPicked.length ? `band${inPicked.length > 1 ? "s" : ""} ${inPicked.join(", ")}` : `no band here at ${bands.length} bands`}
            </span>
          )}
        </div>
        <TextureChips options={d.options} value={cur.value} onPick={(v) => props.onCommit(setValue(value, k, v))} />
        <div className="ranges-acts">
          <button
            disabled={!canSplit}
            title={canSplit ? "Cut this range in two at its middle; both halves keep its texture" : value.length >= MAX_RANGES ? `At most ${MAX_RANGES} ranges` : "Too narrow to split"}
            onClick={() => {
              props.onCommit(splitRange(value, k));
              setPicked(k + 1);
            }}
          >
            Split range
          </button>
          <button
            disabled={k >= value.length - 1}
            title={k < value.length - 1 ? "This range takes over the next (darker) one, with this range's texture" : "The darkest range has no next range"}
            onClick={() => props.onCommit(mergeWithNext(value, k))}
          >
            Merge with next
          </button>
        </div>
        {props.onShowSettings && cur.value !== "paper" && (
          <button className="link ranges-settings" onClick={() => props.onShowSettings!(cur.value)}>
            {textureLabel(cur.value)} settings ↓
          </button>
        )}
      </div>
    </div>
  );
}

/** The textures to pick from for the picked range: a swatch and a name each, 4 to a row. */
function TextureChips(props: { options: RangesParam["options"]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="ranges-chips">
      {props.options.map((o) => (
        <button key={o.value} aria-pressed={o.value === props.value} onClick={() => props.onPick(o.value)}>
          <TextureSwatch value={o.value} width={70} height={26} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

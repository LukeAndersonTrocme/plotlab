import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FORMAT_LABEL, type ExportFormat, type Plot, type Recipe, type StepRegistry } from "@plotlab/engine";
import { builtinMachines, exportDevice, type PlotEstimate } from "@plotlab/machines";
import { advance, frameLabel, movePass, orderedPasses, outputFormats, sendState, startPlay, timeRows, type PassBox } from "./plotmode.ts";
import type { StepInfo } from "./protocol.ts";
import { estimateDetails, fmtTime } from "./setup.ts";
import type { Live } from "./useLive.ts";
import { Thumb } from "./Strip.tsx";
import { ProgressButton } from "./Progress.tsx";

/**
 * The plot-order animation's position (0 = nothing drawn, 1 = the whole plot) and Play /
 * Pause. Only the view: never a recipe edit. Stops and shows the whole plot when `active`
 * goes false (leaving Plot mode).
 */
export function usePlayback(active: boolean) {
  const [t, setTState] = useState(1);
  const [playing, setPlaying] = useState(false);
  const tRef = useRef(1);
  const setT = (x: number) => {
    tRef.current = x;
    setTState(x);
  };
  useEffect(() => {
    if (active) return;
    setPlaying(false);
    setT(1);
  }, [active]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const next = advance(tRef.current, now - last);
      last = now;
      setT(next);
      if (next >= 1) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  return {
    t,
    playing,
    play: () => {
      setT(startPlay(tRef.current));
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    scrub: (x: number) => {
      setPlaying(false);
      setT(Math.min(1, Math.max(0, x)));
    },
  };
}
export type Playback = ReturnType<typeof usePlayback>;

/** Plot mode's sidebar: the time and where it goes, pass order, the animation, and output. */
export function PlotPanel(props: {
  recipe: Recipe;
  registry: StepRegistry;
  steps: StepInfo[];
  /** The run's plot (every pen, in pass order). */
  plot: Plot | null;
  /** What the canvas plays: the plot, or one pen of it. */
  shown: Plot | null;
  estimate: PlotEstimate | null;
  busy: boolean;
  playback: Playback;
  /** The live plot view (#188), for the Plotter target. */
  live?: Live;
  /** One pen is shown on its own (the pass strip): Follow the plot is off until All pens. */
  soloed?: boolean;
  /** False while a plotter target has no lines to plot yet. */
  canExport: boolean;
  exporting: ExportFormat | null;
  /** The export in flight is Send to plotter (so Download doesn't also show busy). */
  sending: boolean;
  /** The run's progress while one is in flight; null fraction when it doesn't say how far. */
  progress: { fraction: number | null } | null;
  /** Stop the run or export in flight. */
  onCancel: () => void;
  onExport: (f: ExportFormat) => void;
  onSend: () => void;
  /** A new pass order (layer ids), or back to light → dark. */
  onPassOrder: (order: string[] | "light-to-dark") => void;
  onDownloadRecipe: () => void;
  onCopyCli: () => void;
}) {
  const { recipe: r, plot, estimate: e, playback: pb } = props;
  const plotter = r.target.kind === "plotter";
  const send = sendState(r.target, !!plot && plot.layers.some((l) => l.paths.length > 0));
  const formats = outputFormats(r.target, exportDevice(builtinMachines[r.machine]));
  const lines = !!props.shown?.layers.some((l) => l.paths.length > 0);

  return (
    <div className="plot-panel">
      <section className="panel-sec plot-time">
        <h3>Time</h3>
        {!plotter ? (
          <p className="hint">Plot time is for the Plotter target. This target makes files, so there is no plot time.</p>
        ) : e && plot ? (
          <>
            <div className="bigtime" title="Estimated from the machine profile, pen changes included.">
              ~{fmtTime(e.totalS)}
            </div>
            <div className="breakdown">
              {timeRows(plot, e).map((row) => (
                <div key={row.key} className="row" data-part={row.key}>
                  <span>
                    {row.label} <span className="detail">{row.detail}</span>
                  </span>
                  <span>{fmtTime(row.seconds)}</span>
                </div>
              ))}
            </div>
            {(() => {
              const d = estimateDetails(r, plot, e);
              return d && (
                <p className="hint metres">
                  Drawn {d.drawn} · pen-up travel {d.travel}
                </p>
              );
            })()}
            {!plot.ordered && <p className="hint">Traced order: add Stroke order in Design for a shorter, more accurate time.</p>}
          </>
        ) : (
          <p className="hint">{props.busy ? "Working out the time…" : plot ? "No time estimate yet." : "No time estimate yet: the recipe has no lines to plot."}</p>
        )}
      </section>

      {plotter && plot && plot.layers.length > 1 && (
        <section className="panel-sec">
          <h3>Pass order</h3>
          <p className="hint">Each pen is one pass, with a pen change between passes. Light inks usually go first.</p>
          <ol className="pass-order">
            {orderedPasses(plot, r.passOrder).map((l, i) => {
              const up = movePass(plot, r.passOrder, i, -1);
              const down = movePass(plot, r.passOrder, i, 1);
              return (
                <li key={l.id} className="param-row pass" data-pass={l.id}>
                  <span className="num">{i + 1}</span>
                  <span className="swatch" style={{ background: l.ink.color }} />
                  <span className="layer-name">{l.name}</span>
                  <button className="icon" disabled={!up} aria-label={`Plot ${l.name} earlier`} onClick={() => up && props.onPassOrder(up)}>
                    ↑
                  </button>
                  <button className="icon" disabled={!down} aria-label={`Plot ${l.name} later`} onClick={() => down && props.onPassOrder(down)}>
                    ↓
                  </button>
                </li>
              );
            })}
          </ol>
          {Array.isArray(r.passOrder) && (
            <button onClick={() => props.onPassOrder("light-to-dark")} title="Plot the lightest ink first, the darkest last">
              Light → dark
            </button>
          )}
        </section>
      )}

      {props.shown && lines && (
        <section className="panel-sec">
          <h3>Watch it plot</h3>
          {plotter && props.live && (
            <button
              className="toggle-btn live-toggle"
              aria-pressed={props.live.on}
              disabled={props.soloed}
              onClick={props.live.toggle}
              title={props.soloed ? "Follow the plot follows every pen: click All pens first" : "Follow the plot in real time while the machine draws it"}
            >
              Follow the plot
            </button>
          )}
          {plotter && props.live?.on ? (
            <LiveControls live={props.live} plot={plot} />
          ) : (
            <>
            <div className="play-row">
              <button className="primary play" onClick={pb.playing ? pb.pause : pb.play}>
                {pb.playing ? "Pause" : "Play"}
              </button>
              <input
                type="range"
                className="scrub"
                min={0}
                max={1000}
                step={1}
                value={Math.round(pb.t * 1000)}
                aria-label="Plot progress"
                onChange={(ev) => pb.scrub(Number(ev.target.value) / 1000)}
              />
            </div>
            <p className="hint play-where" aria-live="off">
              {frameLabel(props.shown, pb.t, plot ?? props.shown)}
            </p>
            </>
          )}
          {props.live?.note && <p className="hint">{props.live.note}</p>}
        </section>
      )}

      <section className="panel-sec" id="plot-output">
        <h3>Output</h3>
        <div className="actions">
          <ProgressButton
            className={plotter ? "primary send" : "send"}
            busy={props.exporting !== null && props.sending}
            fraction={props.progress?.fraction ?? null}
            label="Send to plotter"
            busyLabel="Sending…"
            disabled={!send.ok || props.exporting !== null}
            onClick={props.onSend}
            onCancel={props.onCancel}
            title={send.ok ? "Save the plotter file to open in your plotter's software" : send.reason}
          />
          {!send.ok && <p className="hint send-why">{send.reason}</p>}
          {formats.map((f, i) => (
            <ProgressButton
              key={f}
              className={!plotter && i === 0 ? "primary" : ""}
              dataFormat={f}
              busy={props.exporting === f && !props.sending}
              fraction={props.progress?.fraction ?? null}
              label={`Download ${FORMAT_LABEL[f]}`}
              busyLabel="Exporting…"
              disabled={props.exporting !== null || !props.canExport}
              onClick={() => props.onExport(f)}
              onCancel={props.onCancel}
            />
          ))}
          <button onClick={props.onDownloadRecipe}>Download recipe</button>
          <button onClick={props.onCopyCli}>Copy as CLI command</button>
        </div>
      </section>
      <details className="more panel-sec timings">
        <summary>Step timings</summary>
        {props.steps.map((t) => (
          <div key={t.index}>
            {props.registry.get(t.step)?.title ?? t.step}: {t.cached ? "cached" : `${t.ms.toFixed(0)} ms`}
          </div>
        ))}
      </details>
    </div>
  );
}

/**
 * Plot mode's strip: one box per pass (pen), in pass order, each with a picture of that pen's
 * lines. Clicking a box shows only that pen; clicking it again, or All pens, shows them all.
 */
export function PassStrip(props: {
  /** The strip's id, for its edge knob's aria-controls. */
  id?: string;
  boxes: PassBox[];
  thumbs: Record<string, Blob>;
  solo: string | null;
  /** Thumbnail size in CSS px. */
  size: number;
  onSolo: (id: string | null) => void;
}) {
  const n = props.boxes.length;
  return (
    <section id={props.id} className="strip-wrap pass-strip" aria-label="Passes" style={{ "--thumb": `${props.size}px` } as CSSProperties}>
      <div className="strip-head">
        <strong>Passes</strong>
        <span className="strip-hint">
          {n} {n === 1 ? "pen" : "pens"} in plot order · click a pen to see only its lines
        </span>
        <button className={`all-pens${props.solo === null ? " on" : ""}`} aria-pressed={props.solo === null} onClick={() => props.onSolo(null)}>
          All pens
        </button>
      </div>
      <div className="strip">
        {props.boxes.map((b, i) => {
          const selected = props.solo === b.id;
          return (
            <div key={b.id} data-pass={b.id} className={`box${selected ? " sel" : ""}`} style={{ "--out": b.color } as CSSProperties} onClick={() => props.onSolo(b.id)}>
              <button className="pick" aria-pressed={selected} aria-label={selected ? `Show every pen again` : `Show only ${b.name}`} title={selected ? "Click again to show every pen" : `Show only ${b.name}'s lines`}>
                <span className="band same">Pass {i + 1}</span>
                <span className="pic">
                  <Thumb png={props.thumbs[b.id]} />
                </span>
                <span className="lbl">
                  <span className="swatch" style={{ background: b.color }} />
                  <span className="name">{b.name}</span>
                </span>
                <span className="box-note">
                  {b.lines.toLocaleString("en-US")} {b.lines === 1 ? "line" : "lines"}
                  {b.timeS !== null && ` · ~${fmtTime(b.timeS)}`}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Live mode's controls (#188): Start with the machine, then Pause, It's here, Stop; and pen-change holds. */
function LiveControls(props: { live: Live; plot: Plot | null }) {
  const lv = props.live;
  const left = Math.max(0, lv.totalS - lv.elapsedS);
  const nextPen = lv.changeTo ? props.plot?.layers.find((l) => l.id === lv.changeTo)?.name ?? lv.changeTo : null;
  return (
    <div className="live">
      {!lv.started ? (
        <>
          <div className="live-row">
            <button className="primary live-start" onClick={lv.start}>
              Start
            </button>
          </div>
          <p className="hint">Press Start the moment the plotter starts. This follows plotlab's time estimate, so it can drift: tap It's here, then the line the pen is on, to catch up.</p>
        </>
      ) : (
        <>
          <progress className="live-bar" max={Math.max(lv.totalS, 1e-9)} value={lv.elapsedS} aria-label="Live plot progress" />
          <p className="hint live-time" aria-live="off">
            {lv.done ? `Done · ${fmtTime(lv.totalS)}` : `${fmtTime(lv.elapsedS)} of ${fmtTime(lv.totalS)} · ${fmtTime(left)} left`}
          </p>
          {nextPen && (
            <p className="live-hold">
              Swap to {nextPen}, then press Pen swapped.
            </p>
          )}
          <div className="live-row">
            {nextPen ? (
              <button className="primary" onClick={lv.penSwapped}>
                Pen swapped
              </button>
            ) : (
              !lv.done && (
                <button className="primary live-pause" onClick={lv.running ? lv.pause : lv.resume}>
                  {lv.running ? "Pause" : "Resume"}
                </button>
              )
            )}
            {!lv.done && (
              <button className="live-here" aria-pressed={lv.arming} onClick={lv.armHere} title="Then tap the line the pen is on now">
                It's here
              </button>
            )}
            <button onClick={lv.done ? lv.stop : lv.start} title={lv.done ? "Leave Live" : "Start the clock again from the beginning"}>
              {lv.done ? "Close" : "Restart"}
            </button>
            <button onClick={lv.stop}>Stop</button>
          </div>
          {lv.arming && <p className="hint">Tap the line the pen is drawing now.</p>}
        </>
      )}
    </div>
  );
}

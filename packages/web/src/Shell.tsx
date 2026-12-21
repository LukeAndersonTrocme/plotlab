import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import type { Bar } from "./bars.ts";
import { IconChevron, IconInfo } from "./icons.tsx";
import { Popover } from "./Popover.tsx";
import type { EstimateDetails, SetupSummary } from "./setup.ts";
import { MODES, type Mode } from "./view.ts";

/** Design / Page / Plot, in the top bar. */
export function ModeSwitch(props: { mode: Mode; onMode: (m: Mode) => void }) {
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  // The pill sits under the pressed button; it stays hidden until first measured, so it never slides in from 0.
  useLayoutEffect(() => {
    const place = () => {
      const on = nav.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
      const el = pill.current;
      if (!on || !el || on.offsetWidth === 0) return;
      el.style.width = `${on.offsetWidth}px`;
      el.style.height = `${on.offsetHeight}px`;
      el.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
      el.style.visibility = "visible";
    };
    place();
    const ro = new ResizeObserver(place);
    if (nav.current) ro.observe(nav.current);
    nav.current?.querySelectorAll("button").forEach((b) => ro.observe(b));
    return () => ro.disconnect();
  }, [props.mode]);
  return (
    <nav className="modes" aria-label="Mode" ref={nav}>
      <span className="modes-pill" aria-hidden="true" ref={pill} />
      {MODES.map((m) => (
        <button key={m.mode} aria-pressed={props.mode === m.mode} title={m.hint} onClick={() => props.onMode(m.mode)}>
          {m.label}
        </button>
      ))}
    </nav>
  );
}

/** Which way each bar goes when its knob is pressed: [while shown, while hidden]. */
const KNOB_DIR = { top: ["up", "down"], side: ["right", "left"], strip: ["down", "up"] } as const;

/**
 * The small tab on a bar's inner edge that hides or shows it (#203). It sits beside the bar,
 * not in it, so it stays on screen (and keeps the focus) while the bar is hidden.
 */
export function EdgeKnob(props: { bar: Bar; label: string; shown: boolean; controls: string; onToggle: () => void; knobRef?: Ref<HTMLButtonElement> }) {
  const what = props.label.toLowerCase();
  return (
    <button
      ref={props.knobRef}
      className="edge-knob"
      data-bar={props.bar}
      aria-label={props.label}
      aria-expanded={props.shown}
      aria-controls={props.controls}
      title={props.shown ? `Hide the ${what} · F hides every bar` : `Show the ${what} · F`}
      onClick={props.onToggle}
    >
      <IconChevron dir={KNOB_DIR[props.bar][props.shown ? 0 : 1]} size={12} />
    </button>
  );
}

/** What the chip's status mark says while a run is going. */
const STATUS_LABEL = { working: "Working…", refining: "Low-res preview…" } as const;

/**
 * Paper · pens · machine · time · strokes, then a status mark while a run is going, and an ⓘ
 * beside it (a button can't sit inside a button) that opens the estimate's details. Clicking
 * the chip opens Page mode.
 */
export function SetupChip(props: { summary: SetupSummary; details: EstimateDetails | null; status: "working" | "refining" | null; onOpen: () => void }) {
  const s = props.summary;
  const d = props.details;
  const paper = s.orientation ? `${s.paper} ${s.orientation}` : s.paper;
  const [open, setOpen] = useState(false);
  const info = useRef<HTMLButtonElement>(null);
  // With no estimate the ⓘ goes; it comes back closed, not with the popover open again.
  const hasDetails = d !== null;
  useEffect(() => {
    if (!hasDetails) setOpen(false);
  }, [hasDetails]);
  const infoLabel = d?.traced ? "About the time estimate (traced order)" : "About the time estimate";
  return (
    <span className="setup">
      <button className="setup-chip" title={`${[paper, s.pens, s.machine, s.time, s.strokes].filter(Boolean).join(" · ")}. Click to change the paper, pens and machine.`} onClick={props.onOpen}>
        <span className="paper">
          {s.paper}
          {s.orientation && <span className="orientation"> {s.orientation}</span>}
        </span>
        <span className="sep">·</span>
        <span className="dots" aria-hidden="true">
          {s.colors.slice(0, 6).map((c, i) => (
            <span key={i} className="dot" style={{ background: c }} />
          ))}
        </span>
        <span className="pens">{s.pens}</span>
        <span className="sep machine-sep">·</span>
        <span className="machine">{s.machine}</span>
        {s.time && (
          <>
            <span className="sep">·</span>
            <span className={`time${d?.budget?.over ? " over-budget" : ""}`}>{s.time}</span>
          </>
        )}
        {s.strokes && (
          <>
            <span className="sep strokes-sep">·</span>
            <span className="strokes">{s.strokes}</span>
          </>
        )}
        {props.status && <span className="chip-status" role="status" aria-label={STATUS_LABEL[props.status]} />}
      </button>
      {d && (
        <>
          <button
            ref={info}
            className={`setup-info${d.traced ? " attn" : ""}`}
            aria-label={infoLabel}
            aria-expanded={open}
            aria-haspopup="dialog"
            title={infoLabel}
            onClick={() => setOpen((o) => !o)}
          >
            <IconInfo />
          </button>
          <Popover anchor={info} open={open} onClose={() => setOpen(false)} label="About the time estimate">
            <EstimatePop details={d} strokes={s.strokes?.replace(/ strokes?$/, "") ?? null} />
          </Popover>
        </>
      )}
    </span>
  );
}

const capitalised = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The ⓘ popover: time (and the traced-order caveat), strokes, pen changes, metres, budget. */
function EstimatePop(props: { details: EstimateDetails; strokes: string | null }) {
  const d = props.details;
  return (
    <dl className="setup-pop">
      <div>
        <dt>Time</dt>
        <dd>
          {d.time}
          {d.traced && <p className="caveat">Traced order: add Stroke order in Design for a better estimate.</p>}
        </dd>
      </div>
      {props.strokes && (
        <div>
          <dt>Strokes</dt>
          <dd>{props.strokes}</dd>
        </div>
      )}
      {d.penChanges > 0 && (
        <div>
          <dt>Pen changes</dt>
          <dd>{d.penChanges}</dd>
        </div>
      )}
      <div>
        <dt>Drawn</dt>
        <dd>{d.drawn}</dd>
      </div>
      <div>
        <dt>Pen-up travel</dt>
        <dd>{d.travel}</dd>
      </div>
      {d.budget && (
        <div className="budget-row">
          <dt className="sr-only">Budget</dt>
          <dd className={`budget${d.budget.over ? " over-budget" : ""}`}>{capitalised(d.budget.message)}</dd>
        </div>
      )}
    </dl>
  );
}

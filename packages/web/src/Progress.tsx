import { useEffect, useState, type CSSProperties } from "react";

/** True once `on` has stayed true for `ms` (a run that's taking a while); false again as soon as it ends. */
export function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return setLate(false);
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return on && late;
}

/** "42%", or nothing when the step doesn't say how far it is. */
export const percent = (fraction: number | null) => (fraction === null ? "" : `${Math.round(fraction * 100)}%`);

/**
 * A slow run's progress and its Cancel button (#114): over the canvas, and on the step's card.
 * `fraction` null: the step doesn't report progress, so the bar just shows it's working.
 */
export function RunProgress(props: { label: string; fraction: number | null; onCancel: () => void; className?: string }) {
  return (
    <div className={`run-progress ${props.className ?? ""}`} role="status">
      <span className="run-progress-label">
        {props.label} {percent(props.fraction)}
      </span>
      {props.fraction === null ? <progress aria-label={props.label} /> : <progress aria-label={props.label} max={1} value={props.fraction} />}
      <button onClick={props.onCancel} title="Stop this run. What's on the canvas stays.">
        Cancel
      </button>
    </div>
  );
}

/**
 * A button that becomes its own progress bar while its work runs (slice 0): same element and
 * width, filled from the left, and a click cancels. `fraction` null: no progress to report, so
 * it shows an indeterminate stripe.
 */
export function ProgressButton(props: {
  busy: boolean;
  fraction: number | null;
  label: string;
  busyLabel: string;
  onClick: () => void;
  onCancel: () => void;
  className?: string;
  disabled?: boolean;
  title?: string;
  /** Lets the smoke test and CSS find a Download button by its format. */
  dataFormat?: string;
}) {
  const { busy } = props;
  return (
    <button
      className={`pb ${props.className ?? ""}${busy ? ` progress-button busy${props.fraction === null ? " indeterminate" : ""}` : ""}`.trim() || undefined}
      style={busy ? ({ "--p": props.fraction ?? 0 } as CSSProperties) : undefined}
      data-format={props.dataFormat}
      aria-busy={busy ? "true" : undefined}
      disabled={busy ? false : props.disabled}
      title={busy ? "Click to cancel" : props.title}
      aria-label={busy ? `${`${props.busyLabel} ${percent(props.fraction)}`.trim()} — activate to cancel` : undefined}
      onClick={busy ? props.onCancel : props.onClick}
    >
      {/* Hidden sizers hold the width at the widest text, so the button never resizes as it fills. */}
      <span className="pb-sizer" aria-hidden="true">{props.label}</span>
      <span className="pb-sizer" aria-hidden="true">{props.busyLabel} 100%</span>
      <span className="pb-text">{busy ? `${props.busyLabel} ${percent(props.fraction)}`.trim() : props.label}</span>
    </button>
  );
}

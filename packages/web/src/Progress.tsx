import { useEffect, useState } from "react";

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

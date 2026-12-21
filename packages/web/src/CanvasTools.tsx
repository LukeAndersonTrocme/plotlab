import type { ReactNode } from "react";

/**
 * The floating tool row at the canvas's bottom-left (#202): what the canvas is showing, Compare,
 * the view toggles and the zoom on the first line, and the ink views and layer chips on a second
 * line when there are any. App fills the slots; this only lays them out.
 */
export function CanvasTools(props: { children: ReactNode; second?: ReactNode }) {
  return (
    <div className="canvas-tools" role="toolbar" aria-label="View">
      <div className="tools-main">{props.children}</div>
      {props.second && <div className="tools-second">{props.second}</div>}
    </div>
  );
}

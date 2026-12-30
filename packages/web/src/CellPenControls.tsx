import { penPaint, type Ink, type Recipe } from "@plotlab/engine";
import { cellMarkOf } from "@plotlab/steps";
import { fillNote, matchFill } from "./cellPens.ts";

/** Which of the page's pens the cells may use: each with its own colour and, for a hatch, the colour it is predicted to give. */
export function PenTicks(props: { recipe: Recipe; at: number; label: JSX.Element; help: string; onCommit: (ids: string[]) => void; onOpenPens: () => void }) {
  const { inks } = props.recipe, p = props.recipe.steps[props.at]!.params as { pens: string[]; paperColour: string; cells: string; hatchMm: number };
  const mark = cellMarkOf(p as never);
  const note = (i: Ink) => {
    if (mark.kind === "solid") return null;
    const paint = penPaint(i, p.paperColour, mark);
    if (!paint.predicted) return <span className="pen-tick-note">chisel tip: no hatch prediction, matched by its own colour</span>;
    return (
      <span className="pen-tick-note" title={`Predicted colour of lines ${i.widthMm} mm wide, every ${mark.spacingMm} mm, on this paper`}>
        → <span className="pen-swatch" style={{ background: paint.hex }} /> hatched (predicted)
      </span>
    );
  };
  return (
    <div className="param" data-param="pens" title={props.help}>
      {props.label}
      {inks.map((i) => (
        <label key={i.id} className="pen-tick">
          <input type="checkbox" checked={p.pens.includes(i.id)} onChange={(e) => props.onCommit(inks.filter((k) => (k.id === i.id ? e.target.checked : p.pens.includes(k.id))).map((k) => k.id))} />
          <span className="pen-swatch" style={{ background: i.color }} />
          <span>{i.name}</span>
          {p.pens.includes(i.id) && note(i)}
        </label>
      ))}
      <button className="param-action" title="Add pens you own to the page" onClick={props.onOpenPens}>
        From library
      </button>
    </div>
  );
}

/** Shown when the cells are matched one way and Fill will draw them another. */
export function FillNote(props: { recipe: Recipe; at: number; onChange: (r: Recipe) => void }) {
  const note = fillNote(props.recipe, props.at);
  if (!note) return null;
  return (
    <div className={note.fix ? "warning" : "hint"} role="status">
      {note.text}
      {note.fix && (
        <div>
          <button className="param-action" onClick={() => props.onChange(matchFill(props.recipe, props.at))}>
            {note.fix}
          </button>
        </div>
      )}
    </div>
  );
}

/** The two ways to have pens picked. */
export function SuggestPens(props: { pens: number | null; busy: boolean; onLibrary: () => void; onPicture: () => void; onOpenPens: () => void }) {
  return (
    <div className="param suggest-pens">
      <button className="param-action" disabled={props.busy || !props.pens} title="Pick the pens you own that reproduce this picture best, drawn as set above" onClick={props.onLibrary}>
        Suggest from my pens
      </button>
      <button className="param-action" disabled={props.busy} title="Pick colours from the picture and add them to the page as pens. They may not be pens you own." onClick={props.onPicture}>
        Suggest from picture
      </button>
      {props.pens === 0 && (
        <p className="hint">
          Your pen library is empty.{" "}
          <button className="link" onClick={props.onOpenPens}>
            Add your pens
          </button>
        </p>
      )}
    </div>
  );
}

import { penPaint, type Ink, type Recipe } from "@plotlab/engine";
import { cellMarkOf, tickedPens } from "@plotlab/steps";
import { fillNote, matchFill } from "./cellPens.ts";

/** Which of the page's pens the cells may use: each with its own colour and, for a hatch, the colour it is predicted to give. */
export function PenTicks(props: { recipe: Recipe; at: number; label: JSX.Element; help: string; onCommit: (ids: string[]) => void; onOpenPens: () => void }) {
  const { inks } = props.recipe, p = props.recipe.steps[props.at]!.params as { pens: string[]; paperColour: string; cells: string; hatchMm: number };
  const mark = cellMarkOf(p as never);
  const note = (i: Ink) => {
    const paint = penPaint(i, p.paperColour, mark), on = `measured on ${i.measured?.paper || "paper"}`;
    const swatch = <span className="pen-swatch" style={{ background: paint.hex }} />;
    if (mark.kind === "solid") return paint.from === "measured" ? <span className="pen-tick-note" title="This pen's solid colour in your swatch sheet scan">→ {swatch} {on}</span> : null;
    if (paint.from === "own") return <span className="pen-tick-note">chisel tip: no hatch prediction, matched by its own colour</span>;
    const why = paint.from === "measured" ? `Colour of its lines every ${mark.spacingMm} mm, worked out from your swatch sheet scan` : `Predicted colour of lines ${i.widthMm} mm wide, every ${mark.spacingMm} mm, on this paper`;
    return (
      <span className="pen-tick-note" title={why}>
        → {swatch} hatched ({paint.from === "measured" ? on : "predicted"})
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

/** Under "Paper colour": the paper of the ticked pens' scan, when it isn't the colour set. */
export function ScannedPaper(props: { recipe: Recipe; at: number; onUse: (color: string) => void }) {
  const p = props.recipe.steps[props.at]!.params as { pens: string[]; paperColour: string };
  const m = tickedPens(p.pens, props.recipe.inks).find((i) => i.measured && !i.tip)?.measured;
  if (!m || m.paperColor === p.paperColour.toLowerCase()) return null;
  return (
    <div className="param">
      <button className="param-action" title="Set the paper colour to the bare paper in your swatch sheet scan" onClick={() => props.onUse(m.paperColor)}>
        Use the scanned colour of {m.paper || "the paper"} <span className="pen-swatch" style={{ background: m.paperColor }} />
      </button>
    </div>
  );
}

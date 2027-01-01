import { useEffect, useRef, useState } from "react";
import type { Mask, Recipe } from "@plotlab/engine";
import { checkpointLabel, listForProject } from "./checkpoints.ts";
import { CheckpointThumb } from "./CheckpointSidebar.tsx";
import { MaskMenu } from "./MaskMenu.tsx";
import { Popover } from "./Popover.tsx";
import type { Checkpoint, ProjectStore } from "./storage/index.ts";

/**
 * The page's drawings (ADR 0021), over the recipe strip: one tab per drawing, whose steps the
 * strip shows, and "Add a drawing". With one drawing there are only the buttons.
 */
export function DrawingsBar(props: {
  recipe: Recipe;
  ready: boolean;
  project: ProjectStore | null;
  onSwitch: (id: string) => void;
  onHide: (id: string, hidden: boolean) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  onAdd: (from: "fresh" | "copy" | Checkpoint) => void;
  onMask: (mask: Mask | null, drag: boolean) => void;
}) {
  const drawings = props.recipe.drawings;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<Checkpoint[]>([]);
  const add = useRef<HTMLButtonElement>(null);
  const { project } = props;
  useEffect(() => {
    if (!adding) return;
    let alive = true;
    if (!project) setSaved([]);
    else void listForProject(project).then((c) => alive && setSaved(c), () => alive && setSaved([]));
    return () => {
      alive = false;
    };
  }, [adding, project]);
  const pick = (from: "fresh" | "copy" | Checkpoint) => {
    setAdding(false);
    props.onAdd(from);
  };
  return (
    <div className={`drawings${drawings ? " many" : ""}`} role="group" aria-label="Drawings on this page">
      {drawings?.map((d) => {
        const on = d.chain === null;
        if (renaming === d.id) {
          return (
            <input
              key={d.id}
              className="text drawing-rename"
              autoFocus
              defaultValue={d.name}
              aria-label="Drawing name"
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  e.currentTarget.value = d.name;
                  e.currentTarget.blur();
                }
              }}
              onBlur={(e) => {
                setRenaming(null);
                props.onRename(d.id, e.currentTarget.value);
              }}
            />
          );
        }
        return (
          <span key={d.id} className={`drawing${on ? " on" : ""}${d.hidden ? " hidden" : ""}`}>
            <button className="name" aria-pressed={on} title={on ? "You're working on this drawing. Click to rename it." : `Work on “${d.name}”: its steps show below`} onClick={() => (on ? setRenaming(d.id) : props.onSwitch(d.id))}>
              {d.name}
            </button>
            {!on && (
              <button className="eye" aria-pressed={!d.hidden} title={d.hidden ? "Hidden, and left out of exports. Click to show it." : "Hide this drawing; it's then left out of exports too"} onClick={() => props.onHide(d.id, !d.hidden)}>
                {d.hidden ? "Show" : "Hide"}
              </button>
            )}
            <button className="x" aria-label={`Remove ${d.name}`} title="Take this drawing off the page (Back undoes it)" onClick={() => props.onRemove(d.id)}>
              ×
            </button>
          </span>
        );
      })}
      <MaskMenu key={drawings?.find((d) => d.chain === null)?.id ?? ""} recipe={props.recipe} ready={props.ready} onChange={props.onMask} />
      <button ref={add} className="drawing-add" disabled={!props.ready} aria-haspopup="dialog" aria-expanded={adding} title="Keep this drawing as it is and draw another on the same page, with its own steps" onClick={() => setAdding(!adding)}>
        + Add a drawing
      </button>
      <Popover anchor={add} open={adding} onClose={() => setAdding(false)} label="Add a drawing">
        <div className="drawing-menu">
          <p className="hint">Another drawing of the same picture, on the same page. What you have now stays, and you can still change it.</p>
          <button onClick={() => pick("fresh")}>
            <strong>Start fresh</strong>
            <span>Just Ink density. Add steps with +, or pick a preset.</span>
          </button>
          <button onClick={() => pick("copy")}>
            <strong>Copy this drawing</strong>
            <span>The same steps, to change into something else.</span>
          </button>
          {project && saved.length > 0 && (
            <>
              <p className="hint">Or use a checkpoint's steps:</p>
              <ul>
                {saved.map((cp) => (
                  <li key={cp.id}>
                    <button onClick={() => pick(cp)} title={checkpointLabel(cp)}>
                      <CheckpointThumb project={project} id={cp.id} version={0} />
                      <span>{checkpointLabel(cp)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Popover>
    </div>
  );
}

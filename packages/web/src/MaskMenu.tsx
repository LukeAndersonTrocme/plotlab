import { useRef, useState } from "react";
import { maskParams, newMask, opposable, type Mask, type ParamDecl, type PlainMask, type Recipe } from "@plotlab/engine";
import { activeId, maskLabel } from "./drawings.ts";
import { ParamControl } from "./ParamControl.tsx";
import { Popover } from "./Popover.tsx";

const SIDES = [["←", 180, "left"], ["↑", 270, "top"], ["→", 0, "right"], ["↓", 90, "bottom"]] as const;

/** Where the drawing being worked on goes (ADR 0022): everywhere, a fade, by tone, or the opposite of another drawing. */
export function MaskMenu(props: { recipe: Recipe; ready: boolean; onChange: (mask: Mask | null, drag: boolean) => void }) {
  const { recipe, onChange } = props;
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  // Going back to a kind picks up its settings again, while the menu stays open.
  const last = useRef<Partial<Record<PlainMask["kind"], PlainMask>>>({});
  const m = recipe.mask ?? null;
  if (m && m.kind !== "opposite") last.current[m.kind] = m;
  const picture = recipe.input === "image";
  const others = opposable(recipe, activeId(recipe));
  const pick = (kind: PlainMask["kind"]) => onChange(last.current[kind] ?? newMask(kind), false);
  const kind = m?.kind ?? "none";
  return (
    <>
      <button ref={anchor} className={`mask-btn${m ? " on" : ""}`} disabled={!props.ready} aria-haspopup="dialog" aria-expanded={open} title="Where on the page this drawing goes" onClick={() => {
        if (!open) last.current = {};
        setOpen(!open);
      }}>
        Mask: {maskLabel(recipe)}
      </button>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} label="Mask" atLeft>
        <div className="mask-menu">
          <p className="hint">Where this drawing goes. In a fade, lines end at different places and dots get fewer.</p>
          <div className="seg" role="group" aria-label="Mask">
            <button aria-pressed={kind === "none"} onClick={() => onChange(null, false)}>Everywhere</button>
            <button aria-pressed={kind === "fade"} onClick={() => pick("fade")}>Fade</button>
            <button aria-pressed={kind === "tone"} disabled={!picture} title={picture ? undefined : "Needs a picture: this source is lines or layers"} onClick={() => pick("tone")}>By tone</button>
            {recipe.drawings && (
              <button aria-pressed={kind === "opposite"} disabled={!others.length} title={others.length ? "Only where another drawing's mask leaves it out" : "Give another drawing a mask first"} onClick={() => onChange({ kind: "opposite", of: others[0]!.id }, false)}>
                Opposite
              </button>
            )}
          </div>
          {m?.kind === "opposite" && (
            <label className="mask-of">
              Opposite of{" "}
              <select value={m.of} onChange={(e) => onChange({ kind: "opposite", of: e.target.value }, false)}>
                {!others.some((d) => d.id === m.of) && <option value={m.of}>{recipe.drawings?.find((d) => d.id === m.of)?.name ?? "(gone)"} (no mask)</option>}
                {others.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
          )}
          {m?.kind === "fade" && (
            <div className="seg mask-sides" role="group" aria-label="Stays on">
              {SIDES.map(([arrow, direction, side]) => (
                <button key={side} aria-label={`Stays on the ${side}`} title={`Stays on the ${side}`} aria-pressed={m.direction % 360 === direction} onClick={() => onChange({ ...m, direction }, false)}>
                  {arrow}
                </button>
              ))}
            </div>
          )}
          {m && m.kind !== "opposite" && (
            <>
              {Object.entries(maskParams(m.kind)).map(([name, decl]: [string, ParamDecl]) => {
                const set = (v: unknown, drag: boolean) => onChange({ ...m, [name]: v } as PlainMask, drag);
                const value = (m as unknown as Record<string, unknown>)[name];
                return <ParamControl key={name} name={`mask-${name}`} decl={decl} value={value} onDrag={(v) => set(v, true)} onCommit={(v) => set(v, false)} changed={value !== decl.default} onReset={() => set(decl.default, false)} />;
              })}
              {/* Only left over from a removed drawing this was the opposite of: otherwise the settings above say it. */}
              {m.invert && (
                <label className="check">
                  <input type="checkbox" checked={m.invert === true} onChange={(e) => {
                    const { invert: _i, ...rest } = m;
                    onChange((e.target.checked ? { ...rest, invert: true } : rest) as PlainMask, false);
                  }} />{" "}
                  The other way round
                </label>
              )}
            </>
          )}
        </div>
      </Popover>
    </>
  );
}

import { useState } from "react";
import { randomSeed, type NumberParam, type ParamDecl, type RangesValue, type TableColumn, type TableParam, type TableValue } from "@plotlab/engine";
import { ColourField } from "./ColourField.tsx";
import { RangesControl } from "./RangesControl.tsx";
import type { RangeFocus } from "./ranges.ts";
import { fromSlider, SLIDER_STEPS, toSlider, typedValue } from "./sliderScale.ts";

const UNIT: Record<string, string> = { mm: "mm", "%": "%", deg: "°", px: "px", s: "s", "": "" };

/**
 * One control generated from a param declaration. Numbers get a slider *and* a numeric
 * field (precise entry; friendlier on touch / Vision Pro).
 */
export function ParamControl(props: {
  name: string;
  decl: ParamDecl;
  value: unknown;
  onDrag: (v: unknown) => void;
  onCommit: (v: unknown) => void;
  /** Differs from its default (or, in a layer's view, is overridden for that layer). */
  changed?: boolean;
  /** Back to the default (or drop the layer's override). Also on double-click. */
  onReset?: () => void;
  /** Buttons under a text field (e.g. Suggest from picture). */
  actions?: Array<{ label: string; title: string; onClick: () => void; busy?: boolean }>;
  /** For a `ranges` param: the input's band tone ranges (numbers above the strip, snapping). */
  bands?: Array<{ lo: number; hi: number }>;
  /** For a `ranges` param: jump to a texture's settings in the card. */
  onShowSettings?: (value: string) => void;
  /** For a `ranges` param: the picked range, for the canvas to ring (#216). */
  onFocus?: (focus: RangeFocus | null) => void;
}) {
  const { name, decl: d, value } = props;
  const id = `p-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const reset = props.changed ? props.onReset : undefined;
  const label = <ParamLabel htmlFor={id} text={d.label} changed={props.changed} onReset={reset} />;
  if (d.type === "number" && d.seed) {
    return (
      <div className="param" data-param={name} title={d.help}>
        {label}
        <div className="param-row">
          <input
            id={id}
            className="num seed"
            type="number"
            min={d.min}
            max={d.max}
            step={1}
            value={value as number}
            onChange={(e) => e.target.value !== "" && props.onCommit(Math.round(Math.min(d.max, Math.max(d.min, Number(e.target.value)))))}
          />
          <button className="icon" title="New random variation" aria-label="Reroll seed" onClick={() => props.onCommit(randomSeed())}>
            🎲
          </button>
        </div>
      </div>
    );
  }
  if (d.type === "number") {
    const v = value as number;
    const log = d.scale === "log" && d.min > 0;
    const commit = (e: { target: EventTarget }) => props.onCommit(log ? fromSlider(d, Number((e.target as HTMLInputElement).value)) : Number((e.target as HTMLInputElement).value));
    return (
      <div className="param" data-param={name} title={d.help}>
        {label}
        <div className="param-row">
          {log ? (
            // Log slider: positions 0..SLIDER_STEPS map to values, so small values get room.
            <input
              id={id}
              type="range"
              min={0}
              max={SLIDER_STEPS}
              step={1}
              value={toSlider(d, v)}
              onChange={(e) => props.onDrag(fromSlider(d, Number(e.target.value)))}
              onDoubleClick={reset}
              onPointerUp={commit}
              onKeyDown={(e) => {
                // One arrow press = one step of the value (a slider position is finer than a step).
                const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
                if (dir === undefined) return;
                e.preventDefault();
                props.onCommit(fromSlider(d, toSlider(d, v + dir * (d.step ?? v * 0.05))));
              }}
            />
          ) : (
            <input
              id={id}
              type="range"
              min={d.min}
              max={d.max}
              step={d.step ?? "any"}
              value={v}
              onChange={(e) => props.onDrag(Number(e.target.value))}
              onDoubleClick={reset}
              onPointerUp={commit}
              onKeyUp={commit}
            />
          )}
          <NumberField decl={d} value={v} onCommit={props.onCommit} />
          <span className="unit">{UNIT[d.unit ?? ""] ?? d.unit}</span>
        </div>
      </div>
    );
  }
  if (d.type === "text" && d.colour) {
    return (
      <div className="param" data-param={name} title={d.help}>
        {label}
        <ColourField id={id} value={value as string} label={d.label} onCommit={props.onCommit} />
      </div>
    );
  }
  // The cell dither's card draws its own (CellPenControls.tsx): it needs the page's pens.
  if (d.type === "inks") return null;
  if (d.type === "text") {
    return (
      <div className="param" data-param={name} title={d.help}>
        {label}
        <input
          id={id}
          key={value as string}
          className="text"
          type="text"
          placeholder={d.placeholder}
          defaultValue={value as string}
          onBlur={(e) => props.onCommit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && props.onCommit((e.target as HTMLInputElement).value)}
        />
        {props.actions?.map((a) => (
          <button key={a.label} className="param-action" title={a.title} disabled={a.busy} onClick={a.onClick}>
            {a.label}
          </button>
        ))}
      </div>
    );
  }
  if (d.type === "table") return <TableControl name={name} decl={d} value={value as TableValue} onCommit={props.onCommit} label={label} />;
  if (d.type === "ranges")
    return (
      <RangesControl
        name={name}
        decl={d}
        value={value as RangesValue}
        bands={props.bands}
        onDrag={props.onDrag}
        onCommit={props.onCommit}
        onShowSettings={props.onShowSettings}
        onFocus={props.onFocus}
        label={label}
      />
    );
  if (d.type === "enum") {
    return (
      <div className="param" data-param={name} title={d.help}>
        {label}
        <select id={id} value={value as string} onChange={(e) => props.onCommit(e.target.value)}>
          {d.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div className="param param-bool" data-param={name} title={d.help}>
      <label>
        <input type="checkbox" checked={value as boolean} onChange={(e) => props.onCommit(e.target.checked)} /> {d.label}
      </label>
      {props.changed && <ChangedMark onReset={reset} />}
    </div>
  );
}

/**
 * The typed number beside a slider. What's being typed stays in the field until it's a
 * finished number inside the limits ("0." on the way to "0.3" isn't clamped away);
 * leaving the field or Enter clamps it to the limits.
 */
function NumberField(props: { decl: NumberParam; value: number; onCommit: (v: number) => void }) {
  const { decl: d } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const finish = (text: string) => {
    const v = typedValue(d, text, true);
    if (v !== null && v !== props.value) props.onCommit(v);
    setDraft(null);
  };
  return (
    <input
      className="num"
      type="number"
      min={d.min}
      max={d.max}
      step={d.step ?? "any"}
      value={draft ?? props.value}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = typedValue(d, e.target.value, false);
        if (v !== null && v !== props.value) props.onCommit(v);
      }}
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && finish((e.target as HTMLInputElement).value)}
    />
  );
}

/** The value a new row starts with in its first column. */
const firstCell = (c: TableColumn): number | string => (c.type === "choice" ? c.options[0]!.value : c.min);

/** Per-row overrides (e.g. one band's spacing). Blank cells use the step's other settings. */
function TableControl(props: { name: string; decl: TableParam; value: TableValue; onCommit: (v: unknown) => void; label: JSX.Element }) {
  const { decl: d } = props;
  const value = props.value ?? {};
  const rows = Object.keys(value).sort((a, b) => Number(a) - Number(b));
  const cols = Object.entries(d.columns);
  const setCell = (row: string, col: string, raw: string) => {
    const next = { ...value, [row]: { ...value[row] } };
    if (raw === "") delete next[row]![col];
    else next[row]![col] = d.columns[col]?.type === "choice" ? raw : Number(raw);
    if (!Object.keys(next[row]!).length) delete next[row];
    props.onCommit(next);
  };
  const nextRow = String(rows.length ? Math.max(...rows.map(Number)) + 1 : 1);
  return (
    <div className="param" data-param={props.name} title={d.help}>
      {props.label}
      {rows.length > 0 && (
        <table className="ptable">
          <thead>
            <tr>
              <th>{d.rowLabel}</th>
              {cols.map(([k, c]) => (
                <th key={k}>
                  {c.label}
                  {c.type !== "choice" && c.unit ? ` (${c.unit})` : ""}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <td>
                  <input
                    className="num tiny"
                    type="number"
                    min={1}
                    defaultValue={row}
                    onBlur={(e) => {
                      const to = String(Math.max(1, Math.round(Number(e.target.value) || 1)));
                      if (to === row || value[to]) return;
                      const { [row]: moved, ...rest } = value;
                      props.onCommit({ ...rest, [to]: moved });
                    }}
                  />
                </td>
                {cols.map(([k, c]) =>
                  c.type === "choice" ? (
                    <td key={k}>
                      <select className="tiny" aria-label={`${d.rowLabel} ${row} ${c.label}`} value={String(value[row]?.[k] ?? "")} onChange={(e) => setCell(row, k, e.target.value)}>
                        <option value="">–</option>
                        {c.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  ) : (
                  <td key={k}>
                    <input
                      className="num tiny"
                      type="number"
                      min={c.min}
                      max={c.max}
                      step={c.step ?? "any"}
                      placeholder="–"
                      defaultValue={value[row]?.[k] ?? ""}
                      onBlur={(e) => setCell(row, k, e.target.value)}
                    />
                  </td>
                  ),
                )}
                <td>
                  <button
                    className="icon"
                    aria-label={`Remove ${d.rowLabel} ${row} override`}
                    onClick={() => {
                      const { [row]: _, ...rest } = value;
                      props.onCommit(rest);
                    }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button onClick={() => props.onCommit({ ...value, [nextRow]: { [cols[0]![0]]: firstCell(cols[0]![1]) } })}>+ Override a {d.rowLabel.toLowerCase()}</button>
    </div>
  );
}

/** A param's label. Changed values get a dot and a ↺; double-clicking the label resets too. */
export function ParamLabel(props: { htmlFor?: string; text: string; changed?: boolean; onReset?: () => void }) {
  return (
    <div className="param-label">
      <label htmlFor={props.htmlFor} onDoubleClick={props.onReset} title={props.onReset ? "Double-click to reset" : undefined}>
        {props.text}
      </label>
      {props.changed && <ChangedMark onReset={props.onReset} />}
    </div>
  );
}

function ChangedMark(props: { onReset?: () => void }) {
  return (
    <>
      <span className="changed-dot" title="Changed from the default" aria-label="changed" />
      {props.onReset && (
        <button className="icon reset-one" title="Back to the default" aria-label="Reset to default" onClick={props.onReset}>
          ↺
        </button>
      )}
    </>
  );
}

import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import type { ChiselTip, Paper, PenFit, SwatchSheet } from "@plotlab/engine";
import { NEW_TIP } from "./ChiselTip.tsx";
import { ColourField } from "./ColourField.tsx";
import { download } from "./download.ts";
import { trapTab } from "./keys.ts";
import { editPen, forgetMeasurement, measuredOf, mergePens, newPenEntry, parsePenFile, parseWidthMm, penFile, scanLooksOld, solidColor, withMeasurement } from "./penLibrary.ts";
import type { PenEntry } from "./storage/index.ts";
import { MakeSheet, ReadScan } from "./SwatchSheetViews.tsx";

/**
 * A field that keeps its own draft, so "0." on the way to "0.4" is never saved. It hands over
 * what was typed on Enter or when it loses focus; the saved value then shows again, whether or
 * not the text was usable.
 */
function DraftField({ value, onCommit, ...rest }: { value: string; onCommit: (text: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [draft, setDraft] = useState<string | null>(null);
  const settle = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return <input {...rest} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={settle} onKeyDown={(e) => e.key === "Enter" && settle()} />;
}

function PenRow(props: { entry: PenEntry; onPage: boolean; onEdit: (v: Parameters<typeof editPen>[1]) => void; onAdd: () => void; onDelete: () => void; onForget: (paper: string) => void }) {
  const { pen } = props.entry, measured = measuredOf(props.entry);
  const [sure, setSure] = useState(false);
  const editTip = (v: Partial<ChiselTip>) => props.onEdit({ tip: { ...pen.tip!, ...v } });
  return (
    <div className="pen-row">
      <ColourField value={solidColor(props.entry)} label={`${pen.name} colour`} onCommit={(color) => props.onEdit({ color })} />
      <DraftField className="ink-name" value={pen.name} aria-label="Pen name" onCommit={(name) => props.onEdit({ name })} />
      <DraftField
        className="num"
        inputMode="decimal"
        value={String(pen.widthMm)}
        title={pen.tip ? "Thinnest line: along the tip's edge" : "Pen width"}
        aria-label={`${pen.name} pen width`}
        onCommit={(t) => {
          const widthMm = parseWidthMm(t);
          if (widthMm !== undefined) props.onEdit({ widthMm });
        }}
      />
      <span className="unit">mm</span>
      <button disabled={props.onPage} onClick={props.onAdd}>
        {props.onPage ? "On the page" : "Add to page"}
      </button>
      <button
        onBlur={() => setSure(false)}
        onClick={(e) => {
          // The second click of a double-click isn't an answer to the question.
          if (e.detail > 1) return;
          if (sure) props.onDelete();
          else setSure(true);
        }}
      >
        {sure ? "Delete for good?" : "Delete"}
      </button>
      <div className="pen-more">
        <DraftField className="pen-notes" value={pen.notes} placeholder="Notes, e.g. needs light pressure" aria-label="Notes" onCommit={(notes) => props.onEdit({ notes })} />
        <label className="toggle" title="A flat, broad tip held at a fixed angle: lines come out wide or thin depending on their direction.">
          <input type="checkbox" checked={!!pen.tip} onChange={(e) => props.onEdit({ tip: e.target.checked ? NEW_TIP : null })} /> Chisel tip
        </label>
        {pen.tip && (
          <>
            <span className="ink-tip">
              Tip width
              <DraftField
                className="num"
                inputMode="decimal"
                value={String(pen.tip.widthMm)}
                aria-label={`${pen.name} tip width`}
                onCommit={(t) => {
                  const n = Number(t.replace(",", "."));
                  if (Number.isFinite(n) && n > 0 && n <= 20) editTip({ widthMm: n });
                }}
              />
              <span className="unit">mm</span>
            </span>
            <span className="ink-tip">
              Tip angle
              <DraftField
                className="num"
                inputMode="decimal"
                value={String(pen.tip.angleDeg)}
                aria-label={`${pen.name} tip angle`}
                onCommit={(t) => {
                  const n = Number(t.replace(",", "."));
                  if (t.trim() !== "" && Number.isFinite(n)) editTip({ angleDeg: ((n % 180) + 180) % 180 });
                }}
              />
              <span className="unit">°</span>
            </span>
          </>
        )}
        {measured && (
          <span className="pen-measured">
            Measured on {measured.paper || "paper"}: <span className="pen-swatch" style={{ background: measured.solid }} />
            {measured.widthMm !== undefined && ` ${measured.widthMm.toFixed(2)} mm wide`}{" "}
            <button className="link" title="Remove this scan from the library. Drawings that already use it keep it." onClick={() => props.onForget(measured.paper)}>
              Forget
            </button>
            {scanLooksOld(props.entry) && <span className="hint warn"> This scan doesn't look like the pen as it is now. Forget it, or scan the pen again.</span>}
          </span>
        )}
      </div>
    </div>
  );
}

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** What an import did, leaving out what didn't happen. */
function importSummary(m: { added: number; updated: number; kept: number }): string {
  const parts = [m.added && `added ${plural(m.added, "pen")}`, m.updated && `updated ${m.updated}`, m.kept && `kept ${m.kept} of yours`].filter(Boolean).join(", ");
  return parts ? `${parts[0]!.toUpperCase()}${parts.slice(1)}.` : "The file has no pens.";
}

/** The pens you own (#221), as a modal like the keyboard shortcuts: same focus, Tab and Escape. */
export function PenLibraryDialog(props: {
  /** Rows keep this order, so the caller shouldn't re-sort while it is open. */
  pens: PenEntry[];
  /** Library ids of the pens already on the page. */
  onPage: ReadonlySet<string>;
  persistent: boolean;
  onAdd: (e: PenEntry) => void;
  /** Reject with an Error to show its message in the dialog. */
  onPut: (entries: PenEntry[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
  /** Something failed after the dialog closed (saving the field that was being typed in). */
  onLateError: (message: string) => void;
  /** For swatch sheets: the drawing's machine and paper size, the sheets made so far (newest first), and keeping new ones (false: only until a reload). */
  machine: string;
  paper: Paper;
  sheets: SwatchSheet[];
  onSheets: (made: SwatchSheet[]) => boolean;
  onCompare: (fits: PenFit[], ids: string[]) => Promise<string | null>;
}) {
  const [view, setView] = useState<"pens" | "make" | "scan">("pens");
  const dialog = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const open = useRef(true);
  const late = useRef(props.onLateError);
  late.current = props.onLateError;
  // The latest pens, for edits that land one right after the other (leaving one field for the next).
  const pens = useRef(props.pens);
  pens.current = props.pens;
  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    open.current = true;
    done.current?.focus();
    return () => {
      open.current = false;
      if (back?.isConnected) back.focus();
    };
  }, []);

  /** Measurements that would be lost; leaving them takes a second try. */
  const unsaved = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const show = (v: typeof view) => {
    if (unsaved.current && !leaving) return setLeaving(true);
    unsaved.current = false;
    setLeaving(false);
    // The button used goes away with its screen: keep the focus in here. Leaving a field saves it.
    dialog.current?.focus();
    setMessage("");
    setView(v);
  };
  const attempt = async (work: () => Promise<string>) => {
    try {
      setMessage(await work());
    } catch (e) {
      const said = e instanceof Error ? e.message : String(e);
      if (open.current) setMessage(said);
      else late.current(`Your pen library couldn't be saved. ${said}`);
    }
  };
  /** The button just used is about to be disabled or removed: keep the focus, and so Escape and Tab, in here. */
  const keepFocus = () => dialog.current?.focus();
  const put = (entries: PenEntry[]) => attempt(() => props.onPut(entries).then(() => ""));
  const edit = (id: string, v: Parameters<typeof editPen>[1]) => {
    const e = pens.current.find((x) => x.pen.id === id);
    if (!e) return;
    const next = editPen(e, v, Date.now());
    // Before React shows it: a second edit in the same moment must start from this one.
    pens.current = pens.current.map((x) => (x === e ? next : x));
    void put([next]);
  };
  const importFile = (f: File) =>
    attempt(async () => {
      const merged = mergePens(pens.current, parsePenFile(await f.text()));
      if (merged.put.length) await props.onPut(merged.put);
      return importSummary(merged);
    });
  /** Leaving the field first saves what is being typed in it. */
  const close = () => {
    if (document.activeElement instanceof HTMLElement && dialog.current?.contains(document.activeElement)) document.activeElement.blur();
    props.onClose();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (view === "pens") close();
      else show("pens");
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...(dialog.current?.querySelectorAll<HTMLElement | SVGElement>("button:not(:disabled), input:not(:disabled):not([hidden]), select, [tabindex='0']") ?? [])];
    const active = items.find((i) => i === document.activeElement) ?? null;
    const next = trapTab(items, active, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  const back = (
    <button className="pens-done" onClick={() => show("pens")}>
      {leaving ? "Leave without saving" : "Back to pens"}
    </button>
  );
  if (view !== "pens")
    return (
      // A stray click outside would lose the marked corners, so it doesn't close these.
      <div className="modal-bg">
        <div className={`modal pens-dialog${view === "scan" ? " scan" : ""}`} role="dialog" aria-modal="true" aria-label={view === "make" ? "Make a swatch sheet" : "Read a scan"} ref={dialog} tabIndex={-1} onKeyDown={onKey}>
          {view === "make" ? (
            <MakeSheet pens={props.pens} machine={props.machine} paper={props.paper} onMade={props.onSheets} back={back} />
          ) : (
            <ReadScan
              sheets={props.sheets}
              pens={props.pens}
              onCompare={props.onCompare}
              onSave={async (fits) => {
                const now = Date.now();
                const next = fits.flatMap((f) => pens.current.filter((e) => e.pen.id === f.pen.id).map((e) => withMeasurement(e, f.measured, now)));
                try {
                  await props.onPut(next);
                  return "";
                } catch (e) {
                  return e instanceof Error ? e.message : String(e);
                }
              }}
              onUnsaved={(u) => {
                unsaved.current = u;
                setLeaving(false);
              }}
              leaving={leaving}
              keepFocus={keepFocus}
              back={back}
            />
          )}
        </div>
      </div>
    );

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="modal pens-dialog" role="dialog" aria-modal="true" aria-label="Pen library" ref={dialog} tabIndex={-1} onKeyDown={onKey}>
        <h2>Pen library</h2>
        <p className="hint">The pens you own, kept for every project. A pen on the page is a copy, so changes here never change a drawing by themselves.</p>
        {!props.persistent && <p className="hint warn">This browser isn't saving anything, so your pens last until you reload. Export them to keep them.</p>}
        {props.pens.length === 0 && <p className="pens-empty">No pens yet. Add one, or save one from the page.</p>}
        {props.pens.map((e) => (
          <PenRow
            key={e.pen.id}
            entry={e}
            onPage={props.onPage.has(e.pen.id)}
            onEdit={(v) => edit(e.pen.id, v)}
            onAdd={() => {
              keepFocus();
              props.onAdd(pens.current.find((x) => x.pen.id === e.pen.id) ?? e);
            }}
            onDelete={() => {
              keepFocus();
              void attempt(() => props.onDelete(e.pen.id).then(() => ""));
            }}
            onForget={(paper) => {
              keepFocus();
              const now = pens.current.find((x) => x.pen.id === e.pen.id);
              if (now) void put([forgetMeasurement(now, paper, Date.now())]);
            }}
          />
        ))}
        <p className="pens-status" role="status">
          {message}
        </p>
        <div className="pens-sheet">
          <button disabled={!props.pens.some((e) => !e.pen.tip)} title="A page of test patches to plot and scan, so colours come from what your pens really do" onClick={() => show("make")}>
            Make a swatch sheet
          </button>
          <button disabled={props.pens.length === 0} title="Measure your pens from a scanned swatch sheet" onClick={() => show("scan")}>
            Read a scan
          </button>
        </div>
        <div className="pens-foot">
          <button onClick={() => void put([newPenEntry({ name: "New pen", color: "#1a1a1a", widthMm: 0.5 }, Date.now())])}>New pen</button>
          <button onClick={() => file.current?.click()}>Import</button>
          <button disabled={props.pens.length === 0} onClick={() => download("pens.json", penFile(props.pens), "application/json")}>
            Export
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importFile(f);
            }}
          />
          <button ref={done} className="pens-done" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

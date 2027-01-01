import { useEffect, useState } from "react";
import { inkFor, MARK_INSET_MM, retarget, screenAngle, type Ink, type LayerInfo, type Recipe, type Target, type TargetKind } from "@plotlab/engine";
import { builtinMachines } from "@plotlab/machines";
import { PAPERS } from "./defaults.ts";
import { dropInk } from "./cellPens.ts";
import { ChiselHelper, NEW_TIP, withTip } from "./ChiselTip.tsx";
import { differs, editInk, entryFromInk, findSame, measuredOf, newInkId, sameTip, solidColor, updateFromLibrary } from "./penLibrary.ts";
import type { PenEntry } from "./storage/index.ts";
import { fitsBed, maxMarginMm, paperName as namedPaper, parsePaperMm, PAPER_MM, TARGETS, withPaperSize } from "./setup.ts";


type PrintTarget = Extract<Target, { kind: "print" }>;
type PlotterTarget = Extract<Target, { kind: "plotter" }>;

/**
 * Time budget in minutes. Keeps its own draft text so partial input ("0", "0.") survives;
 * a valid positive number is committed as you type, an empty field clears the budget,
 * and anything else snaps back to the committed value on blur or Enter.
 */
function BudgetField(props: { budgetMin: number | undefined; onChange: (budgetMin: number | undefined) => void }) {
  const committed = props.budgetMin === undefined ? "" : String(props.budgetMin);
  const [draft, setDraft] = useState(committed);
  // Follow outside changes (undo, loading a recipe) unless the draft already means the same.
  useEffect(() => {
    setDraft((d) => (parseBudget(d) === props.budgetMin ? d : committed));
  }, [props.budgetMin, committed]);
  const settle = () => setDraft(committed);
  return (
    <div className="param">
      <label htmlFor="time-budget" title="Optional. The time readout warns when the estimate goes over, and says what to change. Nothing is changed for you.">
        Time budget
      </label>
      <div className="param-row">
        <input
          id="time-budget"
          className="num"
          type="text"
          inputMode="decimal"
          placeholder="none"
          value={draft}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const n = parseBudget(text);
            if (text.trim() === "") props.onChange(undefined);
            else if (n !== undefined && n !== props.budgetMin) props.onChange(n);
          }}
          onBlur={settle}
          onKeyDown={(e) => e.key === "Enter" && settle()}
        />
        <span className="unit">min</span>
      </div>
    </div>
  );
}

function parseBudget(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * One side of the paper in mm. Keeps its own draft so typing "27" on the way to "273" doesn't
 * resize the page; the size is committed on Enter or when the field loses focus, and anything
 * out of range snaps back. Only typing makes a draft, so a size changed elsewhere (the size
 * list, Portrait/Landscape, undo) is never overwritten by a stale one.
 */
function PaperSideField(props: { label: string; valueMm: number; onCommit: (mm: number) => void }) {
  // Null while not typing, so the field shows the paper's size and follows outside changes.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = parsePaperMm(draft);
    if (n !== undefined && n !== props.valueMm) props.onCommit(n);
    setDraft(null);
  };
  return (
    <input
      className="num"
      type="text"
      inputMode="decimal"
      aria-label={props.label}
      title={`${PAPER_MM.min}–${PAPER_MM.max} mm. Press Enter or click away to apply.`}
      value={draft ?? String(props.valueMm)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

const ANCHORS: Array<[number, number]> = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x): [number, number] => [x, y]));

/** What a page pen has to do with the library: nothing to say, an update, or a pen the library lacks. */
function InkLibrary(props: { ink: Ink; entry: PenEntry | undefined; onUpdate: (ink: Ink) => void; onSave: () => void }) {
  const { ink, entry } = props;
  if (!entry)
    return (
      <div className="ink-library">
        <button title="Keep this pen in your library, to use it in other projects" onClick={props.onSave}>
          Save to library
        </button>
      </div>
    );
  if (!differs(ink, entry)) return null;
  const measured = measuredOf(entry);
  const tip = sameTip(ink.tip, entry.pen.tip) ? "" : entry.pen.tip ? `, chisel tip ${entry.pen.tip.widthMm} mm at ${entry.pen.tip.angleDeg}°` : ", round tip";
  return (
    <div className="ink-library">
      <span>Differs from your library</span>
      <button onClick={() => props.onUpdate(updateFromLibrary(ink, entry))}>{`Update from library (${entry.pen.widthMm} mm, ${solidColor(entry)}${tip}${measured ? `, measured on ${measured.paper || "paper"}` : ""})`}</button>
    </div>
  );
}

/** A layer of cells already belongs to its pen: ticking pens in Cell dither is how to change it. */
function PenOfLayer(props: { ink: Ink | undefined }) {
  return (
    <span className="layer-own-ink" title="Cell dither chose this pen for these cells: tick other pens there">
      {props.ink && <span className="ink-dot" style={{ background: props.ink.color }} aria-hidden="true" />} {props.ink?.name ?? "This pen was removed"}
    </span>
  );
}

/**
 * Page mode (ADR 0005, 0007, 0008, 0011): paper and placement, inks (pens on a plotter)
 * and which layer uses which, the machine or output target, and print prep folded.
 */
export function PagePanel(props: {
  recipe: Recipe;
  onChange: (r: Recipe, proxy?: boolean) => void;
  /** Layers at the end of the chain (from the last run). */
  layers: LayerInfo[];
  working: { width: number; height: number; mmPerPx: number } | null;
  /** The pen library; null until it is read. */
  pens: PenEntry[] | null;
  onOpenPens: () => void;
  onSavePen: (e: PenEntry) => void;
}) {
  const { recipe: r, onChange } = props;
  const set = (patch: Partial<Recipe>, proxy = false) => onChange({ ...r, ...patch }, proxy);
  const setInk = (i: number, patch: Partial<Ink>, proxy = false) =>
    set({ inks: r.inks.map((ink, j) => (j === i ? editInk(ink, patch) : ink)) }, proxy);
  const setTarget = (kind: TargetKind) => set({ target: retarget(r.target, { kind }) });
  const paperName = namedPaper(r.paper) ?? "";
  const landscape = r.paper.widthMm > r.paper.heightMm;
  const orient = (wantLandscape: boolean) =>
    wantLandscape !== landscape && set({ paper: { widthMm: r.paper.heightMm, heightMm: r.paper.widthMm } });
  const machine = builtinMachines[r.machine];
  const plotter = r.target.kind === "plotter";

  return (
    <div className="project page-panel">
      <section className="panel-sec">
        <h3>Paper</h3>
        <div className="param-row">
          <select
            aria-label="Paper size"
            value={paperName}
            onChange={(e) => {
              const p = PAPERS[e.target.value]!;
              onChange(withPaperSize(r, landscape ? { widthMm: p.heightMm, heightMm: p.widthMm } : p));
            }}
          >
            {!paperName && <option value="">Custom</option>}
            {Object.keys(PAPERS).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <span className="seg" role="group" aria-label="Orientation">
            <button aria-pressed={!landscape} onClick={() => orient(false)}>
              Portrait
            </button>
            <button aria-pressed={landscape} onClick={() => orient(true)}>
              Landscape
            </button>
          </span>
        </div>
        <div className="param-row paper-size">
          <PaperSideField label="Paper width in mm" valueMm={r.paper.widthMm} onCommit={(w) => onChange(withPaperSize(r, { widthMm: w, heightMm: r.paper.heightMm }))} />
          <span className="unit">×</span>
          <PaperSideField label="Paper height in mm" valueMm={r.paper.heightMm} onCommit={(h) => onChange(withPaperSize(r, { widthMm: r.paper.widthMm, heightMm: h }))} />
          <span className="unit">mm</span>
        </div>
        <p className="hint">Width × height. Type any size for paper that isn't in the list.</p>
        <div className="param">
          <label>Margin</label>
          <div className="param-row">
            <input
              type="range"
              aria-label="Margin"
              min={0}
              max={maxMarginMm(r.paper)}
              step={1}
              value={r.layout.marginMm}
              onChange={(e) => set({ layout: { ...r.layout, marginMm: Number(e.target.value) } }, true)}
              onPointerUp={() => set({})}
            />
            <input className="num" type="number" min={0} aria-label="Margin in mm" value={r.layout.marginMm} onChange={(e) => set({ layout: { ...r.layout, marginMm: Math.max(0, Number(e.target.value)) } })} />
            <span className="unit">mm</span>
          </div>
        </div>
        <div className="param">
          <label title="Fit shows the whole image; Fill covers the area inside the margins and crops the rest.">Placement</label>
          <div className="param-row">
            <select value={r.layout.fit} onChange={(e) => set({ layout: { ...r.layout, fit: e.target.value as "fit" | "fill" } })}>
              <option value="fit">Fit (whole image)</option>
              <option value="fill">Fill (crop to margins)</option>
            </select>
            <div className="anchor" role="group" aria-label={r.layout.fit === "fit" ? "Where the image sits" : "Which part is kept"}>
              {ANCHORS.map(([x, y]) => (
                <button
                  key={`${x},${y}`}
                  className={r.layout.position[0] === x && r.layout.position[1] === y ? "on" : ""}
                  aria-label={`anchor ${x},${y}`}
                  onClick={() => set({ layout: { ...r.layout, position: [x, y] } })}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="param">
          <label title="How fine the image is sampled before the steps run. Automatic: half the narrowest ink for plotters and vectors, the DPI for images.">
            Working detail
          </label>
          <div className="param-row">
            <input
              className="num"
              type="number"
              min={0.01}
              max={5}
              step={0.01}
              placeholder="auto"
              value={r.workingMmPerPx ?? ""}
              onChange={(e) => set({ workingMmPerPx: e.target.value === "" || Number(e.target.value) <= 0 ? null : Number(e.target.value) })}
            />
            <span className="unit">mm/px</span>
            {r.workingMmPerPx !== null && <button onClick={() => set({ workingMmPerPx: null })}>Automatic</button>}
          </div>
          {props.working && (
            <p className="hint">
              Working at {props.working.mmPerPx.toFixed(3)} mm per pixel ({props.working.width} × {props.working.height} px)
            </p>
          )}
        </div>
      </section>

      <section className="panel-sec">
        <h3>{plotter ? "Pens" : "Inks"}</h3>
        {r.inks.map((ink, i) => (
          <div key={ink.id} className="ink-row">
            <input type="color" value={ink.color} aria-label={`${ink.name} colour`} onChange={(e) => setInk(i, { color: e.target.value }, true)} onBlur={() => set({})} />
            <input className="ink-name" value={ink.name} aria-label="Ink name" onChange={(e) => setInk(i, { name: e.target.value })} />
            <input
              className="num"
              type="number"
              min={0.05}
              max={10}
              step={0.05}
              value={ink.widthMm}
              title={ink.tip ? "Thinnest line: along the tip's edge" : plotter ? "Pen width" : "Line width"}
              aria-label={plotter ? `${ink.name} pen width` : `${ink.name} line width`}
              onChange={(e) => Number(e.target.value) > 0 && setInk(i, { widthMm: Number(e.target.value) })}
            />
            <span className="unit">mm</span>
            <select value={ink.mix} title="Multiply: overlapping inks darken like real ink. Normal: the top ink covers." onChange={(e) => setInk(i, { mix: e.target.value as Ink["mix"] })}>
              <option value="multiply">Multiply</option>
              <option value="normal">Normal</option>
            </select>
            <button
              className="icon"
              disabled={r.inks.length < 2}
              aria-label={`Remove ${ink.name}`}
              onClick={() => onChange(dropInk(r, ink.id))}
            >
              ✕
            </button>
            {r.target.kind === "print" && r.target.mode === "bitmap" && r.target.halftone && (
              <span className="ink-angle">
                Screen angle
                <input
                  className="num"
                  type="number"
                  min={0}
                  max={180}
                  step={7.5}
                  title="Screen angle. Different angles per ink keep the dot grids from beating against each other (moiré)."
                  aria-label={`${ink.name} screen angle`}
                  value={screenAngle(r.target.halftone, ink.id, i)}
                  onChange={(e) => {
                    const h = (r.target as PrintTarget).halftone!;
                    set({ target: { ...r.target, halftone: { ...h, angles: { ...h.angles, [ink.id]: Number(e.target.value) } } } as Target });
                  }}
                />
                <span className="unit">°</span>
              </span>
            )}
            {plotter && (
              <div className="ink-chisel">
                <label className="toggle" title="A flat, broad tip held at a fixed angle: lines come out wide or thin depending on their direction. Only the preview changes; the plot files are the same.">
                  <input type="checkbox" checked={!!ink.tip} onChange={(e) => set({ inks: r.inks.map((k, j) => (j === i ? editInk(k, { tip: e.target.checked ? NEW_TIP : null }) : k)) })} /> Chisel tip
                </label>
                {ink.tip && (
                  <>
                    <span className="ink-tip">
                      Tip width
                      <input
                        className="num"
                        type="number"
                        min={0.5}
                        max={20}
                        step={0.5}
                        value={ink.tip.widthMm}
                        aria-label={`${ink.name} tip width`}
                        onChange={(e) => Number(e.target.value) > 0 && setInk(i, { tip: { ...ink.tip!, widthMm: Number(e.target.value) } })}
                      />
                      <span className="unit">mm</span>
                    </span>
                    <span className="ink-tip">
                      Tip angle
                      <input
                        type="range"
                        min={0}
                        max={180}
                        step={1}
                        value={ink.tip.angleDeg}
                        aria-label={`${ink.name} tip angle slider`}
                        onChange={(e) => setInk(i, { tip: { ...ink.tip!, angleDeg: Number(e.target.value) } }, true)}
                        onPointerUp={() => set({})}
                        onKeyUp={() => set({})}
                      />
                      <input
                        className="num"
                        type="number"
                        min={0}
                        max={180}
                        step={5}
                        value={ink.tip.angleDeg}
                        aria-label={`${ink.name} tip angle`}
                        onChange={(e) => e.target.value !== "" && setInk(i, { tip: { ...ink.tip!, angleDeg: ((Number(e.target.value) % 180) + 180) % 180 } })}
                      />
                      <span className="unit">°</span>
                    </span>
                    <ChiselHelper tip={ink.tip} minWidthMm={ink.widthMm} color={ink.color} />
                  </>
                )}
              </div>
            )}
            {props.pens && (
              <InkLibrary
                ink={ink}
                entry={props.pens.find((e) => e.pen.id === ink.penId)}
                onUpdate={(next) => set({ inks: r.inks.map((k, j) => (j === i ? next : k)) })}
                onSave={() => {
                  const have = findSame(ink, props.pens!);
                  const e = have ?? entryFromInk(ink, Date.now());
                  setInk(i, { penId: e.pen.id });
                  if (!have) props.onSavePen(e);
                }}
              />
            )}
          </div>
        ))}
        <button disabled={!props.pens} title="Add a pen you own, or edit your pens" onClick={props.onOpenPens}>
          From library
        </button>{" "}
        <button onClick={() => set({ inks: [...r.inks, { id: newInkId(r.inks), name: `Ink ${r.inks.length + 1}`, color: "#2f5d8a", mix: "multiply", widthMm: r.inks[0]?.widthMm ?? 0.5 }] })}>
          {plotter ? "+ Add pen" : "+ Add ink"}
        </button>
        {props.layers.length > 0 && (
          <div className="param">
            <label>Which ink each layer uses</label>
            {r.drawings && <p className="hint">In “{r.drawings.find((d) => !d.chain)!.name}”. Each drawing picks its own pens: open another one in Design to choose its.</p>}
            {props.layers.map((l) => (
              <div key={l.id} className="param-row">
                <span className="layer-name">{l.name}</span>
                {l.inkId !== undefined ? (
                  <PenOfLayer ink={r.inks.find((k) => k.id === l.inkId)} />
                ) : l.ink ? (
                  <span className="layer-own-ink" title="This paint comes from the step's palette: change it there">
                    <span className="ink-dot" style={{ background: l.ink.color }} aria-hidden="true" /> {l.ink.name} ({l.ink.color})
                  </span>
                ) : (
                <select
                  value={inkFor(r, l.id).id}
                  aria-label={`Ink for ${l.name}`}
                  onChange={(e) => set({ layerInks: { ...r.layerInks, [l.id]: e.target.value } })}
                >
                  {r.inks.map((ink) => (
                    <option key={ink.id} value={ink.id}>
                      {ink.name}
                    </option>
                  ))}
                </select>
                )}
              </div>
            ))}
          </div>
        )}
        {plotter && r.inks.length > 1 && <p className="hint">Each pen is one pass. Change the order the pens plot in under Plot.</p>}
      </section>

      <section className="panel-sec">
        <h3>Machine</h3>
        <div className="target-grid" role="radiogroup" aria-label="Output target">
          {TARGETS.map((t) => (
            <button key={t.kind} role="radio" aria-checked={r.target.kind === t.kind} className={r.target.kind === t.kind ? "on" : ""} title={t.hint} onClick={() => setTarget(t.kind)}>
              {t.label}
            </button>
          ))}
        </div>
        <p className="hint">{TARGETS.find((t) => t.kind === r.target.kind)?.hint}</p>
        {plotter && (
          <div className="param">
            <label htmlFor="machine-profile" title="Speeds for the time estimate, and which file the machine takes (an HPGL machine adds an HPGL download).">
              Plotter
            </label>
            <div className="param-row">
              <select id="machine-profile" value={r.machine} onChange={(e) => set({ machine: e.target.value })}>
                {!(r.machine in builtinMachines) && <option value={r.machine}>{r.machine}</option>}
                {Object.values(builtinMachines).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            {machine && !fitsBed(r.paper, machine.bed) && (
              <p className="hint warn">
                This paper is bigger than the plotter can reach ({machine.bed.widthMm} × {machine.bed.heightMm} mm): only part of it can be drawn.
              </p>
            )}
          </div>
        )}
        {"dpi" in r.target && (
          <div className="param">
            <label>Resolution</label>
            <div className="param-row">
              <input
                className="num"
                type="number"
                min={30}
                max={2400}
                step={10}
                aria-label="Resolution in dpi"
                value={r.target.dpi}
                onChange={(e) => Number(e.target.value) > 0 && set({ target: { ...r.target, dpi: Number(e.target.value) } as Target })}
              />
              <span className="unit">dpi</span>
            </div>
          </div>
        )}
        {plotter && (
          <BudgetField
            budgetMin={(r.target as PlotterTarget).budgetMin}
            onChange={(budgetMin) => {
              const { budgetMin: _old, ...rest } = r.target as PlotterTarget;
              set({ target: budgetMin === undefined ? rest : { ...rest, budgetMin } });
            }}
          />
        )}
      </section>

      {(plotter || r.target.kind === "print") && (
        <details className="more panel-sec">
          <summary>Print prep</summary>
          {r.target.kind === "print" && (
            <>
              <div className="param">
                <label title="1-bit: each pixel is ink or no ink, which is what riso, screen and film need. Gray keeps density for processes that take it.">Plates</label>
                <div className="param-row">
                  <select value={r.target.mode} onChange={(e) => set({ target: { ...r.target, mode: e.target.value as "bitmap" | "gray" } as Target })}>
                    <option value="bitmap">1-bit (ink or no ink)</option>
                    <option value="gray">Gray (density)</option>
                  </select>
                </div>
              </div>
              {r.target.mode === "bitmap" && (
                <div className="param">
                  <label title="A grid of dots whose size follows the tone. Without it, tone is cut at 50%. Coarser screens (fewer lines per inch) are easier to print.">
                    <input
                      type="checkbox"
                      checked={r.target.halftone !== null}
                      onChange={(e) => set({ target: { ...r.target, halftone: e.target.checked ? { lpi: 45, angles: {} } : null } as Target })}
                    />{" "}
                    Halftone screen
                  </label>
                  {r.target.halftone && (
                    <div className="param-row">
                      <input
                        className="num"
                        type="number"
                        min={5}
                        max={200}
                        step={5}
                        aria-label="Halftone lines per inch"
                        value={r.target.halftone.lpi}
                        onChange={(e) => Number(e.target.value) > 0 && set({ target: { ...r.target, halftone: { ...(r.target as PrintTarget).halftone!, lpi: Number(e.target.value) } } as Target })}
                      />
                      <span className="unit">lines per inch; angle per ink under Inks</span>
                    </div>
                  )}
                </div>
              )}
              <label className="toggle" title="Ink areas clear and the rest black, for processes that expose through a negative.">
                <input type="checkbox" checked={r.target.negative} onChange={(e) => set({ target: { ...r.target, negative: e.target.checked } as Target })} /> Film negative
              </label>
            </>
          )}
          <label className="toggle" title="Flip left-right: for screens and plates printed face down, or transfers.">
            <input type="checkbox" checked={!!(r.target as PlotterTarget | PrintTarget).mirror} onChange={(e) => set({ target: { ...r.target, mirror: e.target.checked } as Target })} /> Mirror
          </label>
          <label className="toggle" title="Circle-and-cross marks at the middle of each edge, on every plate or pass, so the inks line up.">
            <input
              type="checkbox"
              checked={!!(r.target as PlotterTarget | PrintTarget).registration}
              onChange={(e) => set({ target: { ...r.target, registration: e.target.checked } as Target })}
            />{" "}
            Registration marks
          </label>
          {(r.target as PlotterTarget | PrintTarget).registration && r.layout.marginMm < MARK_INSET_MM * 2 && (
            <p className="hint">The marks sit {MARK_INSET_MM} mm from the paper edge; with a margin under {MARK_INSET_MM * 2} mm they may touch the art.</p>
          )}
        </details>
      )}
    </div>
  );
}

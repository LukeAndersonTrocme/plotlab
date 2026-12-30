import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cornersFit, FORMAT_LABEL, PENS_PER_SHEET, readSheet, scanPlace, type Corners, type Paper, type PenFit, type PenReading, type Position, type ScanPixels, type SheetReading, type SwatchSheet } from "@plotlab/engine";
import { PAPERS } from "./defaults.ts";
import { download } from "./download.ts";
import { solidColor } from "./penLibrary.ts";
import type { PenEntry } from "./storage/index.ts";
import { isoDate, makeSheets, readScan, scanPreview, sheetFile, sheetFormats, sheetPen } from "./swatchSheets.ts";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const Chip = (p: { color: string }) => <span className="pen-swatch" style={{ background: p.color }} />;

/** Pick pens and a paper, and download the page to plot. */
export function MakeSheet(props: { pens: PenEntry[]; machine: string; paper: Paper; onMade: (sheets: SwatchSheet[]) => boolean; back: ReactNode }) {
  const round = props.pens.filter((e) => !e.pen.tip), chisels = props.pens.length - round.length;
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set(round.map((e) => e.pen.id)));
  const [paper, setPaper] = useState("");
  const short = Math.min(props.paper.widthMm, props.paper.heightMm);
  const [size, setSize] = useState(Math.abs(short - PAPERS.Letter!.widthMm) < 0.5 ? "Letter" : "A4");
  const [message, setMessage] = useState("");
  const last = useRef<{ key: string; sheets: SwatchSheet[]; kept: boolean } | null>(null);
  const chosen = round.filter((e) => ticked.has(e.pen.id)), sheets = Math.ceil(chosen.length / PENS_PER_SHEET);
  const get = (format: ReturnType<typeof sheetFormats>[number]) => {
    try {
      // Another format of the same sheet is the same sheet.
      const now = new Date(), key = JSON.stringify([chosen.map(sheetPen), paper.trim(), size, isoDate(now)]);
      if (last.current?.key !== key) {
        const sheets = makeSheets(chosen, paper, PAPERS[size]!, now);
        last.current = { key, sheets, kept: props.onMade(sheets) };
      }
      const { sheets: made, kept } = last.current, f = sheetFile(made, format, props.machine);
      download(f.name, f.data, f.type);
      setMessage(`Saved ${f.name}. Plot it at full size, let it dry, scan it, then come back to Read a scan.${kept ? "" : " This browser isn't keeping the sheet, so read the scan before you reload."}`);
    } catch (e) {
      setMessage(said(e));
    }
  };
  return (
    <>
      <h2>Make a swatch sheet</h2>
      <p className="hint">One page of test patches, drawn by your own pens. Scan it, and the drawing's colours can be worked out from what your pens really do on this paper.</p>
      <label className="sheet-field">
        Paper's name
        <input value={paper} placeholder="e.g. Bristol 250 g" maxLength={40} onChange={(e) => setPaper(e.target.value)} />
      </label>
      <label className="sheet-field">
        Size
        <select value={size} onChange={(e) => setSize(e.target.value)}>
          <option>A4</option>
          <option>Letter</option>
        </select>
      </label>
      <fieldset className="sheet-pens">
        <legend>Pens to draw</legend>
        {round.map((e) => (
          <label key={e.pen.id} className="pen-tick">
            <input
              type="checkbox"
              checked={ticked.has(e.pen.id)}
              onChange={(x) => {
                const next = new Set(ticked);
                if (x.target.checked) next.add(e.pen.id);
                else next.delete(e.pen.id);
                setTicked(next);
              }}
            />
            <Chip color={solidColor(e)} /> {e.pen.name} <span className="pen-tick-note">{e.pen.widthMm} mm</span>
          </label>
        ))}
      </fieldset>
      {chisels > 0 && <p className="hint">Chisel pens can't be on a sheet: their lines change width with direction.</p>}
      {sheets > 1 && <p className="hint">That is {sheets} pages, {PENS_PER_SHEET} pens on each.</p>}
      {!paper.trim() && <p className="hint">Type the paper's name first. The scan is kept under it.</p>}
      <p className="pens-status" role="status">
        {message}
      </p>
      <div className="pens-foot">
        {sheetFormats(props.machine).map((f) => (
          <button key={f} disabled={chosen.length === 0 || !paper.trim()} onClick={() => get(f)}>
            Download {FORMAT_LABEL[f]}
          </button>
        ))}
        {props.back}
      </div>
    </>
  );
}

const CORNERS = ["top left cross, beside the paper's name", "top right cross", "bottom right cross", "bottom left cross"];
const CORNER_NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"];
/** Starts with what is printed on it. */
const sheetName = (s: SwatchSheet) => `${s.code}: ${s.paper}, ${s.date}, ${s.rows[0]!.pen.name}${s.rows.length > 1 ? ` and ${s.rows.length - 1} more` : ""}`;

/** Where the marks would be if the scan were exactly the page: a start for the arrow keys. */
function guessCorners(scan: ScanPixels, s: SwatchSheet): Position[] {
  const k = Math.min(scan.width / s.page.widthMm, scan.height / s.page.heightMm);
  return s.marks.map(([x, y]) => [x * k, y * k]);
}

/** The scan with its corner marks: click to place them, then drag or nudge with the arrow keys. */
function ScanPicture(props: { scan: ScanPixels; sheet: SwatchSheet; corners: Position[]; onMove: (c: Position[], done: boolean) => void }) {
  const { scan, sheet, corners } = props;
  const canvas = useRef<HTMLCanvasElement>(null), svg = useRef<SVGSVGElement>(null), held = useRef<number | null>(null);
  const preview = useMemo(() => scanPreview(scan), [scan]);
  useEffect(() => canvas.current!.getContext("2d")!.putImageData(preview, 0, 0), [preview]);
  const at = (e: { clientX: number; clientY: number }): Position => {
    const b = svg.current!.getBoundingClientRect();
    const inside = (v: number, most: number) => Math.min(most, Math.max(0, v));
    return [inside(((e.clientX - b.left) / b.width) * scan.width, scan.width), inside(((e.clientY - b.top) / b.height) * scan.height, scan.height)];
  };
  const put = (i: number, p: Position, done: boolean) => props.onMove(corners.map((c, j) => (j === i ? p : c)), done);
  const nudge = (e: KeyboardEvent, i: number) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by) return;
    e.preventDefault();
    const k = e.shiftKey ? 20 : 2, c = corners[i]!;
    put(i, [Math.min(scan.width, Math.max(0, c[0] + by[0]! * k)), Math.min(scan.height, Math.max(0, c[1] + by[1]! * k))], true);
  };
  const release = (e: PointerEvent) => {
    if (held.current === null) return;
    put(held.current, at(e), true);
    held.current = null;
  };
  const r = Math.max(scan.width, scan.height) / 110, edge = (sheet.patchMm - sheet.cropMm) / 2;
  const place = corners.length === 4 ? scanPlace(sheet, corners as Corners) : null;
  const patches = sheet.rows.flatMap((row) => [row.solid, ...row.lines.map((l) => l.at), row.bare]);
  const fit = place && cornersFit(sheet, corners as Corners);
  return (
    <div className="scan-stage" style={{ aspectRatio: `${scan.width} / ${scan.height}` }}>
      <canvas ref={canvas} width={preview.width} height={preview.height} />
      <svg
        ref={svg}
        viewBox={`0 0 ${scan.width} ${scan.height}`}
        role="group"
        aria-label="The scan"
        onPointerDown={(e) => {
          if (e.button !== 0 || corners.length >= 4) return;
          props.onMove([...corners, at(e)], true);
        }}
      >
        {place && patches.map((p, i) => (
          <polygon key={i} className={fit ? "scan-box" : "scan-box off"} points={[[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => place([p[0] + edge + x! * sheet.cropMm, p[1] + edge + y! * sheet.cropMm]).join(",")).join(" ")} />
        ))}
        {corners.map(([x, y], i) => (
          <g
            key={i}
            className="scan-corner"
            tabIndex={0}
            role="button"
            aria-label={`${CORNER_NAMES[i]} corner: drag it, or use the arrow keys`}
            onKeyDown={(e) => nudge(e, i)}
            onPointerDown={(e) => {
              e.stopPropagation();
              held.current = i;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => held.current === i && put(i, at(e), false)}
            onPointerUp={release}
            onPointerCancel={release}
          >
            <circle cx={x} cy={y} r={r} />
            <path d={`M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`} />
          </g>
        ))}
      </svg>
    </div>
  );
}

const percent = (miss: number) => (miss < 0.005 ? "under 1%" : `${Math.round(miss * 100)}%`);
const verdict = (miss: number) => (miss <= 0.03 ? "close" : miss <= 0.08 ? "a little off" : "off");

function PenResult(props: { fit: PenReading; paper: string; state: "saved" | "skipped" | undefined; inLibrary: boolean; onSave: () => void; onSkip: () => void }) {
  const { pen, measured: m, check, noWidth, doubt } = props.fit;
  const used = check?.[m.method];
  const why = { "too-alike": "The pen and the paper are too alike to measure a line width. The colours can still be saved.", filled: "Its lines touch even 3 mm apart, so no line width could be measured.", "no-lines": "No lines were found in its patches. Did the pen skip?" };
  return (
    <div className={`scan-pen${props.state === "skipped" ? " skipped" : ""}`}>
      <strong>
        {pen.name} on {props.paper}
      </strong>
      <div>
        Solid <Chip color={m.solid} />
        {m.widthMm !== undefined && (
          <>
            {" "}
            · Drawn width {m.widthMm.toFixed(2)} mm (the pen says {pen.widthMm})
          </>
        )}
      </div>
      {doubt === "no-ink" && <div className="hint warn">There is no ink in its solid patch, so there is nothing to save. Did the pen run dry?</div>}
      {doubt === "other-colour" && (
        <div className="hint warn">
          This isn't close to the colour in your library <Chip color={pen.color} />. Is this the right sheet, and was this pen in the holder?
        </div>
      )}
      {!doubt && noWidth && <div className="hint">{why[noWidth]}</div>}
      {check && used && (
        <>
          <div>
            Check at 1.2 mm: scanned <Chip color={check.scanned} /> predicted <Chip color={used.color} /> {verdict(used.miss)}
          </div>
          <div className="hint" title="The difference in light, where 100% is black against white">
            {check.width && <>By line width: {percent(check.width.miss)} off{m.method === "width" ? " (used)" : ""}. </>}
            {check.between && <>Between the swatches: {percent(check.between.miss)} off{m.method === "between" ? " (used)" : ""}.</>}
          </div>
        </>
      )}
      <div className="scan-pen-buttons">
        {doubt === "no-ink" ? null : props.inLibrary ? (
          <>
            <button disabled={props.state === "saved"} onClick={props.onSave}>
              {props.state === "saved" ? "Saved" : "Save"}
            </button>
            {props.state !== "saved" && <button onClick={props.onSkip}>{props.state === "skipped" ? "Don't skip" : "Skip"}</button>}
          </>
        ) : (
          <span className="hint">This pen is no longer in your library.</span>
        )}
      </div>
    </div>
  );
}

/** Open a scan of a sheet, mark its corners, look at what was measured, and save it. */
export function ReadScan(props: {
  sheets: SwatchSheet[];
  pens: PenEntry[];
  /** Resolves to a message on failure, or "" when saved. */
  onSave: (fits: PenReading[]) => Promise<string>;
  /** Whether the two ways of predicting would change what Suggest picks. */
  onCompare: (fits: PenFit[], ids: string[]) => Promise<string | null>;
  /** Whether there are measurements that leaving would lose. */
  onUnsaved: (unsaved: boolean) => void;
  /** Someone tried to leave with some unsaved. */
  leaving: boolean;
  /** Call before the button in use goes away, so the focus stays in the dialog. */
  keepFocus: () => void;
  back: ReactNode;
}) {
  const [id, setId] = useState(props.sheets[0]?.id ?? "");
  const sheet = props.sheets.find((s) => s.id === id);
  const [scan, setScan] = useState<ScanPixels | null>(null);
  const [jpeg, setJpeg] = useState(false);
  const [corners, setCorners] = useState<Position[]>([]);
  const [settled, setSettled] = useState<Position[]>([]);
  const [state, setState] = useState<Record<string, "saved" | "skipped">>({});
  const [message, setMessage] = useState("");
  const [compared, setCompared] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null), asked = useRef(0);
  const start = (c: Position[], done = true) => {
    setCorners(c);
    if (!done) return;
    setSettled(c);
    setState({});
    setMessage("");
  };
  const open = async (f: File) => {
    const mine = ++asked.current;
    setScan(null);
    start([]);
    setMessage("Opening the scan…");
    try {
      const pixels = await readScan(f);
      if (mine !== asked.current) return;
      setJpeg(f.type === "image/jpeg");
      setScan(pixels);
      setMessage("");
    } catch (e) {
      if (mine === asked.current) setMessage(said(e));
    }
  };
  const result = useMemo((): { reading?: SheetReading; error?: string } => {
    if (!scan || !sheet || settled.length < 4) return {};
    if (!cornersFit(sheet, settled as Corners)) return { error: "These four points don't have the sheet's shape. Drag each one onto the middle of its cross, or start again." };
    try {
      return { reading: readSheet(scan, sheet, settled as Corners) };
    } catch (e) {
      return { error: said(e) };
    }
  }, [scan, sheet, settled]);
  const { reading, error } = result;
  const compare = useRef(props.onCompare);
  compare.current = props.onCompare;
  useEffect(() => {
    let live = true;
    setCompared(null);
    // An extra: when it can't be worked out, there is nothing to say.
    if (reading) compare.current(reading.pens, reading.pens.map((p) => p.pen.id)).then((t) => live && setCompared(t), () => {});
    return () => void (live = false);
  }, [reading]);

  const owned = (id: string) => props.pens.some((e) => e.pen.id === id);
  const left = reading?.pens.filter((p) => p.doubt !== "no-ink" && owned(p.pen.id) && !state[p.pen.id]) ?? [];
  /** What nothing is odd about: the others are saved one by one, on purpose. */
  const sure = left.filter((p) => !p.doubt && p.noWidth !== "no-lines" && p.noWidth !== "too-alike");
  const unsaved = useRef(props.onUnsaved);
  unsaved.current = props.onUnsaved;
  useEffect(() => unsaved.current(left.length > 0), [left.length]);
  const save = async (fits: PenReading[]) => {
    props.keepFocus();
    const failed = await props.onSave(fits);
    if (!failed) setState((s) => ({ ...s, ...Object.fromEntries(fits.map((f) => [f.pen.id, "saved" as const])) }));
    setMessage(failed || `Saved ${fits.map((f) => f.pen.name).join(", ")}. A pen already on the page keeps its old colours until you update it from the library.`);
  };
  const next = corners.length < 4 ? `Click the middle of the ${CORNERS[corners.length]}.` : "The boxes should sit inside the patches. If they don't, drag a corner.";
  return (
    <>
      <h2>Read a scan</h2>
      {props.sheets.length === 0 ? (
        <p className="hint">No swatch sheet has been made in this browser yet. Make one, plot it and scan it, then come back here.</p>
      ) : (
        <>
          <p className="hint">Scan in colour at 300 dpi or more, as PNG or TIFF, with the scanner's automatic corrections off.</p>
          <label className="sheet-field">
            Sheet
            <select
              value={id}
              onChange={(e) => {
                setId(e.target.value);
                start([]);
              }}
            >
              {props.sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {sheetName(s)}
                </option>
              ))}
            </select>
            <button onClick={() => file.current?.click()}>{scan ? "Open another scan" : "Open the scan"}</button>
          </label>
          <input
            ref={file}
            type="file"
            accept="image/png,image/tiff,image/jpeg,.tif,.tiff"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void open(f);
            }}
          />
        </>
      )}
      {scan && sheet && (
        <>
          {jpeg && <p className="hint">This is a JPEG, which blurs fine lines a little. PNG or TIFF measures better.</p>}
          <p className="scan-next" role="status">
            {error ?? next}{" "}
            {corners.length > 0 ? (
              <button
                onClick={() => {
                  props.keepFocus();
                  start([]);
                }}
              >
                Start again
              </button>
            ) : (
              <button
                title="Puts all four corners about where they should be. Then drag them, or use Tab and the arrow keys."
                onClick={() => {
                  props.keepFocus();
                  start(guessCorners(scan, sheet));
                }}
              >
                Place them for me
              </button>
            )}
          </p>
          <ScanPicture scan={scan} sheet={sheet} corners={corners} onMove={start} />
        </>
      )}
      {reading && sheet && (
        <div className="scan-results">
          {reading.warnings.map((w) => (
            <p key={w} className="hint warn">
              {w}
            </p>
          ))}
          <p>
            Bare paper <Chip color={reading.paperColor} />
          </p>
          {reading.pens.map((p) => (
            <PenResult
              key={p.pen.id}
              fit={p}
              paper={sheet.paper}
              state={state[p.pen.id]}
              inLibrary={owned(p.pen.id)}
              onSave={() => void save([p])}
              onSkip={() =>
                setState((s) => {
                  const { [p.pen.id]: was, ...rest } = s;
                  return was ? rest : { ...rest, [p.pen.id]: "skipped" };
                })
              }
            />
          ))}
          {compared && <p className="hint">{compared}</p>}
        </div>
      )}
      <p className="pens-status" role="status">
        {props.leaving ? "These measurements aren't saved yet. Leave anyway?" : message}
      </p>
      <div className="pens-foot">
        {sure.length > 1 && <button onClick={() => void save(sure)}>{sure.length === left.length ? `Save all ${sure.length}` : `Save the ${sure.length} clear ones`}</button>}
        {props.back}
      </div>
    </>
  );
}

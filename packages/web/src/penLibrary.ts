import { fitPen, otherColour, parseColor, readTip, type ChiselTip, type Ink, type MeasuredPen } from "@plotlab/engine";
import { withTip } from "./ChiselTip.tsx";
import type { PenEntry, Swatch } from "./storage/index.ts";

/**
 * The pen library (#221): the pens you own, kept across projects. A pen on the page is a copy
 * that names its library pen (`Ink.penId`); nothing here changes a recipe by itself.
 * Pure functions: `storage/` keeps the pens, `PenLibraryDialog` shows them.
 */

/** The widest line the width fields take, as on the page. */
export const MAX_WIDTH_MM = 10;

const hex6 = (color: string): string | undefined => {
  const rgb = parseColor(color);
  return rgb ? `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}` : undefined;
};
const colorOf = (color: string) => hex6(color) ?? "#000000";
const nameOf = (name: string) => name.trim() || "Pen";

export function newPenEntry(v: { name: string; color: string; widthMm: number; notes?: string; tip?: ChiselTip; id?: string }, now: number): PenEntry {
  const id = v.id ?? crypto.randomUUID();
  return {
    pen: { id, name: nameOf(v.name), widthMm: v.widthMm, notes: v.notes ?? "", ...(v.tip && { tip: v.tip }), updatedAt: now },
    swatches: [{ id: crypto.randomUUID(), penId: id, paper: "", mark: "solid", color: colorOf(v.color), source: "typed" }],
  };
}

const isSolid = (s: Swatch) => s.mark === "solid";

/** The colour typed for the pen; a file may hold only a scanned one. */
const typedSolid = (e: PenEntry) => e.swatches.find((s) => isSolid(s) && s.source === "typed");

export function solidColor(e: PenEntry): string {
  return (typedSolid(e) ?? e.swatches.find(isSolid))?.color ?? "#000000";
}

/** What the latest scan says about this pen. Worked out from its swatches, so an exported library carries it. */
export function measuredOf(e: PenEntry): MeasuredPen | undefined {
  const solid = e.swatches.find((s) => s.source === "measured" && isSolid(s) && s.paperColor);
  if (!solid) return undefined;
  const lines = e.swatches.filter((s) => s.source === "measured" && s.mark === "lines" && s.paper === solid.paper).map((s) => ({ spacingMm: s.spacingMm!, color: s.color }));
  return fitPen({ paper: solid.paper, paperColor: solid.paperColor!, solid: solid.color, lines }).measured;
}

/** The pen was edited until its scan can hardly be of it any more: another colour, or half or twice the width. */
export function scanLooksOld(e: PenEntry): boolean {
  const m = measuredOf(e);
  if (!m) return false;
  const k = (m.widthMm ?? e.pen.widthMm) / e.pen.widthMm;
  return otherColour(m.solid, solidColor(e)) || k > 2 || k < 0.5;
}

const measuredSwatches = (penId: string, m: MeasuredPen): Swatch[] => {
  const of = (v: Pick<Swatch, "mark" | "color" | "spacingMm">): Swatch => ({ id: crypto.randomUUID(), penId, paper: m.paper, ...v, source: "measured" });
  return [{ ...of({ mark: "solid", color: m.solid }), paperColor: m.paperColor }, ...m.lines.map((l) => of({ mark: "lines", spacingMm: l.spacingMm, color: l.color }))];
};

const measuredOn = (paper: string) => (s: Swatch) => s.source === "measured" && s.paper === paper;

/** With a scan's swatches in place of earlier ones on the same paper. The latest scan comes first; typed colours stay. */
export function withMeasurement(e: PenEntry, m: MeasuredPen, now: number): PenEntry {
  const typed = e.swatches.filter((s) => s.source === "typed"), older = e.swatches.filter((s) => s.source === "measured" && !measuredOn(m.paper)(s));
  return { pen: { ...e.pen, updatedAt: now }, swatches: [...typed, ...measuredSwatches(e.pen.id, m), ...older] };
}

/** Without what was measured on this paper. */
export function forgetMeasurement(e: PenEntry, paper: string, now: number): PenEntry {
  const swatches = e.swatches.filter((s) => !measuredOn(paper)(s));
  // A pen always keeps a colour.
  return { pen: { ...e.pen, updatedAt: now }, swatches: swatches.some(isSolid) ? swatches : [{ id: crypto.randomUUID(), penId: e.pen.id, paper: "", mark: "solid", color: solidColor(e), source: "typed" }, ...swatches] };
}

/** With a new solid colour, name, width, notes or tip (null = round), stamped `now`. */
export function editPen(e: PenEntry, v: Partial<{ name: string; color: string; widthMm: number; notes: string; tip: ChiselTip | null }>, now: number): PenEntry {
  const { tip: had, ...round } = e.pen;
  const tip = v.tip === undefined ? had : v.tip;
  const typed = typedSolid(e);
  return {
    pen: {
      ...round,
      ...(v.name !== undefined && { name: nameOf(v.name) }),
      ...(v.widthMm !== undefined && { widthMm: v.widthMm }),
      ...(v.notes !== undefined && { notes: v.notes }),
      ...(tip && { tip }),
      updatedAt: now,
    },
    swatches:
      v.color === undefined
        ? e.swatches
        : typed
          ? e.swatches.map((s) => (s === typed ? { ...s, color: colorOf(v.color!) } : s))
          : [{ id: crypto.randomUUID(), penId: e.pen.id, paper: "", mark: "solid", color: colorOf(v.color), source: "typed" }, ...e.swatches],
  };
}

let inkCounter = 0;
export function newInkId(inks: Ink[]): string {
  let id: string;
  do id = `ink-${inks.length + 1 + inkCounter++}`;
  while (inks.some((i) => i.id === id));
  return id;
}

/** The page's pens with this library pen added; the same array when it is already there. */
export function addToPage(inks: Ink[], e: PenEntry): Ink[] {
  if (inks.some((i) => i.penId === e.pen.id)) return inks;
  const { id: penId, name, widthMm, tip } = e.pen, measured = measuredOf(e);
  return [...inks, { id: newInkId(inks), name, color: solidColor(e), mix: "multiply", widthMm, ...(tip && { tip }), penId, ...(measured && { measured }) }];
}

/** Uses the ink's own `penId` when it has one, so a shared recipe's link starts working. */
export function entryFromInk(ink: Ink, now: number): PenEntry {
  const e = newPenEntry({ name: ink.name, color: ink.color, widthMm: ink.widthMm, ...(ink.tip && { tip: ink.tip }), ...(ink.penId && { id: ink.penId }) }, now);
  return ink.measured ? withMeasurement(e, ink.measured, now) : e;
}

/** A page pen with another colour, width or tip isn't the pen that was scanned any more, so its measurement goes. */
export function editInk(ink: Ink, { tip, ...patch }: Partial<Omit<Ink, "tip">> & { tip?: ChiselTip | null }): Ink {
  const { measured, ...next } = tip === undefined ? { ...ink, ...patch } : withTip({ ...ink, ...patch }, tip);
  const same = next.color === ink.color && next.widthMm === ink.widthMm && sameTip(next.tip, ink.tip);
  return measured && same ? { ...next, measured } : next;
}

/** Colour, width, tip or measurement differ (the name and mix don't count). */
export function differs(ink: Ink, e: PenEntry): boolean {
  return colorOf(ink.color) !== solidColor(e) || ink.widthMm !== e.pen.widthMm || !sameTip(ink.tip, e.pen.tip) || !sameMeasured(ink.measured, measuredOf(e));
}

/** The library pen with this ink's name, colour, width and tip: saving the ink again links to it instead of adding a twin. */
export function findSame(ink: Ink, pens: PenEntry[]): PenEntry | undefined {
  return pens.find((e) => e.pen.name === nameOf(ink.name) && !differs(ink, e));
}

export function sameTip(a: ChiselTip | undefined, b: ChiselTip | undefined): boolean {
  return a?.widthMm === b?.widthMm && a?.angleDeg === b?.angleDeg;
}

function sameMeasured(a: MeasuredPen | undefined, b: MeasuredPen | undefined): boolean {
  const key = (m: MeasuredPen | undefined) => m && JSON.stringify([m.paper, m.paperColor, m.solid, m.widthMm, m.method, m.lines.map((l) => [l.spacingMm, l.color])]);
  return key(a) === key(b);
}

/** The ink with the library's colour, width, tip and measurement. */
export function updateFromLibrary(ink: Ink, e: PenEntry): Ink {
  const { measured: _old, ...rest } = ink, measured = measuredOf(e);
  return withTip({ ...rest, color: solidColor(e), widthMm: e.pen.widthMm, ...(measured && { measured }) }, e.pen.tip ?? null);
}

/** A usable width in mm from typed text (a decimal comma too), or undefined. */
export function parseWidthMm(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= MAX_WIDTH_MM ? n : undefined;
}

const FILE_KIND = "pens";
const FILE_VERSION = 1;

export function penFile(entries: PenEntry[]): string {
  return JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, pens: entries }, null, 2) + "\n";
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const text = (v: unknown): v is string => typeof v === "string" && v !== "";
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Throws an Error with a plain message; never returns part of a file. */
export function parsePenFile(content: string): PenEntry[] {
  let file: Raw = {};
  try {
    file = obj(JSON.parse(content));
  } catch {
    /* said below */
  }
  if (file.kind !== FILE_KIND || typeof file.version !== "number") throw new Error("This isn't a pen library file.");
  if (file.version > FILE_VERSION) throw new Error("This pen library was saved by a newer version. Reload the page to update, then import it again.");
  if (!Array.isArray(file.pens)) throw new Error("This isn't a pen library file.");
  const entries = file.pens.map(readEntry);
  const seen = new Set<string>();
  for (const { pen } of entries) {
    if (seen.has(pen.id)) throw new Error(`“${pen.name}” is in the file twice. Nothing was imported.`);
    seen.add(pen.id);
  }
  return entries;
}

function readEntry(v: unknown, i: number): PenEntry {
  const pen = obj(obj(v).pen), rawSwatches = obj(v).swatches;
  const label = text(pen.name) ? `“${pen.name}”` : `Pen ${i + 1}`;
  const bad = (what: string) => new Error(`${label} ${what}. Nothing was imported.`);
  if (!text(pen.id)) throw bad("has no id");
  if (!positive(pen.widthMm)) throw bad("has no usable width");
  const tip = readTip(pen.tip);
  const swatches = (Array.isArray(rawSwatches) ? rawSwatches : []).map((x): Swatch => {
    const s = obj(x), color = typeof s.color === "string" ? hex6(s.color) : undefined;
    const lines = s.mark === "lines";
    if (!text(s.id) || s.penId !== pen.id || !color || (!lines && s.mark !== "solid") || (lines && !positive(s.spacingMm))) throw bad("has a damaged swatch");
    return {
      id: s.id,
      penId: s.penId as string,
      paper: typeof s.paper === "string" ? s.paper : "",
      mark: lines ? "lines" : "solid",
      ...(lines && { spacingMm: s.spacingMm as number }),
      color,
      source: s.source === "measured" ? "measured" : "typed",
      ...(s.source === "measured" && typeof s.paperColor === "string" && hex6(s.paperColor) && { paperColor: hex6(s.paperColor)! }),
    };
  });
  if (!swatches.some(isSolid)) throw bad("has no colour");
  return {
    pen: {
      id: pen.id,
      name: nameOf(typeof pen.name === "string" ? pen.name : ""),
      widthMm: pen.widthMm,
      notes: typeof pen.notes === "string" ? pen.notes : "",
      ...(tip && { tip }),
      updatedAt: typeof pen.updatedAt === "number" && Number.isFinite(pen.updatedAt) ? pen.updatedAt : 0,
    },
    swatches,
  };
}

/** What to store to bring `theirs` in: new pens, and those edited later than ours. Our scans on papers theirs lacks are kept. */
export function mergePens(ours: PenEntry[], theirs: PenEntry[]): { put: PenEntry[]; added: number; updated: number; kept: number } {
  const have = new Map(ours.map((e) => [e.pen.id, e]));
  const out = { put: [] as PenEntry[], added: 0, updated: 0, kept: 0 };
  for (const e of theirs) {
    const mine = have.get(e.pen.id);
    if (mine !== undefined && mine.pen.updatedAt >= e.pen.updatedAt) {
      out.kept++;
      continue;
    }
    if (mine === undefined) out.added++;
    else out.updated++;
    const scans = mine?.swatches.filter((s) => s.source === "measured" && !e.swatches.some(measuredOn(s.paper))) ?? [];
    out.put.push(scans.length ? { ...e, swatches: [...e.swatches, ...scans] } : e);
  }
  return out;
}

import { decodeTiffSource, exportFormats, exportOutput, isTiff, sheetPlot, swatchSheets, zipFiles, type ExportFile, type ExportFormat, type Paper, type ScanPixels, type SheetPen, type SwatchSheet } from "@plotlab/engine";
import { builtinMachines, exportDevice } from "@plotlab/machines";
import { defaultRecipe } from "./defaults.ts";
import type { KeyValue } from "./storage/open.ts";
import type { PenEntry } from "./storage/index.ts";
import { solidColor } from "./penLibrary.ts";

/** Swatch sheets (#221) around the engine's: what to plot, which sheets were made, and reading a scan file. */

const KEY = "plotlab:swatch-sheets", MOST = 20;

/** The sheets made in this browser, newest first. One that can't be read is skipped. */
export function recentSheets(ls: KeyValue | undefined): SwatchSheet[] {
  try {
    const all: unknown = JSON.parse(ls?.getItem(KEY) ?? "[]");
    return Array.isArray(all) ? all.filter((s): s is SwatchSheet => Array.isArray(s?.marks) && s.marks.length === 4 && Array.isArray(s.rows) && s.rows.length > 0 && typeof s.id === "string" && typeof s.code === "string") : [];
  } catch {
    return [];
  }
}

/** False when the browser didn't keep it, so its scan can only be read before a reload. */
export function rememberSheets(ls: KeyValue | undefined, sheets: SwatchSheet[]): boolean {
  try {
    if (!ls) return false;
    ls.setItem(KEY, JSON.stringify([...sheets, ...recentSheets(ls).filter((s) => !sheets.some((n) => n.id === s.id))].slice(0, MOST)));
    return true;
  } catch {
    return false;
  }
}

export const sheetPen = (e: PenEntry): SheetPen => ({ id: e.pen.id, name: e.pen.name, color: solidColor(e), widthMm: e.pen.widthMm });

/** Local date as YYYY-MM-DD. */
export const isoDate = (d: Date): string => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

export const makeSheets = (pens: PenEntry[], paper: string, page: Paper, now: Date): SwatchSheet[] =>
  swatchSheets({ id: String(now.getTime()), code: Math.floor(now.getTime() / 1000).toString(36).slice(-4).toUpperCase(), pens: pens.map(sheetPen), paper: paper.trim(), date: isoDate(now), page });

/** The formats this machine takes, its own first. */
export const sheetFormats = (machine: string): ExportFormat[] => exportFormats({ kind: "plotter" }, exportDevice(builtinMachines[machine]));

/** The sheets as one download, a .zip when there are several files (one per pen for HPGL). */
export function sheetFile(sheets: SwatchSheet[], format: ExportFormat, machine: string): ExportFile {
  const slug = sheets[0]!.paper.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const stem = ["swatches", slug, sheets[0]!.date].filter(Boolean).join("-");
  const files = sheets.flatMap((s) => {
    const plot = sheetPlot(s), recipe = { ...defaultRecipe(), paper: s.page, inks: plot.layers.map((l) => l.ink), machine, steps: [] };
    return exportOutput(plot, plot, recipe, format, sheets.length > 1 ? `${stem}-sheet-${s.sheet}` : stem, exportDevice(builtinMachines[machine])).files;
  });
  return files.length === 1 ? files[0]! : { name: `${stem}.zip`, type: "application/zip", data: zipFiles(files) };
}

/** A scan as pixels: TIFF as the engine reads it (one page), anything else as the browser does. */
export async function readScan(file: File): Promise<ScanPixels> {
  if (isTiff(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
    const src = decodeTiffSource(new Uint8Array(await file.arrayBuffer()));
    if ("kind" in src) throw new Error("This TIFF has several pages. Scan the sheet as a single page.");
    return src;
  }
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("This file couldn't be read as a picture. Scan to PNG or TIFF.");
  });
  try {
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d", { willReadFrequently: true });
    if (!g) throw new Error();
    // A see-through scan is on white, as it looks on screen.
    g.fillStyle = "#fff";
    g.fillRect(0, 0, bmp.width, bmp.height);
    g.drawImage(bmp, 0, 0);
    return { width: bmp.width, height: bmp.height, channels: 4, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
  } catch {
    throw new Error("This scan is too big to open here. 300 dpi is enough.");
  } finally {
    bmp.close();
  }
}

/** A smaller copy to click on: each pixel averages the block it stands for. */
export function scanPreview(s: ScanPixels, maxSide = 1800): ImageData {
  const f = Math.max(1, Math.ceil(Math.max(s.width, s.height) / maxSide)), w = Math.floor(s.width / f), h = Math.floor(s.height / f);
  const out = new ImageData(w, h), scale = (s.data instanceof Float32Array ? 255 : 1) / (f * f);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        const ch = s.channels === 1 ? 0 : k;
        let sum = 0;
        for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) sum += s.data[((y * f + j) * s.width + x * f + i) * s.channels + ch]!;
        out.data[(y * w + x) * 4 + k] = sum * scale;
      }
      out.data[(y * w + x) * 4 + 3] = 255;
    }
  }
  return out;
}

import { describeEntry, enterAt, sourceLabel, sourceStage, type ExportFile, type ExportFormat, type Pipeline, type Recipe, type Source, type StepRegistry } from "@plotlab/engine";
import { exportRun } from "./exportRun.ts";

/** The images a batch takes, by type and by extension. Open is looser: it takes any image/*. */
export const BATCH_ACCEPT = "image/png,image/jpeg,image/webp,image/tiff,.tif,.tiff,.svg,image/svg+xml";

const TYPES = new Set(BATCH_ACCEPT.split(",").filter((t) => t.includes("/")));
const EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".svg"]);

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
};

/** The images among some files, in the CLI's order; hidden files vanish, other files are counted. */
export function pickImages<F extends { name: string; type: string }>(files: F[]): { images: F[]; leftOut: number } {
  const images: F[] = [];
  let leftOut = 0;
  for (const f of files) {
    if (f.name.startsWith(".")) continue;
    if (TYPES.has(f.type) || EXTENSIONS.has(extensionOf(f.name))) images.push(f);
    else leftOut++;
  }
  images.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { images, leftOut };
}

/** The name to show for a picked file: its path when it came from a folder, so same-named pictures can be told apart. */
export const shownName = (f: File): string => f.webkitRelativePath || f.name;

/** A file name without its last extension. */
export function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/** Stems no two of which are the same, whatever the case: later repeats get -2, -3, ... */
export function uniqueStems(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const stem = stemOf(name);
    let out = stem;
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${stem}-${n}`;
    used.add(out.toLowerCase());
    return out;
  });
}

/** Where an image's files go in the zip: at the root when it is one file, else in a folder. */
export function zipEntries(stem: string, files: ExportFile[]): Array<{ path: string; data: Uint8Array | string }> {
  return files.map((f) => ({ path: files.length === 1 ? f.name : `${stem}/${f.name}`, data: f.data }));
}

/** Titles of the switched-on steps that take a long time, in recipe order, in every drawing on the page. */
export function slowSteps(recipe: Recipe, registry: StepRegistry): string[] {
  const titles: string[] = [];
  const chains = recipe.drawings?.filter((d) => !d.hidden).map((d) => d.chain?.steps ?? recipe.steps) ?? [recipe.steps];
  for (const s of chains.flat()) {
    const def = registry.get(s.step);
    if (s.enabled === false || def?.cost !== "on-demand" || titles.includes(def.title)) continue;
    titles.push(def.title);
  }
  return titles;
}

export function slowWarning(titles: string[]): string | null {
  if (titles.length === 0) return null;
  const list = titles.length < 2 ? titles.join("") : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
  return `This recipe has ${titles.length === 1 ? "a slow step" : "slow steps"} (${list}). Each image may take a few minutes.`;
}

/** How long is left, from how long the finished images took; `remaining` includes the current image. */
export function timeLeft(finishedMs: number[], remaining: number, currentMs: number): string | null {
  if (finishedMs.length === 0) return null;
  const mean = finishedMs.reduce((a, b) => a + b, 0) / finishedMs.length;
  const left = Math.max(0, mean * remaining - currentMs);
  if (left < 60_000) return "less than a minute left";
  // Round to whole minutes first, so "60 min" and "1 h 60 min" can't appear.
  const min = Math.round(left / 60_000);
  if (min < 60) return `about ${min} min left`;
  return `about ${Math.floor(min / 60)} h ${min % 60} min left`;
}

export type BatchImageResult = { ok: true; entries: Array<{ path: string; data: Uint8Array | string }>; notes: string[] } | { ok: false; reason: string };

/** One image of a batch: enter the recipe at the image's stage, run, export. */
export async function batchImage(
  pipeline: Pipeline,
  source: Source,
  o: { key: string; name: string; stem: string; recipe: Recipe; format: ExportFormat; registry: StepRegistry; onProgress?: (index: number, fraction: number) => void },
): Promise<BatchImageResult> {
  try {
    pipeline.reset();
    const stage = sourceStage(source);
    const entry = enterAt(o.recipe, stage, o.registry);
    const note = describeEntry(sourceLabel(o.name, source), stage, entry);
    if (entry.issues.length) return { ok: false, reason: note! };
    const { files, notes, warnings } = await exportRun(pipeline, source, o.key, entry.recipe, o.format, o.stem, o.onProgress);
    return { ok: true, entries: zipEntries(o.stem, files), notes: [...(note ? [note] : []), ...warnings, ...notes] };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  } finally {
    // Don't hold this image's results while the next one is read.
    pipeline.reset();
  }
}

import { Pipeline, type ExportFormat, type Recipe, type Source, type StepRegistry } from "@plotlab/engine";
import { batchImage, uniqueStems } from "./batch.ts";
import type { FromBatch } from "./batchProtocol.ts";
import { BatchZip, type ZipLimits } from "./batchZip.ts";

export const batchZipName = (format: ExportFormat): string => `batch-${format}.zip`;

/** Run the recipe on each file in turn, one image in memory at a time, streaming the results into a zip. `names` are what notes call the files. */
export async function runBatch<F extends { name: string }>(
  files: F[],
  names: string[],
  recipe: Recipe,
  format: ExportFormat,
  deps: { decode: (f: F, warn: (m: string) => void) => Promise<Source>; post: (m: FromBatch) => void; now: () => number; registry: StepRegistry; zipLimits?: Partial<ZipLimits> },
): Promise<{ zip: Blob; done: number; skipped: number; hasNotes: boolean }> {
  const zip = new BatchZip(deps.zipLimits);
  const pipeline = new Pipeline(deps.registry);
  const stems = uniqueStems(files.map((f) => f.name));
  const lines: string[] = [];
  let done = 0;
  let skipped = 0;

  for (let index = 0; index < files.length; index++) {
    const file = files[index]!;
    const name = names[index]!;
    const notes: string[] = [];
    const started = deps.now();
    deps.post({ type: "image-start", index });
    let reason: string | null = null;
    let source: Source | null = null;
    try {
      source = await deps.decode(file, (m) => notes.push(m));
    } catch (e) {
      reason = `couldn't read it (${e instanceof Error ? e.message : String(e)})`;
    }
    if (source) {
      const r = await batchImage(pipeline, source, {
        key: `batch:${index}`,
        name,
        stem: stems[index]!,
        recipe,
        format,
        registry: deps.registry,
        onProgress: (step, fraction) => deps.post({ type: "progress", index, step, fraction }),
      });
      source = null;
      if (r.ok) {
        for (const e of r.entries) zip.add(e.path, e.data);
        notes.push(...r.notes);
      } else reason = r.reason;
    }
    if (reason === null) done++;
    else {
      skipped++;
      notes.push(`skipped: ${reason}`);
    }
    for (const n of new Set(notes)) lines.push(`${name}: ${n}`);
    zip.flush();
    deps.post({ type: "image-done", index, ms: deps.now() - started, skipped: reason });
  }

  zip.add("recipe.json", JSON.stringify(recipe, null, 2) + "\n");
  if (lines.length) zip.add("notes.txt", lines.join("\n") + "\n");
  return { zip: zip.finish(), done, skipped, hasNotes: lines.length > 0 };
}

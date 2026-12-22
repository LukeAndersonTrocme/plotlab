import { Pipeline, type ExportFormat, type Recipe, type Source, type StepRegistry } from "@plotlab/engine";
import { batchImage, uniqueStems } from "./batch.ts";
import type { FromBatch } from "./batchProtocol.ts";
import { BatchZip } from "./batchZip.ts";

export const batchZipName = (format: ExportFormat): string => `batch-${format}.zip`;

/** Run the recipe on each file in turn, one image in memory at a time, streaming the results into a zip. */
export async function runBatch<F extends { name: string }>(
  files: F[],
  recipe: Recipe,
  format: ExportFormat,
  deps: { decode: (f: F) => Promise<Source>; post: (m: FromBatch) => void; now: () => number; registry: StepRegistry },
): Promise<{ zip: Blob; done: number; skipped: number }> {
  const zip = new BatchZip();
  const pipeline = new Pipeline(deps.registry);
  const stems = uniqueStems(files.map((f) => f.name));
  const lines: string[] = [];
  let done = 0;
  let skipped = 0;

  for (let index = 0; index < files.length; index++) {
    const file = files[index]!;
    const name = file.name;
    const started = deps.now();
    deps.post({ type: "image-start", index });
    let reason: string | null = null;
    let source: Source | null = null;
    try {
      source = await deps.decode(file);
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
        for (const n of r.notes) lines.push(`${name}: ${n}`);
      } else reason = r.reason;
    }
    if (reason === null) done++;
    else {
      skipped++;
      lines.push(`${name}: skipped: ${reason}`);
    }
    zip.flush();
    deps.post({ type: "image-done", index, ms: deps.now() - started, skipped: reason });
  }

  zip.add("recipe.json", JSON.stringify(recipe, null, 2) + "\n");
  if (lines.length) zip.add("notes.txt", lines.join("\n") + "\n");
  return { zip: zip.finish(), done, skipped };
}

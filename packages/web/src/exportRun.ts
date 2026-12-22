import { exportOutput, stepWarningLines, type ExportFormat, type ExportResult, type Pipeline, type Recipe, type Source } from "@plotlab/engine";
import { builtinMachines, exportDevice } from "@plotlab/machines";

/**
 * Run the recipe on a source and export it. The one place that does this, so an export from
 * the editor and an export from a batch write the same bytes. `warnings` are what the run and
 * its steps reported, as lines; `notes` are the export's own.
 */
export async function exportRun(
  pipeline: Pipeline,
  source: Source,
  sourceKey: string,
  recipe: Recipe,
  format: ExportFormat,
  stem: string,
  onProgress?: (index: number, fraction: number) => void,
): Promise<ExportResult & { warnings: string[] }> {
  const { output, plot, results, warnings } = await pipeline.run(source, recipe, { sourceKey, runOnDemand: true, onProgress });
  const exported = exportOutput(output, plot, recipe, format, stem, exportDevice(builtinMachines[recipe.machine]));
  return { ...exported, warnings: [...warnings, ...stepWarningLines(results, pipeline.registry)] };
}

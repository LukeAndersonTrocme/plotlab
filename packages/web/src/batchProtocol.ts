import type { ExportFormat, Recipe } from "@plotlab/engine";

/** What the page tells the batch worker. */
export type ToBatch = { type: "start"; recipe: Recipe; format: ExportFormat; files: File[] };

/** What the batch worker tells the page. */
export type FromBatch =
  | { type: "image-start"; index: number }
  | { type: "progress"; index: number; step: number; fraction: number }
  | { type: "image-done"; index: number; ms: number; skipped: string | null }
  | { type: "done"; zip: Blob; name: string; done: number; skipped: number }
  | { type: "failed"; message: string };

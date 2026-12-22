import type { ExportFormat, Recipe } from "@plotlab/engine";

/** What the page tells the batch worker. `names` are the files' names as shown, sent apart because a File may lose its folder path on the way. */
export type ToBatch = { type: "start"; recipe: Recipe; format: ExportFormat; files: File[]; names: string[] };

/** What the batch worker tells the page. */
export type FromBatch =
  | { type: "image-start"; index: number }
  | { type: "progress"; index: number; step: number; fraction: number }
  | { type: "image-done"; index: number; ms: number; skipped: string | null }
  | { type: "done"; zip: Blob; name: string; done: number; skipped: number; hasNotes: boolean }
  | { type: "failed"; message: string };

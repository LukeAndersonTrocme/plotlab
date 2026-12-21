import type { EstimateDetails } from "./setup.ts";

export interface CanvasNotice {
  key: string;
  text: string;
  kind: "alert" | "warning" | "notice";
  dismissable: boolean;
}

/** What the one notice line over the canvas shows, most urgent first. Within budget is not a notice (it lives in the setup popover). */
export function canvasNotices(input: { budget: EstimateDetails["budget"]; warnings: string[]; notLines: string | null; notice: string | null }): CanvasNotice[] {
  const out: CanvasNotice[] = [];
  if (input.budget?.over) out.push({ key: "budget", text: `⚠ Over budget: ${input.budget.message}`, kind: "alert", dismissable: false });
  const seen = new Set<string>();
  for (const w of input.warnings) {
    if (seen.has(w)) continue;
    seen.add(w);
    out.push({ key: `w:${w}`, text: w, kind: "warning", dismissable: false });
  }
  if (input.notLines) out.push({ key: "notlines", text: input.notLines, kind: "warning", dismissable: false });
  if (input.notice) out.push({ key: "notice", text: input.notice, kind: "notice", dismissable: true });
  return out;
}

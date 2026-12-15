import { defineStep, featurePaths, toPlot, type Plot } from "@plotlab/engine";
import { orderPaths, singleStroke } from "./sort.ts";
import type { RouteStats } from "./route.ts";

export { orderPaths, singleStroke, travelLength } from "./sort.ts";
import { help } from "../help.generated.ts";

const plural = (k: number, one: string, many: string) => `${k.toLocaleString("en-US")} ${k === 1 ? one : many}`;

/** The step note when the one-line route's polish runs out of time. */
function stoppedNote(layer: string, seconds: number, left: RouteStats): string {
  return `${layer}: polish stopped at ${seconds} s with ${plural(left.crossings, "crossing", "crossings")} left `
    + `(line ${(left.lengthMm / 1000).toFixed(1)} m, longest pen move ${left.longestMm.toFixed(1)} mm). `
    + `A longer 'Polish for up to' finishes it.`;
}

export const order = defineStep({
  id: "order",
  version: 4,
  title: "Stroke order",
  summary: "Order each pass's strokes so the pen travels less between them.",
  input: "geometry",
  output: "plot",
  cost: "on-demand",
  params: {
    method: {
      type: "enum",
      label: "Order",
      help: "Nearest-first saves travel. 'As traced' keeps the order the strokes were made. 'Single stroke' joins everything in each pass into one continuous line, without lifting the pen.",
      options: [
        { value: "nearest", label: "Nearest first" },
        { value: "as-traced", label: "As traced" },
        { value: "single", label: "Single stroke (one line)" },
      ],
      default: "nearest",
    },
    allowReverse: {
      type: "boolean",
      label: "Allow reversing strokes",
      help: "Let the pen draw a stroke from either end if that's closer.",
      default: true,
      visibleWhen: { param: "method", equals: ["nearest"] },
    },
    improve: {
      type: "boolean",
      label: "Polish the order",
      help: "After nearest-first, look across the whole page for shorter pen-up moves, reordering strokes and drawing some backwards (2-opt). Needs reversing allowed.",
      default: true,
      visibleWhen: { param: "method", equals: ["nearest"] },
    },
    polish: {
      type: "number",
      label: "Polish for up to",
      help: "How long to keep improving the line before drawing it as it is. Big pictures may need longer to remove every crossing; the card says if it stopped early.",
      min: 0.5,
      max: 10,
      step: 0.5,
      default: 2,
      unit: "s",
      visibleWhen: { param: "method", equals: ["single"] },
    },
  },
  help: help.order ?? "",
  run(geo, p, ctx): Plot {
    const L = geo.layers.length;
    const paths = geo.layers.map((l, li) => {
      const ps = l.features.features.flatMap(featurePaths);
      if (p.method === "single") {
        return singleStroke(ps, {
          budgetMs: p.polish * 1000,
          progress: ctx.progress && ((f) => ctx.progress!((li + f) / L)),
          stopped: (left) => ctx.warn?.(stoppedNote(l.name, p.polish, left)),
        });
      }
      return p.method === "nearest" ? orderPaths(ps, { allowReverse: p.allowReverse, improve: p.improve }) : ps;
    });
    return toPlot(geo, ctx, paths);
  },
  migrate: (params, from) => {
    const method = params.method ?? "nearest";
    // Nearest first polishes only when strokes may be reversed and the polish is on (both default on).
    const polished = method === "nearest" && params.allowReverse !== false && params.improve !== false;
    const notes = [
      from < 2 ? "Adds 'Polish the order' (2-opt), on by default." : "",
      method === "single" && from < 3 ? "Single stroke now routes dots without long jumps or crossings, so this one-line drawing changes." : "",
      method === "single" && from < 4 ? "Single stroke through lines (not dots) now looks across the whole page for shorter joins, so the line changes." : "",
      polished ? "Nearest first now looks across the whole page for shorter pen-up moves, so the strokes are drawn in a different order (the drawing looks the same)." : "",
    ].filter(Boolean);
    return { params: { polish: 2, ...params }, note: notes.length ? notes.join(" ") : "The order of this drawing is the same." };
  },
});

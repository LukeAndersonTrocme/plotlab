import type { Plot } from "./types.ts";

/**
 * Which way a plotter axis runs on the paper. "+x" = left to right, "-x" = right to left,
 * "+y" = top to bottom (plotlab's own y), "-y" = bottom to top.
 */
export type PaperAxis = "+x" | "-x" | "+y" | "-y";

/** How a plotter that speaks HPGL sees the paper. Lives in the machine profile. */
export interface HpglSetup {
  /** Plotter units per mm; standard HPGL is 40 (0.025 mm). */
  unitsPerMm: number;
  /** Where the plotter's own X and Y axes point on the paper. Measured from the paper edge they start at. */
  axes: { x: PaperAxis; y: PaperAxis };
  /** Pen speed sent as VS, cm/s. Leave out to use the speed set on the machine. */
  speedCmS?: number;
}

/** Textbook HPGL: origin at the paper's bottom-left, X to the right, Y up. */
export const DEFAULT_HPGL: HpglSetup = { unitsPerMm: 40, axes: { x: "+x", y: "-y" } };

/** One pass as an HPGL file. */
export interface HpglFile {
  /** The pass's ink name, for the file name. */
  pass: string;
  text: string;
}

/** Points per PD command: some firmware has a short command buffer. */
const PD_CHUNK = 64;

/**
 * The plot as HPGL, one file per pass: the pen is changed by hand between files.
 * Coordinates are whole plotter units, never negative for points on the paper.
 */
export function plotToHpgl(plot: Plot, setup: HpglSetup): HpglFile[] {
  const { x: ax, y: ay } = setup.axes;
  if (ax[1] === ay[1]) throw new Error(`HPGL axes must use both paper axes (got X ${ax}, Y ${ay})`);
  const { widthMm: w, heightMm: h } = plot.paper;
  const along = (axis: PaperAxis, px: number, py: number) => {
    const v = axis[1] === "x" ? px : py;
    const size = axis[1] === "x" ? w : h;
    return axis[0] === "+" ? v : size - v;
  };
  const u = (mm: number) => Math.round(mm * setup.unitsPerMm);
  const pt = (p: readonly number[]) => `${u(along(ax, p[0]!, p[1]!))},${u(along(ay, p[0]!, p[1]!))}`;
  return plot.layers.map((layer) => {
    const out = ["IN", "SP1"];
    if (setup.speedCmS !== undefined) out.push(`VS${setup.speedCmS}`);
    for (const path of layer.paths) {
      if (path.length === 0) continue;
      out.push(`PU${pt(path[0]!)}`);
      const rest = path.length === 1 ? [path[0]!] : path.slice(1);
      for (let i = 0; i < rest.length; i += PD_CHUNK) out.push(`PD${rest.slice(i, i + PD_CHUNK).map(pt).join(",")}`);
    }
    out.push("PU");
    return { pass: layer.ink.name, text: out.map((c) => `${c};\n`).join("") };
  });
}

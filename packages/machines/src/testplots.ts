import { plotToHpgl, type HpglSetup, type Ink, type Plot, type Position } from "@plotlab/engine";

/**
 * Small plots for trying a machine profile on the real machine: which way the axes run,
 * scale, corners (pen offset), speed and a real drawing. All on A4 portrait, one pen.
 */
export interface TestPlot {
  /** File stem, numbered in test order. */
  name: string;
  /** What it checks, one line. */
  checks: string;
  plot: Plot;
  /** One speed (cm/s) per pass, for the speed ladder; otherwise the machine's own speed. */
  speedsCmS?: number[];
}

export const TEST_PAPER = { widthMm: 210, heightMm: 297 };
const pen: Ink = { id: "pen", name: "Pen", color: "#000000", mix: "normal", widthMm: 0.5 };

function plotOf(passes: Position[][][]): Plot {
  return {
    kind: "plot",
    paper: TEST_PAPER,
    layers: passes.map((paths, i) => ({ id: `pass-${i + 1}`, name: `Pass ${i + 1}`, ink: pen, paths })),
    ordered: true,
  };
}

function circle(cx: number, cy: number, r: number, n = 48): Position[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Position;
  });
}

function rect(x: number, y: number, w: number, h: number): Position[] {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
}

/** `n` short upright ticks, 3 mm apart: a row number you can read in any orientation. */
function tally(x: number, y: number, n: number): Position[][] {
  return Array.from({ length: n }, (_, i): Position[] => [[x + i * 3, y], [x + i * 3, y + 8]]);
}

/** An "F" (reads correctly only the right way round) and an arrow along the paper's x, near the top-left. */
function origin(): TestPlot {
  const F: Position[][] = [
    [[30, 70], [30, 30], [55, 30]],
    [[30, 48], [48, 48]],
  ];
  const arrowX: Position[][] = [[[30, 90], [130, 90]], [[122, 85], [130, 90], [122, 95]]];
  const arrowY: Position[][] = [[[15, 30], [15, 130]], [[10, 122], [15, 130], [20, 122]]];
  const corner = circle(10, 10, 4);
  return {
    name: "1-origin",
    checks: "Which way the axes run: the F reads correctly, the long arrow points right, the circle sits in the top-left corner.",
    plot: plotOf([[corner, ...F, ...arrowX, ...arrowY, rect(5, 5, 200, 287)]]),
  };
}

/** A 100 mm square with ticks every 10 mm, to measure with a ruler. */
function scale(): TestPlot {
  const x0 = 40, y0 = 40, s = 100;
  const ticks: Position[][] = [];
  for (let i = 0; i <= 10; i++) {
    const len = i % 5 === 0 ? 6 : 3;
    ticks.push([[x0 + i * 10, y0], [x0 + i * 10, y0 - len]]);
    ticks.push([[x0, y0 + i * 10], [x0 - len, y0 + i * 10]]);
  }
  return {
    name: "2-scale",
    checks: "Scale: each side of the square is 100 mm, ticks every 10 mm.",
    plot: plotOf([[rect(x0, y0, s, s), ...ticks]]),
  };
}

/** Sharp corners: a blade offset left on swirls each one into a loop. */
function corners(): TestPlot {
  const paths: Position[][] = [rect(20, 20, 30, 30), rect(60, 20, 15, 15), rect(85, 20, 5, 5)];
  // Thin triangles: 30, 15 and 8 degree tips.
  [30, 15, 8].forEach((deg, i) => {
    const x = 20 + i * 45, y = 70, len = 35, half = (deg / 2) * (Math.PI / 180);
    paths.push([[x, y], [x + len * Math.cos(half), y + len * Math.sin(half)], [x + len * Math.cos(half), y - len * Math.sin(half)], [x, y]]);
  });
  // A zigzag with 2 mm teeth.
  paths.push(Array.from({ length: 41 }, (_, i): Position => [20 + i * 2, i % 2 ? 110 : 115]));
  return { name: "3-corners", checks: "Corners stay sharp, with no little loops (blade offset set to 0 for a pen).", plot: plotOf([paths]) };
}

/** Five rows, each at its own speed; the tally marks number the rows. */
function speed(): TestPlot {
  const speedsCmS = [5, 10, 20, 30, 45];
  const passes = speedsCmS.map((_, i) => {
    const y = 30 + i * 40;
    const zig = Array.from({ length: 33 }, (_, k): Position => [40 + k * 2.5, k % 2 ? y : y + 12]);
    return [...tally(15, y + 2, i + 1), zig, circle(150, y + 6, 10)];
  });
  return {
    name: "4-speed",
    checks: "Speed ladder, 5 to 45 cm/s down the page (row n has n ticks): the fastest row whose lines are still solid.",
    plot: plotOf(passes),
    speedsCmS,
  };
}

/** A small halftone of circles: many short strokes, so many pen lifts, like a real plot. */
function drawing(): TestPlot {
  const paths: Position[][] = [];
  const n = 12, cell = 10, x0 = 45, y0 = 60, mid = ((n - 1) * cell) / 2;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(i * cell - mid, j * cell - mid) / (mid * Math.SQRT2);
      const r = 0.6 + 4 * (1 - d);
      paths.push(circle(x0 + i * cell, y0 + j * cell, r, 24));
    }
  }
  return { name: "5-drawing", checks: "A real job: 144 circles, so 144 pen lifts. Time it; check the circles close and line up.", plot: plotOf([paths]) };
}

export function testPlots(): TestPlot[] {
  return [origin(), scale(), corners(), speed(), drawing()];
}

/** A test plot as one HPGL file; the speed ladder sets its speed (VS) before each row. */
export function testPlotHpgl(t: TestPlot, setup: HpglSetup): string {
  const header = "IN;\nSP1;\n";
  const passes = t.plot.layers.map((layer, i) => {
    const one: Plot = { ...t.plot, layers: [layer] };
    const speedCmS = t.speedsCmS?.[i] ?? setup.speedCmS;
    const text = plotToHpgl(one, { ...setup, speedCmS })[0]!.text;
    return text.slice(header.length);
  });
  return header + passes.join("");
}

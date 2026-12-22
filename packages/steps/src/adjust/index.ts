import { defineStep, luminance, type Image } from "@plotlab/engine";
import { help } from "../help.generated.ts";
import { applyLightness, guidedFilter, localContrast, toneCurve, unsharp } from "./filters.ts";

/** Local contrast works on areas this fraction of the picture's shorter side. */
const LOCAL_AREA = 1 / 25;

/** Below this many working pixels, Smooth and Sharpen hardly show: say so. */
const MIN_USEFUL_PX = 0.5;

/** Runs `f` on each colour channel as its own plane; alpha is copied. */
function eachColour(data: Float32Array, channels: 1 | 3 | 4, f: (plane: Float32Array) => Float32Array): Float32Array {
  if (channels === 1) return f(data);
  const out = Float32Array.from(data);
  const plane = new Float32Array(data.length / channels);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < plane.length; i++) plane[i] = data[i * channels + c]!;
    const done = f(plane);
    for (let i = 0; i < plane.length; i++) out[i * channels + c] = done[i]!;
  }
  return out;
}

export const adjust = defineStep({
  id: "adjust",
  version: 1,
  title: "Adjust",
  summary: "Brighten, darken, sharpen or smooth the picture before it turns into ink. Colours are kept.",
  input: "image",
  output: "image",
  // Live although every setting at once takes about 1.3 s at 2 megapixels: this step comes first,
  // and an on-demand step holds back every step after it, drag previews included.
  cost: "live",
  params: {
    brightness: { type: "number", label: "Brightness", help: "Lighter or darker overall. 0 leaves the picture as it is.", min: -100, max: 100, step: 1, default: 0, unit: "%" },
    contrast: { type: "number", label: "Contrast", help: "Above 0 pushes tones apart (darks darker, lights lighter); below 0 makes everything greyer.", min: -100, max: 100, step: 1, default: 0, unit: "%" },
    gamma: { type: "number", label: "Gamma", help: "Above 1 lightens the middle greys, below 1 darkens them. Black and white stay as they are.", min: 0.2, max: 5, step: 0.01, scale: "log", default: 1, unit: "", advanced: true },
    localContrast: { type: "number", label: "Local contrast", help: "Brings out detail in flat areas without changing light and dark overall.", min: 0, max: 100, step: 1, default: 0, unit: "%", advanced: true },
    sharpen: { type: "number", label: "Sharpen", help: "Makes edges crisper, so dithering and stippling keep them.", min: 0, max: 300, step: 1, default: 0, unit: "%", advanced: true },
    sharpenRadius: { type: "number", label: "Sharpen radius", help: "How wide the edges Sharpen works on are, on the paper. Small = fine detail, large = bold outlines.", min: 0.05, max: 5, step: 0.05, scale: "log", default: 0.5, unit: "mm", advanced: true },
    smooth: { type: "number", label: "Smooth", help: "Smooths away grain and JPEG noise but keeps edges. The number is how wide a speck it smooths out, on the paper.", min: 0, max: 2, step: 0.05, default: 0, unit: "mm", advanced: true },
  },
  help: help.adjust ?? "",
  run(img, p, ctx): Image {
    const retone = p.brightness !== 0 || p.contrast !== 0 || p.gamma !== 1;
    if (!retone && p.smooth === 0 && p.localContrast === 0 && p.sharpen === 0) return img;

    const { width: w, height: h, channels, frame } = img;
    const mmPerPx = frame.widthMm / w;
    const warnIfTooFine = (name: string, setting: string, mm: number) => {
      if (ctx.preview || mm / mmPerPx >= MIN_USEFUL_PX) return;
      const need = Math.ceil(MIN_USEFUL_PX * mmPerPx * 100) / 100;
      ctx.warn?.(`${setting} (${mm} mm) is too fine for the working detail (${Number(mmPerPx.toFixed(3))} mm per pixel), so ${name} does very little. Set ${setting} to ${need} mm or more or, if the picture has enough pixels, a finer Working detail in Page.`);
    };

    // Smooth first, so nothing after it amplifies grain; Sharpen last, so edges are crispest
    // right before the picture turns into ink.
    let data = img.data;
    if (p.smooth > 0) {
      warnIfTooFine("Smooth", "Smooth", p.smooth);
      data = eachColour(data, channels, (plane) => guidedFilter(plane, w, h, p.smooth / mmPerPx));
    }
    if (retone) {
      const curve = toneCurve(p.brightness, p.contrast, p.gamma);
      data = eachColour(data, channels, (plane) => plane.map(curve));
    }
    if (p.localContrast > 0) {
      const areaMm = Math.min(frame.widthMm, frame.heightMm) * LOCAL_AREA;
      const L = luminance({ width: w, height: h, channels, data });
      data = applyLightness(data, channels, L, localContrast(L, w, h, areaMm / mmPerPx, p.localContrast / 100));
    }
    if (p.sharpen > 0) {
      warnIfTooFine("Sharpen", "Sharpen radius", p.sharpenRadius);
      data = eachColour(data, channels, (plane) => unsharp(plane, w, h, p.sharpenRadius / mmPerPx, p.sharpen / 100));
    }
    return { ...img, data };
  },
});

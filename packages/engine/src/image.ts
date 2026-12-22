import { srgbToLinear } from "./colour.ts";
import type { RawImage } from "./types.ts";

/** Build an Image from 8-bit RGBA (canvas ImageData, pngjs, jpeg-js all give this). */
export function imageFromRGBA(width: number, height: number, rgba: Uint8Array | Uint8ClampedArray): RawImage {
  const data = new Float32Array(width * height * 3);
  for (let i = 0, j = 0; i < width * height; i++, j += 4) {
    // Composite onto white so transparent areas read as paper.
    const a = (rgba[j + 3] ?? 255) / 255;
    data[i * 3] = ((rgba[j] ?? 0) / 255) * a + (1 - a);
    data[i * 3 + 1] = ((rgba[j + 1] ?? 0) / 255) * a + (1 - a);
    data[i * 3 + 2] = ((rgba[j + 2] ?? 0) / 255) * a + (1 - a);
  }
  return { width, height, channels: 3, data };
}

/** Rec. 709 luminance, one value per pixel, 0..1. */
export function luminance(img: RawImage): Float32Array {
  const n = img.width * img.height;
  if (img.channels === 1) return img.data;
  const out = new Float32Array(n);
  const c = img.channels;
  for (let i = 0; i < n; i++) {
    const r = img.data[i * c] ?? 0;
    const g = img.data[i * c + 1] ?? 0;
    const b = img.data[i * c + 2] ?? 0;
    out[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return out;
}

/** Rec. 709 luminance of sRGB-decoded channels, one value per pixel, 0..1 (experimental tone option). A 1-channel image is grey and decoded the same way. */
export function linearLuminance(img: RawImage): Float32Array {
  const n = img.width * img.height, c = img.channels;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = srgbToLinear(img.data[i * c] ?? 0);
    const g = c === 1 ? r : srgbToLinear(img.data[i * c + 1] ?? 0);
    const b = c === 1 ? r : srgbToLinear(img.data[i * c + 2] ?? 0);
    out[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return out;
}

/** sRGB-decoded linear RGB, 3 per pixel, row-major; one channel is grey, a fourth is ignored. */
export function linearRgbFromImage(img: RawImage): Float64Array {
  const n = img.width * img.height, c = img.channels, out = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) out[i * 3 + k] = srgbToLinear(img.data[i * c + (c === 1 ? 0 : k)] ?? 0);
  }
  return out;
}

/** The smallest sigma, in pixels, at which `blurPlane` does anything (its box radius rounds to 1). */
export const MIN_BLUR_SIGMA_PX = Math.sqrt(3) / 2;

/**
 * Approximate Gaussian blur of one plane: three box passes per axis, edges repeated.
 * Below MIN_BLUR_SIGMA_PX it returns `data` itself, so never write into the result.
 */
export function blurPlane(data: Float32Array, w: number, h: number, sigmaPx: number): Float32Array {
  const r = Math.round((Math.sqrt(4 * sigmaPx * sigmaPx + 1) - 1) / 2);
  if (r < 1) return data;
  let a = Float32Array.from(data);
  let b = new Float32Array(data.length);
  const pass = (src: Float32Array, dst: Float32Array, n: number, lines: number, stride: number, step: number) => {
    for (let l = 0; l < lines; l++) {
      const base = l * stride;
      let sum = 0;
      const at = (i: number) => src[base + Math.min(n - 1, Math.max(0, i)) * step]!;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        dst[base + i * step] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, w, h, w, 1);
    [a, b] = [b, a];
    pass(a, b, h, w, 1, w);
    [a, b] = [b, a];
  }
  return a;
}

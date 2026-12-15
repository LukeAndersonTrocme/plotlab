/**
 * Gray–Scott sweep kernels (spike #126). All three give bit-identical output: they read the
 * same float32 cells, add in the same order in float64, and round to float32 on store.
 *  - plain: the reference loop (9 loads per field per cell).
 *  - slide: carries the left and middle columns of the 3 × 3 stencil in locals, so each cell
 *    loads only its right-hand column (about 1.5× faster).
 *  - wasm: WASM SIMD, two cells at a time (about 3× faster in Chromium, 3.8× in Node).
 * WASM SIMD was 4.4× slower than plain JS in one Firefox build, so the kernel is picked by a
 * short timing trial, not by feature detection alone.
 */
import { GRAY_SCOTT_WASM } from "./kernel-wasm.generated.ts";

export type KernelId = "plain" | "slide" | "wasm";

/**
 * Diffusion of U and V per cell, and the time step. The textbook setup (DU 1, DV 0.5, step 1)
 * needs about 17 cells per feature; DU 0.35 shrinks that to 10, so the same paper area costs
 * a third of the cells, and the smaller DU lets the step double (DU·DT stays well under the
 * explicit-Euler limit), halving the iterations to the same settled pattern. The WASM kernel
 * (scripts/gen-wasm.ts) has the same numbers written in.
 */
export const DU = 0.35, DV = 0.175, DT = 2;

/** The six float32 fields of a grid, in the ghost-cell layout ((w + 2) × (h + 2)). */
export interface Fields {
  u: Float32Array;
  v: Float32Array;
  u2: Float32Array;
  v2: Float32Array;
  feed: Float32Array;
  kill: Float32Array;
}

/** Fields plus the sweep that computes rows y0..y1-1 (1-based) of (u2, v2) from (u, v). */
export interface Grid extends Fields {
  sweep(u: Float32Array, v: Float32Array, u2: Float32Array, v2: Float32Array, w: number, y0: number, y1: number): void;
}

function sweepPlain(u: Float32Array, v: Float32Array, u2: Float32Array, v2: Float32Array, feed: Float32Array, kill: Float32Array, w: number, y0: number, y1: number): void {
  const W = w + 2;
  for (let y = y0; y < y1; y++) {
    const end = y * W + w + 1;
    for (let i = y * W + 1; i < end; i++) {
      const n = i - W, s = i + W;
      const uc = u[i]!, vc = v[i]!;
      const lu = 0.2 * (u[i - 1]! + u[i + 1]! + u[n]! + u[s]!) + 0.05 * (u[n - 1]! + u[n + 1]! + u[s - 1]! + u[s + 1]!) - uc;
      const lv = 0.2 * (v[i - 1]! + v[i + 1]! + v[n]! + v[s]!) + 0.05 * (v[n - 1]! + v[n + 1]! + v[s - 1]! + v[s + 1]!) - vc;
      const uvv = uc * vc * vc;
      const f = feed[i]!;
      u2[i] = uc + DT * (DU * lu - uvv + f * (1 - uc));
      v2[i] = vc + DT * (DV * lv + uvv - (f + kill[i]!) * vc);
    }
  }
}

function sweepSlide(u: Float32Array, v: Float32Array, u2: Float32Array, v2: Float32Array, feed: Float32Array, kill: Float32Array, w: number, y0: number, y1: number): void {
  const W = w + 2;
  for (let y = y0; y < y1; y++) {
    let i = y * W + 1, n = i - W, s = i + W;
    let un0 = u[n - 1]!, uc0 = u[i - 1]!, us0 = u[s - 1]!, un1 = u[n]!, uc1 = u[i]!, us1 = u[s]!;
    let vn0 = v[n - 1]!, vc0 = v[i - 1]!, vs0 = v[s - 1]!, vn1 = v[n]!, vc1 = v[i]!, vs1 = v[s]!;
    const end = i + w;
    for (; i < end; i++, n++, s++) {
      const un2 = u[n + 1]!, uc2 = u[i + 1]!, us2 = u[s + 1]!;
      const vn2 = v[n + 1]!, vc2 = v[i + 1]!, vs2 = v[s + 1]!;
      const lu = 0.2 * (uc0 + uc2 + un1 + us1) + 0.05 * (un0 + un2 + us0 + us2) - uc1;
      const lv = 0.2 * (vc0 + vc2 + vn1 + vs1) + 0.05 * (vn0 + vn2 + vs0 + vs2) - vc1;
      const uvv = uc1 * vc1 * vc1;
      const f = feed[i]!;
      u2[i] = uc1 + DT * (DU * lu - uvv + f * (1 - uc1));
      v2[i] = vc1 + DT * (DV * lv + uvv - (f + kill[i]!) * vc1);
      un0 = un1; uc0 = uc1; us0 = us1; un1 = un2; uc1 = uc2; us1 = us2;
      vn0 = vn1; vc0 = vc1; vs0 = vs1; vn1 = vn2; vc1 = vc2; vs1 = vs2;
    }
  }
}

let wasmBytes: Uint8Array | undefined;
const bytes = () =>
  (wasmBytes ??= typeof Buffer !== "undefined" ? new Uint8Array(Buffer.from(GRAY_SCOTT_WASM, "base64")) : Uint8Array.from(atob(GRAY_SCOTT_WASM), (c) => c.charCodeAt(0)));
let wasmModule: WebAssembly.Module | undefined;

/** A grid of N cells per field, laid out for the kernel (WASM needs its own memory). */
export function makeGrid(kernel: KernelId, N: number, wasm: typeof WebAssembly = WebAssembly): Grid {
  if (kernel !== "wasm") {
    const f: Fields = { u: new Float32Array(N), v: new Float32Array(N), u2: new Float32Array(N), v2: new Float32Array(N), feed: new Float32Array(N), kill: new Float32Array(N) };
    const sweep = kernel === "slide" ? sweepSlide : sweepPlain;
    return { ...f, sweep: (u, v, u2, v2, w, y0, y1) => sweep(u, v, u2, v2, f.feed, f.kill, w, y0, y1) };
  }
  // Six fields, each padded past its end (the kernel reads one cell past the bottom ghost
  // row on odd widths) and 16-byte aligned.
  const stride = Math.ceil((N * 4 + 64) / 16) * 16;
  const memory = new wasm.Memory({ initial: Math.ceil((64 + 6 * stride) / 65536) + 1, maximum: 65536 });
  wasmModule ??= new wasm.Module(bytes());
  const rows64 = (new wasm.Instance(wasmModule, { env: { memory } }).exports as { rows64: (...a: number[]) => void }).rows64;
  const at = (k: number) => new Float32Array(memory.buffer, 64 + k * stride, N);
  const f: Fields = { u: at(0), v: at(1), u2: at(2), v2: at(3), feed: at(4), kill: at(5) };
  // Views on WASM memory carry their address as byteOffset, so swapped arrays need no bookkeeping.
  return { ...f, sweep: (u, v, u2, v2, w, y0, y1) => rows64(u.byteOffset, v.byteOffset, u2.byteOffset, v2.byteOffset, f.feed.byteOffset, f.kill.byteOffset, w, y0, y1) };
}

export interface PickEnv {
  /** The WebAssembly global, or undefined where there is none. */
  wasm?: typeof WebAssembly;
  now?: () => number;
  /** Told which kernel a timing trial is about to run (for tests). */
  onTrial?: (kernel: KernelId) => void;
}

/**
 * A short timing trial on a small grid: a few untimed sweeps each (engines optimise WASM and
 * JS at different moments), then rounds that alternate the two kernels. A round sweeps until
 * at least 4 ms have passed, because browsers coarsen the clock to about 1 ms when the page
 * is not cross-origin isolated. Each kernel's best time per sweep counts, so one slow round
 * (a GC pause, a tier-up) does not decide it. About 30 ms in all.
 */
function race(env: Required<Pick<PickEnv, "now">> & PickEnv): { wasm: number; slide: number } {
  const w = 192, h = 192, N = (w + 2) * (h + 2);
  const grids = { wasm: makeGrid("wasm", N, env.wasm), slide: makeGrid("slide", N) };
  for (const g of Object.values(grids)) {
    g.u.fill(1);
    for (let i = 0; i < N; i++) { g.v[i] = (i % 7) * 0.01; g.feed[i] = 0.03; g.kill[i] = 0.06; }
    for (let k = 0; k < 6; k++) g.sweep(g.u, g.v, g.u2, g.v2, w, 1, h + 1);
  }
  const best = { wasm: Infinity, slide: Infinity };
  for (let round = 0; round < 3; round++) {
    for (const kernel of ["wasm", "slide"] as const) {
      const g = grids[kernel];
      env.onTrial?.(kernel);
      const t0 = env.now();
      let sweeps = 0, dt = 0;
      do {
        g.sweep(g.u, g.v, g.u2, g.v2, w, 1, h + 1);
        sweeps++;
        dt = env.now() - t0;
      } while (dt < 4 && sweeps < 400);
      best[kernel] = Math.min(best[kernel], dt / sweeps);
    }
  }
  return best;
}

/** WASM if this runtime has WASM SIMD and it beats the sliding-window JS in a short trial. */
export function pickKernel(env: PickEnv = { wasm: globalThis.WebAssembly }): "wasm" | "slide" {
  const wasm = env.wasm;
  try {
    if (!wasm || !wasm.validate(bytes())) return "slide";
    const t = race({ ...env, now: env.now ?? (() => performance.now()) });
    return t.wasm < t.slide ? "wasm" : "slide";
  } catch {
    return "slide";
  }
}

let picked: "wasm" | "slide" | undefined;
/** The kernel for this runtime, picked once. */
export function defaultKernel(): "wasm" | "slide" {
  return (picked ??= pickKernel());
}

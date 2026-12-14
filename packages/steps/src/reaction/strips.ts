/**
 * Gray–Scott split over several workers (spike #126), without shared memory. Each worker owns
 * a strip of rows plus HALO rows copied from each neighbour. It steps HALO times (the rows it
 * can trust shrink by one each step, from each side that has a neighbour), then swaps HALO
 * fresh rows with each neighbour over a MessagePort. The arithmetic is the same as one
 * thread's, so the result is bit-identical for any number of workers.
 *
 * Shared memory was no faster in the spike and needs cross-origin isolation, so it is not used.
 * Workers are spawned for one run and stopped after it; stopping the parent worker (Cancel)
 * stops them too.
 */
import { makeGrid, type KernelId } from "./kernels.ts";
import { grayScott, startFields, type GrayScottOptions } from "./gray-scott.ts";
import { HALO, inbox, type FromStrip, type Init, type StripWorker } from "./strip-run.ts";

export { HALO, stripMain, type StripPort, type StripWorker } from "./strip-run.ts";

/** Split h rows into n strips as evenly as possible. */
const split = (h: number, n: number) => Array.from({ length: n }, (_, i) => [Math.floor((i * h) / n), Math.floor(((i + 1) * h) / n)] as const);

export interface StripsOptions {
  /** How many workers; fewer if the strips would be thinner than the halo. */
  strips: number;
  spawn: () => StripWorker;
}

/** grayScott, split over workers. Same output as grayScott. */
export async function grayScottStrips(o: GrayScottOptions & { kernel: KernelId }, s: StripsOptions): Promise<Float32Array> {
  const { width: w, height: h } = o;
  const n = Math.max(1, Math.min(s.strips, Math.floor(h / HALO)));
  const W = w + 2, N = W * (h + 2);
  const full = makeGrid("plain", N);
  startFields(o, full);
  const steps = Math.max(0, Math.round(o.iterations));
  const parts = split(h, n);
  const channels = Array.from({ length: n - 1 }, () => new MessageChannel());
  const workers: StripWorker[] = [];
  try {
    const replies = parts.map(([r0, r1], i) => {
      const wk = s.spawn();
      workers.push(wk);
      const next = inbox(wk.port);
      const a = Math.max(0, r0 - HALO), b = Math.min(h, r1 + HALO);
      // Global ghost rows a .. b + 1 = real rows a-1 .. b.
      const slice = (f: Float32Array) => f.slice(a * W, (b + 2) * W);
      const up = i > 0 ? channels[i - 1]!.port2 : null, down = i < n - 1 ? channels[i]!.port1 : null;
      const init: Init = { type: "init", kernel: o.kernel, w, h, r0, r1, a, b, steps, u: slice(full.u), v: slice(full.v), feed: slice(full.feed), kill: slice(full.kill), up, down, progress: i === 0 };
      wk.port.postMessage(init, [init.u.buffer, init.v.buffer, init.feed.buffer, init.kill.buffer, ...(up ? [up] : []), ...(down ? [down] : [])]);
      return (async () => {
        for (;;) {
          const msg = (await next()) as FromStrip;
          if (msg.type === "progress") o.progress?.(msg.fraction);
          else if (msg.type === "error") throw new Error(msg.message);
          else return { r0, v: msg.v };
        }
      })();
    });
    const out = new Float32Array(w * h);
    for (const { r0, v } of await Promise.all(replies)) {
      for (let y = 0; y < v.length / W; y++) out.set(v.subarray(y * W + 1, y * W + 1 + w), (r0 + y) * w);
    }
    o.progress?.(1);
    return out;
  } finally {
    for (const wk of workers) wk.terminate();
  }
}

/** Below this many cells one thread is quick enough that starting workers isn't worth it. */
export const STRIPS_FROM_CELLS = 250_000;

/**
 * grayScott on as many workers as this machine can spare, where workers exist (a browser).
 * Falls back to one thread when there are none, the grid is small, or a worker fails.
 */
export async function grayScottAuto(o: GrayScottOptions & { kernel: KernelId }, spawn: (() => StripWorker) | null): Promise<Float32Array> {
  const cores = (globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 1;
  const strips = Math.min(cores - 1, 8);
  if (!spawn || strips < 2 || o.width * o.height < STRIPS_FROM_CELLS) return grayScott(o);
  try {
    return await grayScottStrips(o, { strips, spawn });
  } catch {
    return grayScott(o);
  }
}

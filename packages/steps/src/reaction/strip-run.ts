// The worker side of strips.ts: one strip of the Gray–Scott grid, with halo exchange.
// Kept apart from the main side so a strip worker loads only the kernels.
import { makeGrid, type KernelId } from "./kernels.ts";

/** Steps between exchanges, and rows of halo on each side. */
export const HALO = 8;

/** The part of a MessagePort or Worker that strips use. */
export interface StripPort {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: { data: unknown }) => void) | null;
}

/** A strip worker: a port to it, and how to stop it. */
export interface StripWorker {
  port: StripPort;
  terminate(): void;
}

export interface Init {
  type: "init";
  kernel: KernelId;
  w: number;
  h: number;
  /** Rows this strip owns, [r0, r1), and the rows it holds with its halo, [a, b). 0-based. */
  r0: number;
  r1: number;
  a: number;
  b: number;
  steps: number;
  /** u, v, feed, kill for global rows a-1 .. b (ghost layout, (b - a + 2) × (w + 2)). */
  u: Float32Array;
  v: Float32Array;
  feed: Float32Array;
  kill: Float32Array;
  up: MessagePort | null;
  down: MessagePort | null;
  /** Only the first strip reports progress. */
  progress: boolean;
}

export type FromStrip = { type: "progress"; fraction: number } | { type: "done"; v: Float32Array } | { type: "error"; message: string };

/** The next message on a port, in order. */
export function inbox(port: StripPort): () => Promise<unknown> {
  const queue: unknown[] = [], waiting: ((m: unknown) => void)[] = [];
  port.onmessage = (e) => (waiting.length ? waiting.shift()!(e.data) : queue.push(e.data));
  return () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((resolve) => waiting.push(resolve)));
}

/** Worker side: wait for one strip, run it, send back its rows of V. */
export function stripMain(port: StripPort): void {
  port.onmessage = (e) => {
    const m = e.data as Init;
    if (m.type !== "init") return;
    runStrip(m, (f) => port.postMessage({ type: "progress", fraction: f } satisfies FromStrip)).then(
      (v) => port.postMessage({ type: "done", v } satisfies FromStrip, [v.buffer]),
      (err: unknown) => port.postMessage({ type: "error", message: String((err as Error)?.stack ?? err) } satisfies FromStrip),
    );
  };
}

async function runStrip(m: Init, progress: (f: number) => void): Promise<Float32Array> {
  const { w, h, r0, r1, a, b, steps } = m;
  const W = w + 2, hl = b - a, k = HALO;
  const grid = makeGrid(m.kernel, W * (hl + 2));
  grid.u.set(m.u); grid.v.set(m.v); grid.feed.set(m.feed); grid.kill.set(m.kill);
  let { u, v, u2, v2 } = grid;
  /** Local row of global real row gr. */
  const L = (gr: number) => gr - a + 1;
  const up = m.up && inbox(m.up as unknown as StripPort), down = m.down && inbox(m.down as unknown as StripPort);

  // What the one-thread reflect does to these rows: the top and bottom ghost rows only where
  // this strip has the picture's edge, then the ghost columns of every row.
  const reflect = (f: Float32Array) => {
    if (a === 0) f.copyWithin(1, W + 1, W + 1 + w);
    if (b === h) f.copyWithin((hl + 1) * W + 1, hl * W + 1, hl * W + 1 + w);
    for (let y = 0; y < hl + 2; y++) {
      f[y * W] = f[y * W + 1]!;
      f[y * W + w + 1] = f[y * W + w]!;
    }
  };
  const exchange = async () => {
    const send = (port: MessagePort, from: number) => {
      const buf = new Float32Array(2 * k * W);
      buf.set(u.subarray(L(from) * W, L(from + k) * W), 0);
      buf.set(v.subarray(L(from) * W, L(from + k) * W), k * W);
      port.postMessage(buf, [buf.buffer]);
    };
    const put = (buf: Float32Array, to: number) => {
      u.set(buf.subarray(0, k * W), L(to) * W);
      v.set(buf.subarray(k * W), L(to) * W);
    };
    if (m.up) send(m.up, r0);
    if (m.down) send(m.down, r1 - k);
    await Promise.all([up?.().then((buf) => put(buf as Float32Array, a)), down?.().then((buf) => put(buf as Float32Array, r1))]);
  };

  const every = Math.max(1, Math.floor(steps / 50));
  let j = 0;
  for (let it = 0; it < steps; it++) {
    if (j === k) { await exchange(); j = 0; }
    reflect(u);
    reflect(v);
    // Rows still exact after j steps since the exchange, minus one more for this step.
    const lo = a + (a > 0 ? j + 1 : 0), hi = b - (b < h ? j + 1 : 0);
    grid.sweep(u, v, u2, v2, w, L(lo), L(hi));
    [u, u2] = [u2, u];
    [v, v2] = [v2, v];
    j++;
    if (m.progress && (it + 1) % every === 0 && it + 1 < steps) progress((it + 1) / steps);
  }
  m.up?.close();
  m.down?.close();
  return v.slice(L(r0) * W, L(r1) * W);
}

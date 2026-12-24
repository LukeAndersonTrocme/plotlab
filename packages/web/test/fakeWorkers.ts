import type { FromViewWorker, ToViewWorker } from "../src/dragProtocol.ts";
import type { FromWorker, ToWorker } from "../src/protocol.ts";

/** A stand-in for a worker: records what's sent, and lets the test answer. */
export class FakeWorker<In = unknown, Out = unknown> {
  static made: FakeWorker[] = [];
  terminated = false;
  sent: In[] = [];
  transferred: Transferable[][] = [];
  onmessage: ((e: MessageEvent<Out>) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string | URL) {
    FakeWorker.made.push(this as FakeWorker);
  }
  postMessage(m: In, transfer: Transferable[] = []) {
    this.sent.push(m);
    this.transferred.push(transfer);
  }
  reply(m: Out) {
    this.onmessage?.({ data: m } as MessageEvent<Out>);
  }
  terminate() {
    this.terminated = true;
  }
}

const latest = (file: string) => FakeWorker.made.filter((w) => String(w.url).endsWith(file)).at(-1);
/** The pipeline worker. */
export const pipe = () => latest("/worker.ts") as FakeWorker<ToWorker, FromWorker>;
/** The view worker; undefined until one is made. */
export const eye = () => latest("/viewWorker.ts") as FakeWorker<ToViewWorker, FromViewWorker>;

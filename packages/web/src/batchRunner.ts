import type { ExportFormat, Recipe } from "@plotlab/engine";
import { shownName, timeLeft } from "./batch.ts";
import type { FromBatch, ToBatch } from "./batchProtocol.ts";

export interface BatchItem {
  name: string;
  status: "waiting" | "working" | "done" | "skipped";
  fraction: number | null;
  reason: string | null;
}

export interface BatchState {
  phase: "idle" | "running" | "done" | "cancelled" | "failed";
  items: BatchItem[];
  /** Index of the image being made, or null. */
  current: number | null;
  /** "about N min left"; null until the first image is finished. */
  left: string | null;
  result: { zip: Blob; name: string; done: number; skipped: number; hasNotes: boolean } | null;
  error: string | null;
}

export const IDLE_BATCH: BatchState = { phase: "idle", items: [], current: null, left: null, result: null, error: null };

const defaultSpawn = () => new Worker(new URL("./batchWorker.ts", import.meta.url), { type: "module" });

/** Runs one batch at a time in its own worker; the editor's Runner is never involved. */
export class BatchRunner {
  state: BatchState = IDLE_BATCH;
  private worker: Worker | null = null;
  private disposed = false;
  /** Milliseconds of the images actually made (skipped ones fail fast and would skew the estimate). */
  private finishedMs: number[] = [];
  private currentStartedAt = 0;

  constructor(
    private onChange: (s: BatchState) => void,
    private now: () => number = () => performance.now(),
    private spawn: () => Worker = defaultSpawn,
  ) {}

  /** Sends a snapshot: later edits to `recipe` don't reach this batch. */
  start(recipe: Recipe, format: ExportFormat, files: File[]): void {
    if (this.disposed) return;
    this.stopWorker();
    this.finishedMs = [];
    this.currentStartedAt = 0;
    const worker = this.spawn();
    this.worker = worker;
    worker.onmessage = (e: MessageEvent<FromBatch>) => {
      if (this.worker === worker) this.receive(e.data);
    };
    worker.onerror = (e: ErrorEvent) => {
      if (this.worker === worker) this.fail(e.message || "It stopped unexpectedly.");
    };
    worker.onmessageerror = () => {
      if (this.worker === worker) this.fail("A result couldn't be read.");
    };
    const names = files.map(shownName);
    this.set({
      phase: "running",
      items: names.map((name) => ({ name, status: "waiting", fraction: null, reason: null })),
      current: null,
      left: null,
      result: null,
      error: null,
    });
    const msg: ToBatch = { type: "start", recipe: structuredClone(recipe), format, files, names };
    worker.postMessage(msg);
  }

  /** Terminates the worker; phase "cancelled", result null. False when nothing is running. */
  cancel(): boolean {
    if (this.state.phase !== "running") return false;
    this.stopWorker();
    this.set({ ...this.state, phase: "cancelled", current: null, left: null, result: null });
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.stopWorker();
  }

  private stopWorker() {
    this.worker?.terminate();
    this.worker = null;
  }

  private set(s: BatchState) {
    this.state = s;
    if (!this.disposed) this.onChange(s);
  }

  private fail(message: string) {
    this.stopWorker();
    this.set({ ...this.state, phase: "failed", current: null, left: null, error: message });
  }

  private setItem(index: number, patch: Partial<BatchItem>, rest: Partial<BatchState> = {}) {
    const items = this.state.items.map((it, i) => (i === index ? { ...it, ...patch } : it));
    this.set({ ...this.state, items, ...rest });
  }

  private leftNow(items: BatchItem[], currentMs: number): string | null {
    const remaining = items.filter((it) => it.status !== "done" && it.status !== "skipped").length;
    return timeLeft(this.finishedMs, remaining, currentMs);
  }

  private receive(m: FromBatch) {
    if (this.state.phase !== "running") return;
    switch (m.type) {
      case "image-start":
        this.currentStartedAt = this.now();
        this.setItem(m.index, { status: "working", fraction: null }, { current: m.index });
        break;
      case "progress": {
        const items = this.state.items.map((it, i) => (i === m.index ? { ...it, fraction: m.fraction } : it));
        this.set({ ...this.state, items, left: this.leftNow(items, this.now() - this.currentStartedAt) });
        break;
      }
      case "image-done": {
        const skipped = m.skipped !== null;
        if (!skipped) this.finishedMs.push(m.ms);
        const items = this.state.items.map((it, i) =>
          i === m.index ? { ...it, status: skipped ? ("skipped" as const) : ("done" as const), fraction: null, reason: m.skipped } : it,
        );
        this.set({ ...this.state, items, current: null, left: this.leftNow(items, 0) });
        break;
      }
      case "done":
        this.stopWorker();
        this.set({ ...this.state, phase: "done", current: null, left: null, result: { zip: m.zip, name: m.name, done: m.done, skipped: m.skipped, hasNotes: m.hasNotes } });
        break;
      case "failed":
        this.fail(m.message);
        break;
    }
  }
}

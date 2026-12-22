/// <reference lib="webworker" />
import { createRegistry } from "@plotlab/steps";
import type { FromBatch, ToBatch } from "./batchProtocol.ts";
import { batchZipName, runBatch } from "./batchRun.ts";
import { decodeFile } from "./sample.ts";

const post = (m: FromBatch) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<ToBatch>) => {
  const msg = e.data;
  if (msg.type !== "start") return;
  try {
    const r = await runBatch(msg.files, msg.names, msg.recipe, msg.format, {
      decode: decodeFile,
      post,
      now: () => performance.now(),
      registry: createRegistry(),
    });
    post({ type: "done", zip: r.zip, name: batchZipName(msg.format), done: r.done, skipped: r.skipped, hasNotes: r.hasNotes });
  } catch (err) {
    post({ type: "failed", message: err instanceof Error ? err.message : String(err) });
  }
};

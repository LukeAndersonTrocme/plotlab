/// <reference lib="webworker" />
import { createRegistry } from "@plotlab/steps";
import type { FromViewWorker, ToViewWorker } from "./dragProtocol.ts";
import { DragViews } from "./dragViews.ts";
import { Jobs } from "./jobs.ts";
import { resetPngs, stageView } from "./views.ts";

// The view worker: draws the stage being looked at while a slider moves (dragViews.ts), beside
// the pipeline worker, which runs the whole chain. ADR 0018 says why there are two.

const views = new DragViews(createRegistry());
const post = (m: FromViewWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

// One message at a time: a new picture must not swap in halfway through an answer.
const jobs = new Jobs();
self.onmessage = (e: MessageEvent<ToViewWorker>) => {
  const msg = e.data;
  jobs.foreground(async () => {
    if (msg.type === "view") return views.answer(msg, (s, recipe) => stageView(s.data, s.target, recipe), post);
    const { type: _t, ...picture } = msg;
    resetPngs();
    views.take(picture);
  });
};

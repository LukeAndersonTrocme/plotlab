// Slice 0 (#200): the canvas and the strip boxes dim while a run recomputes.
// Slow trigger: the Turing preset with a small feature size and Run, which stays busy until
// it finishes or is cancelled. Quick trigger: an arrow-key nudge on a fast step's slider.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/stale-dim.smoke.mjs
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5199);
const BASE = process.env.BASE ?? "/plotlab/";
const APP_URL = `http://localhost:${PORT}${BASE}`;
const root = fileURLToPath(new URL("..", import.meta.url));

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

const server = spawn("pnpm", ["exec", "vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: root, stdio: "pipe", env: { ...process.env, BASE } });
const ready = new Promise((resolve, reject) => {
  server.stdout.on("data", (d) => String(d).includes(String(PORT)) && resolve());
  server.on("exit", (c) => reject(new Error(`vite preview exited (${c})`)));
});

async function slowRun(page, label) {
  await page.click("header.top .presets-btn");
  await page.waitForSelector('.gallery .look[data-preset="turing"]');
  await page.click('.gallery .look[data-preset="turing"]');
  await page.waitForFunction(() => document.querySelector(".notice")?.textContent?.includes("saved as a checkpoint"), null, { timeout: 30000 });
  const size = page.locator("aside.side .param", { hasText: "Feature size" }).locator("input.num");
  await size.fill("1.5");
  await size.press("Enter");
  // Keep a handle on the Run button and its idle width, to check it stays the same node and width once busy.
  await page.locator("aside.side button:has-text('Run reaction–diffusion')").evaluate((el) => { window.__runBtn = el; window.__runW = el.offsetWidth; });
  await page.click("aside.side button:has-text('Run reaction–diffusion')");
  let frame = false;
  try {
    await page.waitForSelector(".canvas-frame.stale", { timeout: 2000 });
    frame = true;
  } catch {}
  check(frame, `${label}: .canvas-frame.stale appears within 2 s of a slow run`);
  return frame;
}

let browser;
try {
  await ready;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(APP_URL);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });

  // A quick run never dims the canvas or the strip. Every slider on the sample re-runs the chain
  // (~350 ms), so the quick trigger is Undo of a nudge, which comes back from the cache (result
  // and thumbnails) faster than the 150 ms strip / 250 ms canvas gates.
  const settled = () => page.waitForFunction(() => !document.querySelector(".box.stale") && !document.querySelector(".canvas-frame.stale"), null, { timeout: 30000 });
  const quickRun = async (label) => {
    await settled();
    await page.waitForTimeout(500);
    const slider = page.locator("aside.side input[type=range]").last();
    const before = await slider.inputValue();
    await slider.focus();
    await slider.press("ArrowRight");
    await page.waitForTimeout(1500);
    await settled();
    // Watched in the page (every frame), so a short-lived class isn't missed between polls.
    await page.evaluate(() => {
      window.__seen = { canvas: false, box: false };
      const tick = () => {
        if (document.querySelector(".canvas-frame.stale")) window.__seen.canvas = true;
        if (document.querySelector(".box.stale")) window.__seen.box = true;
        if (window.__seen.watching) requestAnimationFrame(tick);
      };
      window.__seen.watching = true;
      requestAnimationFrame(tick);
    });
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => ((window.__seen.watching = false), window.__seen));
    check((await slider.inputValue()) === before, `${label}: Undo took the nudge back`);
    check(!seen.canvas, `${label}: a quick run (Undo) never dims the canvas`);
    check(!seen.box, `${label}: a quick run (Undo) never dims a strip box`);
  };
  await quickRun("quick run");
  // Reduced motion has no CSS transitions (so no CSS delay could hide a flicker): the gate is in JS.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await quickRun("reduced motion quick run");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // Runs that last a few hundred ms (the first slider re-runs the whole chain) dim the strip
  // boxes once they have lasted 150 ms. Watched in the page every frame, from before the nudge, so
  // the first dimmed boxes (and the picture each showed then) are caught however long it lasts.
  const first = page.locator("aside.side input[type=range]").first();
  await settled();
  await page.evaluate(() => {
    window.__dim = { from: performance.now(), boxes: null, at: null, watching: true };
    const tick = () => {
      const d = window.__dim;
      if (!d.boxes) {
        const on = [...document.querySelectorAll(".box.stale")];
        if (on.length) {
          d.at = performance.now() - d.from;
          d.boxes = on.map((b) => ({ key: b.dataset.key ?? null, src: b.querySelector(".pic img.now")?.src ?? null }));
        }
      }
      if (d.watching) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await first.focus();
  // One nudge re-runs the chain in about 150-200 ms, too close to the gate to rely on; a few
  // nudges 60 ms apart keep the runner busy (each run starts the next) for several hundred ms.
  for (let i = 0; i < 6; i++) {
    await first.press("ArrowRight");
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(200);
  await settled();
  const dim = await page.evaluate(() => ((window.__dim.watching = false), { boxes: window.__dim.boxes, at: window.__dim.at, total: performance.now() - window.__dim.from }));
  check(!!dim.boxes, `at least one .box.stale appears while the chain recomputes (${dim.boxes?.length ?? 0} boxes at ${Math.round(dim.at ?? -1)} ms; settled by ${Math.round(dim.total)} ms)`);
  // The dim is there for a picture being redrawn: the boxes it covered now show a new picture.
  const keyed = (dim.boxes ?? []).filter((b) => b.key && b.src);
  const redrawn = await page.evaluate((list) => list.filter((b) => document.querySelector(`.box[data-key="${CSS.escape(b.key)}"] .pic img.now`)?.src !== b.src).length, keyed);
  check(keyed.length > 0 && redrawn > 0, `boxes un-dim with a redrawn picture (${redrawn} of ${keyed.length} dimmed boxes changed)`);

  // Busy buttons are their own progress bar (slice 0). A quick SVG export may finish before it ever shows busy.
  await page.click("nav.modes button:has-text('Plot')");
  await page.waitForSelector("button[data-format=svg]");
  const dl = page.locator("button[data-format=svg]");
  await page.waitForFunction(() => !document.querySelector("button[data-format=svg]")?.disabled, null, { timeout: 30000 });
  await dl.click();
  let busySeen = false, canvasBar = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 5000) {
    const st = await page.evaluate(() => {
      const b = document.querySelector("button[data-format=svg]");
      return { cls: b?.className ?? "", aria: b?.getAttribute("aria-busy"), bar: !!document.querySelector(".run-progress.on-canvas"), off: !!b?.disabled };
    });
    if (st.cls.includes("progress-button") && st.aria === "true") busySeen = true;
    if (st.bar) canvasBar = true;
    if (!st.off && !st.cls.includes("busy")) break;
    await page.waitForTimeout(10);
  }
  const took = Date.now() - t0;
  check(busySeen || took < 300, `Download SVG shows .progress-button[aria-busy] (${busySeen}) or ends within 300 ms (${took} ms)`);
  check(!canvasBar, "no .run-progress.on-canvas during an export");
  await page.click("nav.modes button:has-text('Design')");

  await slowRun(page, "slow run");
  const op = await page.evaluate(() => getComputedStyle(document.querySelector(".canvas-frame .preview, .canvas-frame .compare-canvas")).opacity);
  await page.waitForTimeout(400);
  const op2 = await page.evaluate(() => getComputedStyle(document.querySelector(".canvas-frame .preview, .canvas-frame .compare-canvas")).opacity);
  check(Number(op2) < 1, `the canvas is dimmed (opacity ${op} → ${op2})`);
  // The Run button is the progress bar for an on-demand step; clicking it cancels.
  const runBtn = page.locator("aside.side .run-row button").first();
  check(await runBtn.evaluate((el) => el.classList.contains("busy") && el.getAttribute("aria-busy") === "true"), "the Run button is .busy while the step runs");
  check(await runBtn.evaluate((el) => el === window.__runBtn), "it is the same element as before Run was pressed");
  check(await runBtn.evaluate((el) => el.offsetWidth === window.__runW), `the Run button keeps its width while busy (${await runBtn.evaluate((el) => `${window.__runW} → ${el.offsetWidth}`)})`);
  await runBtn.click();
  const waited = async (fn, what) => {
    let ok = true;
    try {
      await page.waitForFunction(fn, null, { timeout: 15000 });
    } catch {
      ok = false;
    }
    check(ok, what);
  };
  await waited(() => !document.querySelector("aside.side button.progress-button.busy") && document.querySelector(".notice")?.textContent?.includes("Cancelled"), "clicking the busy Run button cancels: busy ends, Cancelled notice shows");
  await waited(() => !document.querySelector(".canvas-frame.stale") && !document.querySelector(".box.stale"), "the dim (canvas and strip) is gone once the run ends");

  // Reduced motion: no fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await slowRun(page, "reduced motion");
  const td = await page.evaluate(() => getComputedStyle(document.querySelector(".canvas-frame .preview, .canvas-frame .compare-canvas")).transitionDuration);
  check(td === "0s", `reduced motion: transition-duration is ${td}`);
  await page.click(".run-progress button:has-text('Cancel')");
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

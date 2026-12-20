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
  await page.waitForSelector(".stats .big", { timeout: 60000 });

  // A quick run never dims the canvas. Every slider on the sample re-runs the chain (~350 ms), so
  // the quick trigger is Undo of a nudge, which comes back from the cache faster than 250 ms.
  const settled = () => page.waitForFunction(() => !document.querySelector(".box.stale") && !document.querySelector(".canvas-frame.stale"), null, { timeout: 30000 });
  await settled();
  await page.waitForTimeout(500);
  const slider = page.locator("aside.side input[type=range]").last();
  const before = await slider.inputValue();
  await slider.focus();
  await slider.press("ArrowRight");
  await page.waitForTimeout(1500);
  await settled();
  let seen = false;
  const poll = setInterval(() => page.locator(".canvas-frame.stale").count().then((n) => n && (seen = true)).catch(() => {}), 50);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(1500);
  clearInterval(poll);
  check((await slider.inputValue()) === before, "Undo took the nudge back");
  check(!seen, "a quick run (Undo) never dims the canvas");

  // A run that takes a few hundred ms (the first slider re-runs the whole chain) dims the strip boxes at once.
  const first = page.locator("aside.side input[type=range]").first();
  await first.focus();
  await first.press("ArrowRight");
  let boxes = false;
  for (let i = 0; i < 20 && !boxes; i++) {
    boxes = (await page.locator(".box.stale").count()) > 0;
    if (!boxes) await page.waitForTimeout(25);
  }
  check(boxes, "at least one .box.stale appears while the chain recomputes");
  await page.waitForFunction(() => !document.querySelector(".box.stale"), null, { timeout: 30000 });

  await slowRun(page, "slow run");
  const op = await page.evaluate(() => getComputedStyle(document.querySelector(".canvas-frame .preview, .canvas-frame .compare-canvas")).opacity);
  await page.waitForTimeout(400);
  const op2 = await page.evaluate(() => getComputedStyle(document.querySelector(".canvas-frame .preview, .canvas-frame .compare-canvas")).opacity);
  check(Number(op2) < 1, `the canvas is dimmed (opacity ${op} → ${op2})`);
  await page.click(".run-progress button:has-text('Cancel')");
  await page.waitForFunction(() => !document.querySelector(".canvas-frame.stale"), null, { timeout: 15000 });
  check(true, "the dim is gone once the run ends");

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

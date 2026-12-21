// Texture by tone (#216): the strip in the Fill card. Applies the Mixed bands preset, opens Fill,
// picks the middle range (its bands ringed on the picture) and gives it Stipple, nudges an edge with →, and checks the drawing changed.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/mixed-fill.smoke.mjs
// SHOT=path.png also saves a picture of the Fill card; RING_SHOT=path.png one of the ringed picture.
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

let browser;
try {
  await ready;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(APP_URL);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });

  await page.click("header.top .presets-btn");
  await page.waitForSelector('.gallery .look[data-preset="mixed-bands"]');
  await page.click('.gallery .look[data-preset="mixed-bands"]');
  await page.waitForFunction(() => document.querySelector(".notice")?.textContent?.includes("saved as a checkpoint"), null, { timeout: 30000 });

  // Open the Fill card from its box in the recipe strip.
  await page.locator(".strip .box", { has: page.locator(".name", { hasText: /^Fill$/ }) }).locator(".pic").first().click();
  const card = page.locator("aside.side .card.step", { has: page.locator(".card-head .title", { hasText: /^Fill$/ }) }).first();
  const control = card.locator('[data-param="textureRanges"]');
  await control.waitFor({ timeout: 15000 });
  // The setup chip's title carries the stroke count (the old .stats row is gone).
  const strokes = () => page.evaluate(() => /([\d,]+) strokes?/.exec(document.querySelector(".setup-chip")?.getAttribute("title") ?? "")?.[1] ?? null);
  const settled = () => page.waitForFunction(() => !document.querySelector(".box.stale") && !document.querySelector(".canvas-frame.stale"), null, { timeout: 30000 });
  await settled();
  await page.waitForTimeout(500);
  // The band numbers come from the last run; wait for them.
  await control.locator(".ranges-nums span").first().waitFor({ timeout: 15000 }).catch(() => {});

  const ranges = control.locator(".ranges-strip button.range");
  check((await ranges.count()) === 3, `the strip shows 3 range buttons (${await ranges.count()})`);
  const nums = await control.locator(".ranges-nums span").count();
  check(nums === 6, `band numbers above the strip: ${nums} (Levels makes 6 bands)`);
  console.log("     ranges:", await ranges.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))));

  const before = await strokes();
  await ranges.nth(1).click();
  check((await ranges.nth(1).getAttribute("aria-pressed")) === "true", "clicking the middle range picks it");
  // The picked range's bands are ringed on the picture (the Fill stage's lines keep their band).
  // The preset opens comparing stages; the ring is on the single view of the Fill stage.
  const done = page.getByRole("button", { name: "Done comparing" });
  if (await done.count()) await done.click();
  const ring = page.locator("svg.preview path.focus-ring");
  const ringed = await ring.first().waitFor({ state: "attached", timeout: 15000 }).then(() => true, () => false);
  check(ringed, `picking a range rings its bands on the picture (${await ring.count()} .focus-ring path(s))`);
  if (process.env.RING_SHOT) {
    await page.locator("svg.preview").first().screenshot({ path: process.env.RING_SHOT });
    console.log(`     saved ${process.env.RING_SHOT}`);
  }
  const head = await control.locator(".ranges-sel-head").textContent();
  check(/^Range 2 · 20–80 % dark/.test(head ?? ""), `the picked range is described: "${head}"`);
  await control.locator(".ranges-chips button", { hasText: "Stipple" }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-param="textureRanges"] .ranges-strip button.range')[1]?.getAttribute("aria-label")?.endsWith("Stipple"), null, { timeout: 10000 }).catch(() => {});
  const label2 = await ranges.nth(1).getAttribute("aria-label");
  check(label2?.endsWith("Stipple") ?? false, `the middle range is now Stipple: "${label2}"`);
  check((await control.locator(".ranges-settings").textContent()) === "Stipple settings ↓", "the settings link names the texture");

  // The line count changes once the run with stipple lands.
  let after = before;
  const t0 = Date.now();
  while (Date.now() - t0 < 30000 && after === before) {
    await page.waitForTimeout(250);
    after = await strokes();
  }
  check(before !== null && after !== null && after !== before, `the stroke count changed after the texture change (${before} → ${after})`);

  // → on the first edge's handle moves it up by 1 %.
  const edge = control.locator(".ranges-strip button.edge").first();
  const pctOf = (s) => Number(/at (\d+) % dark/.exec(s ?? "")?.[1]);
  const e0 = pctOf(await edge.getAttribute("aria-label"));
  await edge.focus();
  await edge.press("ArrowRight");
  await page.waitForTimeout(300);
  const e1 = pctOf(await control.locator(".ranges-strip button.edge").first().getAttribute("aria-label"));
  check(e1 === e0 + 1, `→ on the first edge moves it from ${e0} % to ${e1} %`);
  const focused = await page.evaluate(() => document.activeElement?.classList.contains("edge"));
  check(focused === true, "the edge keeps the focus after the move");

  // The settings link brings Stipple's settings into view and flashes them.
  await control.locator(".ranges-settings").click();
  const flashed = await card.locator('[data-param="stippleSpacing"].flash').count();
  check(flashed === 1, "Stipple settings ↓ flashes Stipple spacing");

  // Both ends are labelled, and the strip fits inside the card.
  const ends = await control.locator(".ranges-ends").textContent();
  check(ends?.startsWith("Light") && ends.endsWith("Dark"), `the ends read Light … Dark ("${ends}")`);
  const fit = await control.evaluate((el) => {
    const c = el.closest(".card").getBoundingClientRect();
    const s = el.querySelector(".ranges-strip").getBoundingClientRect();
    const g = el.querySelector(".ranges-chips").getBoundingClientRect();
    return s.left >= c.left && s.right <= c.right && g.right <= c.right;
  });
  check(fit, "the strip and the chips fit inside the card");

  await settled();
  await page.waitForTimeout(1200);
  if (process.env.SHOT) {
    await control.scrollIntoViewIfNeeded();
    await control.screenshot({ path: process.env.SHOT });
    console.log(`     saved ${process.env.SHOT}`);
  }
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

// The Adjust step's card (#223): adds Adjust right after the source from the strip's "+", checks which
// settings are up front and which fold under More settings, that adding it leaves Threshold's result
// alone, its slider still previews and the picture stays sharp throughout, and that Brightness 40 changes the canvas and 0 brings it back.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/adjust.smoke.mjs
// SHOT=path.png also saves a picture of the window.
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

  const canvas = page.locator(".canvas-frame");
  const shot = () => canvas.screenshot();
  const settled = async () => {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector(".box.stale") && !document.querySelector(".canvas-frame.stale"), null, { timeout: 60000 });
    await page.waitForTimeout(1000);
  };
  const look = async (key) => {
    await page.locator(`.strip .box[data-key="${key}"] .pic`).first().click();
    await settled();
  };
  /** Boxes that wait for a Run. Stroke order, on-demand itself, always does while a slider moves. */
  const waiting = (key) => page.locator(`.strip .box[data-key="${key}"] .box-note`, { hasText: "Not run yet" }).count();
  await look("threshold");
  const before = await shot();

  await page.click('.strip .gap[data-gap="0"] .plus');
  const offer = page.locator('.add-menu [role=menuitem][data-step="adjust"]');
  await offer.waitFor({ timeout: 10000 }).catch(() => {});
  check((await offer.count()) === 1, "+ after the source offers Adjust");
  await offer.click();
  await page.waitForSelector('.strip .box[data-key="adjust"].sel', { timeout: 15000 });

  const card = page.locator("aside.side .card.step", { has: page.locator(".card-head .title", { hasText: /^Adjust$/ }) }).first();
  const more = card.locator("details.more");
  for (const name of ["brightness", "contrast"]) {
    const p = card.locator(`[data-param="${name}"]`);
    check((await p.isVisible()) && (await more.locator(`[data-param="${name}"]`).count()) === 0, `${name} is up front`);
  }
  const summary = (await more.locator("summary").textContent())?.trim();
  check(summary === "More settings (5)", `the rest folds: "${summary}"`);
  for (const name of ["brightness", "contrast", "gamma", "localContrast", "sharpen", "sharpenRadius", "smooth"]) {
    const p = card.locator(`[data-param="${name}"]`);
    check((await p.locator("input[type=range]").count()) === 1 && (await p.locator("input.num").count()) === 1, `${name} has a slider and a number field`);
  }

  const setBrightness = async (v) => {
    const field = card.locator('[data-param="brightness"] input.num');
    await field.fill(v);
    await field.press("Enter");
    await field.blur();
    await settled();
  };
  await settled();
  const plain = await shot();
  await setBrightness("40");
  check(!(await shot()).equals(plain), "Brightness 40 changes the canvas, with no Run to press");
  if (process.env.SHOT) {
    await page.screenshot({ path: process.env.SHOT });
    console.log(`     saved ${process.env.SHOT}`);
  }
  await setBrightness("0");
  check((await shot()).equals(plain), "Brightness back at 0 gives the first picture again");

  await look("threshold");
  check((await shot()).equals(before), "Adjust at its defaults leaves Threshold's result as it was");

  // While Threshold's own slider is dragged, its box still shows its result, not the traced photo.
  await page.locator('aside.side [data-param="mode"] select').selectOption("fixed").catch(() => {});
  await settled();
  /** The canvas picture's long side in pixels: a drag preview (400) has fewer than the full result. */
  const picPx = () =>
    page.evaluate(async () => {
      const i = new Image();
      i.src = document.querySelector(".canvas-frame svg.preview image").getAttribute("href");
      await i.decode();
      return Math.max(i.naturalWidth, i.naturalHeight);
    });
  const sharp = await picPx();
  const box = await page.locator('aside.side [data-param="level"] input[type=range]').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 5 });
  await page.waitForTimeout(1500);
  check((await waiting("threshold")) + (await waiting("centerline")) === 0, "dragging Threshold's Level still previews Threshold and Centerline");
  if (process.env.DRAG_SHOT) await page.screenshot({ path: process.env.DRAG_SHOT });
  const dragged = await picPx();
  await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector(".chip-status"), null, { timeout: 20000 }).catch(() => {});
  const released = await picPx();
  check(dragged === sharp && released === sharp, `the picture stays sharp while Level moves and after (${sharp} px, ${dragged} while dragging, ${released} after)`);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

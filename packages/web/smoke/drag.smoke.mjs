// Dragging a slider (#223): the picture being looked at follows it at full size, before the
// lines and strip pictures are ready, and never goes blurry on the way, on letting go or after.
// Checks the order things appear in, not how fast (drag-timing.mjs measures that).
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/drag.smoke.mjs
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(APP_URL);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });

  const settled = async () => {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector(".chip-status, .box.stale, .canvas-frame.stale"), null, { timeout: 60000 });
    await page.waitForTimeout(1000);
  };
  const shot = () => page.locator(".canvas-frame").screenshot();

  /** Watch the canvas's pictures and Centerline's strip picture: `__log` gets { t, what, band, href, px }. */
  await page.evaluate(() => {
    window.__log = [];
    const note = (node) => {
      const canvas = node.closest?.(".canvas-frame") && node.matches("image");
      const strip = node.matches?.('.strip .box[data-key="centerline"] img.now');
      if (!canvas && !strip) return;
      const e = { t: performance.now(), what: canvas ? "canvas" : "centerline", band: node.closest(".strip-band")?.dataset.band ?? null, href: node.getAttribute(canvas ? "href" : "src"), px: 0 };
      window.__log.push(e);
      if (!canvas) return;
      const i = new Image();
      i.onload = () => (e.px = Math.max(i.naturalWidth, i.naturalHeight));
      i.src = e.href;
    };
    new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === "attributes") note(m.target);
        else for (const n of m.addedNodes) if (n.nodeType === 1) [n, ...n.querySelectorAll("image, img")].forEach(note);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "src"] });
  });
  const clear = () => page.evaluate(() => void (window.__log = []));
  /** What changed since `clear`; a picture that was already gone again before it could be measured has px 0. */
  const log = () => page.evaluate(() => window.__log);
  const sizes = (l) => [...new Set(l.filter((e) => e.what === "canvas" && e.px).map((e) => e.px))].sort((a, b) => a - b);
  const until = (what, band = null) =>
    page.waitForFunction(([w, b]) => window.__log.some((e) => e.what === w && (b === null || e.band === b)), [what, band], { timeout: 20000 }).then(() => true, () => false);
  const canvasPx = () =>
    page.evaluate(async () => {
      const i = new Image();
      i.src = document.querySelector(".canvas-frame svg.preview image").getAttribute("href");
      await i.decode();
      return Math.max(i.naturalWidth, i.naturalHeight);
    });

  await page.click('.strip .gap[data-gap="0"] .plus');
  await page.locator('.add-menu [role=menuitem][data-step="adjust"]').click();
  await page.waitForSelector('.strip .box[data-key="adjust"].sel', { timeout: 15000 });
  await settled();
  const sharp = await canvasPx();
  check(sharp > 400, `the sample's full size is bigger than a drag preview (${sharp} px)`);

  /** Press on a slider, `from` of the way along it; returns a move to another place on it. */
  const grab = async (selector, from = 0.5) => {
    const el = page.locator(selector).first();
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    const to = (f) => page.mouse.move(b.x + b.width * f, b.y + b.height / 2);
    await to(from);
    await clear();
    await page.mouse.down();
    return to;
  };
  const BRIGHTNESS = 'aside.side [data-param="brightness"] input[type=range]';

  // One move, held: the picture first, then the lines.
  let to = await grab(BRIGHTNESS);
  await to(0.62);
  const both = (await until("canvas")) && (await until("centerline"));
  let l = await log();
  const first = (what) => l.find((e) => e.what === what)?.t ?? Infinity;
  check(both && first("canvas") < first("centerline"), `the picture changes before Centerline's strip picture does (${Math.round(first("centerline") - first("canvas"))} ms before)`);

  // Back and forth: always sharp, and the marks keep up.
  await clear();
  const swing = (i) => 0.5 + 0.2 * Math.sin(i / 10);
  for (let i = 0; i < 90; i++) {
    await to(swing(i));
    await page.waitForTimeout(16);
  }
  l = await log();
  check(sizes(l).join() === String(sharp), `every picture while dragging is full size (${sizes(l).join(", ")} px)`);
  const marks = new Set(l.filter((e) => e.what === "centerline").map((e) => e.href)).size;
  check(marks >= 3, `Centerline's strip picture changed at least 3 times while dragging (${marks})`);

  // Resting: the newest position won, and nothing about the picture changes on letting go.
  await page.waitForTimeout(1500);
  const resting = await shot();
  await clear();
  await page.mouse.up();
  await settled();
  l = await log();
  check(sizes(l).every((px) => px >= sharp), `no smaller picture appears on letting go (${sizes(l).join(", ") || "none"} px)`);
  check((await shot()).equals(resting), "the picture under a resting slider is already the final one");

  // Type another value, then press the slider where it last rested: that picture is still in the
  // view worker's hands, but no longer on the canvas.
  const field = page.locator('aside.side [data-param="brightness"] input.num');
  await field.fill("-60");
  await field.press("Enter");
  await field.blur();
  await settled();
  check(!(await shot()).equals(resting), "typing another Brightness changes the picture");
  await grab(BRIGHTNESS, swing(89));
  await page.waitForTimeout(1500);
  check((await shot()).equals(resting), "pressing the slider where it was brings that picture back, before letting go");
  await page.mouse.up();
  await settled();

  // Compare: each strip as its stage is ready; the source stays put.
  await page.click(".canvas-tools button:has-text('Compare')");
  await page.waitForSelector(".compare-canvas .strip-band");
  await page.click('.strip .box[data-key="centerline"] .pic', { modifiers: ["Shift"] });
  await page.waitForFunction(() => document.querySelectorAll(".compare-canvas .strip-band").length === 3);
  await settled();
  const strips = () => page.$$eval(".compare-canvas .strip-band", (els) => Object.fromEntries(els.map((e) => [e.dataset.band, e.innerHTML])));
  const before = await strips();
  check(Object.keys(before).join() === "source,adjust,centerline", `comparing the source, Adjust and Centerline (${Object.keys(before).join(", ")})`);
  await page.evaluate(() => {
    window.__bands = {};
    const all = document.querySelector(".compare-canvas");
    new MutationObserver((ms) => {
      for (const m of ms) {
        const band = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest(".strip-band")?.dataset.band;
        if (band) window.__bands[band] ??= performance.now();
      }
    }).observe(all, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "d"] });
  });
  to = await grab(BRIGHTNESS);
  await page.evaluate(() => void (window.__bands = {}));
  await to(0.35);
  const compared = await page.waitForFunction(() => window.__bands.adjust && window.__bands.centerline, null, { timeout: 20000 }).then(() => true, () => false);
  const bands = await page.evaluate(() => window.__bands);
  check(compared, "in Compare, Adjust's and Centerline's strips change without letting go");
  check(bands.adjust < bands.centerline, `Adjust's strip changes before Centerline's (${Math.round(bands.centerline - bands.adjust)} ms before)`);
  await page.waitForTimeout(500);
  check((await strips()).source === before.source, "the source strip doesn't change");
  await page.mouse.up();
  await settled();
  await page.click(".canvas-tools button:has-text('Done comparing')").catch(() => page.click("button:has-text('Done comparing')"));

  // A quick step behind a slower one: Adjust with Sharpen is over the time limit, but it isn't what moves.
  await page.click('.strip .box[data-key="adjust"] .pic');
  await page.locator("aside.side details.more summary").first().click();
  const sharpen = page.locator('aside.side [data-param="sharpen"] input.num');
  await sharpen.fill("150");
  await sharpen.press("Enter");
  await sharpen.blur();
  await page.click('.strip .box[data-key="threshold"] .pic');
  await settled();
  await page.locator('aside.side [data-param="mode"] select').selectOption("fixed").catch(() => {});
  await settled();
  to = await grab('aside.side [data-param="level"] input[type=range]');
  for (let i = 0; i < 30; i++) {
    await to(0.5 + 0.2 * Math.sin(i / 10));
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(500);
  l = await log();
  check(sizes(l).join() === String(sharp), `Threshold's Level stays sharp behind a slower Adjust (${sizes(l).join(", ")} px)`);
  await page.mouse.up();
  await settled();

  // Page mode shows the end result, which only the marks draw; the margin moves the picture on the paper.
  await page.getByRole("button", { name: "Page", exact: true }).click();
  await settled();
  const d = () => page.$$eval(".canvas-frame svg.preview path", (els) => els.map((e) => e.getAttribute("d")).join("|"));
  const lines = await d();
  to = await grab('aside.side input[type=range]');
  await to(0.8);
  const followed = await page.waitForFunction((was) => [...document.querySelectorAll(".canvas-frame svg.preview path")].map((e) => e.getAttribute("d")).join("|") !== was, lines, { timeout: 20000 }).then(() => true, () => false);
  check(followed, "in Page mode the lines follow the margin while it's dragged");
  await page.mouse.up();
  await settled();

  check(errors.length === 0, `no errors in the console${errors.length ? `: ${errors.join(" / ")}` : ""}`);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

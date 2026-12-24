// How smoothly the picture follows a slider (#223). Prints a table; nothing passes or fails
// here, since timings depend on the machine (drag.smoke.mjs checks the order things appear in).
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/drag-timing.mjs [dist folder] [photo]
// To compare two versions, build each into its own folder and give the folder's full path.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5199);
const BASE = process.env.BASE ?? "/plotlab/";
const [dist, photo] = process.argv.slice(2);
const root = fileURLToPath(new URL("..", import.meta.url));

const server = spawn("pnpm", ["exec", "vite", "preview", "--port", String(PORT), "--strictPort", ...(dist ? ["--outDir", dist] : [])], { cwd: root, stdio: "pipe", env: { ...process.env, BASE } });
await new Promise((resolve, reject) => {
  server.stdout.on("data", (d) => String(d).includes(String(PORT)) && resolve());
  server.on("exit", (c) => reject(new Error(`vite preview exited (${c})`)));
});

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`http://localhost:${PORT}${BASE}`);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });
  const settled = async () => {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector(".chip-status, .box.stale, .canvas-frame.stale"), null, { timeout: 90000 });
    await page.waitForTimeout(800);
  };
  if (photo) {
    await page.locator("input[type=file]").first().setInputFiles(photo);
    await page.waitForTimeout(4000);
  }
  await page.click('.strip .gap[data-gap="0"] .plus');
  await page.locator('.add-menu [role=menuitem][data-step="adjust"]').click();
  await page.waitForSelector('.strip .box[data-key="adjust"].sel', { timeout: 15000 });
  await settled();

  /** `__log`: every canvas change (`what` = its Compare strip, or "canvas") and every new Centerline strip picture. */
  await page.evaluate(() => {
    window.__log = [];
    const note = (node) => {
      const canvas = !!node.closest?.(".canvas-frame svg") && node.matches("image, path");
      if (!canvas && !node.matches?.('.strip .box[data-key="centerline"] img.now')) return;
      const e = { t: performance.now(), what: canvas ? (node.closest(".strip-band")?.dataset.band ?? "canvas") : "marks", px: 0 };
      window.__log.push(e);
      if (!node.matches("image")) return;
      const i = new Image();
      i.onload = () => (e.px = Math.max(i.naturalWidth, i.naturalHeight));
      i.src = node.getAttribute("href");
    };
    new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === "attributes") note(m.target);
        else for (const n of m.addedNodes) if (n.nodeType === 1) [n, ...n.querySelectorAll("image, path, img")].forEach(note);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "src", "d"] });
  });

  /** Hold a slider and swing it for 90 moves, 16 ms apart; how `what` followed. */
  const drag = async (label, selector, what, end = null) => {
    const el = page.locator(selector).first();
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    const to = (f) => page.mouse.move(b.x + b.width * f, b.y + b.height / 2);
    await to(0.5);
    await page.mouse.down();
    await page.evaluate(() => void (window.__log = []));
    const from = await page.evaluate(() => performance.now());
    for (let i = 1; i <= 90; i++) {
      await to(0.5 + 0.3 * Math.sin(i / 10));
      await page.waitForTimeout(16);
    }
    if (end !== null) {
      await to(end);
      await page.waitForTimeout(30);
    }
    const up = await page.evaluate(() => performance.now());
    await page.mouse.up();
    // The full result is in when the chip stops saying it's refining.
    const done = await page.evaluate(() => new Promise((resolve) => {
      const tick = () => (document.querySelector(".chip-status") ? requestAnimationFrame(tick) : resolve(performance.now()));
      requestAnimationFrame(() => requestAnimationFrame(tick));
    }));
    await settled();
    const log = await page.evaluate(() => window.__log);
    const times = (w) => log.filter((e) => e.what === w && e.t > from && e.t < up).map((e) => e.t).filter((t, i, a) => !i || t - a[i - 1] > 3);
    const seen = times(what);
    const gaps = seen.slice(1).map((t, i) => t - seen[i]).sort((x, y) => x - y);
    const at = (q) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))] ?? NaN);
    const perSecond = (n) => +(n / ((up - from) / 1000)).toFixed(1);
    return {
      drag: label,
      "per second": perSecond(seen.length),
      "first (ms)": Math.round((seen[0] ?? NaN) - from),
      "median gap": at(0.5),
      "95% of gaps under": at(0.95),
      "longest gap": at(1),
      "sizes (px)": [...new Set(log.filter((e) => e.what === what && e.px && e.t < up).map((e) => e.px))].sort((x, y) => x - y).join("/"),
      "marks per second": perSecond(times("marks").length),
      "full after (ms)": Math.round(done - up),
    };
  };
  const slider = (name) => `aside.side [data-param="${name}"] input[type=range]`;

  const rows = [await drag("Brightness", slider("brightness"), "canvas")];
  await page.locator("aside.side details.more summary").first().click();
  rows.push(await drag("Sharpen", slider("sharpen"), "canvas"));
  const sharpen = page.locator('aside.side [data-param="sharpen"] input.num');
  await sharpen.fill("0");
  await sharpen.press("Enter");
  await sharpen.blur();
  await settled();

  await page.click(".canvas-tools button:has-text('Compare')");
  await page.waitForSelector(".compare-canvas .strip-band");
  await page.click('.strip .box[data-key="centerline"] .pic', { modifiers: ["Shift"] });
  await settled();
  rows.push(await drag("Compare: Adjust's strip", slider("brightness"), "adjust"));
  rows.push(await drag("Compare: Centerline's strip", slider("brightness"), "centerline"));
  await page.click("button:has-text('Done comparing')");

  await page.click(".modes button:has-text('Page')");
  await settled();
  rows.push(await drag("End result: Margin", 'aside.side input[aria-label="Margin"]', "canvas"));
  await page.click(".modes button:has-text('Design')");
  console.table(rows);

  await page.click('.strip .box[data-key="adjust"] .pic');
  await settled();
  const after = [];
  for (let k = 1; k <= 8; k++) after.push((await drag("", slider("brightness"), "canvas", 0.3 + 0.04 * k))["full after (ms)"]);
  console.log(`full result after letting go of Brightness, eight different places (ms): ${after.join(", ")}`);
} finally {
  await browser?.close();
  server.kill();
}

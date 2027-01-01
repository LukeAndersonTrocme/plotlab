// Drawings on one page (ADR 0021): add a second drawing, switch, hide, pen of its own, export, reload.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/drawings.smoke.mjs
// PICTURE=file uses that picture instead of the sample; SHOT=dir also saves pictures of the window there.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5199);
const BASE = process.env.BASE ?? "/plotlab/";
const root = fileURLToPath(new URL("..", import.meta.url));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const recipe = {
  schemaVersion: 6, input: "image", target: { kind: "plotter" }, paper: { widthMm: 273, heightMm: 242 }, layout: { marginMm: 20 },
  inks: [{ id: "k", name: "Black", color: "#1a1a1a", mix: "multiply", widthMm: 0.5 }, { id: "g", name: "Grey", color: "#8a8a8a", mix: "multiply", widthMm: 0.5 }],
  steps: [{ step: "tone" }, { step: "levels" }, { step: "bands" }, { step: "fill", params: { kind: "single" } }],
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
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const shot = (name) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
  const idle = async () => {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector(".chip-status"), null, { timeout: 60000 });
    await page.waitForTimeout(400);
  };
  const strokes = () => page.locator("svg.preview g[data-ink] > path:last-child").evaluateAll((ps) => ps.map((p) => `${p.getAttribute("stroke")}:${(p.getAttribute("d").match(/M/g) ?? []).length}`));
  const tab = (name) => page.locator(".drawing .name", { hasText: name });
  await page.goto(`http://localhost:${PORT}${BASE}`);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });
  if (process.env.PICTURE) await page.setInputFiles("input.open-file", process.env.PICTURE);
  await idle();
  await page.setInputFiles("input.open-file", { name: "dots.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(recipe)) });
  await idle();
  const dots = await strokes();
  check(dots.length === 1 && (await page.locator(".drawing").count()) === 0, `one drawing: no tabs (${dots})`);
  await page.click(".drawing-add");
  await shot("1-menu");
  const box = await page.locator(".popover").boundingBox();
  check(box.y >= 0 && box.y + box.height <= 950, "the menu fits in the window");
  await page.click("text=Start fresh");
  await idle();
  check((await page.locator(".drawing").count()) === 2, "two tabs after adding a drawing");
  check((await strokes()).includes(dots[0]), "the first drawing is still on the page, unchanged");
  await page.click(".presets-btn");
  await page.locator("text=Contour map").first().click();
  await idle();
  await page.click("text=Done comparing");
  await page.locator(".side-head .link").click().catch(() => {});
  await idle();
  check((await tab("Contour map").count()) === 1, "a preset names its drawing");
  let now = await strokes();
  check(now.length === 2 && now.includes(dots[0]), `both drawings on the page (${now})`);
  await page.click("text=Page");
  await page.locator('select[aria-label^="Ink for"]').first().selectOption("g");
  await idle();
  await page.locator("button", { hasText: /^Design$/ }).click();
  await idle();
  now = await strokes();
  check(now.some((s) => s.startsWith("#8a8a8a")) && now.includes(dots[0]), `each drawing has its own pen (${now})`);
  await shot("2-both");
  await page.locator(".box .pick").last().click();
  await idle();
  check((await page.locator("svg.preview g.around").count()) === 1, "the other drawing shows faintly around a step");
  await shot("3-step");
  const before = now.toSorted().join();
  await tab("Drawing 1").click();
  await idle();
  check((await strokes()).toSorted().join() === before, "switching changes nothing on the page");
  check((await page.locator(".box .lbl", { hasText: "Fill" }).count()) === 1, "the strip shows that drawing's steps");
  await page.locator(".drawing .eye").click();
  await idle();
  check((await strokes()).join() === dots[0], "a hidden drawing is off the page");
  await page.locator(".drawing .eye").click();
  await idle();
  await page.reload();
  await page.waitForSelector(".drawing");
  await idle();
  check((await strokes()).toSorted().join() === before, "both drawings are back after a reload");
  await page.locator("button", { hasText: /^Plot$/ }).click();
  await idle();
  await shot("4-plot");
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#plot-output button").filter({ hasText: /SVG/ }).first().click()]);
  const svg = await readFile(await file.path(), "utf8");
  check((svg.match(/inkscape:groupmode="layer"/g) ?? []).length === 2, "the exported file has a layer per drawing");
  await page.locator("button", { hasText: /^Design$/ }).click();
  await page.locator(".drawing.on .x").click();
  await idle();
  check((await page.locator(".drawing").count()) === 0, "removing one leaves an ordinary recipe");
  await page.locator('button[aria-label="Back"]').click();
  await idle();
  check((await strokes()).toSorted().join() === before, "Back brings it back");
  check(errors.length === 0, `no page errors ${errors.join(" | ")}`);
} catch (e) {
  check(false, String(e).split("\n").slice(0, 4).join(" "));
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}

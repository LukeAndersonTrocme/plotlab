// Masks (ADR 0022): a fade, its opposite on a second drawing, by tone, drag, Back, reload, export.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/masks.smoke.mjs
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
  const paths = () => page.locator("svg.preview g[data-ink] > path:last-child").evaluateAll((ps) => ps.map((p) => ({ ink: p.getAttribute("stroke"), d: p.getAttribute("d") })));
  const count = (p) => (p.d.match(/M/g) ?? []).length;
  /** Share of a pen's strokes that start left of the page's middle. */
  const leftShare = (p) => {
    const xs = [...p.d.matchAll(/M\s*(-?[\d.]+)/g)].map((m) => Number(m[1]));
    return xs.filter((x) => x < recipe.paper.widthMm / 2).length / xs.length;
  };
  const choose = (name) => page.locator(".mask-menu .seg button", { hasText: name }).first().click();
  const [all] = await paths();
  await page.locator(".box .pick").last().click();
  await idle();
  await page.click(".mask-btn");
  await choose(/^Fade$/);
  await page.click('.mask-menu button[aria-label="Stays on the left"]');
  await idle();
  await shot("m1-menu");
  const box = await page.locator(".popover").boundingBox();
  check(box.y >= 0 && box.y + box.height <= 950, "the menu fits in the window");
  let [dots] = await paths();
  check(count(dots) < count(all) * 0.8 && leftShare(dots) > 0.7, `a fade to the left thins the dots (${count(all)} → ${count(dots)}, ${leftShare(dots).toFixed(2)} on the left)`);
  const slider = page.locator('.mask-menu [data-param="mask-position"] input[type=range]');
  const r = await slider.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.7, r.y + r.height / 2, { steps: 8 });
  await page.waitForTimeout(500);
  const mid = (await paths())[0];
  await page.mouse.up();
  await idle();
  const after = (await paths())[0];
  check(mid.d !== dots.d && after.d !== dots.d, "the page follows the slider while it's dragged");
  await page.keyboard.press("Escape");
  await page.locator('button[aria-label="Back"]').click();
  await idle();
  check((await paths())[0].d === dots.d, "Back undoes the drag in one step");
  await page.click(".drawing-add");
  await page.click("text=Copy this drawing");
  await idle();
  await page.click("text=Page");
  await page.locator('select[aria-label^="Ink for"]').first().selectOption("g");
  await idle();
  await page.locator("button", { hasText: /^Design$/ }).click();
  await page.click(".mask-btn");
  await choose(/^Opposite$/);
  await idle();
  check((await page.locator(".mask-btn").textContent()).includes("opposite of Drawing 1"), "the button says what the mask is");
  await shot("m2-opposite");
  const two = await paths();
  const black = two.find((p) => p.ink === "#1a1a1a"), grey = two.find((p) => p.ink === "#8a8a8a");
  check(black.d === dots.d && leftShare(grey) < 0.3, `the opposite is on the right (${leftShare(grey).toFixed(2)} on the left)`);
  check(Math.abs(count(black) + count(grey) - count(all)) < count(all) * 0.1, `together they make one picture (${count(black)} + ${count(grey)} of ${count(all)})`);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.waitForSelector(".drawing");
  await idle();
  const same = async () => (await paths()).map((p) => p.ink + p.d).toSorted().join() === two.map((p) => p.ink + p.d).toSorted().join();
  check(await same(), "the masks are back after a reload");
  await tab("Drawing 1").click();
  await idle();
  check(await same(), "switching changes nothing on the page");
  await page.click(".mask-btn");
  await choose(/^By tone$/);
  await idle();
  await shot("m3-tone");
  const tone = await paths();
  check(tone.length === 2 && !(await same()), "by tone: both drawings change");
  await page.keyboard.press("Escape");
  await page.locator("button", { hasText: /^Plot$/ }).click();
  await idle();
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#plot-output button").filter({ hasText: /SVG/ }).first().click()]);
  const svg = await readFile(await file.path(), "utf8");
  const exported = (svg.replace(/<metadata[\s\S]*?<\/metadata>/, "").match(/<path |<polyline /g) ?? []).length;
  check(exported > 0 && svg.includes("opposite"), `the file has the masked lines and its recipe the masks (${exported})`);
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

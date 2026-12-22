// The Adjust step's card (#223): adds Adjust right after the source from the strip's "+", checks which
// settings are up front and which fold under More settings, then runs Brightness 40 and back to 0
// and checks the canvas changes and comes back.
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

  // Adjust is on-demand: press its Run, wait for the button to go and the canvas to settle.
  const runButton = card.getByRole("button", { name: "Run adjust" });
  const runAdjust = async () => {
    await runButton.waitFor({ timeout: 15000 });
    await runButton.click();
    await card.locator(".run-row").waitFor({ state: "detached", timeout: 60000 });
    await page.waitForFunction(() => !document.querySelector(".box.stale") && !document.querySelector(".canvas-frame.stale"), null, { timeout: 60000 });
    await page.waitForTimeout(1000);
  };
  const shot = () => page.locator(".canvas-frame").screenshot();
  const setBrightness = async (v) => {
    const field = card.locator('[data-param="brightness"] input.num');
    await field.fill(v);
    await field.press("Enter");
    await field.blur();
  };

  await runAdjust();
  const plain = await shot();
  await setBrightness("40");
  await runAdjust();
  const bright = await shot();
  check(!bright.equals(plain), "Brightness 40 changes the canvas");
  if (process.env.SHOT) {
    await page.screenshot({ path: process.env.SHOT });
    console.log(`     saved ${process.env.SHOT}`);
  }
  await setBrightness("0");
  // Back at settings it has run before, it may come straight from the cache, with no Run to press.
  await page.waitForTimeout(1000);
  if (await runButton.count()) await runAdjust();
  check((await shot()).equals(plain), "Brightness back at 0 gives the first picture again");
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

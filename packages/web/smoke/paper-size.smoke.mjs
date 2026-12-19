// #185, #186: type a custom paper size in Page, pick the NextDraw 1117, and get a warning
// when the paper is bigger than the plotter's bed.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/paper-size.smoke.mjs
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(APP_URL);
  await page.click('nav.modes button:has-text("Page")');
  await page.waitForSelector(".page-panel");

  const w = page.getByLabel("Paper width in mm");
  const h = page.getByLabel("Paper height in mm");
  const chip = () => page.textContent(".setup-chip .paper");
  const setSide = async (field, text) => {
    await field.fill(text);
    await field.press("Enter");
  };

  await setSide(w, "273");
  await setSide(h, "242");
  check((await chip())?.trim() === "Shikishi landscape", `273 × 242 reads as Shikishi landscape (${await chip()})`);
  check((await page.inputValue('select[aria-label="Paper size"]')) === "Shikishi", "the size list shows Shikishi");

  await setSide(w, "250");
  check((await chip())?.trim() === "250 × 242 mm", `an unnamed size reads in mm (${await chip()})`);
  check((await page.inputValue('select[aria-label="Paper size"]')) === "", "the size list shows Custom");

  await setSide(w, "abc");
  check((await w.inputValue()) === "250", `junk snaps back to the last size (${await w.inputValue()})`);

  await page.selectOption("#machine-profile", "nextdraw-1117");
  check((await page.locator(".page-panel .hint.warn").count()) === 0, "250 × 242 mm fits the NextDraw: no warning");
  await setSide(w, "500");
  check((await page.locator(".page-panel .hint.warn").count()) === 1, "500 × 242 mm is too big for the NextDraw: warning shown");

  await page.selectOption('select[aria-label="Paper size"]', "A4");
  await page.waitForFunction(() => document.querySelector(".setup-chip .paper")?.textContent?.trim() === "A4 landscape");
  check((await w.inputValue()) === "297" && (await h.inputValue()) === "210", `picking A4 keeps landscape and fills the fields (${await w.inputValue()} × ${await h.inputValue()})`);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

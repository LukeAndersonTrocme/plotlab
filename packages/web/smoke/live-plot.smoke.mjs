// #188: Follow the plot in Plot mode: grey plot underneath, the drawing grows in real time,
// Pause freezes it, leaving Plot mode stops it.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/live-plot.smoke.mjs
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
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });
  await page.click('nav.modes button:has-text("Plot")');
  await page.click("button.live-toggle");
  await page.waitForSelector("svg.preview .ghost path");
  check((await page.locator("svg.preview .ghost path").count()) > 0, "Follow the plot shows the whole plot in grey");
  const drawn = () => page.$$eval("svg.preview g[data-ink] path", (ps) => ps.reduce((n, p) => n + (p.getAttribute("d") ?? "").length, 0));
  check((await drawn()) === 0, "nothing drawn before Start");
  await page.click("button.live-start");
  await page.waitForTimeout(1000);
  const a = await drawn();
  await page.waitForTimeout(1500);
  const b = await drawn();
  check(b > a, `the drawing grows while it runs (${a} → ${b})`);
  await page.click("button.live-pause");
  const c = await drawn();
  await page.waitForTimeout(1000);
  check((await drawn()) === c, "Pause freezes the drawing");
  check((await page.textContent(".live-time"))?.includes("left") === true, `time left shows (${await page.textContent(".live-time")})`);
  // Showing one pen: Follow the plot follows every pen, so it's off until All pens.
  await page.click("button.live-toggle");
  await page.click(".pass-strip .box[data-pass] >> nth=0");
  check(await page.locator("button.live-toggle").isDisabled(), "Follow the plot is off while one pen is shown");
  await page.click("button.all-pens");
  await page.click('nav.modes button:has-text("Design")');
  await page.waitForTimeout(300);
  check((await page.locator("svg.preview .ghost").count()) === 0, "leaving Plot mode stops following");
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");

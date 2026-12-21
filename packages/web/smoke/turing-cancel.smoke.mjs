// Turing on several workers (#154): a Run starts strip workers, and Cancel stops every one.
// Run with `pnpm --filter @plotlab/web smoke:turing` (builds with BASE=/plotlab/ first).
//
// Nested workers don't show in page.workers() or over CDP, so this serves dist itself and
// appends a heartbeat to the strip worker's script: each strip posts its id on a
// BroadcastChannel every 50 ms, which the page listens to. Beats show strips running;
// silence after Cancel shows they all stopped.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = 4176;
const BASE = "/plotlab/";
const dist = fileURLToPath(new URL("../dist", import.meta.url));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

const HEARTBEAT = `\n;(() => { const bc = new BroadcastChannel("strip-smoke"); const id = Math.random(); setInterval(() => bc.postMessage(id), 50); })();\n`;
const TYPES = { js: "text/javascript", html: "text/html", css: "text/css", wasm: "application/wasm", jpg: "image/jpeg", png: "image/png", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2" };
const server = createServer((req, res) => {
  let path = decodeURIComponent(req.url.split("?")[0]);
  if (!path.startsWith(BASE)) return res.writeHead(404).end();
  path = path.slice(BASE.length - 1);
  if (path.endsWith("/")) path += "index.html";
  const file = dist + path;
  if (!existsSync(file)) return res.writeHead(404).end();
  let body = readFileSync(file);
  if (/\/strip-worker-[^/]+\.js$/.test(path)) body = Buffer.concat([body, Buffer.from(HEARTBEAT)]);
  res.writeHead(200, { "content-type": TYPES[path.split(".").pop()] ?? "application/octet-stream" }).end(body);
});
await new Promise((resolve) => server.listen(PORT, resolve));

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://localhost:${PORT}${BASE}`);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });
  await page.evaluate(() => {
    window.__beats = [];
    new BroadcastChannel("strip-smoke").onmessage = (e) => window.__beats.push([e.data, performance.now()]);
  });
  /** Distinct strips heard in the last `ms`. */
  const heard = (ms) => page.evaluate((ms) => new Set(window.__beats.filter(([, t]) => t > performance.now() - ms).map(([id]) => id)).size, ms);

  await page.click("header.top .presets-btn");
  await page.waitForSelector('.gallery .look[data-preset="turing"]');
  await page.click('.gallery .look[data-preset="turing"]');
  await page.waitForFunction(() => document.querySelector(".notice")?.textContent?.includes("saved as a checkpoint"), null, { timeout: 30_000 });
  // Fine features, so the grid is big enough to be worth splitting.
  const size = page.locator("aside.side .param", { hasText: "Feature size" }).locator("input.num");
  await size.fill("1.5");
  await size.press("Enter");

  const cores = await page.evaluate(() => navigator.hardwareConcurrency);
  await page.click("aside.side button:has-text('Run reaction–diffusion')");
  await page.waitForSelector(".run-progress", { timeout: 30_000 });
  let most = 0;
  for (let i = 0; i < 100 && most < Math.min(2, cores - 1); i++) {
    await page.waitForTimeout(100);
    most = Math.max(most, await heard(300));
  }
  check(cores < 3 || most >= 2, `Run splits the Turing grid over strip workers (${most} heard on ${cores} cores)`);

  await page.click(".run-progress button:has-text('Cancel')");
  await page.waitForFunction(() => !document.querySelector(".run-progress"), null, { timeout: 10_000 });
  await page.waitForTimeout(800);
  const left = await heard(500);
  check(left === 0, `Cancel stops every strip worker (${left} still running)`);
} finally {
  await browser?.close();
  server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}

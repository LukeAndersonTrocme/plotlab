// The development server finishes the first drawing. In development StrictMode runs every effect,
// cleans it up and runs it again, which once left the editor talking to a stopped worker, on
// "Working…" for good; the built app, which the other smokes use, never does that.
// Run: pnpm --filter @plotlab/web smoke:dev
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5198);
const BASE = process.env.BASE ?? "/plotlab/";
const root = fileURLToPath(new URL("..", import.meta.url));
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort"], { cwd: root, stdio: "pipe", env: { ...process.env, BASE } });
const ready = new Promise((resolve, reject) => {
  server.stdout.on("data", (d) => String(d).includes(String(PORT)) && resolve());
  server.on("exit", (c) => reject(new Error(`vite exited (${c})`)));
});

let browser;
try {
  await ready;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
  await page.goto(`http://localhost:${PORT}${BASE}`);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 30_000 });
  console.log("ok   the first drawing finishes on the development server\n\ndev smoke passed");
} catch (e) {
  console.error(`FAIL the first drawing finishes on the development server\n${e}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}

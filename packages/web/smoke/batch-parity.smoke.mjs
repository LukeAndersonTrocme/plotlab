// Batch parity (#222): in a real browser, the files in the batch zip are byte-identical to
// exporting each image by hand, and (PNG inputs) to `plotlab run` on the saved recipe.
// JPEG is not checked against the CLI on purpose: the browser and jpeg-js decode it differently.
// Run: pnpm --filter @plotlab/web smoke:batch-parity  (builds first)
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5199);
const BASE = process.env.BASE ?? "/plotlab/";
const APP_URL = `http://localhost:${PORT}${BASE}`;
const root = fileURLToPath(new URL("..", import.meta.url));
const repo = fileURLToPath(new URL("../../..", import.meta.url));
const fixturePath = (n) => join(repo, "golden", "fixtures", n);
const fixture = (n) => readFileSync(fixturePath(n));
const png = (name) => ({ name, mimeType: "image/png", buffer: fixture(name) });
const work = mkdtempSync(join(tmpdir(), "plotlab-batch-parity-"));

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const same = (a, b) => !!a && !!b && Buffer.from(a).equals(Buffer.from(b));

const server = spawn("pnpm", ["exec", "vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: root, stdio: "pipe", env: { ...process.env, BASE } });
const ready = new Promise((resolve, reject) => {
  server.stdout.on("data", (d) => String(d).includes(String(PORT)) && resolve());
  server.on("exit", (c) => reject(new Error(`vite preview exited (${c})`)));
});

let browser;
try {
  await ready;
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(APP_URL);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });

  const menu = ".main-menu[role=menu]:not(.menu-sub)";
  const panel = ".batch-panel";
  const read = async (dl) => new Uint8Array(readFileSync(await dl.path()));
  const openMenu = async () => {
    await page.click("header.top button.brand");
    await page.waitForSelector(menu);
  };

  // 1. Open gradient.png, Plot mode, and download it by hand.
  await page.setInputFiles("input.open-file", png("gradient.png"));
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });
  await page.click(".modes button:has-text('Plot')");
  const byHand = async (format) => {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.click(`aside.side button[data-format="${format}"]`)]);
    return read(dl);
  };
  const batch = async (format, files = [png("gradient.png"), png("shapes.png")]) => {
    await openMenu();
    await page.click(`${menu} [role=menuitem]:has-text("Apply to several images")`);
    await page.waitForSelector(panel);
    await page.setInputFiles("input.batch-files", files);
    await page.click(`${panel} .seg button:has-text("${format.toUpperCase()}")`);
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 180_000 }), page.click(`${panel} button.primary`)]);
    const zip = unzipSync(await read(dl));
    await page.click(`${panel} button:has-text("Close")`);
    return zip;
  };
  const appSvg = await byHand("svg");

  // 2. Save the recipe from the main menu.
  await openMenu();
  const [rdl] = await Promise.all([page.waitForEvent("download"), page.click(`${menu} [role=menuitem]:has-text("Save recipe (.json)")`)]);
  const recipe = join(work, "recipe.json");
  copyFileSync(await rdl.path(), recipe);

  // 3. Batch: gradient.svg equals the hand export.
  const zip = await batch("svg");
  check(same(zip["gradient.svg"], appSvg), "SVG: zip gradient.svg equals the hand export, byte for byte");

  // 4. The CLI on copies of both PNGs.
  const inDir = join(work, "in");
  const outDir = join(work, "out");
  mkdirSync(inDir);
  for (const n of ["gradient.png", "shapes.png"]) copyFileSync(fixturePath(n), join(inDir, n));
  const r = spawnSync(process.execPath, ["--import", "tsx", "packages/cli/src/main.ts", "run", recipe, "-i", join(inDir, "*.png"), "-o", outDir], { cwd: repo, encoding: "utf8" });
  check(r.status === 0, `plotlab run exits 0 ${r.stderr ?? ""}`.trim());
  const cli = readdirSync(outDir);
  for (const n of ["gradient.svg", "shapes.svg"]) {
    check(cli.includes(n) && same(zip[n], readFileSync(join(outDir, n))), `SVG: zip ${n} equals plotlab run, byte for byte`);
  }

  // An SVG and a multi-page TIFF. Opening each fits the recipe to it (steps before its entry
  // stage switched off); the batch starts from that state, so both use the same recipe.
  for (const [name, mimeType] of [["drawing.svg", "image/svg+xml"], ["separations.tif", "image/tiff"]]) {
    const f = { name, mimeType, buffer: fixture(name) };
    const out = name.replace(/\.[^.]+$/, ".svg");
    await page.setInputFiles("input.open-file", f);
    await page.waitForFunction((n) => document.querySelector("header.top")?.textContent?.includes(n), name.replace(/\.[^.]+$/, ""), { timeout: 60_000 });
    const hand = await byHand("svg");
    const z = await batch("svg", [f]);
    check(same(z[out], hand), `SVG: zip ${out} from ${name} equals the hand export, byte for byte`);
    check(Buffer.from(hand).includes("<path"), `the ${name} export has lines in it`);
  }
  await page.setInputFiles("input.open-file", png("gradient.png"));
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });

  // 5. The same with a raster target: Page mode, Digital image.
  await page.click(".modes button:has-text('Page')");
  await page.click("aside.side .target-grid button:has-text('Digital image')");
  await page.click(".modes button:has-text('Plot')");
  const appPng = await byHand("png");
  const rzip = await batch("png");
  check(same(rzip["gradient.png"], appPng), "PNG: zip gradient.png equals the hand export, byte for byte");
  check(Object.keys(rzip).includes("shapes.png"), "PNG: zip has shapes.png");
  await ctx.close();
} catch (e) {
  failures.push(String(e));
  console.error(e);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} failure(s); files kept in ${work}`);
  process.exit(1);
}
console.log("\nbatch parity smoke passed");

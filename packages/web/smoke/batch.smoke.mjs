// Apply to several images (#222): the main-menu item opens a panel that makes the recipe for
// several images in a worker and downloads one zip; Cancel saves nothing and leaves the editor
// running. The keyboard focus comes into the panel, follows its changing buttons, and goes back (#231).
// Run: pnpm --filter @plotlab/web smoke:batch  (builds first)
// SHOTS=<dir> also saves shot-before/running/done.png there.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5199);
const BASE = process.env.BASE ?? "/plotlab/";
const APP_URL = `http://localhost:${PORT}${BASE}`;
const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (n) => readFileSync(fileURLToPath(new URL(`../../../golden/fixtures/${n}`, import.meta.url)));
const gradient = fixture("gradient.png");
const shapes = fixture("shapes.png");
const mona = fixture("mona-lisa-600.jpg");
const file = (name, buffer, mimeType = "image/png") => ({ name, mimeType, buffer });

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
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(APP_URL);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });

  const menu = ".main-menu[role=menu]:not(.menu-sub)";
  const panel = ".batch-panel";
  const shots = process.env.SHOTS;
  const shot = (name) => (shots ? page.screenshot({ path: `${shots}/shot-${name}.png` }) : null);
  const text = () => page.textContent(panel);
  const openPanel = async () => {
    await page.click("header.top button.brand");
    await page.waitForSelector(menu);
    await page.click(`${menu} [role=menuitem]:has-text("Apply to several images")`);
    await page.waitForSelector(panel);
  };

  /** What has the keyboard focus: "panel: Close", "page: plotlab ▾", or "nothing". */
  const focused = () =>
    page.evaluate((sel) => {
      const el = document.activeElement;
      if (!el || el === document.body) return "nothing";
      return `${el.closest(sel) ? "panel" : "page"}: ${(el.textContent || el.getAttribute("type") || el.tagName).trim()}`;
    }, panel);
  const checkFocus = async (want, what) => {
    const got = await focused();
    check(got === want, `${what} (focus on ${got})`);
  };

  await openPanel();
  await checkFocus("panel: Choose images…", "opening focuses Choose images…");
  await page.keyboard.press("Shift+Tab");
  check(!(await focused()).startsWith("panel"), `Tab can leave the panel (focus on ${await focused()})`);
  check((await page.getAttribute(panel, "role")) === "dialog" && (await page.getAttribute(panel, "aria-modal")) === "false", "the panel is a non-modal dialog");
  check(/slow step[\s\S]*Stroke order/.test((await text()) ?? ""), "the slow warning names Stroke order");
  check(await page.isDisabled(`${panel} button.primary`), "Start is off with no images");

  await page.setInputFiles("input.batch-files", [
    file("gradient.png", gradient),
    file("shapes.png", shapes),
    file("gradient.PNG", shapes),
    file("broken.png", Buffer.from("nope")),
    file("readme.txt", Buffer.from("hi"), "text/plain"),
  ]);
  const count = (await page.textContent(".batch-count")) ?? "";
  check(count.startsWith("4 images, 1 other file left out"), `counts: ${count}`);
  const formats = await page.$$eval(`${panel} .seg button`, (b) => b.map((x) => x.textContent));
  check(formats[0] === "SVG" && (await page.getAttribute(`${panel} .seg button`, "aria-pressed")) === "true", `SVG is first and chosen (${formats.join(", ")})`);
  await shot("before");

  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.click(`${panel} button.primary`)]);
  const zip = unzipSync(new Uint8Array(readFileSync(await dl.path())));
  const names = Object.keys(zip).sort();
  check(dl.suggestedFilename() === "batch-svg.zip", `the zip is ${dl.suggestedFilename()}`);
  for (const n of ["gradient.svg", "gradient-2.svg", "shapes.svg", "recipe.json", "notes.txt"]) check(names.includes(n), `zip has ${n} (${names.join(", ")})`);
  check(/broken\.png: skipped:/.test(strFromU8(zip["notes.txt"] ?? new Uint8Array())), "notes.txt has a broken.png: skipped: line");
  await page.waitForFunction(() => document.querySelector(".batch-panel")?.textContent?.includes("Saved"), null, { timeout: 10_000 });
  await checkFocus("panel: Close", "the end of the batch moves the focus to Close");
  const done = ((await text()) ?? "").replace(/\s+/g, " ");
  check(done.includes("Saved batch-svg.zip: 3 images, 1 skipped (see notes.txt)"), `done line: ${done}`);
  await shot("done");
  const [again] = await Promise.all([page.waitForEvent("download", { timeout: 10_000 }), page.click(`${panel} button:has-text("Save again")`)]);
  check(again.suggestedFilename() === "batch-svg.zip" && readFileSync(await again.path()).equals(readFileSync(await dl.path())), "Save again downloads the same zip");
  await page.focus(`${panel} button:has-text("Close")`);
  await page.keyboard.press("Enter");
  check(!(await page.$(panel)), "Close closes the panel");
  await checkFocus("page: plotlab ▾", "closing puts the focus back on the menu button");

  // Nothing skipped, but an SVG's text is left out: said in notes.txt, and the done line points there.
  await openPanel();
  const words = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M0 0L50 50"/><text x="1" y="1">hi</text></svg>';
  await page.setInputFiles("input.batch-files", [file("words.svg", Buffer.from(words), "image/svg+xml")]);
  // Started from the panel, then back to work in the editor before the batch ends.
  const [wdl, afterStart] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.evaluate(async (sel) => {
      const start = document.querySelector(`${sel} button.primary`);
      start.focus();
      start.click();
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
      const now = document.activeElement?.textContent;
      document.querySelector("aside.side input[type=range]").focus();
      return now;
    }, panel),
  ]);
  check(afterStart === "Cancel", `Start moves the focus to Cancel (focus on ${afterStart})`);
  const wzip = unzipSync(new Uint8Array(readFileSync(await wdl.path())));
  check(/^words\.svg: Skipped 1 <text> element/.test(strFromU8(wzip["notes.txt"] ?? new Uint8Array())), "notes.txt says the SVG's text was left out");
  await page.waitForFunction(() => document.querySelector(".batch-panel")?.textContent?.includes("Saved"), null, { timeout: 10_000 });
  check(((await text()) ?? "").replace(/\s+/g, " ").includes("Saved batch-svg.zip: 1 image (see notes.txt)"), "done line points to notes.txt with nothing skipped");
  await checkFocus("page: range", "a batch that ends while you work in the editor leaves the focus there");
  await page.click(`${panel} button:has-text("Close")`);

  // Cancel: the default Stroke order is slow on a few big images.
  await openPanel();
  await page.setInputFiles("input.batch-files", [file("mona1.jpg", mona, "image/jpeg"), file("mona2.jpg", mona, "image/jpeg"), file("mona3.jpg", mona, "image/jpeg")]);
  let downloaded = false;
  page.on("download", () => (downloaded = true));
  await page.click(`${panel} button.primary`);
  await page.waitForFunction(() => /Image \d of 3/.test(document.querySelector(".batch-panel")?.textContent ?? ""), null, { timeout: 30_000 });
  const running = ((await text()) ?? "").replace(/\s+/g, " ");
  check(/Image \d of 3: mona\d\.jpg/.test(running) && !running.includes("Close"), `running: ${running.slice(0, 140)}`);
  await shot("running");
  await page.focus(`${panel} button:has-text("Cancel")`);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".batch-panel")?.textContent?.includes("Cancelled. Nothing was saved."), null, { timeout: 5_000 }).catch(() => {});
  check(((await text()) ?? "").includes("Cancelled. Nothing was saved."), "Cancel says nothing was saved");
  await checkFocus("panel: Close", "Cancel moves the focus to Close");
  await page.waitForTimeout(3_000);
  check(!downloaded, "no download after Cancel");

  // The editor still runs with the panel open.
  const before = await page.textContent(".setup-chip .time");
  const slider = await page.$("aside.side input[type=range]");
  if (slider) {
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction((b) => document.querySelector(".setup-chip .time")?.textContent !== b, before, { timeout: 30_000 }).catch(() => {});
    check((await page.textContent(".setup-chip .time")) !== before, "the editor still runs (a slider change updates the time)");
  } else check(false, "found a slider");
  await page.click(`${panel} button:has-text("Close")`);
  check(!(await page.$(panel)), "Close after Cancel closes the panel");
  await ctx.close();
} catch (e) {
  failures.push(String(e));
  console.error(e);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nbatch smoke passed");

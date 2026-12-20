// The main menu (slice 1): "plotlab ▾" holds Open and the less frequent actions; the old
// header Reset, Manual link and sidebar Open box are gone. Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && node smoke/main-menu.smoke.mjs
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5199);
const BASE = process.env.BASE ?? "/plotlab/";
const APP_URL = `http://localhost:${PORT}${BASE}`;
const root = fileURLToPath(new URL("..", import.meta.url));
// A 1 × 1 PNG: a second image, so the sample shows up in Recent images.
const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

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
  await page.waitForSelector(".stats .big", { timeout: 60_000 });

  const brand = "header.top button.brand";
  const menu = ".main-menu[role=menu]:not(.menu-sub)";
  const openMenu = async () => {
    if (!(await page.$(menu))) await page.click(brand);
    await page.waitForSelector(menu);
  };
  const choose = async (name) => {
    await openMenu();
    await page.click(`${menu} [role=menuitem]:has-text("${name}")`);
  };
  const openRecent = async () => {
    await openMenu();
    await page.click(`${menu} [role=menuitem]:has-text("Recent images")`);
    await page.waitForFunction(() => {
      const sub = document.querySelector(".menu-sub");
      return sub && !sub.textContent.includes("Loading…");
    });
    return page.$$eval(".menu-sub [role=menuitem]", (els) => els.map((e) => e.textContent.trim()));
  };

  // What's in the menu, and what left the top bar and the sidebar.
  await page.click(brand);
  await page.waitForSelector(menu);
  const items = await page.$$eval(`${menu} [role=menuitem]`, (els) => els.filter((e) => e.closest("[role=menu]").matches(".main-menu:not(.menu-sub)")).map((e) => e.textContent.trim()));
  const want = ["Save recipe (.json)", "Export…", "Presets…", "Start over", "Keyboard shortcuts"];
  check(items[0]?.startsWith("Open image, SVG or recipe…"), `the menu starts with Open (${items[0]})`);
  for (const w of want) check(items.some((t) => t.startsWith(w)), `the menu has "${w}"`);
  const at = want.map((w) => items.findIndex((t) => t.startsWith(w)));
  check(at.every((i, k) => k === 0 || i > at[k - 1]), `in order (${items.join(" | ")})`);
  check(!items.some((t) => /Settings/.test(t)), "no Settings item");
  check((await page.$$("header.top .reset")).length === 0, "the top bar has no Reset button");
  check((await page.$$("aside.side input[type=file]")).length === 0, "the sidebar has no Open box");

  // Keyboard: the focus starts on the first item, ↓↓ goes to the second, Escape goes back to the brand.
  const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
  check((await focused()).startsWith("Open image"), `opening the menu focuses its first item (${await focused()})`);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  // The focus starts on the first item, so two steps down is the third enabled one.
  const third = await page.$$eval(`${menu} [role=menuitem]:not(:disabled)`, (els) => els.filter((e) => e.closest("[role=menu]").matches(".main-menu:not(.menu-sub)"))[2]?.textContent.trim());
  check((await focused()) === third, `↓ ↓ moves two items down (${await focused()})`);
  await page.keyboard.press("Escape");
  check(!(await page.$(menu)), "Escape closes the menu");
  check(await page.evaluate(() => document.activeElement?.classList.contains("brand")), "Escape puts the focus back on the brand");

  // Recent images: nothing else yet in a fresh browser; after opening another image, the sample.
  const none = await openRecent();
  check(none.join() === "No other images yet", `fresh browser: Recent images is empty (${none.join(", ")})`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.setInputFiles("input.open-file", { name: "dot.png", mimeType: "image/png", buffer: DOT });
  await page.waitForFunction(() => document.querySelector(".project-name")?.textContent?.includes("dot.png"), null, { timeout: 30_000 });
  const listed = await openRecent();
  check(listed.includes("Sample picture"), `after opening an image, Recent images lists the sample (${listed.join(", ")})`);
  // Escape, then ←, from inside the list: only the list closes, back on its item.
  const closesOnlyTheList = async (key) => {
    await page.waitForFunction(() => document.activeElement?.closest(".menu-sub"), null, { timeout: 5_000 }).catch(() => {});
    const inList = await page.evaluate(() => !!document.activeElement?.closest(".menu-sub"));
    await page.keyboard.press(key);
    const subGone = !(await page.$(".menu-sub"));
    const mainThere = !!(await page.$(menu));
    const on = await focused();
    check(inList && subGone && mainThere && on.startsWith("Recent images"), `${key} in Recent images closes just the list, focus on its item (in list ${inList}, list gone ${subGone}, menu open ${mainThere}, focus "${on}")`);
  };
  await closesOnlyTheList("Escape");
  await page.keyboard.press("ArrowRight");
  await page.waitForSelector(".menu-sub [role=menuitem]", { timeout: 10_000 });
  await closesOnlyTheList("ArrowLeft");
  await page.keyboard.press("Escape");

  // Save recipe downloads the recipe.
  const [dl] = await Promise.all([page.waitForEvent("download"), choose("Save recipe (.json)")]);
  check(dl.suggestedFilename().endsWith(".recipe.json"), `Save recipe downloads ${dl.suggestedFilename()}`);

  // Export… goes to Plot mode's Output.
  await choose("Export…");
  await page.waitForFunction(() => document.activeElement?.closest("#plot-output"), null, { timeout: 10_000 }).catch(() => {});
  const mode = await page.textContent(".modes button[aria-pressed=true]");
  check(mode.trim() === "Plot", `Export… switches to Plot mode (${mode})`);
  check(await page.evaluate(() => !!document.activeElement?.closest("#plot-output")), "Export… puts the focus in Output");

  // ⌘O opens the file picker, even while typing the work title.
  await page.click("header.top .work-title");
  await page.waitForSelector("header.top .work-title-edit");
  const chooser = page.waitForEvent("filechooser", { timeout: 5_000 }).then(() => true, () => false);
  await page.keyboard.press("Meta+O");
  check(await chooser, "⌘O in the title field opens the file picker");
  await page.keyboard.press("Escape");

  // Start over.
  await choose("Start over");
  await page.waitForFunction(() => [...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("Reset to the default recipe")), null, { timeout: 10_000 }).catch(() => {});
  check(await page.evaluate(() => [...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("Reset to the default recipe"))), "Start over resets (its notice shows)");

  // The help pages.
  await openMenu();
  const manual = await page.getAttribute(`${menu} a[role=menuitem]:has-text("Manual")`, "href");
  const wiki = await page.getAttribute(`${menu} a[role=menuitem]:has-text("Processes wiki")`, "href");
  check(manual?.endsWith("/plotlab/manual/"), `Manual links to ${manual}`);
  check(wiki?.endsWith("/plotlab/processes/"), `Processes wiki links to ${wiki}`);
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
console.log("\nmain menu smoke passed");

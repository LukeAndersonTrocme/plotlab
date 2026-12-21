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
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });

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
  const want = ["Save recipe (.json)", "Download project bundle (.zip)", "Open project bundle…", "Export…", "Presets…", "Start over", "Keyboard shortcuts"];
  check(items[0]?.startsWith("Open image, SVG or recipe…"), `the menu starts with Open (${items[0]})`);
  for (const w of want) check(items.some((t) => t.startsWith(w)), `the menu has "${w}"`);
  const at = want.map((w) => items.findIndex((t) => t.startsWith(w)));
  check(at.every((i, k) => k === 0 || i > at[k - 1]), `in order (${items.join(" | ")})`);
  check(!items.some((t) => /Settings/.test(t)), "no Settings item");
  const box = await page.$(`${menu} [role=menuitemcheckbox]`);
  check(!!box && (await box.getAttribute("aria-checked")) === "false", "the bundle's leave-out-the-image box is in the menu, unticked");
  check(await page.evaluate(() => document.querySelector(".main-menu [role=menuitemcheckbox]")?.previousElementSibling?.textContent?.startsWith("Download project bundle")), "the box sits directly under Download project bundle");
  check((await page.$$("header.top .reset")).length === 0, "the top bar has no Reset button");
  check((await page.$$("aside.side input[type=file]")).length === 0, "the sidebar has no Open box");

  // Bundles left the Checkpoints panel; their file picker is hidden but there.
  check((await page.$$("input.open-bundle")).length === 1, "a hidden bundle file input exists");
  // Down reaches the box, and choosing it ticks it without closing the menu.
  await page.focus(`${menu} [role=menuitem]:has-text("Download project bundle")`);
  await page.keyboard.press("ArrowDown");
  check(await page.evaluate(() => document.activeElement?.getAttribute("role") === "menuitemcheckbox"), "Down from Download project bundle lands on the box");
  await page.keyboard.press("Enter");
  check((await page.$(menu)) !== null && (await page.getAttribute(`${menu} [role=menuitemcheckbox]`, "aria-checked")) === "true", "Enter on the box ticks it and keeps the menu open");
  await page.click(`${menu} [role=menuitemcheckbox]`);
  check((await page.getAttribute(`${menu} [role=menuitemcheckbox]`, "aria-checked")) === "false", "a click unticks it again");
  await page.focus(`${menu} [role=menuitem]:has-text("Open image")`);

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

  await page.click("header.top button:has-text('Checkpoints')");
  await page.waitForSelector(".ckpt-sidebar");
  check((await page.$$(".ckpt-sidebar .bundle-btn")).length === 0, "the Checkpoints panel has no bundle buttons");
  await page.click("header.top button:has-text('Checkpoints')");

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

  // "?" opens the shortcuts dialog, but types in the title field.
  const dlg = '[role=dialog][aria-label="Keyboard shortcuts"]';
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("?");
  await page.waitForSelector(dlg, { timeout: 5_000 }).catch(() => {});
  check(!!(await page.$(dlg)), "? opens the shortcuts dialog");
  const rows = await page.$$eval(`${dlg} tr`, (els) => els.map((e) => e.querySelector("kbd")?.textContent));
  check(rows.length === 9 && ["⌘O", "Ctrl+O"].includes(rows[0]), `the dialog has 9 rows (F included), first ${rows[0]} (${rows.length})`);
  check(await page.evaluate((s) => !!document.activeElement?.closest(s), dlg), "the focus moves into the dialog");
  await page.keyboard.press("Escape");
  check(!(await page.$(dlg)), "Escape closes the dialog");
  await page.click("header.top .work-title");
  await page.waitForSelector("header.top .work-title-edit");
  await page.keyboard.press("?");
  check(!(await page.$(dlg)), "? in the title field opens no dialog");
  check((await page.inputValue("header.top .work-title-edit")).endsWith("?"), "? types into the title field");
  await page.keyboard.press("Escape");
  await choose("Keyboard shortcuts");
  check(!!(await page.$(dlg)), "the menu item opens the dialog");
  await page.click(`${dlg} button:has-text("Done")`);
  check(!(await page.$(dlg)), "Done closes the dialog");

  // Single-letter shortcuts stay out of the open menu: S and ? do nothing while an item has focus.
  await openMenu();
  await page.focus(`${menu} [role=menuitem]:has-text("Presets")`);
  await page.keyboard.press("s");
  await page.keyboard.press("?");
  check((await page.$$(".ckpt-sidebar")).length === 0, "S with a menu item focused does not open Checkpoints");
  check(!(await page.$(dlg)), "? with a menu item focused opens no dialog");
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

  // The drop overlay and the sample banner, in a fresh browser still on the sample.
  const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 750 } });
  const p2 = await ctx2.newPage();
  await p2.goto(APP_URL);
  await p2.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60_000 });
  const banner = await p2.textContent(".sample-banner").catch(() => null);
  check(["Sample picture · drop an image here, or ⌘O", "Sample picture · drop an image here, or Ctrl+O"].includes(banner), `the sample banner reads "${banner}"`);
  // Real child-to-child leaves carry the element entered as relatedTarget; null means the window was left.
  const fire = (type, types, sel = ".app", inside = true, at = [100, 100]) =>
    p2.evaluate(([type, types, sel, inside, at]) => {
      const dt = new DataTransfer();
      if (types.includes("Files")) dt.items.add(new File(["x"], "a.png", { type: "image/png" }));
      else for (const t of types) dt.setData(t, "1");
      const target = sel === "window" ? window : document.querySelector(sel);
      const relatedTarget = inside && type === "dragleave" ? document.body : null;
      target.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, relatedTarget, clientX: at[0], clientY: at[1] }));
    }, [type, types, sel, inside, at]);
  const overlay = () => p2.$eval(".drop-overlay", (e) => e.textContent).catch(() => null);
  await fire("dragenter", ["Files"]);
  check((await overlay()) === "Drop to open", "dragging a file shows Drop to open");
  check(!(await p2.$(".sample-banner")), "the banner hides while dragging");
  await fire("dragleave", ["Files"], ".app", false);
  check(!(await p2.$(".drop-overlay")), "leaving hides the overlay");
  await fire("dragenter", ["Files"]);
  await fire("dragenter", ["Files"]);
  await fire("dragleave", ["Files"]);
  check((await overlay()) === "Drop to open", "a child crossing keeps the overlay (depth 1)");
  await fire("drop", ["Files"]);
  check(!(await p2.$(".drop-overlay")), "a drop hides the overlay");
  await fire("dragenter", ["Files"], ".canvas-frame");
  check((await overlay()) === "Drop to open", "a dragenter on the nested canvas frame shows the overlay");
  await fire("dragenter", ["Files"], ".canvas-frame");
  await fire("dragleave", ["Files"], "window", false, [200, 200]);
  check((await overlay()) === "Drop to open", "a window dragleave with null relatedTarget but the pointer inside keeps the overlay (Safari)");
  await fire("dragleave", ["Files"], "window", false, [-1, -1]);
  check(!(await p2.$(".drop-overlay")), "a window dragleave out of the window clears a stuck overlay");
  await fire("dragenter", ["Files"]);
  await fire("dragend", ["Files"], "window");
  check(!(await p2.$(".drop-overlay")), "a window dragend clears the overlay");
  await fire("dragenter", ["Files"]);
  await fire("dragenter", ["Files"]);
  await fire("dragleave", ["Files"]);
  await fire("dragleave", ["Files"]);
  check(!(await p2.$(".drop-overlay")), "balanced enters and leaves still hide it");
  await fire("dragenter", ["application/x-plotlab-step"]);
  check(!(await p2.$(".drop-overlay")), "a strip-box drag shows no overlay");
  await p2.setInputFiles("input.open-file", { name: "dot.png", mimeType: "image/png", buffer: DOT });
  await p2.waitForFunction(() => !document.querySelector(".sample-banner"), null, { timeout: 15_000 }).catch(() => {});
  check(!(await p2.$(".sample-banner")), "the banner is gone once an image is opened");
  await ctx2.close();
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

// The pen library (#221): make a pen, add it to the page, reload, notice a difference and update
// from the library, save a page pen, export, delete, import, refuse a wrong file, close.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/pens.smoke.mjs
// SHOT=path.png also saves a picture of the library and SHOT_PAGE=path.png one of the page's pens.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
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
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const start = async () => {
    await page.goto(APP_URL);
    await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });
    await page.click(".setup-chip");
    await page.waitForSelector(".page-panel");
  };
  const from = page.getByRole("button", { name: "From library", exact: true });
  const dialog = page.getByRole("dialog", { name: "Pen library" });
  const rows = dialog.locator(".pen-row");
  const inks = page.locator(".page-panel .ink-row");
  const status = dialog.getByRole("status");
  const until = (fn, what) => fn().then(() => check(true, what), (e) => check(false, `${what} (${String(e).split("\n")[0]})`));
  const has = (loc) => loc.waitFor({ state: "visible" });
  const gone = (loc) => loc.waitFor({ state: "detached" });
  const open = async () => (await from.click(), await dialog.waitFor());
  const close = async () => (await dialog.getByRole("button", { name: "Done" }).click(), await gone(dialog));

  // 1. Empty library.
  await start();
  await open();
  await until(() => has(dialog.getByText("No pens yet")), "From library opens the library, which has no pens yet");

  // 2. A new pen, its width typed by way of 0 and 0.
  await dialog.getByRole("button", { name: "New pen" }).click();
  await rows.first().waitFor();
  const name = rows.first().getByLabel("Pen name");
  await name.fill("Sharpie black");
  await rows.first().getByLabel(/colour$/).fill("#1a1a1a");
  const width = rows.first().getByLabel(/pen width$/);
  await width.fill("");
  const typed = [];
  for (const key of ["0", ".", "4"]) {
    await width.press(key);
    typed.push(await width.inputValue());
  }
  check(typed.join(" ") === "0 0. 0.4", `the width shows what is typed (${typed.join(" ")})`);
  await width.press("Enter");
  await width.fill("0");
  await width.press("Enter");
  check((await width.inputValue()) === "0.4", "a width of 0 goes back to the saved one");
  check((await name.inputValue()) === "Sharpie black", "the name typed just before is kept");

  // 3. Onto the page.
  const before = await inks.count();
  await rows.first().getByRole("button", { name: "Add to page" }).click();
  await until(() => has(rows.first().getByRole("button", { name: "On the page" })), "the pen says it's on the page");
  check(await rows.first().getByRole("button", { name: "On the page" }).isDisabled(), "and can't be added twice");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.keyboard.press("Escape");
  await until(() => gone(dialog), "Escape still closes the library right after adding a pen");
  check((await inks.count()) === before + 1, "Page has one more pen");
  const mine = inks.last();
  check((await mine.getByLabel("Ink name").inputValue()) === "Sharpie black" && (await mine.getByLabel(/pen width$/).inputValue()) === "0.4", "with the library's name and width");
  check((await mine.locator(".ink-library").count()) === 0, "a pen that matches the library has nothing to say");

  // 4. After a reload.
  await page.waitForTimeout(1500); // the autosave
  await start();
  check((await inks.last().getByLabel("Ink name").inputValue()) === "Sharpie black", "the page pen survives a reload");
  await open();
  check((await rows.count()) === 1 && (await rows.first().getByLabel(/pen width$/).inputValue()) === "0.4", "the library survives a reload");
  await close();

  // 5. A difference, and updating from the library.
  const w = inks.last().getByLabel(/pen width$/);
  await w.fill("0.6");
  await until(() => has(inks.last().getByText("Differs from your library")), "a changed width says it differs from the library");
  const update = inks.last().getByRole("button", { name: "Update from library (0.4 mm, #1a1a1a)" });
  await update.click();
  await until(() => gone(update), "Update from library clears the difference");
  check((await w.inputValue()) === "0.4", "and brings the library's width");
  await page.getByRole("button", { name: /^Back/ }).first().click();
  await until(() => has(update), "Back undoes the update");
  check((await w.inputValue()) === "0.6", "with the width as it was");

  // 6. Saving a page pen.
  await page.getByRole("button", { name: "+ Add pen" }).click();
  await inks.last().getByLabel("Ink name").fill("Blue");
  await inks.last().getByRole("button", { name: "Save to library" }).click();
  await until(() => gone(inks.last().getByRole("button", { name: "Save to library" })), "a saved pen no longer offers to be saved");
  await page.getByRole("button", { name: /^Back/ }).first().click();
  await inks.last().getByRole("button", { name: "Save to library" }).click();
  await until(() => gone(inks.last().getByRole("button", { name: "Save to library" })), "saving again after Back links the pen again");
  if (process.env.SHOT_PAGE) await page.locator("aside.side").screenshot({ path: process.env.SHOT_PAGE });
  await open();
  check((await rows.count()) === 2, "the library has two pens, not a duplicate");

  // Recolouring a library pen leaves the drawing's own copy alone, also after a reload.
  const blue = rows.first(); // by name: Blue, Sharpie black
  await blue.getByLabel(/colour$/).fill("#c8102e");
  await close();
  const pageColour = () => inks.last().getByLabel(/colour$/).inputValue();
  check((await pageColour()) === "#2f5d8a", "recolouring a library pen leaves the drawing's colour alone");
  await until(() => has(inks.last().getByText("Differs from your library")), "and the page says the pen differs");
  await page.waitForTimeout(1500);
  await start();
  check((await pageColour()) === "#2f5d8a", "the drawing opens again with the colour chosen for it");
  await open();

  // 7. Export, delete, import.
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export" }).click()]);
  check(file.suggestedFilename() === "pens.json", "Export downloads pens.json");
  const path = await file.path();
  check(JSON.parse(await readFile(path, "utf8")).pens.length === 2, "with both pens");
  const pageBefore = await inks.count();
  await rows.first().getByRole("button", { name: "Delete", exact: true }).dblclick();
  await page.waitForTimeout(300);
  check((await rows.count()) === 2, "a double-click on Delete deletes nothing");
  await dialog.getByRole("button", { name: "Export" }).focus();
  for (let left = 1; left >= 0; left--) {
    await rows.first().getByRole("button", { name: "Delete", exact: true }).click();
    await rows.first().getByRole("button", { name: "Delete for good?" }).click();
    await page.waitForFunction((n) => document.querySelectorAll(".pen-row").length === n, left);
  }
  check((await inks.count()) === pageBefore && (await inks.last().getByLabel("Ink name").inputValue()) === "Blue", "deleting library pens leaves the page alone");
  await page.keyboard.press("Escape");
  await until(() => gone(dialog), "Escape still closes the library right after deleting a pen");
  await open();
  const pick = dialog.locator('input[type="file"]');
  await pick.setInputFiles(path);
  await until(() => has(status.getByText("Added 2 pens")), "Import brings both back");
  check((await rows.count()) === 2, "and lists them");
  await pick.setInputFiles(path);
  await until(() => has(status.getByText("Kept 2 of yours")), "importing again changes nothing");

  // 8. A wrong file.
  await pick.setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await until(() => has(status.getByText("This isn't a pen library file")), "a wrong file is refused with a plain message");
  check((await rows.count()) === 2, "and the library is as it was");

  // 9. Closing keeps what was being typed, and gives the focus back.
  await rows.first().getByLabel("Notes").fill("press lightly");
  await page.keyboard.press("Escape");
  await gone(dialog);
  check(await from.evaluate((b) => b === document.activeElement), "Escape closes it and the focus is back on From library");
  await open();
  check((await rows.first().getByLabel("Notes").inputValue()) === "press lightly", "a note being typed when it closed is kept");

  // 10. A save that fails as the library closes is still reported.
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("The disk is full", "QuotaExceededError");
    };
  });
  await rows.first().getByLabel("Notes").fill("lost");
  await page.keyboard.press("Escape");
  await gone(dialog);
  await until(() => has(page.getByText("The disk is full").first()), "a note that couldn't be saved on closing is reported on the page");
  check(errors.length === 0, `no errors on the page ${errors.join("; ")}`);
} catch (e) {
  check(false, `stopped: ${e}`);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nall ok");
process.exit(0);

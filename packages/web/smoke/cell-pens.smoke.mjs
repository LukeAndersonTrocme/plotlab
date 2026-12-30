// Cell dither with the page's pens (#221): a typed palette turned into pens, Suggest from my pens,
// the spacing note and its fix, a pen removed, and the plot's colours and widths.
// Run after a build:
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/cell-pens.smoke.mjs
// SHOT=dir also saves pictures of the window there.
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
const json = (name, value) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(value)) });
const recipe = {
  schemaVersion: 5, input: "image", target: { kind: "plotter" }, paper: { widthMm: 120, heightMm: 120 }, layout: { marginMm: 10 },
  inks: [{ id: "k", name: "Fineliner", color: "#1a1a1a", mix: "multiply", widthMm: 0.4 }],
  steps: [
    { step: "cell-dither", params: { palette: "#f4f1ea white, #1d1d1b black, #c8102e red", family: "square", cellMm: 3 } },
    { step: "levels" }, { step: "bands" }, { step: "fill" },
  ],
};
const pen = (id, name, color, widthMm) => ({ pen: { id, name, widthMm, notes: "", updatedAt: 1 }, swatches: [{ id: `s-${id}`, penId: id, paper: "", mark: "solid", color, source: "typed" }] });
const pens = { kind: "pens", version: 1, pens: [pen("red", "Stabilo red", "#d01828", 0.6), pen("blue", "Stabilo blue", "#1840b0", 0.8), pen("green", "Moss", "#506030", 0.4), pen("black", "Sharpie", "#101010", 0.4)] };

const server = spawn("pnpm", ["exec", "vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: root, stdio: "pipe", env: { ...process.env, BASE } });
const ready = new Promise((resolve, reject) => {
  server.stdout.on("data", (d) => String(d).includes(String(PORT)) && resolve());
  server.on("exit", (c) => reject(new Error(`vite preview exited (${c})`)));
});
let browser;
try {
  await ready;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const until = (fn, what) => fn().then(() => check(true, what), (e) => check(false, `${what} (${String(e).split("\n")[0]})`));
  const has = (loc) => loc.first().waitFor({ state: "visible" });
  const gone = (loc) => loc.first().waitFor({ state: "detached" });
  const shot = (name) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
  await page.goto(APP_URL);
  await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });

  // A red and blue picture that fades to white.
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 500, height: 500 }), g = c.getContext("2d");
    for (const [x, col] of [[0, "208,24,40"], [250, "24,64,176"]]) {
      const f = g.createLinearGradient(0, 0, 0, 500);
      f.addColorStop(0, `rgb(${col})`);
      f.addColorStop(1, "#fff");
      g.fillStyle = f;
      g.fillRect(x, 0, 250, 500);
    }
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.setInputFiles("input.open-file", { name: "duo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.waitForTimeout(500);
  await page.setInputFiles("input.open-file", json("r.json", recipe));
  const card = page.locator('.card.step:has-text("Cell dither (mosaic)")').first();
  const box = page.locator(".strip").getByRole("button", { name: /Cell dither/ }).first();
  await box.click();
  await has(card);
  const run = async () => {
    const b = card.getByRole("button", { name: "Run cell dither (mosaic)" });
    await b.click();
    await gone(b);
  };
  const param = (name) => card.locator(`[data-param="${name}"]`);
  const ticks = () => param("pens").locator(".pen-tick").evaluateAll((ls) => ls.map((l) => `${l.querySelector("input").checked ? "+" : "-"}${l.querySelector("span:nth-of-type(2)").textContent}`).join(" "));

  // 1. The typed palette still shows, and turns into pens.
  await until(() => has(param("palette")), "a recipe with a typed palette still shows it");
  check((await param("palette").locator("input").inputValue()).includes("#c8102e red"), "with its text");
  await param("palette").getByRole("button", { name: "Turn into pens" }).click();
  await until(() => has(param("pens")), "Turn into pens shows the page's pens");
  check((await ticks()) === "-Fineliner +black +red", `ticks the palette's colours (${await ticks()})`);
  check((await param("palette").count()) === 0, "and the typed palette is gone");
  check((await param("paperColour").locator("input").inputValue()) === "#f4f1ea", "white became the paper colour");
  check((await param("cells").locator("select").inputValue()) === "hatched" && (await param("hatchMm").locator(".num").inputValue()) === "0.6", "the cells are matched as Fill hatches them, every 0.6 mm");
  await until(() => has(page.getByText(/Levels was switched off/)), "and says Levels was switched off");
  await run();
  check((await page.locator(".card .error").count()) === 0, "the chain runs");
  await page.getByRole("button", { name: /^Back/ }).first().click();
  await until(() => has(param("palette")), "one Back brings the typed palette back");

  // 2. Draw with pens, from the choice itself.
  await param("use").locator("select").selectOption("pens");
  await until(() => has(param("pens")), "Draw with pens shows the page's pens");
  check((await ticks()) === "+Fineliner", "the page's pen is ticked");

  // 3. An empty library says so; then Suggest from my pens.
  await until(() => has(card.getByText("Your pen library is empty.")), "an empty library says so");
  check(await card.getByRole("button", { name: "Suggest from my pens" }).isDisabled(), "and there is nothing to suggest from");
  await card.getByRole("button", { name: "Add your pens" }).click();
  const dialog = page.getByRole("dialog", { name: "Pen library" });
  await dialog.locator('input[type="file"]').setInputFiles(json("pens.json", pens));
  await has(dialog.getByText("Added 4 pens"));
  await page.keyboard.press("Escape");
  await param("penCount").locator(".num").fill("2");
  await card.getByRole("button", { name: "Suggest from my pens" }).click();
  await until(() => has(page.getByText(/Picked .*hatched every 0.6 mm/)), "Suggest says what it picked, for cells hatched as Fill will");
  const picked = await ticks();
  check(picked.split(" +").sort().join() === "-Fineliner,Stabilo blue,Stabilo red", `it picked the picture's own two pens, and unticked the rest (${picked})`);
  check((await param("pens").getByText("hatched (predicted)").count()) === 2, "each shows its predicted hatch colour");
  await run();
  await shot("suggested");
  await param("use").scrollIntoViewIfNeeded();
  await shot("ticks");

  // 4. The spacing note.
  check((await card.getByText(/they will be drawn/).count()) === 0, "no note while the spacing agrees with Fill");
  await param("hatchMm").locator(".num").fill("1.2");
  await until(() => has(card.getByText("The cells are matched as hatched every 1.2 mm, but they will be drawn hatched every 0.6 mm.")), "a different spacing says so");
  await shot("note");
  await card.getByRole("button", { name: "Run cell dither (mosaic)" }).scrollIntoViewIfNeeded();
  await shot("run");
  await card.getByRole("button", { name: "Use Fill's spacing (0.6 mm)" }).click();
  check((await param("hatchMm").locator(".num").inputValue()) === "0.6", "and the button puts it right");
  await until(() => gone(card.getByRole("button", { name: "Run cell dither (mosaic)" })), "with nothing to run again: that spacing was already drawn");

  // 5. The page and the file.
  await page.click(".setup-chip");
  await page.waitForSelector(".page-panel");
  const own = page.locator(".layer-own-ink");
  await until(() => has(own), "Page lists the cells' layers with the pens they belong to");
  check((await own.allTextContents()).map((t) => t.trim()).sort().join() === "Stabilo blue,Stabilo red", "read-only, by name");
  await shot("page");
  const svg = await (async () => {
    await page.getByRole("tab", { name: "Plot" }).or(page.getByRole("button", { name: "Plot", exact: true })).first().click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /SVG/ }).first().click()]);
    return readFile(await file.path(), "utf8");
  })();
  check(/stroke="#d01828" stroke-width="0.6"/.test(svg) && /stroke="#1840b0" stroke-width="0.8"/.test(svg), "the SVG draws each pen's cells in its own colour and width");
  check(!/stroke="#1a1a1a"/.test(svg), "and nothing in the first pen on the page");

  // 6. Removing a pen unticks it.
  await page.click(".setup-chip");
  await page.getByRole("button", { name: "Remove Stabilo red" }).click();
  await page.getByRole("tab", { name: "Design" }).or(page.getByRole("button", { name: "Design", exact: true })).first().click();
  await box.click();
  check((await ticks()) === "-Fineliner +Stabilo blue", `a pen removed from the page is gone from the cells (${await ticks()})`);
  await param("pens").locator(".pen-tick", { hasText: "Stabilo blue" }).locator("input").uncheck();
  await run().catch(() => {});
  await until(() => has(page.getByText(/Tick a pen for the cells to use/)), "with no pen ticked it asks for one");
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

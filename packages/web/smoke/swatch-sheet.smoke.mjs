// Swatch sheets (#221): make a sheet from two pens, turn the downloaded SVG into a slightly
// crooked scan, mark its corners, check the widths, save, add to the page, and see Cell dither
// say the colours are measured.
//   BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/swatch-sheet.smoke.mjs
// SHOTS=dir also saves pictures of each screen.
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

const DPI = 600, DEG = 1, MARKS = [[12, 14], [198, 14], [198, 264], [12, 264]];
const K = DPI / 25.4, A = (DEG * Math.PI) / 180;
/** Sheet mm to scan pixels: a margin, then the turn. */
const toPx = ([x, y]) => [K * (8 + x * Math.cos(A) - y * Math.sin(A)), K * (2 + x * Math.sin(A) + y * Math.cos(A))];

let browser;
try {
  await ready;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const shot = async (name) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));
  const start = async () => {
    await page.goto(APP_URL);
    await page.waitForSelector(".setup-chip .time", { state: "attached", timeout: 60000 });
    await page.click(".setup-chip");
    await page.waitForSelector(".page-panel");
  };
  const library = page.getByRole("dialog", { name: "Pen library" });
  const making = page.getByRole("dialog", { name: "Make a swatch sheet" });
  const reading = page.getByRole("dialog", { name: "Read a scan" });
  await start();
  await page.getByRole("button", { name: "From library", exact: true }).click();
  await library.waitFor();
  check(await library.getByRole("button", { name: "Make a swatch sheet" }).isDisabled(), "with no pens there is no sheet to make");
  for (const [i, [name, colour, width]] of [["Black liner", "#1a1a1a", "0.4"], ["Red marker", "#c02020", "0.8"]].entries()) {
    await library.getByRole("button", { name: "New pen" }).click();
    const row = library.locator(".pen-row").nth(i);
    await row.getByLabel("Pen name").fill(name);
    await row.getByLabel(/colour$/).fill(colour);
    await row.getByLabel(/pen width$/).fill(width);
    await row.getByLabel(/pen width$/).press("Enter");
  }

  // Make.
  await library.getByRole("button", { name: "Make a swatch sheet" }).click();
  await making.waitFor();
  const svgButton = making.getByRole("button", { name: /^Download SVG/ });
  check(await svgButton.isDisabled(), "a sheet needs the paper's name");
  await making.getByLabel("Paper's name").fill("Bristol 250 g");
  const [file] = await Promise.all([page.waitForEvent("download"), svgButton.click()]);
  check(/^swatches-bristol-250-g-\d{4}-\d\d-\d\d\.svg$/.test(file.suggestedFilename()), `the sheet downloads (${file.suggestedFilename()})`);
  await shot("1-make");
  const svg = await readFile(await file.path(), "utf8");
  await page.keyboard.press("Escape");
  await library.waitFor();
  check(true, "Escape goes back to the pens");

  // Scan it.
  const png = await page.evaluate(async ({ svg, K, A }) => {
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    await img.decode();
    const c = new OffscreenCanvas(Math.round(226 * K), Math.round(306 * K)), g = c.getContext("2d");
    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(Math.cos(A), Math.sin(A), -Math.sin(A), Math.cos(A), 8 * K, 2 * K);
    g.globalCompositeOperation = "multiply";
    g.drawImage(img, 0, 0, 210 * K, 297 * K);
    const b = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
    let s = "";
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    return btoa(s);
  }, { svg, K, A });

  // Read, after a reload: the sheet is remembered.
  await start();
  await page.getByRole("button", { name: "From library", exact: true }).click();
  await library.getByRole("button", { name: "Read a scan" }).click();
  await reading.waitFor();
  check(/Bristol 250 g/.test(await reading.getByRole("combobox").innerText()), "the sheet is remembered after a reload");
  await reading.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await reading.getByText("couldn't be read as a picture").waitFor();
  check(true, "a file that isn't a picture is refused plainly");
  await reading.locator('input[type="file"]').setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  const stage = reading.locator(".scan-stage svg");
  await stage.waitFor();
  const click = async ([px, py]) => {
    const [vw, vh] = (await stage.getAttribute("viewBox")).split(" ").slice(2).map(Number);
    const box = await stage.boundingBox();
    await stage.click({ position: { x: (px / vw) * box.width, y: (py / vh) * box.height } });
  };
  await reading.getByRole("button", { name: "Place them for me" }).click();
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
  await reading.getByRole("button", { name: /^Top left corner/ }).focus();
  await page.keyboard.press("Tab");
  check((await focused()).startsWith("Top right corner"), "Tab goes from one corner to the next");
  await reading.getByRole("button", { name: "Start again" }).click();
  check((await focused()) === "Read a scan", "Start again keeps the focus in the dialog");
  for (const m of [MARKS[0], MARKS[1], MARKS[2], [40, 250]]) await click(toPx(m));
  await reading.getByText("don't have the sheet's shape").waitFor();
  check((await reading.locator(".scan-pen").count()) === 0, "a corner in the wrong place is noticed, and nothing is measured");
  // Drag the wrong corner onto its mark.
  const corner = reading.getByRole("button", { name: /^Bottom left corner/ });
  await corner.scrollIntoViewIfNeeded();
  const s = await stage.boundingBox(), [vw, vh] = (await stage.getAttribute("viewBox")).split(" ").slice(2).map(Number);
  const on = ([px, py]) => [s.x + (px / vw) * s.width, s.y + (py / vh) * s.height];
  await page.mouse.move(...on(toPx([40, 250])));
  await page.mouse.down();
  await page.mouse.move(...on(toPx([20, 260])), { steps: 4 });
  await page.mouse.move(...on(toPx(MARKS[3])), { steps: 4 });
  await page.mouse.up();
  await reading.locator(".scan-pen").first().waitFor();
  check((await reading.locator(".scan-pen").count()) === 2, "dragging it into place measures both pens");
  await shot("2-corners");
  const text = await reading.locator(".scan-results").innerText();
  const widths = [...text.matchAll(/Drawn width ([\d.]+) mm/g)].map((m) => Number(m[1]));
  check(Math.abs(widths[0] - 0.4) <= 0.04 && Math.abs(widths[1] - 0.8) <= 0.05, `the widths come back (${widths.join(", ")})`);
  await corner.focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  check((await reading.locator(".scan-pen").count()) === 2, "arrow keys nudge a corner");
  await reading.locator(".scan-results").scrollIntoViewIfNeeded();
  await shot("3-results");
  await page.keyboard.press("Escape");
  await reading.getByText("aren't saved yet").waitFor();
  check((await reading.locator(".scan-pen").count()) === 2, "Escape doesn't throw away unsaved measurements at once");
  await reading.getByRole("button", { name: "Save all 2" }).click();
  await reading.getByText("Saved Black liner, Red marker").waitFor();
  check((await reading.getByRole("button", { name: "Saved", exact: true }).count()) === 2, "both are saved");
  check((await focused()) === "Read a scan", "saving keeps the focus in the dialog");
  await page.keyboard.press("Escape");
  await library.waitFor();
  check((await library.getByText("Measured on Bristol 250 g").count()) === 2, "the library says where they were measured");
  await shot("4-library");

  // Use them.
  for (const row of await library.locator(".pen-row").all()) await row.getByRole("button", { name: "Add to page" }).click();
  await library.getByRole("button", { name: "Done" }).click();
  check((await page.getByText("Differs from your library").count()) === 0, "on the page they match the library");
  await page.waitForTimeout(1500);
  await start();
  const inks = page.locator(".page-panel .ink-row");
  await inks.last().getByLabel(/pen width$/).fill("1");
  check(await page.getByRole("button", { name: /Update from library .*measured on Bristol 250 g/ }).isVisible(), "the scan survives a reload on the page; changing the width lets go of it");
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

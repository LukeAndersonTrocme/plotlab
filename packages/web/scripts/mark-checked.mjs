// Stamps a processes wiki page as checked by bosny: removes the `draft:` frontmatter line
// and sets `checked: YYYY-MM-DD`. Only the frontmatter is edited; the body is never touched.
//
//   node packages/web/scripts/mark-checked.mjs docs/processes/<page>.md <YYYY-MM-DD>
//
// Prints `changed` or `unchanged`. Exits 1 (message on stderr) if the file is not inside
// docs/processes/, the date is not a real YYYY-MM-DD date, or the page has no frontmatter.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** True for a real calendar date written as YYYY-MM-DD. */
export function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Returns `text` with `draft:` removed and `checked: date` set. Throws if there is no frontmatter. */
export function markChecked(text, date) {
  const open = text.match(/^---[ \t]*(\r?\n)/);
  if (!open) throw new Error("page has no frontmatter (it must start with a --- line)");
  const eol = open[1];
  const rest = text.slice(open[0].length);
  const close = rest.match(/^---[ \t]*$/m);
  if (!close) throw new Error("frontmatter has no closing --- line");
  const lines = rest.slice(0, close.index).split(/\r?\n/);
  lines.pop(); // text before the closing --- ends with a newline, leaving one empty piece
  const out = [];
  let stamped = false;
  for (const l of lines) {
    if (/^draft:/.test(l)) continue;
    if (/^checked:/.test(l)) {
      if (!stamped) out.push(`checked: ${date}`);
      stamped = true;
      continue;
    }
    out.push(l);
  }
  if (!stamped) {
    const t = out.findIndex((l) => /^title:/.test(l));
    out.splice(t >= 0 ? t + 1 : out.length, 0, `checked: ${date}`);
  }
  return open[0] + out.map((l) => l + eol).join("") + rest.slice(close.index);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const fail = (msg) => {
    console.error(`mark-checked: ${msg}`);
    process.exit(1);
  };
  const [file, date, ...extra] = process.argv.slice(2);
  if (!file || !date || extra.length) fail("usage: mark-checked.mjs <docs/processes/page.md> <YYYY-MM-DD>");
  const path = resolve(file);
  const rel = relative(resolve(repo, "docs/processes"), path);
  if (rel === "" || isAbsolute(rel) || rel.split(sep)[0] === "..") {
    fail(`${file} is not inside docs/processes/`);
  }
  if (!isRealDate(date)) fail(`${date} is not a real date in YYYY-MM-DD form`);
  let before;
  try {
    before = readFileSync(path, "utf8");
  } catch (e) {
    fail(`cannot read ${file}: ${e.message}`);
  }
  let after;
  try {
    after = markChecked(before, date);
  } catch (e) {
    fail(`${file}: ${e.message}`);
  }
  if (after !== before) writeFileSync(path, after);
  console.log(after === before ? "unchanged" : "changed");
}

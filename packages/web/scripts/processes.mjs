// Builds the processes wiki: docs/processes/**/*.md -> one HTML page per Markdown file (pandoc).
// Same folder layout in the output. No PDF: it is a site.
//
//   node packages/web/scripts/processes.mjs [--out <dir>]
//
// Default output: packages/web/dist/processes/. Needs pandoc on PATH.
// Content problems (bad frontmatter, links to pages that don't exist) are warnings, never
// failures: one bad edit must not block a deploy. Only a missing pandoc throws.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const EDIT_BASE = "https://github.com/LukeAndersonTrocme/plotlab/edit/main/docs/processes/";
const DRAFT_TEXT = "Drafted by Claude from the sources below; bosny hasn't checked it yet.";
/** Shown at the foot of every page: the wiki was started by bosny. */
export const FOOTER = "Processes wiki · started by [bosny](https://www.bosnyart.com)";
const DRAFT_TEXT_PLAIN = "Drafted by Claude; bosny hasn't checked it yet.";
const SOURCES_HEADING = "## Software, code and papers";

const DRAFT_LINE = /^draft:\s*true\s*(#.*)?$/m;
// A line that can sit inside a YAML mapping block: blank, comment, indented, list item, or `key:`.
const YAMLISH = /^(\s*|\s*#.*|\s+\S.*|-\s.*|[A-Za-z_][\w .-]*:.*)$/;

/** YAML between leading `---` lines. Never throws. On any problem the body keeps all
 *  text that is not a clean frontmatter block, and `draftHint` says whether the raw
 *  block contained `draft: true` (so a draft note can still show). */
export function parseFrontmatter(md) {
  const m = md.match(/^---[ \t]*\r?\n/);
  if (!m) return { data: {}, body: md };
  const rest = md.slice(m[0].length);
  const close = rest.match(/^---[ \t]*$/m);
  const unclosed = (why) => {
    const head = rest.split(/\r?\n[ \t]*\r?\n/)[0];
    return { data: {}, body: md, error: why, draftHint: DRAFT_LINE.test(head) };
  };
  if (!close) return unclosed("frontmatter has no closing ---");
  const yamlText = rest.slice(0, close.index);
  if (!yamlText.split(/\r?\n/).every((l) => YAMLISH.test(l))) return unclosed("frontmatter has no closing --- (found text that is not name: value lines before the next ---)");
  const body = rest.slice(close.index + close[0].length).replace(/^\r?\n/, "");
  const hint = DRAFT_LINE.test(yamlText);
  try {
    const data = parse(yamlText) ?? {};
    if (typeof data !== "object" || Array.isArray(data)) {
      return { data: {}, body, error: "frontmatter is not a list of name: value lines", draftHint: hint };
    }
    return { data, body };
  } catch (e) {
    return { data: {}, body, error: String(e?.message ?? e).split("\n")[0], draftHint: hint };
  }
}

/** Every page under root, except README.md and files starting with "_". */
export function collectPages(root) {
  const pages = [];
  const walk = (rel) => {
    const entries = readdirSync(join(root, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name !== "img" && !e.name.startsWith("_") && !e.name.startsWith(".")) walk(path);
      } else if (e.name.endsWith(".md") && e.name !== "README.md" && !e.name.startsWith("_")) {
        const raw = readFileSync(join(root, path), "utf8");
        const { data, body, error, draftHint } = parseFrontmatter(raw);
        const folder = rel ? rel.split("/")[0] : null;
        const page = { path, slug: e.name.slice(0, -3), family: data.family ?? folder, data, body, raw };
        if (error) page.error = error;
        if (draftHint) page.draftHint = true;
        pages.push(page);
      }
    }
  };
  walk("");
  return pages;
}

const titleOf = (page) => page.data.title ?? page.slug;
const dirOf = (page) => posix.dirname(page.path);
/** Link from `from` to `to`, relative, still ending in .md. */
const hrefTo = (from, to) => posix.relative(dirOf(from), to.path);
const isFamilyIndex = (page) => page.slug === "index" && page.path.includes("/");
const familyIndexOf = (family, pages) => pages.find((p) => isFamilyIndex(p) && p.family === family);
const byTitle = (a, b) => titleOf(a).localeCompare(titleOf(b));
const line = (page, from) => `- [${titleOf(page)}](${hrefTo(from, page)})${page.data.summary ? `: ${page.data.summary}` : ""}${isChecked(page) ? " ✓" : ""}`;

/** Relative .md links become .html; links to pages that don't exist become plain text. */
export function rewriteLinks(body, page, pages) {
  const warnings = [];
  const known = new Set(pages.map((p) => p.path));
  const out = body.replace(/(?<!!)\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, text, target) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#") || target.startsWith("//")) return whole;
    const [file, hash = ""] = target.split(/(?=#)/);
    if (!file.endsWith(".md")) return whole;
    if (!known.has(posix.normalize(posix.join(dirOf(page), file)))) {
      warnings.push(`${page.path}: link to ${file} points to no page`);
      return `${text} (missing page)`;
    }
    return `[${text}](${file.slice(0, -3)}.html${hash})`;
  });
  return { body: out, warnings };
}

/** The "Related" box: the family page, then each page named in `related:`. */
export function relatedBox(page, pages) {
  const warnings = [];
  const items = [];
  const fam = page.family ? familyIndexOf(page.family, pages) : undefined;
  if (fam && fam !== page) items.push(`- [${titleOf(fam)}](${hrefTo(page, fam)}) (the whole family)`);
  let slugs = page.data.related ?? [];
  if (typeof slugs === "string") slugs = slugs.split(/[\s,]+/).filter(Boolean);
  else if (!Array.isArray(slugs)) {
    warnings.push(`${page.path}: related should be a list like [a, b]; ignored`);
    slugs = [];
  }
  for (const slug of slugs.map(String)) {
    const target = pages.find((p) => p.slug === slug && p !== page);
    if (!target) {
      warnings.push(`${page.path}: related slug ${slug} points to no page`);
      continue;
    }
    items.push(`- [${titleOf(target)}](${hrefTo(page, target)})`);
  }
  if (items.length === 0) return { md: "", warnings };
  return { md: `::: related\n**Related**\n\n${items.join("\n")}\n:::\n`, warnings };
}

/** id -> title for every preset, read from the source of presets.ts (a pair `id: "x",` then
 *  `title: "Y",`). A test compares this with the real `presets` export, so it cannot drift. */
export function presetTitles(presetsTs) {
  const titles = new Map();
  for (const m of presetsTs.matchAll(/\bid:\s*"([^"]+)",\s*title:\s*"([^"]+)",/g)) titles.set(m[1], m[2]);
  return titles;
}

/** Ids of the plotlab steps: folders under packages/steps/src that hold a help.md. */
export function stepIds(stepsSrcDir) {
  return new Set(
    readdirSync(stepsSrcDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && existsSync(join(stepsSrcDir, e.name, "help.md")))
      .map((e) => e.name),
  );
}

/** A frontmatter value that is a list of ids, or one id: always an array of strings. */
export const idList = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]).map(String);

/** The "Try it in plotlab" box: one link per preset named in `presets:`, opening the app on it.
 *  The app lives at the site root, so the link climbs one level per folder of depth. */
export function tryBox(page, titles) {
  const warnings = [];
  const up = "../".repeat(page.path.split("/").length);
  const links = [];
  for (const id of idList(page.data.presets)) {
    const title = titles.get(id);
    if (!title) {
      warnings.push(`${page.path}: presets id ${id} is not a plotlab preset`);
      continue;
    }
    links.push(`[${title.replace(/[\\*_[\]`]/g, "\\$&")}](${up}?preset=${encodeURIComponent(id)})`);
  }
  if (links.length === 0) return { md: "", warnings };
  return { md: `::: try\nTry it in plotlab: ${links.join(" · ")}\n:::\n`, warnings };
}

/** bosny is the public name: warn when a page still says "Nick". */
export function nameWarnings(page) {
  return /\bNick\b/.test(page.raw ?? page.body ?? "") ? [`${page.path}: says "Nick"; the public name is bosny`] : [];
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The date bosny signed off, as YYYY-MM-DD, or null when `checked` is missing or not a real date.
 *  YAML 1.2 reads an unquoted date as a string; a Date object is accepted too. */
export function checkedDate(page) {
  const v = page.data.checked;
  let iso = null;
  if (v instanceof Date) iso = Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) iso = v;
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}
export const isChecked = (page) => checkedDate(page) !== null;

/** "2026-12-12" -> "12 December 2026". */
export function longDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const ISSUE_BASE = "https://github.com/LukeAndersonTrocme/plotlab/issues/new";
// encodeURIComponent leaves ( ) alone, which would end a Markdown link early.
const enc = (v) => encodeURIComponent(v).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));
const issueUrl = (template, prefix, page) => `${ISSUE_BASE}?template=${template}&title=${enc(`${prefix}: ${titleOf(page)}`)}&page=${enc(page.path)}`;

/** The top line of links. The "mark as checked" link only shows on unchecked drafts. */
export function navLinks(page) {
  const up = "../".repeat(page.path.split("/").length - 1);
  const links = [`[Home](${up}index.html)`, `[Artists](${up}artists.html)`, `[Sources](${up}sources.html)`, `[Edit this page](${EDIT_BASE}${page.path})`, `[Suggest an edit](${issueUrl("wiki-suggestion.yml", "Suggestion", page)})`];
  if (page.data.draft === true && !isChecked(page)) links.push(`[bosny: mark as checked](${issueUrl("wiki-checked.yml", "Checked", page)})`);
  return `::: nav\n${links.join(" · ")}\n:::\n`;
}

export function draftNote(page) {
  const date = checkedDate(page);
  if (date) return `::: checked\n✓ Checked by [bosny](https://www.bosnyart.com) on ${longDate(date)}.\n:::\n`;
  if (page.data.draft !== true && !page.draftHint) return "";
  const hasSources = page.body.split("\n").some((l) => l.trim() === SOURCES_HEADING);
  return `::: draft\n${hasSources ? DRAFT_TEXT : DRAFT_TEXT_PLAIN}\n:::\n`;
}

/** Bullets under the sources heading, with wrapped and nested lines kept, links made
 *  relative to `from` (the page that will show them). */
function sourceBullets(page, from) {
  const lines = page.body.split("\n");
  const start = lines.findIndex((l) => l.trim() === SOURCES_HEADING);
  if (start < 0) return [];
  const bullets = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(l)) break;
    if (/^[-*]\s/.test(l)) bullets.push(l.trimEnd());
    else if (bullets.length && /^\s+\S/.test(l)) bullets[bullets.length - 1] += `\n${l.trimEnd()}`;
  }
  return bullets.map((b) =>
    b.replace(/(?<!!)\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, text, target) => {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#") || target.startsWith("//")) return whole;
      const [file, hash = ""] = target.split(/(?=#)/);
      const abs = posix.normalize(posix.join(dirOf(page), file));
      return `[${text}](${posix.relative(dirOf(from), abs)}${hash})`;
    }),
  );
}

/** Fills the GENERATED markers in page.body. Returns the new body. */
export function generated(page, pages) {
  let body = page.body;
  if (body.includes("<!-- GENERATED:families -->")) {
    const fams = pages.filter(isFamilyIndex).sort((a, b) => a.path.localeCompare(b.path));
    const famNames = new Set(fams.map((f) => f.family));
    const other = pages
      .filter((p) => p !== page && p.path !== "index.md" && !isFamilyIndex(p) && p.path.includes("/") && !famNames.has(p.family))
      .sort(byTitle);
    const parts = fams.map((f) => line(f, page));
    if (other.length) parts.push("", "### Other", "", ...other.map((p) => line(p, page)));
    body = body.replace("<!-- GENERATED:families -->", () => parts.join("\n"));
  }
  if (body.includes("<!-- GENERATED:family-list -->")) {
    const mine = pages.filter((p) => p !== page && p.family === page.family && !isFamilyIndex(p)).sort(byTitle);
    body = body.replace("<!-- GENERATED:family-list -->", () => mine.map((p) => line(p, page)).join("\n"));
  }
  if (body.includes("<!-- GENERATED:progress -->")) {
    const done = pages.filter(isChecked).length;
    const total = pages.filter((p) => p.data.draft === true || isChecked(p)).length;
    body = body.replace("<!-- GENERATED:progress -->", () => `${done} of ${total} pages checked by bosny.`);
  }
  if (body.includes("<!-- GENERATED:artist-backlinks -->")) {
    body = body.replace("<!-- GENERATED:artist-backlinks -->", () => "");
    const parts = body.split(/^(?=## )/m);
    body = parts
      .map((part) => {
        const id = part.match(/^## .*\{#([^}\s]+)[^}]*\}/)?.[1];
        if (!id) return part;
        const hits = pages.filter((p) => Array.isArray(p.data.artists) && p.data.artists.includes(id)).sort(byTitle);
        if (!hits.length) return part;
        const links = hits.map((p) => `[${titleOf(p)}](${hrefTo(page, p)})`).join(", ");
        return `${part.replace(/\s*$/, () => "")}\n\nProcesses: ${links}\n\n`;
      })
      .join("");
  }
  if (body.includes("<!-- GENERATED:sources -->")) {
    const parts = [];
    for (const p of [...pages].sort(byTitle)) {
      if (p === page) continue;
      const bullets = sourceBullets(p, page);
      if (bullets.length) parts.push(`### [${titleOf(p)}](${hrefTo(page, p)})`, "", ...bullets, "");
    }
    body = body.replace("<!-- GENERATED:sources -->", () => parts.join("\n"));
  }
  return body;
}

function checkPandoc() {
  try {
    execFileSync("pandoc", ["--version"], { stdio: "ignore" });
  } catch {
    throw new Error("processes: pandoc is not installed or not on PATH");
  }
}

export function build({ root, out }) {
  checkPandoc();
  const titles = presetTitles(readFileSync(join(repo, "packages/steps/src/presets.ts"), "utf8"));
  const steps = stepIds(join(repo, "packages/steps/src"));
  const pages = collectPages(root);
  const warnings = [];
  const seen = new Map();
  for (const page of pages) {
    if (page.error) warnings.push(`${page.path}: frontmatter problem: ${page.error}`);
    if (!page.error && !page.data.title) warnings.push(`${page.path}: no title; frontmatter missing or unreadable?`);
    if (seen.has(page.slug) && page.slug !== "index") warnings.push(`${page.path}: slug ${page.slug} is also used by ${seen.get(page.slug)}`);
    seen.set(page.slug, page.path);
    warnings.push(...nameWarnings(page));
    for (const id of idList(page.data.plotlab)) if (!steps.has(id)) warnings.push(`${page.path}: plotlab step ${id} is not a step in packages/steps/src`);
    if (page.data.checked !== undefined && !isChecked(page)) warnings.push(`${page.path}: checked is not a date (use checked: YYYY-MM-DD); the page counts as not checked`);
  }
  mkdirSync(out, { recursive: true });
  for (const page of pages) {
    const related = relatedBox(page, pages);
    warnings.push(...related.warnings);
    const tried = tryBox(page, titles);
    warnings.push(...tried.warnings);
    const assembled = [draftNote(page), generated(page, pages), tried.md, related.md].filter(Boolean).join("\n");
    const rewritten = rewriteLinks(assembled, page, pages);
    warnings.push(...rewritten.warnings);
    const up = "../".repeat(page.path.split("/").length - 1);
    const nav = navLinks(page);
    const md = `${nav}\n${rewritten.body}\n\n::: footer\n${FOOTER}\n:::\n`;
    const file = join(out, page.path.replace(/\.md$/, ".html"));
    mkdirSync(dirname(file), { recursive: true });
    let html;
    try {
      html = execFileSync(
        "pandoc",
        ["-f", "markdown-smart-citations-yaml_metadata_block", "-t", "html5", "--standalone", "--wrap=none", `--css=${up}processes.css`, "--metadata", `title=${titleOf(page)}`],
        { input: md, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
      );
    } catch (e) {
      const why = String(e?.stderr || e?.message || e).trim().split("\n")[0];
      warnings.push(`${page.path}: pandoc could not convert this page, so it was skipped (${why})`);
      continue;
    }
    writeFileSync(file, html);
  }
  if (existsSync(join(root, "img"))) cpSync(join(root, "img"), join(out, "img"), { recursive: true });
  if (existsSync(join(root, "processes.css"))) cpSync(join(root, "processes.css"), join(out, "processes.css"));
  for (const w of warnings) console.warn(`processes: ${w}`);
  console.log(`processes: ${pages.length} pages -> ${out}`);
  return { warnings };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--out");
  if (i >= 0 && (!args[i + 1] || args[i + 1].startsWith("--"))) {
    console.error("processes: --out needs a folder, for example --out dist/processes");
    process.exit(2);
  }
  build({ root: join(repo, "docs/processes"), out: resolve(i >= 0 ? args[i + 1] : join(repo, "packages/web/dist/processes")) });
}

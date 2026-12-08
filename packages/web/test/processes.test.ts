import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { presets } from "@plotlab/steps";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script, no types
import * as p from "../scripts/processes.mjs";

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "processes-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
const fm = (data: string, body = "Body.") => `---\n${data}\n---\n\n${body}\n`;
const hasPandoc = (() => {
  try {
    execFileSync("pandoc", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("parseFrontmatter", () => {
  it("reads title, related and draft", () => {
    const r = p.parseFrontmatter(fm("title: Stippling\nrelated: [a, b]\ndraft: true", "Hello"));
    expect(r.data).toEqual({ title: "Stippling", related: ["a", "b"], draft: true });
    expect(r.body.trim()).toBe("Hello");
    expect(r.error).toBeUndefined();
  });
  it("returns empty data when there is no frontmatter", () => {
    const r = p.parseFrontmatter("# Just text\n");
    expect(r.data).toEqual({});
    expect(r.body).toBe("# Just text\n");
  });
  it("reports malformed YAML and still returns the body", () => {
    const r = p.parseFrontmatter(fm("title: X\nrelated: [a,", "Still here"));
    expect(r.data).toEqual({});
    expect(r.error).toBeTruthy();
    expect(r.body).toContain("Still here");
    expect(r.body).not.toContain("related");
  });
  it("reports an unclosed frontmatter block and returns the whole text", () => {
    const r = p.parseFrontmatter("---\ntitle: X\nno end\n");
    expect(r.error).toBeTruthy();
    expect(r.body).toContain("no end");
  });
});

describe("parseFrontmatter, unclosed or broken blocks", () => {
  it("does not take a later body --- as the closer when the block holds prose", () => {
    const text = "---\ntitle: X\n\nThis is prose, not YAML.\n\nMore text.\n\n---\n\nAfter the rule.\n";
    const r = p.parseFrontmatter(text);
    expect(r.error).toBeTruthy();
    expect(r.body).toBe(text);
  });
  it("allows # comment lines inside the block", () => {
    const r = p.parseFrontmatter(fm("title: X\n# commented: x\n  # indented comment\nfamily: tone", "Body"));
    expect(r.error).toBeUndefined();
    expect(r.data).toEqual({ title: "X", family: "tone" });
    expect(r.body.trim()).toBe("Body");
  });
  it("keeps the draft hint when the YAML fails", () => {
    const r = p.parseFrontmatter(fm("title: X\ndraft: true\nrelated: [a,", "Body"));
    expect(r.error).toBeTruthy();
    expect(r.draftHint).toBe(true);
  });
  it("keeps the draft hint when the block is unclosed", () => {
    expect(p.parseFrontmatter("---\ntitle: X\ndraft: true\n\nText\n").draftHint).toBe(true);
  });
  it("has no draft hint without draft: true", () => {
    expect(p.parseFrontmatter(fm("title: X\nrelated: [a,", "Body")).draftHint).toBeFalsy();
  });
});

describe("collectPages", () => {
  const root = tree({
    "README.md": "readme",
    "_template.md": "tpl",
    "index.md": fm("title: Home"),
    "artists.md": fm("title: Artists"),
    "tone/index.md": fm("title: Tone\nfamily: tone"),
    "tone/stippling.md": "No frontmatter",
    "tone/_draft.md": "skip",
    "tone/README.md": "skip",
    "x/moved.md": fm("title: Moved\nfamily: tone"),
  });
  const pages = p.collectPages(root);
  it("skips README and underscore files", () => {
    expect(pages.map((x: { path: string }) => x.path).sort()).toEqual(
      ["artists.md", "index.md", "tone/index.md", "tone/stippling.md", "x/moved.md"],
    );
  });
  it("takes the family from the folder, frontmatter wins, top level is null", () => {
    const by = (path: string) => pages.find((x: { path: string }) => x.path === path);
    expect(by("tone/stippling.md").family).toBe("tone");
    expect(by("tone/stippling.md").slug).toBe("stippling");
    expect(by("x/moved.md").family).toBe("tone");
    expect(by("artists.md").family).toBeNull();
  });
  it("falls back to the folder when family: is empty", () => {
    const r = tree({ "tone/a.md": fm("title: A\nfamily:") });
    expect(p.collectPages(r)[0].family).toBe("tone");
  });
});

const mk = (path: string, data: Record<string, unknown> = {}, body = "") => ({
  path,
  slug: path.replace(/^.*\//, "").replace(/\.md$/, ""),
  family: (data.family as string) ?? (path.includes("/") ? path.split("/")[0] : null),
  data,
  body,
});

describe("rewriteLinks", () => {
  const stip = mk("tone/stippling.md", { title: "Stippling" });
  const here = mk("other/page.md", {}, "");
  const pages = [stip, here];
  it("turns relative .md links into .html", () => {
    const r = p.rewriteLinks("See [x](../tone/stippling.md#top).", here, pages);
    expect(r.body).toBe("See [x](../tone/stippling.html#top).");
    expect(r.warnings).toEqual([]);
  });
  it("marks unknown targets as missing and warns with the file name", () => {
    const r = p.rewriteLinks("See [x](nope.md).", here, pages);
    expect(r.body).toBe("See x (missing page).");
    expect(r.warnings).toEqual(["other/page.md: link to nope.md points to no page"]);
  });
  it("leaves external links alone", () => {
    const r = p.rewriteLinks("[a](https://example.com/a.md)", here, pages);
    expect(r.body).toBe("[a](https://example.com/a.md)");
    expect(r.warnings).toEqual([]);
  });
});

describe("relatedBox", () => {
  const fam = mk("tone/index.md", { title: "Tone as marks" });
  const a = mk("tone/stippling.md", { title: "Stippling", related: ["dither", "ghost"] });
  const b = mk("other/dither.md", { title: "Dithering" });
  it("lists the family page and related pages, warns on unknown slugs", () => {
    const r = p.relatedBox(a, [fam, a, b]);
    expect(r.md).toContain("::: related");
    expect(r.md).toContain("[Tone as marks](../tone/index.md)".replace("../tone/", ""));
    expect(r.md).toContain("Dithering");
    expect(r.md).not.toContain("ghost");
    expect(r.warnings).toEqual(["tone/stippling.md: related slug ghost points to no page"]);
  });
  it("is empty when there is nothing to show", () => {
    expect(p.relatedBox(mk("a.md"), [mk("a.md")]).md).toBe("");
  });
});

describe("draftNote, wording", () => {
  const SRC = "Drafted by Claude from the sources below; bosny hasn't checked it yet.";
  const PLAIN = "Drafted by Claude; bosny hasn't checked it yet.";
  it("process pages with a sources section keep the sources sentence", () => {
    const page = mk("tone/a.md", { draft: true }, "## Software, code and papers\n- [A](https://a)\n");
    expect(p.draftNote(page)).toContain(SRC);
  });
  it("pages without a sources section get the plain sentence", () => {
    for (const path of ["index.md", "artists.md", "tone/index.md"]) {
      const note = p.draftNote(mk(path, { draft: true }, "Text"));
      expect(note).toContain(PLAIN);
      expect(note).not.toContain("sources below");
    }
  });
  it("shows the note for a broken block that says draft: true", () => {
    const page = p.collectPages(tree({ "a.md": fm("title: A\ndraft: true\nrelated: [a,") }))[0];
    expect(p.draftNote(page)).toContain("::: draft");
  });
});

describe("draftNote", () => {
  it("shows the fixed sentence only for drafts", () => {
    expect(p.draftNote(mk("a.md", { draft: true }, "## Software, code and papers\n- x\n"))).toContain(
      "Drafted by Claude from the sources below; bosny hasn't checked it yet.",
    );
    expect(p.draftNote(mk("a.md", { draft: true }))).toContain("::: draft");
    expect(p.draftNote(mk("a.md", {}))).toBe("");
  });
});

describe("checked pages", () => {
  const STAMP = "✓ Checked by [bosny](https://www.bosnyart.com) on 12 December 2026.";
  it("longDate writes the English long date", () => {
    expect(p.longDate("2026-12-12")).toBe("12 December 2026");
    expect(p.longDate("2026-01-05")).toBe("5 January 2026");
  });
  it("accepts a string date and a Date object, and rejects other values", () => {
    expect(p.checkedDate(mk("a.md", { checked: "2026-12-12" }))).toBe("2026-12-12");
    expect(p.checkedDate(mk("a.md", { checked: new Date("2026-12-12T00:00:00Z") }))).toBe("2026-12-12");
    expect(p.isChecked(mk("a.md", { checked: "2026-12-12" }))).toBe(true);
    for (const bad of ["yes", true, "2026-13-45", "12 December", 5, null]) {
      expect(p.checkedDate(mk("a.md", { checked: bad }))).toBeNull();
      expect(p.isChecked(mk("a.md", { checked: bad }))).toBe(false);
    }
    expect(p.isChecked(mk("a.md", {}))).toBe(false);
  });
  it("draftNote shows the stamp and no draft note, even with draft: true", () => {
    const note = p.draftNote(mk("a.md", { draft: true, checked: "2026-12-12" }));
    expect(note).toContain("::: checked");
    expect(note).toContain(STAMP);
    expect(note).not.toContain("::: draft");
    expect(p.draftNote(mk("a.md", { checked: new Date("2026-12-12T00:00:00Z") }))).toContain(STAMP);
  });
  it("an unreadable checked value leaves the draft note", () => {
    expect(p.draftNote(mk("a.md", { draft: true, checked: "yes" }))).toContain("::: draft");
  });
});

describe("navLinks", () => {
  const SUGGEST = "https://github.com/LukeAndersonTrocme/plotlab/issues/new?template=wiki-suggestion.yml";
  it("an unchecked draft page has Suggest and the checked link, with encoded values", () => {
    const nav = p.navLinks(mk("tone/a.md", { title: "Stipple", draft: true }));
    expect(nav).toContain(`[Suggest an edit](${SUGGEST}&title=Suggestion%3A%20Stipple&page=tone%2Fa.md)`);
    expect(nav).toContain("[bosny: mark as checked](https://github.com/LukeAndersonTrocme/plotlab/issues/new?template=wiki-checked.yml&title=Checked%3A%20Stipple&page=tone%2Fa.md)");
    expect(nav).toContain("[Home](../index.html)");
  });
  it("a checked page, and a page without a draft flag, have Suggest but no checked link", () => {
    for (const data of [{ title: "A", draft: true, checked: "2026-12-12" }, { title: "A" }]) {
      const nav = p.navLinks(mk("a.md", data));
      expect(nav).toContain("Suggest an edit");
      expect(nav).not.toContain("mark as checked");
    }
  });
  it("encodes a title like A & B #1 (and brackets and parentheses)", () => {
    const nav = p.navLinks(mk("a.md", { title: "A & B #1 (x) [y]", draft: true }));
    expect(nav).toContain("title=Suggestion%3A%20A%20%26%20B%20%231%20%28x%29%20%5By%5D");
    expect(nav).not.toMatch(/title=[^&)]*[ #]/);
  });
});

describe("generated, progress and checkmarks", () => {
  const home = mk("index.md", { title: "Home" }, "<!-- GENERATED:progress -->");
  const done = mk("tone/a.md", { title: "A", draft: true, checked: "2026-12-12" });
  const todo = mk("tone/b.md", { title: "B", draft: true });
  const plain = mk("tone/c.md", { title: "C" });
  const fam = mk("tone/index.md", { title: "Tone" }, "<!-- GENERATED:family-list -->");
  it("counts checked of checked-or-draft pages", () => {
    expect(p.generated(home, [home, done, todo, plain]).trim()).toBe("1 of 2 pages checked by bosny.");
  });
  it("puts the checkmark after the summary", () => {
    const withSummary = mk("tone/d.md", { title: "D", draft: true, checked: "2026-12-12", summary: "about d" });
    expect(p.generated(fam, [fam, withSummary])).toContain("[D](d.md): about d ✓");
  });
  it("puts a checkmark after checked pages only", () => {
    const out = p.generated(fam, [fam, done, todo, plain]);
    expect(out).toContain("[A](a.md) ✓");
    expect(out).not.toContain("[B](b.md) ✓");
    expect(out).not.toContain("[C](c.md) ✓");
  });
});

describe.skipIf(!hasPandoc)("build, checked warning", () => {
  it("warns when checked is not a date, and the page shows the draft note", () => {
    const root = tree({ "a.md": fm("title: A\ndraft: true\nchecked: yes") });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const warn = console.warn;
    const log = console.log;
    console.warn = () => {};
    console.log = () => {};
    let result;
    try {
      result = p.build({ root, out });
    } finally {
      console.warn = warn;
      console.log = log;
    }
    expect(result.warnings.join("\n")).toContain("a.md: checked is not a date");
    expect(readFileSync(join(out, "a.html"), "utf8")).toContain("checked it yet");
  });
});

describe("generated", () => {
  const home = mk("index.md", { title: "Home" }, "<!-- GENERATED:families -->");
  const fam = mk("tone/index.md", { title: "Tone as marks", summary: "Tone from dots." }, "<!-- GENERATED:family-list -->");
  const stip = mk("tone/stippling.md", { title: "Stippling", summary: "Dots." }, "## Software, code and papers\n- [StippleGen](https://a): tool\n- [Paper](https://b): paper\n\n## Next\n- nope");
  const lone = mk("lone/thing.md", { title: "Thing", summary: "No family index." }, "## Software, code and papers\n- [Lib](https://c): lib");
  const artists = mk("artists.md", { title: "Artists" }, "# Artists\n\n<!-- GENERATED:artist-backlinks -->\n\n## Ann {#ann}\nText.\n\n## Bo {#bo}\nText.\n");
  const sources = mk("sources.md", { title: "Sources" }, "<!-- GENERATED:sources -->");
  const stip2 = { ...stip, data: { ...stip.data, artists: ["ann"] } };
  const pages = [home, fam, stip2, lone, artists, sources];

  it("home lists families, and pages with no family index under Other", () => {
    const out = p.generated(home, pages);
    expect(out).toContain("[Tone as marks](tone/index.md): Tone from dots.");
    expect(out).toMatch(/Other[\s\S]*\[Thing\]\(lone\/thing\.md\): No family index\./);
    expect(out).not.toContain("<!--");
    const other = out.split("### Other")[1] ?? "";
    expect(other).not.toContain("Artists");
    expect(other).not.toContain("Sources");
  });
  it("keeps $ in titles and summaries", () => {
    const priced = mk("tone/price.md", { title: "Cost $&", summary: "Costs $1 and $'." }, "x");
    const odd = mk("lone/odd.md", { title: "Cost $&", summary: "Costs $1 and $'." }, "x");
    const out = p.generated(home, [home, fam, odd]);
    expect(out).toContain("[Cost $&](lone/odd.md): Costs $1 and $'.");
    const fl = p.generated(fam, [home, fam, priced]);
    expect(fl).toContain("[Cost $&](price.md): Costs $1 and $'.");
  });
  it("family index lists its processes but not itself", () => {
    const out = p.generated(fam, pages);
    expect(out).toContain("[Stippling](stippling.md): Dots.");
    expect(out).not.toContain("[Tone as marks]");
  });
  it("artist backlinks list exactly the pages naming that id", () => {
    const out = p.generated(artists, pages);
    expect(out).not.toContain("<!--");
    const ann = out.split("## Bo")[0];
    expect(ann).toContain("Processes: [Stippling](tone/stippling.md)");
    expect(out.split("## Bo")[1]).not.toContain("Processes:");
  });
  it("sources collects bullets from each page", () => {
    const out = p.generated(sources, pages);
    expect(out).toContain("[Stippling](tone/stippling.md)");
    expect(out).toContain("- [StippleGen](https://a): tool");
    expect(out).toContain("- [Lib](https://c): lib");
    expect(out).not.toContain("nope");
  });
});

describe.skipIf(!hasPandoc)("build", () => {
  it("keeps accents, and a broken page still produces HTML with warnings", () => {
    const root = tree({
      "index.md": fm("title: Home", "<!-- GENERATED:families -->"),
      "tone/index.md": fm("title: Tone\nsummary: S", "<!-- GENERATED:family-list -->"),
      "tone/stippling.md": fm("title: Stippling\ndraft: true\nrelated: [ghost]", "Sølve Sundsbø and moiré. See [bad](nope.md)."),
      "tone/broken.md": "---\ntitle: [oops\n---\n\nStill rendered.\n",
      "img/a.png": "x",
      "processes.css": "body{}",
    });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const warn = console.warn;
    console.warn = () => {};
    let result;
    try {
      result = p.build({ root, out });
    } finally {
      console.warn = warn;
    }
    const html = readFileSync(join(out, "tone/stippling.html"), "utf8");
    expect(html).toContain("Sølve Sundsbø");
    expect(html).toContain("moiré");
    expect(html).toContain("Drafted by Claude");
    expect(html).toContain("(missing page)");
    expect(html).toContain("https://github.com/LukeAndersonTrocme/plotlab/edit/main/docs/processes/tone/stippling.md");
    expect(readFileSync(join(out, "tone/broken.html"), "utf8")).toContain("Still rendered.");
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain("tone/index.html");
    expect(result.warnings.length).toBeGreaterThan(2);
  });
});

describe.skipIf(!hasPandoc)("build, handles", () => {
  it("keeps a bare @handle as text, not a citation", () => {
    const root = tree({ "index.md": fm("title: Home", "Follow @someone on Instagram.") });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const log = console.log;
    console.log = () => {};
    try {
      p.build({ root, out });
    } finally {
      console.log = log;
    }
    const html = readFileSync(join(out, "index.html"), "utf8");
    expect(html).toContain("@someone");
    expect(html).not.toContain("citation");
  });
});

describe.skipIf(!hasPandoc)("build, the real site", () => {
  it("builds docs/processes (smoke: content warnings never fail the test)", () => {
    const out = mkdtempSync(join(tmpdir(), "processes-real-"));
    const log = console.log;
    const warn = console.warn;
    console.log = () => {};
    console.warn = () => {};
    try {
      p.build({ root: join(__dirname, "../../../docs/processes"), out });
    } finally {
      console.log = log;
      console.warn = warn;
    }
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain("<html");
  });
});

describe.skipIf(!hasPandoc)("build, content problems", () => {
  const quiet = <T,>(fn: () => T): T => {
    const warn = console.warn;
    const log = console.log;
    console.warn = () => {};
    console.log = () => {};
    try {
      return fn();
    } finally {
      console.warn = warn;
      console.log = log;
    }
  };
  it("keeps a body --- ... --- block as text and does not throw", () => {
    const root = tree({ "a.md": fm("title: A", "Before\n\n---\nNote: from Nick: try this\n---\n\nAfter") });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    quiet(() => p.build({ root, out }));
    const html = readFileSync(join(out, "a.html"), "utf8");
    expect(html).toContain("from Nick: try this");
    expect(html).toContain("After");
  });
  it("a pandoc failure on one page is a warning naming the file; others still build", () => {
    const bin = mkdtempSync(join(tmpdir(), "fakebin-"));
    const real = execFileSync("which", ["pandoc"], { encoding: "utf8" }).trim();
    writeFileSync(join(bin, "pandoc"), `#!/bin/sh\ninput=$(cat)\ncase "$input" in *FAILME*) echo boom >&2; exit 64;; esac\nprintf '%s' "$input" | exec "${real}" "$@"\n`);
    chmodSync(join(bin, "pandoc"), 0o755);
    const root = tree({ "bad.md": fm("title: Bad", "FAILME"), "good.md": fm("title: Good") });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const oldPath = process.env.PATH;
    process.env.PATH = `${bin}:${oldPath}`;
    try {
      const r = quiet(() => p.build({ root, out }));
      expect(r.warnings.some((w: string) => w.startsWith("bad.md") && w.includes("pandoc"))).toBe(true);
      expect(readFileSync(join(out, "good.html"), "utf8")).toContain("<html");
    } finally {
      process.env.PATH = oldPath;
    }
  });
  it("--out without a value gives a clear error", () => {
    const script = resolve(__dirname, "../scripts/processes.mjs");
    const r = spawnSync("node", [script, "--out"], { encoding: "utf8" });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--out needs a folder");
    expect(r.stderr).not.toContain("TypeError");
  });
  it("warns about a page with no opening --- and names the file", () => {
    const root = tree({ "a.md": "title: A\n\nText\n", "b.md": fm("title: B") });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const warn = console.warn;
    console.warn = () => {};
    try {
      const r = p.build({ root, out });
      expect(r.warnings).toContain("a.md: no title; frontmatter missing or unreadable?");
      expect(r.warnings.some((w: string) => w.startsWith("b.md"))).toBe(false);
    } finally {
      console.warn = warn;
    }
  });
  it("survives a wrongly shaped related field", () => {
    const root = tree({
      "a.md": fm("title: A\nrelated: 5"),
      "b.md": fm("title: B\nrelated: {x: y}"),
      "c.md": fm("title: C\nrelated: a, b"),
    });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const warn = console.warn;
    console.warn = () => {};
    try {
      const r = p.build({ root, out });
      expect(r.warnings.filter((w: string) => w.includes("related should be a list")).length).toBe(2);
      expect(readFileSync(join(out, "c.html"), "utf8")).toContain('href="a.html"');
    } finally {
      console.warn = warn;
    }
  });
});

describe("sources bullets", () => {
  it("keeps wrapped and nested lines and re-bases relative links", () => {
    const src = mk("tone/s.md", { title: "S" }, "## Software, code and papers\n- [A](https://a): long\n  wrapped line\n  - nested [n](../x/y.md)\n- [B](other.md): b\n\n## End\n");
    const sources = mk("sources.md", { title: "Sources" }, "<!-- GENERATED:sources -->");
    const out = p.generated(sources, [src, sources]);
    expect(out).toContain("- [A](https://a): long\n  wrapped line\n  - nested [n](x/y.md)");
    expect(out).toContain("- [B](tone/other.md): b");
  });
});

describe("nameWarnings", () => {
  const page = (body: string) => p.collectPages(tree({ "tone/a.md": fm("title: A", body) }))[0];
  it("warns when a page says Nick", () => {
    expect(p.nameWarnings(page("Nick said so."))).toHaveLength(1);
    expect(p.nameWarnings(page("## Nick's notes"))[0]).toContain("tone/a.md");
  });
  it("ignores other words and the public name", () => {
    expect(p.nameWarnings(page("A nickel plate."))).toEqual([]);
    expect(p.nameWarnings(page("Nickel and bosny."))).toEqual([]);
  });
});

describe.skipIf(!hasPandoc)("footer", () => {
  it("every built page credits bosny", () => {
    const root = tree({ "index.md": fm("title: Home"), "tone/a.md": fm("title: A") });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const orig = console.log;
    console.log = () => {};
    try {
      p.build({ root, out });
    } finally {
      console.log = orig;
    }
    for (const f of ["index.html", "tone/a.html"]) {
      const html = readFileSync(join(out, f), "utf8");
      expect(html).toContain("started by");
      expect(html).toContain("https://www.bosnyart.com");
    }
  });
});

describe("presetTitles and stepIds", () => {
  const stepsSrc = join(__dirname, "../../steps/src");
  it("presetTitles matches the presets export (drift guard)", () => {
    const parsed = p.presetTitles(readFileSync(join(stepsSrc, "presets.ts"), "utf8"));
    expect([...parsed.entries()]).toEqual(presets.map((x) => [x.id, x.title]));
  });
  it("stepIds lists the step folders with a help.md", () => {
    const ids = p.stepIds(stepsSrc);
    expect(ids.has("stipple")).toBe(true);
    expect(ids.has("nope")).toBe(false);
  });
});

describe("tryBox", () => {
  const titles = new Map([["stipple", "Stipple portrait"], ["tsp-line", "One-line stipple (TSP)"]]);
  const page = (path: string, data: Record<string, unknown>) => ({ path, slug: path.replace(/^.*\//, "").replace(/\.md$/, ""), data, body: "" });
  it("links each preset by title, depth from the page path", () => {
    const r = p.tryBox(page("tone/a.md", { presets: ["stipple", "tsp-line"] }), titles);
    expect(r.warnings).toEqual([]);
    expect(r.md).toContain("::: try");
    expect(r.md).toContain("Try it in plotlab: [Stipple portrait](../../?preset=stipple) · [One-line stipple (TSP)](../../?preset=tsp-line)");
    expect(p.tryBox(page("index.md", { presets: "stipple" }), titles).md).toContain("(../?preset=stipple)");
  });
  it("warns on an unknown preset and gives no link for it", () => {
    const r = p.tryBox(page("tone/a.md", { presets: ["nope"] }), titles);
    expect(r.md).toBe("");
    expect(r.warnings).toEqual(["tone/a.md: presets id nope is not a plotlab preset"]);
  });
  it("is empty without presets", () => {
    expect(p.tryBox(page("tone/a.md", {}), titles)).toEqual({ md: "", warnings: [] });
  });
  it("escapes Markdown characters in titles", () => {
    const r = p.tryBox(page("tone/a.md", { presets: ["x"] }), new Map([["x", "A*b_c [d] `e` \\f"]]));
    expect(r.md).toContain("[A\\*b\\_c \\[d\\] \\`e\\` \\\\f](");
  });
  it("survives rewriteLinks untouched", () => {
    const pg = page("tone/a.md", { presets: ["stipple"] });
    const r = p.tryBox(pg, titles);
    expect(p.rewriteLinks(r.md, pg, [pg]).body).toBe(r.md);
  });
});

describe.skipIf(!hasPandoc)("build, try box", () => {
  const run = (files: Record<string, string>) => {
    const root = tree({ "index.md": fm("title: Home"), ...files });
    const out = mkdtempSync(join(tmpdir(), "processes-out-"));
    const log = console.log;
    const warn = console.warn;
    const seen: string[] = [];
    console.log = () => {};
    console.warn = (m: string) => seen.push(m);
    try {
      p.build({ root, out });
    } finally {
      console.log = log;
      console.warn = warn;
    }
    return { out, seen };
  };
  it("puts the box before the Related box", () => {
    const { out, seen } = run({
      "tone/index.md": fm("title: Tone"),
      "tone/a.md": fm("title: A\nfamily: tone\nplotlab: stipple\npresets: [stipple]"),
    });
    const html = readFileSync(join(out, "tone/a.html"), "utf8");
    expect(html).toContain('href="../../?preset=stipple"');
    expect(html.indexOf("Try it in plotlab")).toBeLessThan(html.indexOf('class="related"'));
    expect(seen).toEqual([]);
  });
  it("warns on an unknown step id in a plotlab list", () => {
    const { seen } = run({ "tone/a.md": fm("title: A\nplotlab: [stipple, nope]") });
    expect(seen.some((w) => w.includes("tone/a.md") && w.includes("nope"))).toBe(true);
    expect(seen.some((w) => w.includes("stipple is"))).toBe(false);
  });
});

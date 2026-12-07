import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script, no types
import { markChecked } from "../scripts/mark-checked.mjs";

const script = resolve(__dirname, "../scripts/mark-checked.mjs");
const repo = resolve(__dirname, "../../..");

describe("markChecked", () => {
  it("removes draft and adds checked after title", () => {
    expect(markChecked("---\ntitle: A\ndraft: true\n---\nBody", "2026-12-12")).toBe("---\ntitle: A\nchecked: 2026-12-12\n---\nBody");
  });
  it("replaces an existing checked line", () => {
    expect(markChecked("---\ntitle: A\nchecked: 2026-01-01\n---\nB", "2026-12-12")).toBe("---\ntitle: A\nchecked: 2026-12-12\n---\nB");
  });
  it("removes draft with a trailing comment", () => {
    expect(markChecked("---\ntitle: A\ndraft: true  # note\n---\nB", "2026-12-12")).toBe("---\ntitle: A\nchecked: 2026-12-12\n---\nB");
  });
  it("keeps comment lines", () => {
    const out = markChecked("---\n# comment\ntitle: A\n# other\ndraft: true\n---\nB", "2026-12-12");
    expect(out).toBe("---\n# comment\ntitle: A\nchecked: 2026-12-12\n# other\n---\nB");
  });
  it("appends at the end of the block when there is no title", () => {
    expect(markChecked("---\nfamily: x\ndraft: true\n---\nB", "2026-12-12")).toBe("---\nfamily: x\nchecked: 2026-12-12\n---\nB");
  });
  it("is idempotent", () => {
    const once = markChecked("---\ntitle: A\ndraft: true\n---\nBody", "2026-12-12");
    expect(markChecked(once, "2026-12-12")).toBe(once);
  });
  it("throws without frontmatter", () => {
    expect(() => markChecked("Just a body", "2026-12-12")).toThrow(/frontmatter/);
    expect(() => markChecked("---\ntitle: A\nno close", "2026-12-12")).toThrow(/frontmatter/);
  });
  it("never touches the body", () => {
    const text = "---\ntitle: A\ndraft: true\n---\n\ndraft: true\nchecked: 2020-01-01\n---\n";
    expect(markChecked(text, "2026-12-12")).toBe("---\ntitle: A\nchecked: 2026-12-12\n---\n\ndraft: true\nchecked: 2020-01-01\n---\n");
  });
  it("keeps CRLF line endings", () => {
    expect(markChecked("---\r\ntitle: A\r\ndraft: true\r\n---\r\nB", "2026-12-12")).toBe("---\r\ntitle: A\r\nchecked: 2026-12-12\r\n---\r\nB");
  });
});

describe("mark-checked CLI", () => {
  const run = (args: string[], cwd = repo) => spawnSync("node", [script, ...args], { cwd, encoding: "utf8" });
  const made: string[] = [];
  afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
  const page = () => {
    const d = mkdtempSync(join(repo, "docs/processes/_tmp-mark-"));
    made.push(d);
    const f = join(d, "page.md");
    writeFileSync(f, "---\ntitle: A\ndraft: true\n---\nBody\n");
    return f;
  };

  it("stamps a page, then reports unchanged", () => {
    const f = page();
    const rel = f.slice(repo.length + 1);
    const a = run([rel, "2026-12-12"]);
    expect(a.status).toBe(0);
    expect(a.stdout.trim()).toBe("changed");
    expect(readFileSync(f, "utf8")).toBe("---\ntitle: A\nchecked: 2026-12-12\n---\nBody\n");
    expect(run([rel, "2026-12-12"]).stdout.trim()).toBe("unchanged");
  });
  it("refuses a file outside docs/processes", () => {
    const d = mkdtempSync(join(tmpdir(), "mc-"));
    const f = join(d, "x.md");
    writeFileSync(f, "---\ntitle: A\n---\n");
    const r = run([f, "2026-12-12"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/docs\/processes/);
    const sneaky = run(["docs/processes/../../README.md", "2026-12-12"]);
    expect(sneaky.status).toBe(1);
  });
  it("refuses bad dates", () => {
    const f = page();
    for (const d of ["2026-02-30", "2026-1-1", "tomorrow", "2026-13-01"]) {
      const r = run([f, d]);
      expect(r.status, d).toBe(1);
      expect(r.stderr).toMatch(/date/);
    }
  });
  it("refuses a page with no frontmatter", () => {
    const f = page();
    writeFileSync(f, "No frontmatter\n");
    const r = run([f, "2026-12-12"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/frontmatter/);
  });
});

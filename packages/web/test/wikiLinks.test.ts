import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpPanel } from "../src/Help.tsx";
// @ts-expect-error plain .mjs script, no types
import { collectPages } from "../scripts/processes.mjs";
// @ts-expect-error plain .mjs script, no types
import { renderWikiLinks, wikiLinkMap } from "../scripts/wiki-links.mjs";

const page = (path: string, title: string, plotlab: unknown) => ({ path, slug: path.replace(/^.*\//, "").replace(/\.md$/, ""), data: { title, plotlab } });

describe("wikiLinkMap", () => {
  it("maps a string or a list of step ids to .html pages, sorted by title", () => {
    const map = wikiLinkMap([page("a/zebra.md", "Zebra", "stipple"), page("b/apple.md", "Apple", ["stipple", "dither"]), page("c/none.md", "None", undefined)]);
    expect(map.stipple).toEqual([
      { title: "Apple", path: "b/apple.html" },
      { title: "Zebra", path: "a/zebra.html" },
    ]);
    expect(map.dither).toEqual([{ title: "Apple", path: "b/apple.html" }]);
    expect(Object.keys(map).sort()).toEqual(["dither", "stipple"]);
  });
});

describe("wikiLinks.generated.ts", () => {
  it("is in sync with docs/processes", () => {
    const current = readFileSync(new URL("../src/wikiLinks.generated.ts", import.meta.url), "utf8");
    const fresh = renderWikiLinks(wikiLinkMap(collectPages(resolve(__dirname, "../../../docs/processes"))));
    expect(current, "run pnpm --filter @plotlab/web wiki-links").toBe(fresh);
  });
});

describe("HelpPanel wiki links", () => {
  const render = (links?: { title: string; path: string }[]) => renderToStaticMarkup(createElement(HelpPanel, { markdown: "# Hi", onClose: () => {}, links }));
  it("shows a heading and links that open in a new tab", () => {
    const html = render([{ title: "Stippling", path: "tone-as-marks/stippling.html" }]);
    expect(html).toContain("In the processes wiki:");
    expect(html).toMatch(/<a [^>]*href="[^"]*processes\/tone-as-marks\/stippling\.html"/);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
    expect(html).toContain(">Stippling</a>");
  });
  it("shows no heading without links", () => {
    expect(render()).not.toContain("In the processes wiki");
    expect(render([])).not.toContain("In the processes wiki");
  });
});

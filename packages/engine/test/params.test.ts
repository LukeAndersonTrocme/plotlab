import { describe, expect, it } from "vitest";
import { defaultParams, isVisible, rangeIndexAt, resolveParams, valueAtTone, type ParamDecls } from "../src/index.ts";

const decls = {
  mode: { type: "enum", label: "Mode", help: "", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], default: "a" },
  level: { type: "number", label: "Level", help: "", min: 0, max: 10, default: 5, visibleWhen: { param: "mode", equals: ["a"] } },
  flip: { type: "boolean", label: "Flip", help: "", default: false },
} satisfies ParamDecls;

describe("params", () => {
  it("fills defaults", () => {
    expect(defaultParams(decls)).toEqual({ mode: "a", level: 5, flip: false });
    expect(resolveParams(decls, {}).issues).toEqual([]);
  });
  it("clamps out-of-range numbers and reports it", () => {
    const r = resolveParams(decls, { level: 99 });
    expect(r.values.level).toBe(10);
    expect(r.issues[0]?.message).toMatch(/clamped/);
  });
  it("rejects unknown keys, bad enums and wrong types", () => {
    const r = resolveParams(decls, { nope: 1, mode: "z", flip: "yes" });
    expect(r.issues.map((i) => i.param).sort()).toEqual(["flip", "mode", "nope"]);
    expect(r.values).toEqual({ mode: "a", level: 5, flip: false });
  });
  it("conditional visibility", () => {
    expect(isVisible(decls, "level", { mode: "a" })).toBe(true);
    expect(isVisible(decls, "level", { mode: "b" })).toBe(false);
    expect(isVisible(decls, "flip", { mode: "b" })).toBe(true);
  });
  it("a param whose controlling param is hidden is hidden too", () => {
    const chained = {
      ...decls,
      deep: { type: "number", label: "Deep", help: "", min: 0, max: 1, default: 0, visibleWhen: { param: "level", equals: [5] } },
      loopA: { type: "boolean", label: "A", help: "", default: true, visibleWhen: { param: "loopB", equals: [true] } },
      loopB: { type: "boolean", label: "B", help: "", default: true, visibleWhen: { param: "loopA", equals: [true] } },
    } satisfies ParamDecls;
    expect(isVisible(chained, "deep", { mode: "a", level: 5 })).toBe(true);
    expect(isVisible(chained, "deep", { mode: "b", level: 5 })).toBe(false);
    expect(isVisible(chained, "deep", { mode: "a", level: 4 })).toBe(false);
    // A cycle does not loop forever.
    expect(typeof isVisible(chained, "loopA", { loopA: true, loopB: true })).toBe("boolean");
  });
});

describe("text and table params", () => {
  const decls = {
    cuts: { type: "text" as const, label: "Cuts", help: "", default: "" },
    overrides: {
      type: "table" as const,
      label: "Overrides",
      help: "",
      rowLabel: "Band",
      columns: { spacing: { label: "Spacing", min: 0.1, max: 10 }, angle: { label: "Angle", min: 0, max: 180 } },
      default: {},
    },
  };
  it("text takes strings only", () => {
    expect(resolveParams(decls, { cuts: "20, 40" }).values.cuts).toBe("20, 40");
    const r = resolveParams(decls, { cuts: 5 });
    expect(r.values.cuts).toBe("");
    expect(r.issues[0]?.param).toBe("cuts");
  });
  it("table keeps valid rows, clamps numbers and drops unknown columns", () => {
    expect(resolveParams(decls, { overrides: { "3": { spacing: 1 } } }).values.overrides).toEqual({ "3": { spacing: 1 } });
    const r = resolveParams(decls, { overrides: { "3": { spacing: 999, bogus: 1 } } });
    expect(r.values.overrides).toEqual({ "3": { spacing: 10 } });
    expect(r.issues.map((i) => i.message).join()).toMatch(/clamped/);
    expect(r.issues.map((i) => i.message).join()).toMatch(/bogus/);
  });
});

describe("choice columns in tables", () => {
  const decls = {
    overrides: {
      type: "table" as const,
      label: "Overrides",
      help: "",
      rowLabel: "Band",
      columns: {
        spacing: { label: "Spacing", min: 0.1, max: 20 },
        texture: { type: "choice" as const, label: "Texture", options: [{ value: "lines", label: "Lines" }, { value: "solid", label: "Solid" }] },
      },
      default: {},
    },
  } satisfies ParamDecls;
  it("choice cell keeps a known value", () => {
    const r = resolveParams(decls, { overrides: { "5": { texture: "solid" } } });
    expect(r.values.overrides).toEqual({ "5": { texture: "solid" } });
    expect(r.issues).toEqual([]);
  });
  it("choice cell drops an unknown value", () => {
    const r = resolveParams(decls, { overrides: { "5": { texture: "turing", spacing: 2 } } });
    expect(r.values.overrides).toEqual({ "5": { spacing: 2 } });
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]?.message).toMatch(/texture/);
    expect(r.issues[0]?.message).toMatch(/turing/);
  });
  it("number column still rejects text", () => {
    const r = resolveParams(decls, { overrides: { "5": { spacing: "x" } } });
    expect(r.values.overrides).toEqual({});
    expect(r.issues).toHaveLength(1);
  });
});

describe("isVisible via a table column", () => {
  const decls = {
    kind: { type: "enum", label: "Kind", help: "", options: [{ value: "lines", label: "Lines" }, { value: "dots", label: "Dots" }], default: "lines" },
    dotSize: { type: "number", label: "Dot size", help: "", min: 0, max: 1, default: 0.5, visibleWhen: { param: "kind", equals: ["dots"], orColumn: { param: "overrides", column: "texture" } } },
    overrides: {
      type: "table",
      label: "Overrides",
      help: "",
      rowLabel: "Band",
      columns: { texture: { type: "choice", label: "Texture", options: [{ value: "lines", label: "Lines" }, { value: "dots", label: "Dots" }] } },
      default: {},
    },
  } satisfies ParamDecls;
  it("hidden when no row uses it", () => {
    expect(isVisible(decls, "dotSize", { kind: "lines", overrides: {} })).toBe(false);
  });
  it("shown when a row uses it", () => {
    expect(isVisible(decls, "dotSize", { kind: "lines", overrides: { "5": { texture: "dots" } } })).toBe(true);
  });
  it("hidden, without throwing, when the table is missing", () => {
    expect(isVisible(decls, "dotSize", { kind: "lines" })).toBe(false);
  });
});

describe("isVisible via a table column, ignored for some values", () => {
  const decls = {
    kind: { type: "enum", label: "Kind", help: "", options: [{ value: "x", label: "X" }, { value: "y", label: "Y" }, { value: "dots", label: "Dots" }], default: "y" },
    dotSize: { type: "number", label: "Dot size", help: "", min: 0, max: 1, default: 0.5, visibleWhen: { param: "kind", equals: ["dots"], orColumn: { param: "overrides", column: "texture", ignoredWhen: ["x"] } } },
    overrides: {
      type: "table",
      label: "Overrides",
      help: "",
      rowLabel: "Band",
      columns: { texture: { type: "choice", label: "Texture", options: [{ value: "dots", label: "Dots" }] } },
      default: {},
    },
  } satisfies ParamDecls;
  const rows = { "2": { texture: "dots" } };
  it("a matching row doesn't count while the param is an ignored value", () => {
    expect(isVisible(decls, "dotSize", { kind: "x", overrides: rows })).toBe(false);
  });
  it("a matching row counts for other values", () => {
    expect(isVisible(decls, "dotSize", { kind: "y", overrides: rows })).toBe(true);
  });
});

const rangeDecls = {
  kind: { type: "enum", label: "Kind", help: "", options: [{ value: "mixed", label: "Mixed" }, { value: "lines", label: "Lines" }, { value: "dots", label: "Dots" }], default: "lines" },
  r: {
    type: "ranges", label: "Texture by tone", help: "",
    options: [{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "c", label: "C" }, { value: "dots", label: "Dots" }],
    default: [{ to: 0.5, value: "a" }, { to: 1, value: "b" }],
    visibleWhen: { param: "kind", equals: ["mixed"] },
  },
  size: { type: "number", label: "Size", help: "", min: 0, max: 9, default: 1, visibleWhen: { param: "kind", equals: ["dots"], orRanges: "r" } },
} satisfies ParamDecls;

describe("ranges param", () => {
  const ranges = [{ to: 0.2, value: "a" }, { to: 0.5, value: "b" }, { to: 1, value: "c" }];
  it("valueAtTone: an edge belongs to the darker range, tone 1 to the last", () => {
    expect(valueAtTone(ranges, 0)).toBe("a");
    expect(valueAtTone(ranges, 0.2)).toBe("b");
    expect(valueAtTone(ranges, 0.49)).toBe("b");
    expect(valueAtTone(ranges, 1)).toBe("c");
    expect(rangeIndexAt(ranges, 0.2)).toBe(1);
    expect(rangeIndexAt(ranges, 1)).toBe(2);
  });
  it("keeps a valid list unchanged", () => {
    const r = resolveParams(rangeDecls, { r: ranges });
    expect(r.values.r).toEqual(ranges);
    expect(r.issues).toEqual([]);
  });
  const bad: Array<[string, unknown, RegExp]> = [
    ["not an array", "x", /list of ranges/],
    ["empty", [], /at least one/],
    ["unsorted", [{ to: 0.5, value: "a" }, { to: 0.3, value: "b" }, { to: 1, value: "c" }], /light to dark: 0.3 comes after 0.5|light to dark/],
    ["last not 1", [{ to: 0.5, value: "a" }, { to: 0.9, value: "b" }], /last range must end at 1/],
    ["unknown value", [{ to: 0.5, value: "zz" }, { to: 1, value: "b" }], /"zz"/],
    ["too many", Array.from({ length: 13 }, (_, i) => ({ to: i === 12 ? 1 : (i + 1) / 13, value: "a" })), /at most 12/],
    ["too narrow", [{ to: 0.01, value: "a" }, { to: 1, value: "b" }], /narrower than 0.02/],
  ];
  for (const [name, v, msg] of bad) {
    it(`falls back to the default: ${name}`, () => {
      const r = resolveParams(rangeDecls, { r: v });
      expect(r.values.r).toEqual(rangeDecls.r.default);
      expect(r.issues).toHaveLength(1);
      expect(r.issues[0]!.message).toMatch(msg);
      expect(r.issues[0]!.message).toMatch(/; using the default ranges$/);
    });
  }
  it("orRanges: visible when a visible ranges param holds a matching value", () => {
    const dots = [{ to: 0.5, value: "dots" }, { to: 1, value: "a" }];
    expect(isVisible(rangeDecls, "size", { kind: "mixed", r: dots })).toBe(true);
    expect(isVisible(rangeDecls, "size", { kind: "mixed", r: ranges })).toBe(false);
    expect(isVisible(rangeDecls, "size", { kind: "lines", r: dots })).toBe(false);
    expect(isVisible(rangeDecls, "size", { kind: "dots", r: ranges })).toBe(true);
  });
});

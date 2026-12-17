import { describe, expect, it } from "vitest";
import { defaultParams, isVisible, resolveParams, type ParamDecls } from "../src/index.ts";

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

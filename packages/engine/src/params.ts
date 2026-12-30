/**
 * Parameter declarations. From one declaration we derive: UI controls, recipe
 * validation, CLI flags, docs. Keep this the single source of truth.
 */

interface ParamBase {
  label: string;
  /** One-line tooltip. Long-form help lives in the step's help.md. */
  help: string;
  /** Shown under More settings in the app; still validated and used like any other setting. */
  advanced?: true;
  /** Kept for older recipes: the app shows it only while the text setting named here isn't empty. Validated and used as usual. */
  shownWith?: string;
  /**
   * Show (and validate) this param only when another param has one of these values and is itself shown,
   * or (with `orColumn`) when any row of a table has one of them in that column, unless `param`'s
   * value is in `orColumn.ignoredWhen` (the table's column doesn't count then),
   * or (with `orRanges`) when the named `ranges` param is shown and any of its ranges has one of them.
   */
  visibleWhen?: { param: string; equals: Array<string | number | boolean>; orColumn?: { param: string; column: string; ignoredWhen?: Array<string | number | boolean> }; orRanges?: string };
}

export interface NumberParam extends ParamBase {
  type: "number";
  min: number;
  max: number;
  step?: number;
  default: number;
  unit?: "mm" | "px" | "%" | "deg" | "s" | "";
  /** This number is a random seed (see `seedParam`); the UI adds a reroll button. */
  seed?: true;
  /**
   * How the slider spreads the range. "log" gives small values as much travel as big ones
   * (0.1–1 as much as 1–10); needs min > 0. Only the slider changes: values are stored as is.
   */
  scale?: "linear" | "log";
  /**
   * With scale "log": a favourite part of the range that gets `share` (0..1) of the slider.
   * The rest is split between the parts below and above it as a log slider would split
   * them, and each part stays log inside. Ignored unless min < from < to < max.
   */
  focus?: { from: number; to: number; share: number };
}

export interface BooleanParam extends ParamBase {
  type: "boolean";
  default: boolean;
}

export interface EnumParam<V extends string = string> extends ParamBase {
  type: "enum";
  options: Array<{ value: V; label: string }>;
  default: V;
}

export interface TextParam extends ParamBase {
  type: "text";
  default: string;
  placeholder?: string;
  /** A `#rrggbb` colour: the app shows a colour picker. */
  colour?: true;
}

/** A number cell. A column with no `type` is a number column. */
export interface NumberColumn {
  type?: "number";
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: NumberParam["unit"];
}

/** A cell that picks one value from a list. */
export interface ChoiceColumn {
  type: "choice";
  label: string;
  options: Array<{ value: string; label: string }>;
}

export type TableColumn = NumberColumn | ChoiceColumn;

/** A table's value: row key ("3") → column → cell. */
export type TableValue = Record<string, Record<string, number | string>>;

/**
 * Per-row overrides, e.g. settings for band 3. The value maps a row key ("3") to the
 * columns it overrides; rows and columns left out use the step's other settings.
 */
export interface TableParam extends ParamBase {
  type: "table";
  rowLabel: string;
  columns: Record<string, TableColumn>;
  default: TableValue;
}

/** A list of spans over tone, light to dark: each ends at `to`; the last ends at exactly 1. */
export type RangesValue = Array<{ to: number; value: string }>;

/** The narrowest a range may be, and how many a list may hold. */
export const MIN_RANGE = 0.02;
export const MAX_RANGES = 12;

/** Index of the range that holds `tone` (0 = paper, 1 = full ink): the first with `tone < to`, else the last. */
export function rangeIndexAt(ranges: RangesValue, tone: number): number {
  const i = ranges.findIndex((r) => tone < r.to);
  return i < 0 ? ranges.length - 1 : i;
}

/** The value of the range that holds `tone`. An edge belongs to the darker range. */
export function valueAtTone(ranges: RangesValue, tone: number): string {
  return ranges[rangeIndexAt(ranges, tone)]!.value;
}

/** Spans over tone, each with a value from `options`, e.g. which texture fills which part of the tonal range. */
export interface RangesParam extends ParamBase {
  type: "ranges";
  options: Array<{ value: string; label: string }>;
  default: RangesValue;
}

/** Some of the page's inks (pens), by ink id. Ids the page doesn't have are ignored by the step. */
export interface InksParam extends ParamBase {
  type: "inks";
  default: string[];
}

export type ParamDecl = NumberParam | BooleanParam | EnumParam | TextParam | TableParam | RangesParam | InksParam;
export type ParamDecls = Record<string, ParamDecl>;

/** Map a declaration record to the runtime values type. */
export type ParamValues<D extends ParamDecls> = {
  [K in keyof D]: D[K] extends NumberParam
    ? number
    : D[K] extends BooleanParam
      ? boolean
      : D[K] extends EnumParam<infer V>
        ? V
        : D[K] extends TextParam
          ? string
          : D[K] extends TableParam
            ? TableValue
            : D[K] extends RangesParam
              ? RangesValue
              : D[K] extends InksParam
                ? string[]
                : never;
};

export function defaultParams<D extends ParamDecls>(decls: D): ParamValues<D> {
  const out: Record<string, unknown> = {};
  for (const [k, d] of Object.entries(decls)) out[k] = d.default;
  return out as ParamValues<D>;
}

/** Whether `name` is shown: its condition holds, and the param the condition names is shown too (so a chain hides together). */
export function isVisible(decls: ParamDecls, name: string, values: Record<string, unknown>, seen: Set<string> = new Set()): boolean {
  const d = decls[name];
  if (!d?.visibleWhen || seen.has(name)) return true;
  seen.add(name);
  const { param, equals, orColumn, orRanges } = d.visibleWhen;
  if (equals.includes(values[param] as never)) return isVisible(decls, param, values, seen);
  if (orRanges) {
    const list = values[orRanges];
    if (Array.isArray(list) && list.some((r) => equals.includes((r as { value?: unknown } | null)?.value as never))) return isVisible(decls, orRanges, values, seen);
  }
  if (!orColumn || orColumn.ignoredWhen?.includes(values[param] as never)) return false;
  const table = values[orColumn.param];
  if (typeof table !== "object" || table === null) return false;
  return Object.values(table as Record<string, Record<string, unknown> | null>).some((row) => equals.includes(row?.[orColumn.column] as never));
}

export interface ParamIssue {
  param: string;
  message: string;
}

/** What is wrong with a ranges value, in plain words, or null if it is fine. */
function rangesProblem(v: unknown, d: RangesParam): string | null {
  if (!Array.isArray(v)) return `expected a list of ranges, got ${JSON.stringify(v)}`;
  if (v.length === 0) return "texture ranges need at least one range";
  if (v.length > MAX_RANGES) return `texture ranges allow at most ${MAX_RANGES} ranges, got ${v.length}`;
  let prev = 0;
  for (const r of v as Array<{ to?: unknown; value?: unknown } | null>) {
    if (typeof r !== "object" || r === null || typeof r.to !== "number" || Number.isNaN(r.to) || typeof r.value !== "string") {
      return `each range needs a number "to" and a "value", got ${JSON.stringify(r)}`;
    }
    if (!d.options.some((o) => o.value === r.value)) return `unknown texture "${r.value}"; use one of ${d.options.map((o) => o.value).join(", ")}`;
    if (r.to <= prev && prev > 0) return `texture ranges must run light to dark: ${r.to} comes after ${prev}`;
    if (r.to > 1 || r.to <= 0) return `a range must end between 0 and 1, got ${r.to}`;
    if (r.to - prev < MIN_RANGE - 1e-9) return `a range ending at ${r.to} is narrower than ${MIN_RANGE}`;
    prev = r.to;
  }
  if (prev !== 1) return `the last range must end at 1, got ${prev}`;
  return null;
}

/**
 * Fill defaults, reject unknown keys and wrong types, clamp numbers into range
 * (reported as an issue so nothing changes silently).
 */
export function resolveParams<D extends ParamDecls>(
  decls: D,
  raw: Record<string, unknown> | undefined,
): { values: ParamValues<D>; issues: ParamIssue[] } {
  const issues: ParamIssue[] = [];
  const values: Record<string, unknown> = {};
  const input = raw ?? {};
  for (const key of Object.keys(input)) {
    if (!(key in decls)) issues.push({ param: key, message: `unknown parameter "${key}"` });
  }
  for (const [k, d] of Object.entries(decls)) {
    const v = input[k];
    if (v === undefined) {
      values[k] = d.default;
      continue;
    }
    switch (d.type) {
      case "number":
        if (typeof v !== "number" || Number.isNaN(v)) {
          issues.push({ param: k, message: `expected a number, got ${JSON.stringify(v)}` });
          values[k] = d.default;
        } else if (v < d.min || v > d.max) {
          issues.push({ param: k, message: `${v} is outside ${d.min}..${d.max}; clamped` });
          values[k] = Math.min(d.max, Math.max(d.min, v));
        } else values[k] = v;
        break;
      case "boolean":
        if (typeof v !== "boolean") {
          issues.push({ param: k, message: `expected true/false, got ${JSON.stringify(v)}` });
          values[k] = d.default;
        } else values[k] = v;
        break;
      case "text":
        if (typeof v !== "string") {
          issues.push({ param: k, message: `expected text, got ${JSON.stringify(v)}` });
          values[k] = d.default;
        } else values[k] = v;
        break;
      case "table": {
        if (typeof v !== "object" || v === null || Array.isArray(v)) {
          issues.push({ param: k, message: `expected a table of rows, got ${JSON.stringify(v)}` });
          values[k] = d.default;
          break;
        }
        const table: TableValue = {};
        for (const [row, cols] of Object.entries(v as Record<string, unknown>)) {
          if (typeof cols !== "object" || cols === null) continue;
          const out: Record<string, number | string> = {};
          for (const [col, x] of Object.entries(cols as Record<string, unknown>)) {
            const c = d.columns[col];
            if (!c) {
              issues.push({ param: k, message: `row ${row}: unknown column "${col}"` });
              continue;
            }
            if (c.type === "choice") {
              if (typeof x === "string" && c.options.some((o) => o.value === x)) out[col] = x;
              else issues.push({ param: k, message: `row ${row}: ${col} must be one of ${c.options.map((o) => o.value).join(", ")}, got ${JSON.stringify(x)}` });
              continue;
            }
            if (typeof x !== "number" || Number.isNaN(x)) {
              issues.push({ param: k, message: `row ${row}: ${col} must be a number` });
              continue;
            }
            if (x < c.min || x > c.max) issues.push({ param: k, message: `row ${row}: ${col} ${x} is outside ${c.min}..${c.max}; clamped` });
            out[col] = Math.min(c.max, Math.max(c.min, x));
          }
          if (Object.keys(out).length) table[row] = out;
        }
        values[k] = table;
        break;
      }
      case "ranges": {
        const problem = rangesProblem(v, d);
        if (problem) {
          issues.push({ param: k, message: `${problem}; using the default ranges` });
          values[k] = d.default;
        } else values[k] = v;
        break;
      }
      case "inks":
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) {
          issues.push({ param: k, message: `expected a list of ink ids, got ${JSON.stringify(v)}` });
          values[k] = d.default;
        } else values[k] = [...new Set(v as string[])];
        break;
      case "enum":
        if (!d.options.some((o) => o.value === v)) {
          issues.push({
            param: k,
            message: `expected one of ${d.options.map((o) => o.value).join(", ")}, got ${JSON.stringify(v)}`,
          });
          values[k] = d.default;
        } else values[k] = v;
        break;
    }
  }
  return { values: values as ParamValues<D>, issues };
}

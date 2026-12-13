import { describe, expect, it } from "vitest";
import { DEFAULT_HPGL, plotToHpgl, type HpglSetup, type Ink, type Plot } from "../src/index.ts";

const black: Ink = { id: "k", name: "Black", color: "#000000", mix: "multiply", widthMm: 0.5 };
const red: Ink = { id: "r", name: "Red / fine", color: "#ff0000", mix: "multiply", widthMm: 0.5 };
const paper = { widthMm: 100, heightMm: 50 };

function plot(layers: Plot["layers"]): Plot {
  return { kind: "plot", paper, layers, ordered: true };
}

const cmds = (s: string) => s.split(";").map((c) => c.trim()).filter(Boolean);

describe("plotToHpgl", () => {
  it("writes one pass as IN, SP1, then PU to each stroke's start and PD through the rest", () => {
    const [file] = plotToHpgl(plot([{ id: "a", name: "A", ink: black, paths: [[[0, 50], [10, 50], [10, 40]]] }]), DEFAULT_HPGL);
    // Default axes: plotter X = paper x, plotter Y = up the paper (HPGL's y points up).
    expect(cmds(file!.text)).toEqual(["IN", "SP1", "PU0,0", "PD400,0,400,400", "PU"]);
  });

  it("uses 40 units per mm and rounds to whole units", () => {
    const [file] = plotToHpgl(plot([{ id: "a", name: "A", ink: black, paths: [[[1.01, 50], [2.5, 49.99]]] }]), DEFAULT_HPGL);
    expect(cmds(file!.text)).toContain("PU40,0");
    expect(cmds(file!.text)).toContain("PD100,0");
  });

  it("maps paper axes to plotter axes as the setup says, staying on the paper", () => {
    const rotated: HpglSetup = { ...DEFAULT_HPGL, axes: { x: "+y", y: "+x" } };
    const [file] = plotToHpgl(plot([{ id: "a", name: "A", ink: black, paths: [[[10, 5], [20, 5]]] }]), rotated);
    expect(cmds(file!.text)).toEqual(["IN", "SP1", "PU200,400", "PD200,800", "PU"]);
    const flipped: HpglSetup = { ...DEFAULT_HPGL, axes: { x: "-x", y: "-y" } };
    const [f2] = plotToHpgl(plot([{ id: "a", name: "A", ink: black, paths: [[[10, 5], [20, 5]]] }]), flipped);
    // -x: 100 - 10 = 90 mm; -y: 50 - 5 = 45 mm, i.e. y measured from the top edge.
    expect(cmds(f2!.text)).toEqual(["IN", "SP1", "PU3600,1800", "PD3200,1800", "PU"]);
  });

  it("refuses an axis pair that doesn't use both paper axes", () => {
    expect(() => plotToHpgl(plot([]), { ...DEFAULT_HPGL, axes: { x: "+x", y: "-x" } })).toThrow(/both/);
  });

  it("lowers the pen in place for a single-point stroke", () => {
    const [file] = plotToHpgl(plot([{ id: "a", name: "A", ink: black, paths: [[[0, 50]]] }]), DEFAULT_HPGL);
    expect(cmds(file!.text)).toEqual(["IN", "SP1", "PU0,0", "PD0,0", "PU"]);
  });

  it("splits long strokes into several PD commands", () => {
    const path = Array.from({ length: 200 }, (_, i): [number, number] => [i * 0.1, 0]);
    const [file] = plotToHpgl(plot([{ id: "a", name: "A", ink: black, paths: [path] }]), DEFAULT_HPGL);
    const pds = cmds(file!.text).filter((c) => c.startsWith("PD"));
    expect(pds.length).toBeGreaterThan(1);
    const pairs = pds.flatMap((c) => c.slice(2).split(",")).length / 2;
    expect(pairs).toBe(199);
  });

  it("sets the speed only when asked", () => {
    const one = plot([{ id: "a", name: "A", ink: black, paths: [] }]);
    const [plain] = plotToHpgl(one, DEFAULT_HPGL);
    expect(plain!.text).not.toContain("VS");
    const [fast] = plotToHpgl(one, { ...DEFAULT_HPGL, speedCmS: 12.5 });
    expect(cmds(fast!.text)).toContain("VS12.5");
  });

  it("writes one file per pass, named after its ink, because pens change by hand", () => {
    const files = plotToHpgl(
      plot([
        { id: "a", name: "A", ink: red, paths: [[[0, 0], [1, 1]]] },
        { id: "b", name: "B", ink: black, paths: [[[0, 0], [1, 1]]] },
      ]),
      DEFAULT_HPGL,
    );
    expect(files.map((f) => f.pass)).toEqual(["Red / fine", "Black"]);
    expect(files.map((f) => f.text.startsWith("IN;"))).toEqual([true, true]);
  });
});

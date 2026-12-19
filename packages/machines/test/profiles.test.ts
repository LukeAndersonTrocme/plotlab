import { DEFAULT_HPGL } from "@plotlab/engine";
import { describe, expect, it } from "vitest";
import { builtinMachines, exportDevice, getMachine } from "../src/index.ts";

describe("machine profiles", () => {
  it("an HPGL profile gives the exporter its HPGL setup; others give none", () => {
    expect(exportDevice(getMachine("gcc-expert-ii-24")).hpgl).toEqual(getMachine("gcc-expert-ii-24").hpgl);
    expect(exportDevice(getMachine("generic"))).toEqual({});
    expect(exportDevice(undefined)).toEqual({});
    expect(exportDevice({ ...getMachine("generic"), protocol: "hpgl" }).hpgl).toEqual(DEFAULT_HPGL);
  });

  it("an untested profile says where every number comes from", () => {
    for (const m of Object.values(builtinMachines).filter((m) => m.untested)) {
      const fields = ["bed.widthMm", "bed.heightMm", "pen", "motion.drawMmS", "motion.travelMmS", "motion.accelMmS2", "motion.cornerSpeedFactor", "protocol"];
      if (m.hpgl) fields.push("hpgl.unitsPerMm", "hpgl.axes");
      for (const f of fields) expect(m.sources?.[f], `${m.id}: ${f}`).toBeTruthy();
    }
  });

  it("the GCC Expert II speaks HPGL at 40 units per mm and is marked untested", () => {
    const m = getMachine("gcc-expert-ii-24");
    expect(m).toMatchObject({ protocol: "hpgl", untested: true, hpgl: { unitsPerMm: 40 } });
    expect(m.name).toMatch(/untested/);
  });

  it("the NextDraw 1117 takes SVG on a 430 × 297 mm bed from the top-left Home corner", () => {
    const m = getMachine("nextdraw-1117");
    expect(m).toMatchObject({ protocol: "svg", origin: "top-left", bed: { widthMm: 430, heightMm: 297 }, untested: true });
    expect(exportDevice(m)).toEqual({});
  });
});

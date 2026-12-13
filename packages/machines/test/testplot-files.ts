import { plotToSvg } from "@plotlab/engine";
import { builtinMachines, exportDevice, testPlotHpgl, testPlots } from "../src/index.ts";

/** Every test-plot file for every HPGL profile, as repo-relative path + contents. */
export function testPlotFiles(): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const m of Object.values(builtinMachines)) {
    const { hpgl } = exportDevice(m);
    if (!hpgl) continue;
    for (const t of testPlots()) {
      const dir = `docs/machines/${m.id}/files`;
      out.push({ path: `${dir}/${t.name}.plt`, text: testPlotHpgl(t, hpgl) });
      out.push({ path: `${dir}/${t.name}.svg`, text: plotToSvg(t.plot) });
    }
  }
  return out;
}

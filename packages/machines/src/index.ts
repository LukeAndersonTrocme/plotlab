import gccExpertII24 from "./profiles/gcc-expert-ii-24.json";
import generic from "./profiles/generic.json";
import nextdraw1117 from "./profiles/nextdraw-1117.json";
import { DEFAULT_HPGL, type ExportDevice } from "@plotlab/engine";
import type { MachineProfile } from "./profile.ts";

export * from "./profile.ts";
export * from "./estimate.ts";
export * from "./budget.ts";
export * from "./testplots.ts";

export const builtinMachines: Record<string, MachineProfile> = {
  generic: generic as MachineProfile,
  "gcc-expert-ii-24": gccExpertII24 as MachineProfile,
  "nextdraw-1117": nextdraw1117 as MachineProfile,
};

export function getMachine(id: string): MachineProfile {
  const m = builtinMachines[id];
  if (!m) throw new Error(`unknown machine profile "${id}" (known: ${Object.keys(builtinMachines).join(", ")})`);
  return m;
}

/** What the exporter needs from a profile (the engine doesn't know profiles). */
export function exportDevice(m: MachineProfile | undefined): ExportDevice {
  return m?.protocol === "hpgl" ? { hpgl: m.hpgl ?? DEFAULT_HPGL } : {};
}

// A Gray–Scott strip worker (strips.ts), started by the plotlab worker in a browser.
import { stripMain, type StripPort } from "./strip-run.ts";

stripMain(globalThis as unknown as StripPort);

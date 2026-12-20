import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** The app's version, shown in the main menu: the manual's version, then the commit ("0.1 · 5e4301e"). */
function appVersion(): string {
  const manual = readFileSync(new URL("../../docs/manual/VERSION", import.meta.url), "utf8").trim();
  let sha = process.env.GITHUB_SHA?.slice(0, 7);
  if (!sha) {
    try {
      sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    } catch {
      sha = "dev";
    }
  }
  return `${manual} · ${sha}`;
}

// BASE is set by CI for GitHub Pages (e.g. /plotlab/).
export default defineConfig({
  base: process.env.BASE ?? "/",
  plugins: [react()],
  worker: { format: "es" },
  define: { __PLOTLAB_VERSION__: JSON.stringify(appVersion()) },
});

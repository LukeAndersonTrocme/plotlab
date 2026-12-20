/** The main menu's logic (no React, so it's testable): Recent images, and moving through the items. */
import { SAMPLE_NAME } from "./session.ts";
import type { Library, ProjectId } from "./storage/index.ts";

export interface RecentProject {
  id: ProjectId;
  name: string;
  /** When its recipe was last saved; 0 when it has none. */
  savedAt: number;
}

/**
 * Every project but the open one, the one worked on most recently first (by its recipe's
 * last save; ties keep the library's order), at most `limit` of them.
 */
export async function recentProjects(library: Library, currentId: ProjectId | null, limit = 8): Promise<RecentProject[]> {
  const others = (await library.listProjects()).filter((p) => p.id !== currentId);
  const dated = await Promise.all(
    others.map(async (p) => {
      const store = await library.openProject(p.id);
      const savedAt = (await store?.getRecipe())?.savedAt ?? 0;
      return { id: p.id, name: p.name === SAMPLE_NAME ? "Sample picture" : p.name, savedAt };
    }),
  );
  // Array.prototype.sort is stable, so ties stay in the library's order.
  return dated.sort((a, b) => b.savedAt - a.savedAt).slice(0, limit);
}

/**
 * Where a menu key moves the focus among `count` items, from `at` (-1: none focused yet).
 * Down and Up go round at either end; from nowhere, Down starts at the top and Up at the bottom.
 */
export function menuStep(count: number, at: number, key: "ArrowDown" | "ArrowUp" | "Home" | "End"): number {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (at < 0) return key === "ArrowDown" ? 0 : count - 1;
  return (at + (key === "ArrowDown" ? 1 : count - 1)) % count;
}

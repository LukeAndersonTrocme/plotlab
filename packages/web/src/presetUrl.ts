/** Read `?preset=<id>` from a URL search string. `rest` is the search without `preset` ("" or starting "?"). */
export function presetFromUrl(search: string, ids: readonly string[]): { id: string | null; unknown: string | null; rest: string } {
  const params = new URLSearchParams(search);
  const asked = params.get("preset");
  params.delete("preset");
  const q = params.toString();
  const rest = q ? `?${q}` : "";
  if (asked === null || asked === "") return { id: null, unknown: null, rest };
  return ids.includes(asked) ? { id: asked, unknown: null, rest } : { id: null, unknown: asked, rest };
}

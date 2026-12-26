import { atom } from "@reatom/core";
import { presets, type Library } from "@/library";
export const library = atom<Library>({ systems: presets, folders: [] }, "library");
let request = 0;
export async function refresh() {
  const current = ++request;
  const state: Library = await tiny.api.call("listSystems", {});
  if (request === current) library.set(state);
}

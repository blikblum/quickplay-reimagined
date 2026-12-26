import { atom } from '@reatom/core'
import { presets, type Library } from '@/library'
export const library = atom<Library>({ systems: presets, folders: [] }, 'library')
let request = 0
export async function refresh() {
  const current = ++request
  const state: Library = await tiny.api.call('listSystems', {})
  if (request === current) library.set(state)
}
export const generation = atom(0, 'generation')
export const resultsGeneration = atom(0, 'resultsGeneration')
export function invalidate(progress = false) {
  if (!progress) resultsGeneration.set(resultsGeneration() + 1)
  generation.set(generation() + 1)
}

export const fields = {
  system: 'System',
  genre: 'Genre',
  original: 'Original year',
  year: 'Release year',
  publisher: 'Publisher',
  developer: 'Developer',
  region: 'Region',
  language: 'Language',
}
export type FieldName = keyof typeof fields
export const categories = ['Console', 'Arcade', 'Other'] as const
export type Category = (typeof categories)[number]
export type View = {
  id: string
  name: string
  levels: FieldName[]
  scope: 'All' | Category | string[]
}
export const systemView: View = { id: 'system', name: 'System', levels: ['system'], scope: 'All' }
export type BrowseState = {
  views: View[]
  active: string
  systems: { id: string; name: string; category: Category }[]
  folders: { system: string; status: string; error: string }[]
}
export type Key = string | null
export type GameRow = {
  id: number
  title: string
  system: string
  region: string | null
  revision: string | null
  year: number | null
}
export type BrowseRequest = { id: string; path: Key[]; page?: number }
export const pageSize = 50

export function validateView(view: View, systems: string[]) {
  const { levels, scope } = view
  if (!view.name.trim() || view.name.trim().toLowerCase() === 'system')
    throw Error('Choose a name other than System.')
  if (
    !Array.isArray(levels) ||
    !levels.length ||
    new Set(levels).size !== levels.length ||
    levels.some((k) => !Object.hasOwn(fields, k))
  )
    throw Error('Choose distinct grouping fields.')
  if (
    Array.isArray(scope)
      ? !scope.length || scope.some((id) => !systems.includes(id))
      : scope !== 'All' && !categories.includes(scope)
  )
    throw Error('Choose a valid system scope.')
}

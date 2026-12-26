import { it, expect } from 'vite-plus/test'
import { fields, validateView, type View, type FieldName } from './views'
const view: View = {
  id: '',
  name: 'Nintendo',
  levels: Object.keys(fields) as FieldName[],
  scope: ['nes'],
}
it('allows all eight distinct grouping levels and explicit or dynamic scopes', () => {
  for (const scope of [view.scope, 'Console', 'Other', 'Arcade', 'All'] as const)
    validateView({ ...view, scope }, ['nes'])
})
it('rejects invalid scopes, reserved names and invalid levels', () => {
  for (const patch of [
    { name: ' system ' },
    { name: ' ' },
    { scope: [] },
    { scope: ['absent'] },
    { levels: [] },
    { levels: ['genre', 'genre'] },
    { levels: ['unknown'] },
  ])
    expect(() => validateView({ ...view, ...patch } as View, ['nes'])).toThrow()
})

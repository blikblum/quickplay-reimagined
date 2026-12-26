import { useState, useRef, useEffect } from 'react'
import { ArrowDown, ArrowUp, Trash2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  categories,
  fields,
  validateView,
  type View,
  type BrowseState,
  type FieldName,
} from '@/views'

export const selectStyle = 'h-9 min-w-0 rounded-lg border bg-background px-2 text-sm shadow-xs'
const names = Object.keys(fields) as FieldName[]
export function ViewEditor({
  initial,
  state,
  close,
  save,
}: {
  initial: View
  state: BrowseState
  close: () => void
  save: (view: View, remove: boolean) => Promise<void>
}) {
  const [name, setName] = useState(initial.name)
  const [scope, setScope] = useState(initial.scope)
  const [levels, setLevels] = useState(initial.levels)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  function move(index: number, target: number) {
    const updated = [...levels]
    updated.splice(target, 0, ...updated.splice(index, 1))
    setLevels(updated)
  }
  async function submit(remove = false) {
    try {
      const view = { ...initial, name, levels, scope }
      if (remove) {
        if (!confirm('Delete “' + initial.name + '”?')) return
      } else
        validateView(
          view,
          state.systems.map((s) => s.id),
        )
      setBusy(true)
      await save(view, remove)
      close()
    } catch (e) {
      setError(String(e))
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="editor-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      className="m-auto w-[460px] max-w-[94vw] rounded-2xl bg-background p-6 text-foreground shadow-xl backdrop:bg-black/40"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="grid gap-5 text-sm"
      >
        <h2 id="editor-title" className="text-xl font-semibold">
          {initial.id ? 'Edit view' : 'New view'}
        </h2>
        <label className="grid gap-2 font-medium">
          View name
          <Input
            required
            value={name}
            placeholder="Console publishers"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">Group by</legend>
          {levels.map((field, i) => (
            <div key={field} className="flex items-center gap-1">
              <span className="w-5 text-muted-foreground">{i + 1}</span>
              <select
                aria-label={'Level ' + (i + 1)}
                className={selectStyle + ' flex-1'}
                value={field}
                onChange={(e) =>
                  setLevels(levels.map((x, j) => (j === i ? (e.target.value as FieldName) : x)))
                }
              >
                {names.map((n) => (
                  <option value={n} key={n} disabled={field !== n && levels.includes(n)}>
                    {fields[n]}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={!i}
                aria-label="Move up"
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={i === levels.length - 1}
                aria-label="Move down"
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={levels.length === 1}
                aria-label="Remove level"
                onClick={() => setLevels(levels.filter((x) => x !== field))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          {levels.length < names.length && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setLevels([...levels, names.find((n) => !levels.includes(n))!])}
            >
              <Plus />
              Add level
            </Button>
          )}
        </fieldset>
        <label className="grid gap-2 font-medium">
          Include systems
          <select
            className={selectStyle}
            value={Array.isArray(scope) ? 'selected' : scope}
            onChange={(e) =>
              setScope(e.target.value === 'selected' ? [] : (e.target.value as View['scope']))
            }
          >
            <option value="All">All systems</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
            <option value="selected">Selected systems</option>
          </select>
        </label>
        {Array.isArray(scope) && (
          <div className="grid max-h-40 gap-2 overflow-auto rounded-lg border p-3">
            {state.systems.map((s) => (
              <label key={s.id} className="flex gap-2">
                <input
                  type="checkbox"
                  checked={scope.includes(s.id)}
                  onChange={(e) =>
                    setScope(
                      e.target.checked ? [...scope, s.id] : scope.filter((id) => id !== s.id),
                    )
                  }
                />
                {s.name}
              </label>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          {initial.id && (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              Delete
            </Button>
          )}
          <Button type="button" variant="ghost" className="ml-auto" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Save view
          </Button>
        </div>
      </form>
    </dialog>
  )
}

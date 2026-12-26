import { PlayActions } from './Play'
import { session } from '@/stores/session'
import { useEffect, useState } from 'react'
import { Navigate } from '@tanstack/react-router'
import {
  ChevronRight,
  ChevronLeft,
  Folder,
  FolderOpen,
  Copy,
  Plus,
  Pencil,
  Layers,
} from 'lucide-react'
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { useStore } from '@/helpers/reatom'
import { generation, resultsGeneration, invalidate } from '@/stores/library'
import {
  fields,
  pageSize,
  systemView,
  type View,
  type Key,
  type GameRow,
  type BrowseState,
} from '@/views'
import { ViewEditor, selectStyle } from './ViewEditor'

function useQuery<T>(method: string, params: object) {
  const revision = useStore(method === 'browse' ? resultsGeneration : generation)
  const key = JSON.stringify(params)
  const [result, set] = useState<{ key: string; data?: T; error?: string }>()
  useEffect(() => {
    let live = true
    tiny.api
      .call(method, JSON.parse(key))
      .then((data: T) => {
        if (live) set({ key, data })
      })
      .catch((e: unknown) => {
        if (live) set({ key, error: String(e) })
      })
    return () => {
      live = false
    }
  }, [method, key, revision])
  return result?.key === key ? result : undefined
}
function Message({ error }: { error?: string }) {
  return (
    <div role="status" className="p-4 text-sm text-muted-foreground">
      {error ? (
        <>
          {error}{' '}
          <Button variant="outline" size="sm" onClick={() => invalidate()}>
            Retry
          </Button>
        </>
      ) : (
        'Loading…'
      )}
    </div>
  )
}
export function LibraryPage() {
  return typeof tiny === 'undefined' ? <Navigate to="/systems" replace /> : <Library />
}
function Library() {
  const result = useQuery<BrowseState>('viewState', {})
  const state = result?.data
  if (!state) return <Message error={result?.error} />
  if (!state.folders.length) return <Navigate to="/systems" replace />
  const view = state.views.find((v) => v.id === state.active) ?? systemView
  return <Browser key={JSON.stringify(view)} state={state} view={view} />
}

type Context = { view: View; state: BrowseState; selected: Key[]; select: (path: Key[]) => void }
function label({ view, state }: Context, key: Key, i: number) {
  if (key === null) return 'Unknown'
  if (view.levels[i] === 'system') return state.systems.find((s) => s.id === key)?.name ?? key
  return key === 'Unknown' ? 'Unknown (label)' : key
}
function Branch({ ctx, path }: { ctx: Context; path: Key[] }) {
  const { view, selected, select } = ctx
  const [open, toggle] = useState<Key[]>([])
  const result = useQuery<Key[]>('browse', { id: view.id, path })
  const depth = path.length
  const expandable = depth + 1 < view.levels.length
  const prefix = path.every((p, i) => selected[i] === p)
  useEffect(() => {
    if (result?.data && prefix && selected.length > depth && !result.data.includes(selected[depth]))
      select(path)
  }, [result, selected, prefix, depth, path, select])
  if (!result?.data) return <Message error={result?.error} />
  if (!result.data.length)
    return <p className="p-3 text-xs text-muted-foreground">No matching folders</p>
  return (
    <ul className={depth ? 'ml-3 border-l pl-1' : ''}>
      {result.data.map((k) => {
        const expanded = open.includes(k)
        const name = label(ctx, k, depth)
        const active = prefix && selected.length === depth + 1 && selected[depth] === k
        const Icon = active || expanded ? FolderOpen : Folder
        return (
          <li key={JSON.stringify(k)}>
            <div
              className={
                'flex items-center rounded-lg ' +
                (active ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-muted')
              }
            >
              {expandable && (
                <button
                  type="button"
                  aria-label={(expanded ? 'Collapse ' : 'Expand ') + name}
                  aria-expanded={expanded}
                  className="shrink-0 p-1.5"
                  onClick={() => toggle(expanded ? open.filter((x) => x !== k) : [...open, k])}
                >
                  <ChevronRight className={'size-4 ' + (expanded ? 'rotate-90' : '')} />
                </button>
              )}
              <button
                type="button"
                title={name}
                aria-current={active ? 'true' : undefined}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm"
                onClick={() => select([...path, k])}
              >
                <Icon className="size-4 shrink-0 text-primary" />
                <span className="truncate">{name}</span>
              </button>
            </div>
            {expanded && <Branch ctx={ctx} path={[...path, k]} />}
          </li>
        )
      })}
    </ul>
  )
}
function Browser({ state, view }: { state: BrowseState; view: View }) {
  const [editor, edit] = useState<View>()
  const [selected, select] = useState<Key[]>([])
  const [error, setError] = useState('')
  const ctx = { state, view, selected, select }
  const statuses = [
    ...new Set(
      state.folders
        .map((f) => f.error || f.status)
        .filter((s) => !['Complete', 'Ready'].includes(s)),
    ),
  ]
  async function change(action: string, target: View) {
    await tiny.api.call('changeView', { action, view: target })
    setError('')
    invalidate()
  }
  return (
    <div className="grid h-[calc(100dvh-61px)] grid-cols-[clamp(220px,26vw,330px)_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r bg-background">
        <div className="grid gap-3 border-b p-4">
          <div className="flex items-center justify-between">
            <strong className="text-sm">Views</strong>
            <div className="flex">
              <Button
                aria-label="New view"
                title="New view"
                size="icon-sm"
                variant="ghost"
                onClick={() => edit({ ...systemView, id: '', name: '' })}
              >
                <Plus />
              </Button>
              <Button
                aria-label="Duplicate view"
                title="Duplicate view"
                size="icon-sm"
                variant="ghost"
                onClick={() => edit({ ...view, id: '', name: view.name + ' copy' })}
              >
                <Copy />
              </Button>
              <Button
                aria-label="Edit view"
                title="Edit view"
                size="icon-sm"
                variant="ghost"
                disabled={view.id === 'system'}
                onClick={() => edit(view)}
              >
                <Pencil />
              </Button>
            </div>
          </div>
          <select
            className={selectStyle}
            aria-label="Active view"
            value={view.id}
            onChange={(e) =>
              void change(
                'activate',
                state.views.find((v) => v.id === e.target.value)!,
              ).catch((e) => setError(String(e)))
            }
          >
            {state.views.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          {error && <p role="alert">{error}</p>}
        </div>
        <nav aria-label="Game folders" className="flex-1 overflow-auto p-2">
          <button
            className={
              'mb-1 flex w-full items-center gap-2 rounded-lg p-2 text-sm ' +
              (!selected.length ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-muted')
            }
            onClick={() => select([])}
          >
            <Layers className="size-4" />
            All games
          </button>
          <Branch ctx={ctx} path={[]} />
        </nav>
      </aside>
      <section className="flex min-h-0 flex-col gap-4 p-5">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {view.levels.map((x) => fields[x]).join(' / ')}
          </p>
          <h1 className="mt-1 truncate text-xl font-semibold tracking-tight">
            {selected.map((x, i) => label(ctx, x, i)).join(' / ') || 'All games'}
          </h1>
        </div>
        {statuses.length > 0 && (
          <p role="status" className="truncate text-sm text-muted-foreground">
            {statuses.join(' · ')}
          </p>
        )}
        <Results key={JSON.stringify(selected)} ctx={ctx} />
      </section>
      {editor && (
        <ViewEditor
          state={state}
          initial={editor}
          close={() => edit(undefined)}
          save={(v, remove) => change(remove ? 'delete' : 'save', v)}
        />
      )}
    </div>
  )
}

const features = tableFeatures({})
const column = createColumnHelper<typeof features, GameRow>()
const columns = column.columns([
  column.accessor('title', { header: 'Title' }),
  column.accessor('system', { header: 'System' }),
  column.accessor('region', { header: 'Region' }),
  column.accessor('revision', { header: 'Revision' }),
  column.accessor('year', { header: 'Release year' }),
])
function Results({ ctx }: { ctx: Context }) {
  const [page, setPage] = useState(0)
  const result = useQuery<GameRow[]>('browse', { id: ctx.view.id, path: ctx.selected, page })
  const rows = result?.data
  if (page && rows?.length === 0) setPage(0)
  if (!rows) return <Message error={result?.error} />
  return (
    <>
      <div key={page} className="flex-1 overflow-auto rounded-xl border bg-background shadow-xs">
        {rows.length ? (
          <Grid rows={rows} state={ctx.state} />
        ) : (
          <p className="p-10 text-center text-sm text-muted-foreground">No games in this folder.</p>
        )}
      </div>
      <div className="flex items-center justify-end gap-3 text-sm">
        <Button
          size="icon-sm"
          variant="outline"
          aria-label="Previous page"
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft />
        </Button>
        Page {page + 1}
        <Button
          size="icon-sm"
          variant="outline"
          aria-label="Next page"
          disabled={rows.length <= pageSize}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </>
  )
}
function Grid({ rows, state }: { rows: GameRow[]; state: BrowseState }) {
  const disabled = useStore(session).state !== 'idle'
  const table = useTable({ features, columns, data: rows, getRowId: (r) => String(r.id) })
  return (
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 z-10 bg-secondary text-xs text-muted-foreground">
        <tr>
          {columns.map((c) => (
            <th key={String(c.header)} className="px-4 py-3 whitespace-nowrap font-medium">
              {String(c.header)}
            </th>
          ))}
          <th className="sticky right-0 bg-secondary px-2 text-center">Launch</th>
        </tr>
      </thead>
      <tbody>
        {table
          .getRowModel()
          .rows.slice(0, pageSize)
          .map((row) => (
            <tr className="border-t hover:bg-muted/60" key={row.id}>
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className="px-4 py-2.5 first:min-w-44 first:font-medium">
                  {cell.column.id === 'system'
                    ? state.systems.find((s) => s.id === row.original.system)?.name
                    : String(cell.getValue() ?? '—')}
                </td>
              ))}
              <td className="sticky right-0 bg-background px-2">
                <PlayActions row={row.original} disabled={disabled} />
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  )
}

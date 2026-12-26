import { LaunchSetup } from './LaunchSetup'
import { categories } from '@/views'
import { useEffect, useState } from 'react'
import {
  Archive,
  ChevronRight,
  Folder,
  FolderPlus,
  Plus,
  RefreshCw,
  Unlink,
  Layers,
  LoaderCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card'
import { Field, FieldLabel, FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useStore } from '@/helpers/reatom'
import { library, refresh, generation } from '@/stores/library'
import { custom } from '@/library'
import { cn } from '@/lib/utils'

const desktop = typeof tiny !== 'undefined'
export function HomePage() {
  const { systems, folders } = useStore(library)
  const revision = useStore(generation)
  const [selected, select] = useState('nes')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = systems.find((s) => s.id === selected)
  const assigned = folders.filter((f) => f.system === selected)
  const configured = new Set(folders.map((f) => f.system))
  useEffect(() => {
    if (!desktop) return
    const update = () => void refresh().catch((e) => setError(String(e)))
    update()
  }, [revision])
  async function act(fn: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await fn()
      await refresh()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  const disabled = busy || !desktop
  return (
    <div className="mx-auto max-w-6xl px-6 py-7 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Systems</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {configured.size} configured · {folders.length} folders
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            select('')
            setError('')
          }}
        >
          <Plus />
          Custom system
        </Button>
      </div>
      {!desktop && (
        <p role="status" className="text-sm">
          Open Quickplay in the desktop app to manage folders and scan ROMs.
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive break-all">
          {error}
        </p>
      )}
      <div className="grid items-start gap-5 sm:grid-cols-[minmax(200px,28%)_1fr]">
        <nav
          aria-label="Systems"
          className="flex max-h-48 flex-col gap-1 overflow-auto rounded-xl border bg-card p-2 sm:max-h-[calc(100vh-13rem)]"
        >
          {[true, false].map((group) => (
            <section key={String(group)}>
              {systems.some((s) => configured.has(s.id) === group) && (
                <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group ? 'Configured' : 'Available'}
                </h2>
              )}
              {systems
                .filter((s) => configured.has(s.id) === group)
                .map((s) => (
                  <button
                    key={s.id}
                    aria-current={selected === s.id ? 'page' : undefined}
                    onClick={() => {
                      select(s.id)
                      setError('')
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted',
                      selected === s.id && 'bg-primary/10 font-semibold text-primary',
                    )}
                  >
                    <span className="break-words min-w-0">{s.name}</span>
                    {selected === s.id && <ChevronRight className="ml-auto size-4 shrink-0" />}
                  </button>
                ))}
            </section>
          ))}
        </nav>
        {active ? (
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>
                <h2 className="text-xl">{active.name}</h2>
              </CardTitle>
              <CardDescription className="flex flex-wrap gap-2">
                <Layers className="size-4" />
                {active.catalogs.length
                  ? 'GameDataBase · downloaded on first use'
                  : 'Filenames only'}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              {desktop && active && (
                <LaunchSetup key={active.id} system={active.id} systems={systems} />
              )}
              {!active.catalogs.length && (
                <label className="text-sm">
                  View category{' '}
                  <select
                    className="rounded-md border p-2"
                    disabled={disabled}
                    value={active.category}
                    onChange={(event) => {
                      const category = event.target.value
                      void act(() => tiny.api.call('classify', { id: selected, category }))
                    }}
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...active.extensions.split(' '), 'zip'])].map((x) => (
                  <code key={x} className="rounded bg-muted px-2 py-1 text-xs">
                    .{x}
                  </code>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">ROM folders</h3>
                <Button
                  disabled={disabled}
                  onClick={() => act(() => tiny.api.call('addFolder', { system: selected }))}
                >
                  <FolderPlus />
                  Add folder
                </Button>
              </div>
              {!assigned.length && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-5 py-10 text-center">
                  <Archive className="mb-1 size-8 text-primary" />
                  <strong className="text-sm">No folders assigned</strong>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Add a folder to start scanning. Files stay in their original location.
                  </p>
                </div>
              )}
              {assigned.map((f) => {
                const running = !['Complete', 'Ready', 'Needs attention', 'Interrupted'].includes(
                  f.status,
                )
                return (
                  <section key={f.id} className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
                    <h4 className="flex gap-2 break-all font-medium">
                      <Folder className="size-5 shrink-0 text-primary" />
                      {f.path}
                    </h4>
                    <div
                      aria-live="polite"
                      className="flex flex-wrap items-center gap-2 text-muted-foreground"
                    >
                      {running && <LoaderCircle className="size-4 animate-spin" />}
                      {f.status} · {f.games} games · {f.files} files · {f.unmatched} unmatched ·{' '}
                      {f.missing} missing {f.pending > 0 && ' · ' + f.pending + ' pending'}
                    </div>
                    {f.error && (
                      <p role="alert" className="whitespace-pre-line break-words text-destructive">
                        {f.error}
                      </p>
                    )}
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={disabled || running}
                        onClick={() => act(() => tiny.api.call('rescan', { id: f.id }))}
                      >
                        <RefreshCw />
                        Rescan
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled || running}
                        onClick={() =>
                          act(async () => {
                            if (
                              await tiny.dialog.confirm(
                                'Remove folder?',
                                f.path +
                                  ' will be removed from this library. Files will stay on disk.',
                              )
                            )
                              await tiny.api.call('removeFolder', { id: f.id })
                          })
                        }
                      >
                        <Unlink />
                        Remove
                      </Button>
                    </div>
                  </section>
                )
              })}
            </CardContent>
            <CardFooter>
              <p className="text-xs text-muted-foreground">
                Only files directly in each selected folder are scanned. Add subfolders separately.
              </p>
            </CardFooter>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>New custom system</CardTitle>
              <CardDescription>
                ROMs use their filenames and remain flagged as unmatched.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  const form = new FormData(event.currentTarget)
                  void act(async () => {
                    const data = custom(String(form.get('name')), String(form.get('extensions')))
                    const id: string = await tiny.api.call('createSystem', data)
                    select(id)
                  })
                }}
              >
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="name">System name</FieldLabel>
                    <Input id="name" name="name" required placeholder="PlayStation" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="extensions">File extensions</FieldLabel>
                    <Input
                      id="extensions"
                      name="extensions"
                      required
                      placeholder="chd, cue, bin, m3u"
                    />
                  </Field>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={disabled}>
                      Create system
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => select('nes')}>
                      Cancel
                    </Button>
                  </div>
                </FieldGroup>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
      <footer className="text-xs text-muted-foreground">
        Metadata from{' '}
        <a
          className="underline"
          href="https://github.com/PigSaint/GameDataBase"
          target="_blank"
          rel="noreferrer"
        >
          GameDataBase
        </a>{' '}
        © 2024 by PigSaint ·{' '}
        <a
          className="underline"
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 4.0
        </a>{' '}
        · Normalized for local matching
      </footer>
    </div>
  )
}

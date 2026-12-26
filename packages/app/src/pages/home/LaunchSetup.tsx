import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { System } from '@/library'
import type { Setup, SystemSetup } from '@/launch'

export function LaunchSetup({ system, systems }: { system: string; systems: System[] }) {
  const [data, set] = useState<SystemSetup>()
  const [scan, preview] = useState<Setup>()
  const [busy, pending] = useState(false)
  const [message, report] = useState('')
  const [error, fail] = useState('')
  useEffect(() => {
    let live = true
    tiny.api
      .call('systemSetup', { system })
      .then((value: SystemSetup) => {
        if (live) set(value)
      })
      .catch((e: unknown) => {
        if (live) fail(String(e))
      })
    return () => {
      live = false
    }
  }, [system])
  async function run(fn: () => Promise<void>) {
    pending(true)
    fail('')
    report('')
    try {
      await fn()
    } catch (e) {
      fail(String(e))
    } finally {
      pending(false)
    }
  }
  function discover(kind: Setup['kind'] | 'rescan', choose = false) {
    void run(async () => {
      preview(await tiny.api.call('discoverRetroArch', { kind, choose }))
    })
  }
  function save() {
    void run(async () => {
      if (scan) {
        const links = Object.fromEntries(scan.choices.map((c) => [c.key, c.systems]))
        await tiny.api.call('saveLaunchSetup', { token: scan.token, links })
        preview(undefined)
      } else if (data) {
        await tiny.api.call('setSystemProfiles', {
          system,
          ids: data.ids,
          defaultId: data.defaultId,
        })
      }
      set(await tiny.api.call('systemSetup', { system }))
      report(scan ? 'Cores saved. Check the system default below.' : 'System preferences saved.')
    })
  }
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-3 rounded-lg border p-4 text-sm">
      <legend className="px-1 font-semibold">RetroArch</legend>
      {error && (
        <p role="alert" className="break-all text-destructive">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {scan ? (
        <>
          <p className="break-all">
            {scan.kind === 'flatpak' ? 'Flatpak' : scan.executable} · {scan.directory}
          </p>
          <p>
            Review the systems for each core. Saving replaces the current RetroArch setup across all
            systems.
          </p>
          {!scan.choices.length && (
            <p role="alert">
              No cores found. Saving marks all previous cores as missing and preserves your choices.
            </p>
          )}
          <div className="max-h-72 overflow-auto">
            {scan.choices.map((c) => (
              <details className="border-b py-2" key={c.key}>
                <summary className="cursor-pointer">
                  <strong>{c.label}</strong> ·{' '}
                  {systems
                    .filter((s) => c.systems.includes(s.id))
                    .map((s) => s.name)
                    .join(', ') || 'No systems'}
                </summary>
                <p className="my-2 text-xs text-muted-foreground">{c.key}</p>
                {systems.map((s) => (
                  <label key={s.id} className="flex gap-2 py-1">
                    <input
                      type="checkbox"
                      checked={c.systems.includes(s.id)}
                      onChange={(e) =>
                        preview({
                          ...scan,
                          choices: scan.choices.map((x) =>
                            x === c
                              ? {
                                  ...c,
                                  systems: e.target.checked
                                    ? [...c.systems, s.id]
                                    : c.systems.filter((id) => id !== s.id),
                                }
                              : x,
                          ),
                        })
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </details>
            ))}
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={save}>
              Save cores
            </Button>
            <Button size="sm" variant="outline" onClick={() => preview(undefined)}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="break-all text-muted-foreground">
            {data?.installation ||
              'Select a native executable and its cores folder, or scan an installed Flatpak.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {data?.installation && (
              <Button size="sm" variant="outline" onClick={() => discover('rescan')}>
                Rescan cores
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => discover('native')}>
              Select executable
            </Button>
            {tiny.system.isLinux() && (
              <>
                <Button size="sm" variant="outline" onClick={() => discover('flatpak')}>
                  Scan Flatpak
                </Button>
                <Button size="sm" variant="ghost" onClick={() => discover('flatpak', true)}>
                  Choose Flatpak cores folder
                </Button>
              </>
            )}
          </div>
          {data?.installation && (
            <>
              <p className="font-medium">Available in Run With for this system</p>
              <div className="grid max-h-40 gap-2 overflow-auto sm:grid-cols-2">
                {data.profiles.map((p) => (
                  <label key={p.id} className="flex gap-2">
                    <input
                      type="checkbox"
                      checked={data.ids.includes(p.id)}
                      onChange={(e) => {
                        const ids = e.target.checked
                          ? [...data.ids, p.id]
                          : data.ids.filter((id) => id !== p.id)
                        set({
                          ...data,
                          ids,
                          defaultId:
                            data.defaultId && ids.includes(data.defaultId)
                              ? data.defaultId
                              : undefined,
                        })
                      }}
                    />
                    {p.label}
                    {!p.available && ' (missing)'}
                  </label>
                ))}
              </div>
              <label className="grid gap-1">
                System default
                <select
                  className="rounded-md border bg-background p-2"
                  value={data.defaultId ?? ''}
                  onChange={(e) => set({ ...data, defaultId: Number(e.target.value) || undefined })}
                >
                  <option value="">No default</option>
                  {data.profiles
                    .filter((p) => data.ids.includes(p.id))
                    .map((p) => (
                      <option disabled={!p.available} value={p.id} key={p.id}>
                        {p.label}
                        {!p.available && ' (missing)'}
                      </option>
                    ))}
                </select>
              </label>
              <Button className="justify-self-start" size="sm" onClick={save}>
                Save system preferences
              </Button>
            </>
          )}
        </>
      )}
      {busy && <span role="status">Working…</span>}
    </fieldset>
  )
}

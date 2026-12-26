import { useEffect, useRef, useState } from 'react'
import { Play, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Options } from '@/launch'
import type { GameRow } from '@/views'
import { launchError } from '@/stores/session'

export function PlayActions({ row, disabled }: { row: GameRow; disabled: boolean }) {
  const play = useRef<HTMLButtonElement>(null)
  const launched = useRef(false)
  useEffect(() => {
    if (!disabled && launched.current) {
      launched.current = false
      play.current?.focus({ preventScroll: true })
    }
  }, [disabled])
  const dialog = useRef<HTMLDialogElement>(null)
  const [options, set] = useState<Options>()
  const [error, fail] = useState('')
  const versionId = row.id
  async function launch(profileId?: number) {
    launched.current = true
    dialog.current?.close()
    try {
      await tiny.api.call('launch', { versionId, profileId })
    } catch (e) {
      launched.current = false
      launchError.set(String(e))
    }
  }
  async function show() {
    fail('')
    try {
      const data: Options = await tiny.api.call('launchOptions', { versionId })
      set(data)
      dialog.current?.showModal()
    } catch (e) {
      launchError.set(String(e))
    }
  }
  async function save(profileId: number | null) {
    try {
      await tiny.api.call('setVersionProfile', { versionId, profileId })
      await show()
    } catch (e) {
      fail(String(e))
    }
  }
  return (
    <div className="flex justify-end gap-0.5">
      <Button
        size="icon-xs"
        variant="ghost"
        ref={play}
        title="Play"
        aria-label={'Play ' + row.title}
        disabled={disabled}
        onClick={() => launch()}
      >
        <Play />
      </Button>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={'Run With · ' + row.title}
        title="Run With"
        disabled={disabled}
        onClick={show}
      >
        <ChevronDown />
      </Button>
      <dialog
        className="m-auto w-md max-w-[95vw] rounded-xl border bg-background p-5 text-left text-foreground shadow-xl backdrop:bg-black/40"
        ref={dialog}
      >
        <h2 className="text-base font-semibold">Run With</h2>
        <p className="my-2 text-muted-foreground">
          {[row.title, row.region, row.revision].filter(Boolean).join(' · ')}
        </p>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {options && (
          <>
            {!options.profiles.some((p) => p.available) && (
              <p>Configure installed cores in Systems first.</p>
            )}
            {options.profiles.map((p) => (
              <div className="flex items-center gap-2 border-b py-3" key={p.id}>
                <div className="mr-auto">
                  {p.label}
                  {!p.available && ' (missing)'}
                  <p className="text-xs text-muted-foreground">
                    {p.id === options.overrideId
                      ? 'Saved for this version'
                      : p.id === options.defaultId
                        ? 'System default'
                        : ''}
                  </p>
                </div>
                <Button
                  disabled={!p.available || disabled}
                  size="sm"
                  variant="outline"
                  onClick={() => launch(p.id)}
                >
                  Run once
                </Button>
                <Button
                  disabled={!p.available || p.id === options.overrideId}
                  size="sm"
                  onClick={() => save(p.id)}
                >
                  Save for version
                </Button>
              </div>
            ))}
          </>
        )}
        <div className="mt-4 flex justify-end gap-2">
          {options?.overrideId && (
            <Button size="sm" variant="outline" onClick={() => save(null)}>
              Clear override
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => dialog.current?.close()}>
            Done
          </Button>
        </div>
      </dialog>
    </div>
  )
}

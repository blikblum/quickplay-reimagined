import { atom } from '@reatom/core'
import type { LaunchStatus } from '@/launch'
export const session = atom<LaunchStatus>({ state: 'idle' }, 'session')
export const launchError = atom('', 'launchError')
export function subscribeSession() {
  let changed = false
  function update(status: LaunchStatus) {
    session.set(status)
    launchError.set(status.state === 'idle' ? (status.error ?? '') : '')
  }
  const off = tiny.api.on('launchChanged', (data) => {
    changed = true
    update(data)
  })
  tiny.api
    .call('launchStatus', {})
    .then((status: LaunchStatus) => {
      if (!changed) update(status)
    })
    .catch((e: unknown) => {
      if (!changed) launchError.set(String(e))
    })
  return () => {
    changed = true
    off()
  }
}

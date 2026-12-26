import { expect, it, vi } from 'vite-plus/test'
import { Session } from './session'
const app = () => ({ push: vi.fn(), minimize: vi.fn(), restore: vi.fn() })
const spec = { executable: 'test', args: [] }
it('reserves one session through startup, close requests and exit', async () => {
  const host = app()
  let end!: () => void
  const exit = new Promise<void>((resolve) => {
    end = resolve
  })
  const spawn = vi.fn(() => ({
    wait: async () => {
      await exit
      return { exit_status: 0, term_signal: null }
    },
  }))
  const session = new Session(spawn)
  const start = session.start(host, 1, async () => spec)
  expect(session.beforeQuit({ reason: 'quit' }, host)).toBe(false)
  await expect(session.start(host, 2, async () => spec)).rejects.toThrow()
  await start
  expect(host.minimize).toHaveBeenCalledTimes(1)
  for (const reason of ['window', 'quit'] as const)
    expect(session.beforeQuit({ reason }, host)).toBe(false)
  expect(host.minimize).toHaveBeenCalledTimes(3)
  expect(spawn).toHaveBeenCalledTimes(1)
  expect(session.status.state).toBe('running')
  end()
  await vi.waitFor(() => expect(host.restore).toHaveBeenCalledTimes(1))
  expect(session.beforeQuit({ reason: 'quit' }, host)).toBe(true)
})
it('keeps startup errors visible and restores on failed exits', async () => {
  const host = app(),
    session = new Session(() => ({ wait: async () => ({ exit_status: 1, term_signal: null }) }))
  await expect(
    session.start(host, 1, async () => {
      throw Error('missing')
    }),
  ).rejects.toThrow('missing')
  expect(host.minimize).not.toHaveBeenCalled()
  await session.start(host, 1, async () => spec)
  await vi.waitFor(() =>
    expect(session.status).toMatchObject({ state: 'idle', error: expect.any(String) }),
  )
  expect(host.restore).toHaveBeenCalledOnce()
})

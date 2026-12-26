import type { LaunchStatus } from '../src/launch'

export type ProcessSpec = { executable: string; args: string[]; cwd?: string }
type WindowHost = Pick<TinyApp, 'minimize' | 'restore' | 'push'>
type Child = { wait(): Promise<{ exit_status: number; term_signal: unknown }> }

export class Session {
  status: LaunchStatus = { state: 'idle' }
  constructor(
    private spawn: (spec: ProcessSpec) => Child = ({ executable, args, cwd }) =>
      tjs.spawn([executable, ...args], {
        cwd,
        stdout: 'ignore',
        stderr: 'ignore',
        stdin: 'ignore',
      }),
  ) {}
  private update(app: WindowHost, status: LaunchStatus) {
    this.status = status
    app.push('launchChanged', status)
  }
  async start(app: WindowHost, versionId: number, prepare: () => Promise<ProcessSpec>) {
    if (this.status.state !== 'idle') throw Error('Another game is already starting or running.')
    this.update(app, { state: 'starting', versionId })
    let child: Child
    try {
      child = this.spawn(await prepare())
    } catch (error) {
      this.update(app, { state: 'idle' })
      throw error
    }
    this.update(app, { state: 'running', versionId })
    app.minimize()
    void this.monitor(app, child)
  }
  private async monitor(app: WindowHost, child: Child) {
    let error: string | undefined
    try {
      const result = await child.wait()
      if (result.exit_status !== 0 || result.term_signal)
        error =
          'Emulator exited unexpectedly (' +
          String(result.term_signal || result.exit_status) +
          '). Check the game, core and firmware.'
    } catch (e) {
      error = String(e)
    }
    this.update(app, { state: 'idle', error })
    app.restore()
  }
  beforeQuit(info: TinyQuitRequest, app: WindowHost) {
    if (info.reason === 'session' || this.status.state === 'idle') return true
    if (this.status.state === 'running') app.minimize()
    return false
  }
}

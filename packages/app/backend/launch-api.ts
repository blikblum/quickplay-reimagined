import type { LibraryDB } from './library'
import { Launcher } from './launch'
import { Session } from './session'
import { discover, retroarch } from './retroarch'
import type { Setup, Associations, LaunchRequest } from '../src/launch'

const session = new Session()
export function onBeforeQuit(info: TinyQuitRequest, app: TinyApp) {
  return session.beforeQuit(info, app)
}
export function launchApi(library: (app: TinyApp) => Promise<LibraryDB>) {
  // The webview can confirm discovered profiles, but cannot supply a launch command.
  let preview: Setup | undefined
  async function launcher(app: TinyApp) {
    return new Launcher(await library(app), { retroarch })
  }
  return {
    async discoverRetroArch(
      { kind, choose }: { kind: Setup['kind'] | 'rescan'; choose?: boolean },
      app: TinyApp,
    ) {
      let result: Setup
      if (kind === 'rescan') {
        const stored = (await library(app)).all(
          "select settings from emulator_installations where adapter='retroarch'",
        )[0]
        if (!stored) throw Error('Set up RetroArch first.')
        result = await discover(JSON.parse(stored.settings), true)
      } else {
        if (kind !== 'native' && kind !== 'flatpak') throw Error('Invalid installation.')
        const executable = kind === 'native' ? await app.dialog.openFile() : 'flatpak'
        if (!executable) return
        const directory =
          kind === 'native' || choose
            ? await app.dialog.pickFolder()
            : tjs.homeDir + '/.var/app/org.libretro.RetroArch/config/retroarch/cores'
        if (!directory) return
        result = await discover({ kind, executable, directory })
      }
      const db = await library(app)
      for (const choice of result.choices) {
        const existing = db.all(
          "select p.id from launch_profiles p join emulator_installations i on p.installation=i.id where i.adapter='retroarch' and p.choice=?",
          choice.key,
        )[0]
        if (existing)
          choice.systems = db
            .all('select system from system_profiles where profile=?', existing.id)
            .map((x) => x.system)
      }
      preview = result
      return result
    },
    async saveLaunchSetup(
      { token, links }: { token: string; links: Record<string, string[]> },
      app: TinyApp,
    ) {
      const setup = preview
      if (!setup || token !== setup.token) throw Error('Scan the cores again.')
      const db = await library(app)
      const valid = new Set(db.systems().map((s) => s.id))
      const choices = setup.choices.map((choice) => {
        const systems = links[choice.key]
        if (!Array.isArray(systems) || systems.some((s) => !valid.has(s)))
          throw Error('Unknown system.')
        return { ...choice, systems }
      })
      const { kind, executable, directory } = setup
      new Launcher(db, { retroarch }).save('retroarch', { kind, executable, directory }, choices)
      preview = undefined
    },
    async systemSetup({ system }: { system: string }, app: TinyApp) {
      const db = await library(app)
      const settings = db.all(
        "select settings from emulator_installations where adapter='retroarch'",
      )[0]?.settings
      return {
        ...new Launcher(db, { retroarch }).setup(system),
        installation: settings && JSON.parse(settings).directory,
      }
    },
    async setSystemProfiles(data: Associations, app: TinyApp) {
      const service = await launcher(app)
      service.associate(data)
    },
    async launchOptions({ versionId }: LaunchRequest, app: TinyApp) {
      return (await launcher(app)).options(versionId)
    },
    async setVersionProfile(
      { versionId, profileId }: { versionId: number; profileId: number | null },
      app: TinyApp,
    ) {
      const service = await launcher(app)
      service.override(versionId, profileId)
    },
    launchStatus() {
      return session.status
    },
    launch(data: LaunchRequest, app: TinyApp) {
      return session.start(app, data.versionId, async () => (await launcher(app)).prepare(data))
    },
  }
}

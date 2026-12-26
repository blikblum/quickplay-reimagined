import type { Setup } from '../src/launch'
import type { Adapter } from './launch'
import { presets } from '../src/library'

const flatpakId = 'org.libretro.RetroArch'
type Settings = Pick<Setup, 'kind' | 'executable' | 'directory'>
const known: Record<string, string[]> = {
  nes: ['mesen', 'nestopia', 'fceumm', 'quicknes'],
  snes: ['mesen-s', 'snes9x', 'bsnes', 'bsnes_mercury_accuracy'],
  arcade: ['fbneo', 'fbalpha2012', 'fbalpha2012_cps1', 'mame', 'mame2003_plus'],
  genesis: ['genesis_plus_gx', 'picodrive'],
  sega_saturn: ['kronos', 'mednafen_saturn', 'yabause'],
  sega_megacd_segacd: ['genesis_plus_gx', 'picodrive'],
  sega_gamegear: ['genesis_plus_gx'],
  sega_markIII_mastersystem: ['genesis_plus_gx', 'picodrive'],
  sega_super32x: ['picodrive'],
  nintendo_gameboy: ['gambatte', 'sameboy', 'mgba'],
  nintendo_gameboycolor: ['gambatte', 'sameboy', 'mgba'],
  nintendo_gameboyadvance: ['mgba', 'vba_next'],
  nintendo_nintendo64: ['mupen64plus_next', 'parallel_n64'],
}
async function exists(path: string) {
  try {
    return (await tjs.stat(path)).isFile
  } catch {
    return false
  }
}
async function packageInfo() {
  const proc = tjs.spawn(['flatpak', 'info', '--show-location', flatpakId], {
    stdout: 'pipe',
    stderr: 'ignore',
  })
  const path = (await proc.stdout!.text()).trim()
  if ((await proc.wait()).exit_status || !path) throw Error('Install the RetroArch Flatpak first.')
  return path + '/files/share/libretro/info'
}
export function describe(key: string, info: string) {
  const name = key.replace(/_libretro\.(dll|so|dylib)$/i, '')
  const label = info.match(/^corename\s*=\s*"([^"]+)"/m)?.[1] || name
  const extensions = info.match(/^supported_extensions\s*=\s*"([^"]+)"/m)?.[1].split('|') ?? []
  const systems = presets
    .filter(
      (s) =>
        known[s.id]?.includes(name) ||
        s.extensions
          .split(' ')
          .some(
            (ext) =>
              !['zip', 'bin', 'cue', 'chd', 'iso', 'm3u', 'sfc', 'sg', 'd64'].includes(ext) &&
              extensions.includes(ext),
          ),
    )
    .map((s) => s.id)
  return { key, label, systems }
}
export async function discover(settings: Settings, allowEmpty = false): Promise<Setup> {
  const { directory, kind, executable } = settings
  if (kind === 'native' && !(await exists(executable)))
    throw Error('Choose a RetroArch executable.')
  const metadata = kind === 'flatpak' ? await packageInfo() : undefined
  const paths = [
    directory,
    directory + '/../info',
    ...(kind === 'native'
      ? [executable.replaceAll('\\', '/').split('/').slice(0, -1).join('/') + '/info']
      : []),
    '/usr/share/libretro/info',
    '/usr/local/share/libretro/info',
  ]
  if (metadata) paths.unshift(metadata)
  const choices: Setup['choices'] = []
  for await (const entry of await tjs.readDir(directory)) {
    if (
      !/_libretro\.(dll|so|dylib)$/i.test(entry.name) ||
      !(await exists(directory + '/' + entry.name))
    )
      continue
    let info = ''
    for (const path of paths) {
      try {
        info = new TextDecoder().decode(
          await tjs.readFile(path + '/' + entry.name.replace(/\.[^.]+$/, '.info')),
        )
        break
      } catch {
        continue
      }
    }
    choices.push(describe(entry.name, info))
  }
  if (!allowEmpty && choices.length === 0)
    throw Error('No installed cores found. Choose a folder containing libretro core binaries.')
  return {
    ...settings,
    token: crypto.randomUUID(),
    choices: choices.sort((a, b) => a.label.localeCompare(b.label)),
  }
}
export function command(settings: Settings, key: string, file: string) {
  const args = ['-L', settings.directory + '/' + key, file]
  return settings.kind === 'flatpak'
    ? { executable: 'flatpak', args: ['run', flatpakId, ...args] }
    : { executable: settings.executable, args }
}
export const retroarch: Adapter = {
  async prepare(value, key, file) {
    const settings = value as Settings
    if (
      !settings ||
      !['flatpak', 'native'].includes(settings.kind) ||
      typeof settings.directory !== 'string' ||
      typeof settings.executable !== 'string' ||
      !/^([^/\\]+)_libretro\.(so|dll|dylib)$/i.test(key)
    )
      throw Error('Invalid RetroArch settings. Run setup in Systems.')
    if (settings.kind === 'flatpak') await packageInfo()
    else if (!(await exists(settings.executable)))
      throw Error('RetroArch is missing. Run setup in Systems.')
    if (!(await exists(settings.directory + '/' + key)))
      throw Error('Core missing. Use Run With or rescan in Systems.')
    return command(settings, key, file)
  },
}

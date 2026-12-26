import { expect, it } from 'vite-plus/test'
import { command, describe as describeCore } from './retroarch'
it('passes paths as single arguments for both installation types', () => {
  const settings = { executable: '/apps/Retro Arch', directory: '/my cores' }
  const file = '/roms/One & Two (USA).nes'
  const args = ['-L', '/my cores/demo_libretro.so', file]
  expect(command({ ...settings, kind: 'native' }, 'demo_libretro.so', file)).toEqual({
    executable: settings.executable,
    args,
  })
  expect(command({ ...settings, kind: 'flatpak' }, 'demo_libretro.so', file)).toEqual({
    executable: 'flatpak',
    args: ['run', 'org.libretro.RetroArch', ...args],
  })
})
it('suggests several systems without guessing from shared disc extensions', () => {
  const core = describeCore(
    'genesis_plus_gx_libretro.so',
    'corename = "Genesis Plus GX"\nsupported_extensions = "cue|m3u|chd|bin"',
  )
  expect(core.label).toBe('Genesis Plus GX')
  expect(core.systems).toEqual(expect.arrayContaining(['genesis', 'sega_megacd_segacd']))
  expect(core.systems).not.toContain('sega_saturn')
  expect(describeCore('unknown_libretro.dll', '')).toMatchObject({ label: 'unknown', systems: [] })
})

import type { Category } from './views'
export type System = {
  id: string
  name: string
  extensions: string
  catalogs: string[]
  arcade?: boolean
  category?: Category
}
export type Folder = {
  id: number
  system: string
  path: string
  active: number
  status: string
  error: string
  games: number
  files: number
  missing: number
  unmatched: number
  pending: number
}
export type Library = { systems: System[]; folders: Folder[] }
const preset = (id: string, name: string, extensions: string, source = id): System => ({
  id,
  name,
  extensions,
  catalogs: ['console_' + source],
})
const disc = 'cue bin chd iso m3u'
export const presets: System[] = [
  {
    id: 'arcade',
    name: 'Arcade · MAME',
    extensions: 'zip',
    arcade: true,
    catalogs: 'capcom irem konami nichibutsu nintendo sega snk taito'
      .split(' ')
      .map((x) => 'arcade_' + x),
  },
  preset('nes', 'NES / Famicom', 'nes unf unif', 'nintendo_famicom_nes'),
  preset('snes', 'SNES / Super Famicom', 'sfc smc fig', 'nintendo_superfamicom_snes'),
  preset('genesis', 'Genesis / Mega Drive', 'md gen bin smd', 'sega_megadrive_genesis'),
  preset('nec_cdrom2', 'PC Engine CD / TurboGrafx-CD', disc),
  preset('nec_pcengine_turbografx_supergrafx', 'PC Engine / TurboGrafx-16 / SuperGrafx', 'pce sgx'),
  preset('nec_pcfx', 'PC-FX', disc),
  preset('nintendo_64dd', 'Nintendo 64DD', 'ndd d64'),
  preset('nintendo_bandai_sufamiturbo', 'Sufami Turbo', 'st sfc'),
  preset('nintendo_famicomdisksystem', 'Famicom Disk System', 'fds qd'),
  preset('nintendo_gameboy', 'Game Boy', 'gb'),
  preset('nintendo_gameboyadvance', 'Game Boy Advance', 'gba agb'),
  preset('nintendo_gameboycolor', 'Game Boy Color', 'gbc'),
  preset('nintendo_nintendo64', 'Nintendo 64', 'n64 v64 z64'),
  preset('nintendo_satellaview', 'Satellaview', 'bs sfc'),
  preset('nintendo_virtualboy', 'Virtual Boy', 'vb vboy'),
  preset('pioneer_laseractive', 'LaserActive', disc),
  preset('sega_gamegear', 'Game Gear', 'gg'),
  preset('sega_markIII_mastersystem', 'Master System / Mark III', 'sms sg'),
  preset('sega_megacd_segacd', 'Sega CD / Mega-CD', disc),
  preset('sega_saturn', 'Saturn', disc),
  preset(
    'sega_sg1000_sc3000_othellomultivision',
    'SG-1000 / SC-3000 / Othello Multivision',
    'sg sc bin',
  ),
  preset('sega_super32x', 'Sega 32X', '32x bin'),
  preset('snk_neogeopocket_neogeopocketcolor', 'Neo Geo Pocket / Color', 'ngp ngc ngpc'),
]
export function custom(name: string, extensions: string) {
  const parts = [
    ...new Set(
      extensions
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((x) => x.replace(/^\./, '')),
    ),
  ]
  if (!name.trim() || !parts.length || parts.some((x) => !/^\w+$/.test(x)))
    throw Error('Enter a system name and extensions like chd, cue, bin.')
  return { name: name.trim(), extensions: parts.join(' ') }
}

import type { LibraryDB } from './library'
import { Launcher } from './launch'
import { discover, retroarch } from './retroarch'
import { Session } from './session'

export async function checkLaunch(
  db: LibraryDB,
  path: string,
  check: (ok: unknown, label: string) => void,
) {
  const directory = path + '/core files'
  await tjs.makeDir(directory)
  for (const name of ['nestopia_libretro.so', 'mesen_libretro.so', 'orphan_libretro.info'])
    await tjs.writeFile(directory + '/' + name, new Uint8Array([1]))
  const settings = { kind: 'native' as const, executable: tjs.exePath, directory }
  const setup = await discover(settings)
  check(setup.choices.length === 2, 'only discover installed binaries')
  const launcher = new Launcher(db, {
    retroarch,
    standalone: {
      async prepare(_, __, file) {
        return { executable: tjs.exePath, args: ['eval', 'console.log(1)', file] }
      },
    },
  })
  launcher.save('retroarch', settings, setup.choices)
  const [a, b] = launcher.setup('nes').ids
  launcher.associate({ system: 'nes', ids: [a, b], defaultId: a })
  const versionId = db.all(
    "select id from game_versions where region='USA' and game in(select id from games where year=1989)",
  )[0].id
  const request = { versionId }
  const first = await launcher.prepare(request)
  launcher.override(versionId, b)
  const saved = await launcher.prepare(request)
  check(saved.args[1] !== first.args[1] && saved.args[2] === first.args[2], 'version override')
  check(
    (await launcher.prepare({ ...request, profileId: a })).args[1] === first.args[1] &&
      launcher.options(versionId).overrideId === b,
    'run once',
  )
  const other = db.all(
    "select id from game_versions where region='Japan' and game in(select id from games where year=1989)",
  )[0].id
  check(
    (await launcher.prepare({ versionId: other })).args[1] === first.args[1],
    'regional isolation',
  )
  await tjs.rename(first.args[2], first.args[2] + '.offline')
  check((await launcher.prepare(request)).args[2] !== first.args[2], 'use backup')
  await tjs.rename(first.args[2] + '.offline', first.args[2])
  launcher.save('retroarch', settings, [])
  check(!launcher.options(versionId).profiles.some((p) => p.available), 'mark missing')
  launcher.save('retroarch', settings, setup.choices)
  check(launcher.options(versionId).overrideId === b, 'preserve identity')
  launcher.override(versionId, null)
  check((await launcher.prepare(request)).args[1] === first.args[1], 'clear override')
  const custom = db.all("select id from systems where name='Test'")[0].id
  launcher.save('standalone', {}, [
    { key: 'default', label: 'Standalone', systems: ['nes', 'arcade', custom] },
  ])
  const profileId = launcher.setup(custom).ids[0]
  const find = (name: string, system: string) =>
    db.all(
      'select s.version from game_sources s join files f on s.file=f.id join folders d on d.id=f.folder where d.system=? and f.name=?',
      system,
      name,
    )[0].version
  const disc = { versionId: find('game.m3u', custom), profileId }
  check((await launcher.prepare(disc)).args.at(-1) === path + '/game.m3u', 'launch playlist')
  await tjs.rename(path + '/2b.bin', path + '/hidden.bin')
  check(
    await launcher.prepare(disc).then(
      () => false,
      (e) => String(e).includes('2b.bin'),
    ),
    'check nested tracks',
  )
  await tjs.rename(path + '/hidden.bin', path + '/2b.bin')
  check(
    (await launcher.prepare({ versionId: find('test.zip', 'arcade'), profileId })).args.at(-1) ===
      path + '/test.zip',
    'intact arcade set',
  )
  check(
    await launcher.prepare({ versionId: find('test.zip', custom), profileId }).then(
      () => false,
      (e) => String(e).includes('Unpack'),
    ),
    'reject zip members',
  )
  const session = new Session()
  let restored!: () => void
  const done = new Promise<void>((r) => {
    restored = r
  })
  await session.start({ minimize() {}, restore: restored, push() {} }, versionId, () =>
    launcher.prepare({ ...request, profileId }),
  )
  await done
  check(session.status.state === 'idle' && !session.status.error, 'standalone process exited')
  launcher.override(versionId, b)
}

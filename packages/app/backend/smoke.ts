import { checkLaunch } from './launch.smoke'
import { checkViews, checkPagination } from './views.smoke'
import { Views } from './views'
import { LibraryDB } from './library'
import { rows } from './catalog'
import {
  ZipWriter,
  Uint8ArrayWriter,
  Uint8ArrayReader,
} from '@zip.js/zip.js/lib/zip-core-native.js'
import { createHash } from 'tjs:hashing'
const path = await tjs.makeTempDir(tjs.tmpDir + '/quickplay-XXXXXX')
const check = (ok: unknown, label: string) => {
  if (!ok) throw Error(label)
}
const db = new LibraryDB(path + '/test.sqlite')
const write = (name: string, data: string | Uint8Array) =>
  tjs.writeFile(path + '/' + name, typeof data === 'string' ? new TextEncoder().encode(data) : data)
const system = db.create('Test', 'nes,cue,bin,m3u')
const id = await db.add(system, path)
const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
for (const name of ['a.nes', 'b.nes'])
  await zip.add(name, new Uint8ArrayReader(new Uint8Array([1, 2, 3])))
const archive = await zip.close()
await write('test.zip', archive)
await write('game.m3u', '1.cue\n2.cue')
for (const n of [1, 2]) {
  await write(n + '.cue', 'FILE "' + n + 'a.bin" BINARY\nFILE "' + n + 'b.bin" BINARY')
  for (const suffix of ['a', 'b']) await write(n + suffix + '.bin', 'data')
}
await db.scan(id, () => {})

check(db.list().folders[0].games === 3, 'grouping')
check(db.all('select * from file_links').length === 6, 'links')
const source = 'console_nintendo_famicom_nes'
const sha = createHash('sha256')
  .update(new Uint8Array([1, 2, 3]))
  .digest()
const csv =
  'Title,Title (exact),Title screen,Title screen (exact),ID,Region,Release date,Developer,Publisher,Tags,MD5,SHA1,SHA256,SHA512\nExample,=,=,=,test,USA,1990,Test,Test,#lang:en #genre:action,,,' +
  sha +
  ','
db.saveCatalog(source, csv, rows(csv, source))
const nes = await db.add('nes', path)
await db.scan(nes, () => {})

check(db.all("select * from game_sources where method='sha256'").length === 2, 'zip hashing')
const original = db.all("select id from files where name='2b.bin'")[0].id
await tjs.remove(path + '/2b.bin')
await db.scan(id, () => {})
check(db.list().folders[0].missing === 1, 'track missing')
check(db.all('select * from game_sources where incomplete=1').length === 1, 'incomplete playlist')
await write('2b.bin', 'restored')
await db.scan(id, () => {})
check(db.all('select missing from files where id=?', original)[0].missing === 0, 'restored track')
check((await db.add(system, path)) === id, 'duplicate assignment')
await write('test.zip', 'broken')
await db.scan(nes, () => {})
check(
  db.list().folders[1].missing === 0 && db.list().folders[1].status === 'Needs attention',
  'corrupt archive',
)
await tjs.makeDir(path + '/sub')
await write('sub/hidden.nes', 'ignored')
await db.scan(id, () => {})
check(!db.all("select id from files where name='hidden.nes'").length, 'nonrecursive')
const nested = await db.add(system, path + '/sub')
await db.scan(nested, () => {})
await tjs.rename(path + '/sub', path + '/offline')
await db.scan(nested, () => {})
check(
  db.list().folders[2].missing === 0 && db.list().folders[2].status === 'Needs attention',
  'offline folder',
)
// Simulate two archive chips with synthetic catalog rows and no network access.
await write('test.zip', archive)
const arcade = db.systems().find((s) => s.arcade)!
for (const [index, sourceName] of arcade.catalogs.entries()) {
  const sample = csv
    .replace('#lang:en', index === 0 ? '#mamerom:test' : '#lang:en')
    .replace('Example', 'Title ' + index)
  db.saveCatalog(sourceName, sample, rows(sample, sourceName))
}
const arcadeFolder = await db.add(arcade.id, path)
await db.scan(arcadeFolder, () => {})
const sets = db.list().folders.find((x) => x.id === arcadeFolder)!
check(
  sets.games === 1 && sets.files === 3 && !sets.unmatched,
  'arcade chips stay under one matched set',
)

// Both original releases share the game ID. A second copy belongs to the same US version.
const versionData =
  csv.split('\n')[0] +
  '\n' +
  [
    'Akumajō Densetsu,=,=,=,akumajoudensetsu,Japan,1989,Konami,Konami,#lang:ja #genre:action:rpg,,,aa,',
    'Castlevania III,=,=,=,akumajoudensetsu,USA,1990,Konami,Konami,#lang:en #genre:action:rpg,,,bb,',
    'Castlevania III,=,=,=,akumajoudensetsu,USA,2009,Konami,Konami,#lang:en #rerelease,,,cc,',
  ]
    .join('\n')
    .replace(',bb,', ',' + createHash('sha256').update('USA').digest() + ',')
db.saveCatalog(source, versionData, rows(versionData, source))
for (const dir of ['originals', 'backup']) {
  await tjs.makeDir(path + '/' + dir)
  await write(dir + '/Castlevania III (USA).nes', 'USA')
  if (dir === 'originals') await write(dir + '/Akumajo Densetsu (Japan).nes', 'Japan')
  const folder = await db.add('nes', path + '/' + dir)
  await db.scan(folder, () => {})
  await db.scan(folder, () => {})
}
const summary = db.all(
  'select count(distinct g.id) games,count(distinct v.id) versions,count(s.file) copies,count(distinct l.language) langs from games g join game_versions v on v.game=g.id join game_sources s on s.version=v.id join version_languages l on l.version=v.id where g.year=1989',
)[0]
check(
  summary.games === 1 && summary.versions === 2 && summary.copies === 3 && summary.langs === 2,
  'regional releases and copies',
)
checkViews(db, system, check)
checkPagination()
await checkLaunch(db, path, check)
db.db.close()
const reopened = new LibraryDB(path + '/test.sqlite')
check(reopened.list().folders.length === 6, 'restart')
check(reopened.all('select * from version_overrides').length === 1, 'persist override')
check(reopened.all('pragma foreign_key_check').length === 0, 'foreign keys')
check(new Views(reopened).list().active !== 'system', 'restore view')
const downgrade =
  'drop table version_overrides;drop table system_profiles;drop table launch_profiles;drop table emulator_installations;pragma user_version=3;'
reopened.db.exec(downgrade)
reopened.db.close()
const migrated = new LibraryDB(path + '/test.sqlite')
check(
  migrated.all('pragma user_version')[0].user_version === 4 && migrated.list().folders.length === 6,
  'v3 upgrade',
)
migrated.db.exec(downgrade)
// Recreate the v2 schema with the populated library and upgrade offline.
migrated.db.exec(
  'drop table version_fields; drop table version_info; drop index sources_version;drop table preferences; drop table saved_views;alter table systems drop column category;pragma user_version=2',
)
migrated.db.close()
const upgraded = new LibraryDB(path + '/test.sqlite')
checkViews(upgraded, system, check)
upgraded.db.close()

// A failed first download must not make files disappear or require re-adding the folder.
let attempts = 0
const retry = new LibraryDB(':memory:', async () => {
  attempts++
  if (attempts === 1) throw Error('Offline')
  return new Response(csv)
})
const retryFolder = await retry.add('nes', path)
await retry.scan(retryFolder, () => {})
check(retry.list().folders[0].pending === 2, 'pending while offline')
await retry.scan(retryFolder, () => {})
await retry.scan(retryFolder, () => {})
check(
  attempts === 2 && retry.list().folders[0].games === 1 && !retry.list().folders[0].pending,
  'retry then use cache',
)
const valid = rows(csv, source)
let rolledBack = false
try {
  retry.saveCatalog(source, csv, [...valid, ...valid])
} catch {
  rolledBack = true
}
check(rolledBack && (await retry.catalog(source)).length === 1, 'catalog rollback')
retry.db.close()
await tjs.remove(path)

console.log('Quickplay SQLite and filesystem tests passed')

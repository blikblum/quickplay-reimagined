import { Views } from './views'
import { LibraryDB } from './library'
import { pageSize, type Key, type View } from '../src/views'

export function checkViews(
  db: LibraryDB,
  custom: string,
  check: (ok: unknown, label: string) => void,
) {
  const views = new Views(db)
  const save = (levels: View['levels'], scope: View['scope'] = 'Console') => {
    views.change({ action: 'save', view: { id: '', name: levels.join('/'), levels, scope } })
    return views.list().active
  }
  const children = (id: string, ...path: Key[]) => views.browse({ id, path })
  const rows = (id: string, ...path: Key[]) => views.browse({ id, path, page: 0 })
  const publishers = save(['publisher', 'system'])
  check(children(publishers).includes('Konami'), 'publisher lookup')
  check(rows(publishers, 'Konami').length === 2, 'distinct versions')
  check(rows(publishers, 'Konami', 'nes').length === 2, 'nested scope')
  const copies = db.all(
    "select s.file from game_sources s join game_versions v on v.id=s.version join games g on g.id=v.game where g.year=1989 and v.region='USA'",
  )
  db.run('update files set missing=1 where id=?', copies[0].file)
  check(rows(publishers, 'Konami').length === 2, 'backup still present')
  db.run('update files set missing=1 where id=?', copies[1].file)
  check(rows(publishers, 'Konami').length === 1, 'last copy missing')
  for (const copy of copies) db.run('update files set missing=0 where id=?', copy.file)
  const date = save(['original', 'year'], ['nes'])
  check(children(date, '1989').join(',') === '1989,1990', 'release years')
  const languages = save(['region', 'language'])
  check(
    rows(languages, 'Japan', 'en').length === 0 && rows(languages, 'Japan', 'ja').length === 1,
    'language belongs to version',
  )
  const genres = save(['system', 'genre', 'developer'])
  check(
    children(genres, 'nes').includes('action') && children(genres, 'nes').includes('rpg'),
    'multiple genres',
  )
  check(rows(genres, 'nes', 'action', 'Konami').length === 2, 'developer')
  const other = save(['system', 'publisher'], 'Other')
  check(
    children(other).includes(custom) && rows(other, custom, null).length > 0,
    'unknown publisher',
  )
  views.classify({ id: custom, category: 'Console' })
  check(!children(other).includes(custom) && children(genres).includes(custom), 'dynamic category')
  check(
    rows(date).every((r) => r.system === 'nes'),
    'fixed scope',
  )
  const active = views.list().views.find((v) => v.id === other)!
  views.change({ action: 'delete', view: active })
  check(views.list().active === 'system', 'fallback')
  views.change({ action: 'activate', view: views.list().views.find((v) => v.id === publishers)! })
}

export function checkPagination() {
  const db = new LibraryDB(':memory:')
  const views = new Views(db)
  db.run("insert into folders(system,path) values('nes','sample')")
  const count = 10000
  db.db.exec(`
 with recursive seq(x) as (select 1 union all select x+1 from seq where x<${count})
 insert into games(id,system,identity,title) select x,'nes',x,'Game '||x from seq;
 insert into game_versions(id,game,identity) select id,id,identity from games;
 insert into files(id,folder,name,member,occurrence) select id,1,title,'',0 from games;
 insert into game_sources(file,version,candidates) select id,id,'[]' from games;`)
  db.run("insert into folders(system,path) values('snes','empty')")
  if (
    !views.browse({ id: 'system', path: [] }).includes('snes') ||
    views.browse({ id: 'system', path: ['snes'], page: 0 }).length
  )
    throw Error('Empty configured system')
  const first = views.browse({ id: 'system', path: ['nes'], page: 0 })
  const second = views.browse({ id: 'system', path: ['nes'], page: 1 })
  if (first.length !== pageSize + 1 || first[pageSize].id !== second[0].id)
    throw Error('Unstable pagination')
  db.db.close()
}

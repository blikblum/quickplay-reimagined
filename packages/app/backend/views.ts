import type { LibraryDB } from './library'
import type { Release } from './catalog'
import {
  categories,
  fields,
  systemView,
  validateView,
  pageSize,
  type BrowseRequest,
  type BrowseState,
  type View,
  type Category,
  type FieldName,
} from '../src/views'

export function migrateViews(db: LibraryDB) {
  db.db.exec(`
 CREATE TABLE saved_views(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,levels TEXT,scope TEXT);
 CREATE TABLE preferences(key TEXT PRIMARY KEY,value TEXT);
 ALTER TABLE systems ADD COLUMN category TEXT DEFAULT 'Other';
 CREATE INDEX sources_version ON game_sources(version);
 CREATE TABLE version_info(version INTEGER PRIMARY KEY REFERENCES game_versions,title TEXT,year INTEGER);
 CREATE TABLE version_fields(version INTEGER REFERENCES game_versions,field TEXT,value TEXT,PRIMARY KEY(version,field,value));
 CREATE INDEX field_values ON version_fields(field,value,version);
 PRAGMA user_version=3;`)
  for (const { version } of db.all('select distinct version from game_sources'))
    indexVersion(db, version)
}

// Resolve ambiguous releases once, outside the browsing path.
export function indexVersion(db: LibraryDB, version: number) {
  const [source] = db.all(
    'select s.candidates,g.identity from game_sources s join game_versions v on v.id=s.version join games g on g.id=v.game where s.version=? limit 1',
    version,
  )
  const candidates: string[] = JSON.parse(source.candidates)
  const releases = candidates.flatMap((id) =>
    db
      .all('select metadata from releases where id=? and game=?', id, source.identity)
      .map((r) => JSON.parse(r.metadata) as Release),
  )
  const first = releases[0]
  db.run('delete from version_fields where version=?', version)
  db.run('delete from version_info where version=?', version)
  if (!first || releases.length !== candidates.length) return
  const common = (read: (r: Release) => string | number | null) => {
    const value = read(first)
    return releases.every((r) => read(r) === value) ? value : null
  }
  db.run(
    'insert into version_info values(?,?,?)',
    version,
    common((r) => r.names[0] || null),
    common((r) => r.year),
  )
  function add(field: FieldName, read: (r: Release) => string[]) {
    const sets = releases.map(
      (r) =>
        new Set(
          read(r)
            .map((v) => v.trim())
            .filter(Boolean),
        ),
    )
    for (const value of sets[0])
      if (sets.every((s) => s.has(value)))
        db.run('insert into version_fields values(?,?,?)', version, field, value)
  }
  add('genre', (r) => [...r.tags.matchAll(/#genre:(\S+)/g)].flatMap((m) => m[1].split(':')))
  add('developer', (r) => r.developer.split('/'))
  add('publisher', (r) => r.publisher.split('/'))
}

export class Views {
  constructor(private db: LibraryDB) {}
  list(): BrowseState {
    const views = [
      systemView,
      ...this.db.all('select * from saved_views order by name collate nocase').map((r) => ({
        id: r.id,
        name: r.name,
        levels: JSON.parse(r.levels),
        scope: JSON.parse(r.scope),
      })),
    ]
    const last = this.db.all("select value from preferences where key='view'")[0]?.value
    return {
      views,
      active: views.find((v) => v.id === last)?.id ?? systemView.id,
      systems: this.db.systems().map((s) => ({
        id: s.id,
        name: s.name,
        category: s.arcade ? 'Arcade' : s.catalogs.length ? 'Console' : (s.category ?? 'Other'),
      })),
      folders: this.db.all('select system,status,error from folders where active=1'),
    }
  }
  change({ action, view }: { action: 'save' | 'delete' | 'activate'; view: View }) {
    const state = this.list()
    let id = view.id
    if (id && !state.views.some((v) => v.id === id)) throw Error('View no longer exists.')
    this.db.db.transaction(() => {
      if (action === 'save') {
        validateView(
          view,
          state.systems.map((s) => s.id),
        )
        if (id === 'system') throw Error('Duplicate System to customize it.')
        if (
          state.views.some(
            (v) => v.id !== id && v.name.toLowerCase() === view.name.trim().toLowerCase(),
          )
        )
          throw Error('View name already in use.')
        id ||= crypto.randomUUID()
        this.db.run(
          'insert into saved_views values(?,?,?,?) on conflict(id) do update set name=excluded.name,levels=excluded.levels,scope=excluded.scope',
          id,
          view.name.trim(),
          JSON.stringify(view.levels),
          JSON.stringify(view.scope),
        )
      } else if (action === 'delete' && id !== 'system') {
        this.db.run('delete from saved_views where id=?', id)
        id = state.active === id ? 'system' : state.active
      } else if (action !== 'activate' || !id) throw Error('Invalid view action.')
      this.db.run("insert or replace into preferences values('view',?)", id)
    })()
  }
  classify({ id, category }: { id: string; category: Category }) {
    if (
      !categories.includes(category) ||
      !this.db.systems().some((s) => s.id === id && !s.catalogs.length)
    )
      throw Error('Invalid custom system or category.')
    this.db.run('update systems set category=? where id=?', category, id)
  }
  browse({ id, path, page }: BrowseRequest) {
    const { views, systems, folders } = this.list()
    const view = views.find((v) => v.id === id)
    if (
      !view ||
      !Array.isArray(path) ||
      path.length > view.levels.length ||
      path.some((x) => x !== null && typeof x !== 'string')
    )
      throw Error('Invalid view path.')
    const scope = view.scope
    const included = systems.filter(
      (s) =>
        folders.some((f) => f.system === s.id) &&
        (Array.isArray(scope) ? scope.includes(s.id) : scope === 'All' || scope === s.category),
    )
    const next = view.levels[path.length]
    if (page === undefined && next === 'system' && !path.length) return included.map((s) => s.id)
    const args: unknown[] = included.map((s) => s.id)
    if (!args.length) return []
    const filters = [
      `g.system in (${args.map(() => '?').join(',')})`,
      `exists(select 1 from game_sources s join files f on f.id=s.file join folders d on d.id=f.folder where s.version=v.id and f.missing=0 and d.active=1)`,
    ]
    const from =
      'games g join game_versions v on v.game=g.id left join version_info i on i.version=v.id'
    // One independent join per level keeps all predicates on the same version.
    let joins = ''
    const expression = (field: FieldName, n: number) => {
      if (field === 'system') return 'g.system'
      if (field === 'year' || field === 'original')
        return field === 'year' ? 'cast(i.year as text)' : 'cast(g.year as text)'
      const alias = 'a' + n
      const table =
        field === 'region'
          ? 'version_regions'
          : field === 'language'
            ? 'version_languages'
            : 'version_fields'
      const join = path[n] == null ? 'left join' : 'join'
      joins += ` ${join} ${table} ${alias} on ${alias}.version=v.id`
      if (table === 'version_fields') {
        if (!Object.hasOwn(fields, field)) throw Error('Invalid grouping field.')
        joins += ` and ${alias}.field='${field}'`
      }
      return alias + '.' + (table === 'version_fields' ? 'value' : field)
    }
    path.forEach((key, n) => {
      filters.push(expression(view.levels[n], n) + ' is ?')
      args.push(key)
    })
    const source = () => from + joins + ' where ' + filters.join(' and ')
    if (page === undefined) {
      if (!next) return []
      const value = expression(next, path.length)
      return this.db
        .all(
          `select distinct ${value} as label from ${source()} order by label collate nocase nulls last`,
          ...args,
        )
        .map((x) => x.label)
    }
    if (!Number.isSafeInteger(page) || page < 0) throw Error('Invalid page.')
    return this.db.all(
      `select v.id,coalesce(i.title,g.title) title,g.system,v.region,v.revision,i.year from ${source()} order by title collate nocase,v.id limit ? offset ?`,
      ...args,
      pageSize + 1,
      page * pageSize,
    )
  }
}

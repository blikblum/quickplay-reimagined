import { launchSchema } from './launch'
import { migrateViews, indexVersion } from './views'
import { Database } from 'tjs:sqlite'
import { custom, presets, type Folder, type System } from '../src/library'
import { title, rows, indexCatalog, identify, type Release } from './catalog'
import { inventory, fileKey, type Item } from './inventory'

// The catalog describes known releases. Only game_sources represents ownership.
const schema = `
CREATE TABLE systems(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,extensions TEXT);
CREATE TABLE folders(id INTEGER PRIMARY KEY, system TEXT REFERENCES systems,path TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'Ready',error TEXT DEFAULT '', UNIQUE(system,path));
CREATE TABLE catalogs(source TEXT PRIMARY KEY, data TEXT);
CREATE TABLE releases(id TEXT PRIMARY KEY, catalog TEXT REFERENCES catalogs, game TEXT, year INTEGER, sha TEXT, metadata TEXT);
CREATE INDEX release_game ON releases(game);
CREATE INDEX release_hash ON releases(sha) WHERE sha <> '';
CREATE TABLE aliases(release TEXT REFERENCES releases ON DELETE CASCADE,name TEXT,normalized TEXT);
CREATE INDEX alias_key ON aliases(normalized);
CREATE TABLE genres(release TEXT REFERENCES releases ON DELETE CASCADE,value TEXT);
CREATE TABLE developers(release TEXT REFERENCES releases ON DELETE CASCADE,value TEXT);
CREATE TABLE games(id INTEGER PRIMARY KEY,system TEXT REFERENCES systems,identity TEXT,title TEXT,year INTEGER, UNIQUE(system,identity));
CREATE TABLE game_versions(id INTEGER PRIMARY KEY,game INTEGER REFERENCES games,identity TEXT,region TEXT,languages TEXT,revision TEXT,details TEXT, UNIQUE(game,identity));
CREATE TABLE version_regions(version INTEGER REFERENCES game_versions,region TEXT,PRIMARY KEY(version,region));
CREATE TABLE version_languages(version INTEGER REFERENCES game_versions,language TEXT,PRIMARY KEY(version,language));
CREATE TABLE game_redirects(previous INTEGER PRIMARY KEY REFERENCES games,current INTEGER REFERENCES games);
CREATE TABLE files(id INTEGER PRIMARY KEY,folder INTEGER REFERENCES folders,name TEXT,member TEXT,occurrence INTEGER,size INTEGER,stamp TEXT,hashes TEXT,missing INTEGER DEFAULT 0, UNIQUE(folder,name,member,occurrence));
CREATE INDEX files_folder ON files(folder,missing);
CREATE TABLE file_links(parent INTEGER REFERENCES files,child INTEGER REFERENCES files,position INTEGER,PRIMARY KEY(parent,position));
CREATE TABLE game_sources(file INTEGER PRIMARY KEY REFERENCES files,version INTEGER REFERENCES game_versions,method TEXT,release TEXT,candidates TEXT,incomplete INTEGER,evidence TEXT);
CREATE TABLE scans(id INTEGER PRIMARY KEY,folder INTEGER REFERENCES folders,status TEXT,error TEXT);
PRAGMA user_version=1;`

const indexes = `
CREATE INDEX game_year ON games(year);
CREATE INDEX by_genre ON genres(value);
CREATE INDEX by_developer ON developers(value);
CREATE INDEX genre_release ON genres(release);
CREATE INDEX developer_release ON developers(release);
CREATE INDEX alias_release ON aliases(release);
CREATE INDEX release_catalog ON releases(catalog);
PRAGMA user_version=2;`
export class LibraryDB {
  db: Database
  constructor(
    path: string,
    private readonly download: typeof fetch = fetch,
  ) {
    const db = (this.db = new Database(path))
    db.exec('PRAGMA foreign_keys=ON')
    const version = this.all('pragma user_version')[0].user_version
    if (version > 4) throw Error('This library requires a newer Quickplay version')
    db.transaction(() => {
      if (version < 1) db.exec(schema)
      if (version < 2) db.exec(indexes)
      if (version < 3) migrateViews(this)
      if (version < 4) db.exec(launchSchema)
    })()
    db.transaction(() => {
      for (const s of presets)
        this.run(
          'insert into systems(id,name,extensions) values(?,?,?) on conflict(id) do update set extensions=excluded.extensions',
          s.id,
          s.name,
          s.extensions,
        )
      db.exec(
        "update folders set status='Interrupted' where status not in ('Ready','Complete','Needs attention');update scans set status='Interrupted' where status='Running'",
      )
    })()
  }
  all(sql: string, ...args: unknown[]) {
    const stmt = this.db.prepare(sql)
    try {
      return stmt.all(...args)
    } finally {
      stmt.finalize()
    }
  }
  run(sql: string, ...args: unknown[]) {
    const stmt = this.db.prepare(sql)
    try {
      stmt.run(...args)
    } finally {
      stmt.finalize()
    }
  }
  systems(): System[] {
    return this.all('select * from systems').map(
      (s) => presets.find((p) => p.id === s.id) ?? { ...s, catalogs: [] },
    )
  }
  list() {
    const folders: Folder[] =
      this.all(`select d.*,count(f.id) files,coalesce(sum(f.missing),0) missing,
count(distinct case when f.missing=0 then v.game end) games,
count(case when f.missing=0 and s.method='unmatched' then 1 end) unmatched,
count(case when f.missing=0 and s.method='pending' then 1 end) pending
from folders d left join files f on f.folder=d.id left join game_sources s on s.file=f.id left join game_versions v on v.id=s.version where d.active=1 group by d.id`)
    return { systems: this.systems(), folders }
  }
  create(name: string, extensions: string) {
    const c = custom(name, extensions)
    if (this.all('select 1 from systems where name=?', c.name).length)
      throw Error('A system with this name already exists.')
    const id = crypto.randomUUID()
    this.run('insert into systems(id,name,extensions) values(?,?,?)', id, c.name, c.extensions)
    return id
  }
  async add(system: string, path: string) {
    const real = await tjs.realPath(path)
    return this.all(
      'insert into folders(system,path) values(?,?) on conflict(system,path) do update set active=1 returning id',
      system,
      real,
    )[0].id as number
  }
  saveCatalog(source: string, csv: string, data: Release[]) {
    this.db.transaction(() => {
      const affected = this.all(
        'select distinct v.id from game_versions v join games g on g.id=v.game join releases r on r.game=g.identity where r.catalog=? and exists(select 1 from game_sources where version=v.id)',
        source,
      )
      this.run(
        'insert into catalogs values(?,?) on conflict(source) do update set data=excluded.data',
        source,
        csv,
      )
      this.run('delete from releases where catalog=?', source)
      for (const r of data) {
        this.run(
          'insert into releases values(?,?,?,?,?,?)',
          r.id,
          source,
          r.group,
          r.year,
          r.sha,
          JSON.stringify(r),
        )
        for (const alias of new Set(r.names))
          this.run('insert into aliases values(?,?,?)', r.id, alias, title(alias))
        for (const d of r.developer.split('/').filter(Boolean))
          this.run('insert into developers values(?,?)', r.id, d.trim())
        for (const g of r.tags.match(/#genre:\S+/g) ?? [])
          for (const part of g.slice(7).split(':'))
            this.run('insert into genres values(?,?)', r.id, part)
      }
      for (const { id } of affected) indexVersion(this, id)
    })()
  }
  async catalog(source: string) {
    if (this.all('select 1 from catalogs where source=?', source).length)
      return this.all('select metadata from releases where catalog=?', source).map(
        (r) => JSON.parse(r.metadata) as Release,
      )
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 20000)
    try {
      const res = await this.download(
        'https://raw.githubusercontent.com/PigSaint/GameDataBase/main/' + source + '.csv',
        { signal: controller.signal },
      )
      if (!res.ok) throw Error('HTTP ' + res.status)
      const csv = await res.text(),
        data = rows(csv, source)
      this.saveCatalog(source, csv, data)
      return data
    } finally {
      clearTimeout(timer)
    }
  }
  async scan(id: number, notify: () => void) {
    const folder = this.all('select * from folders where active=1 and id=?', id)[0]
    if (!folder) return
    const system = this.systems().find((s) => s.id === folder.system)!
    const scan = this.all(
      "insert into scans(folder,status) values(?,'Running') returning id",
      id,
    )[0].id
    const progress = (status: string) => {
      this.run("update folders set status=?,error='' where id=?", status, id)
      notify()
    }
    const errors: string[] = []
    try {
      progress('Reading folder')
      const batch = await inventory(folder.path, system)
      errors.push(...batch.errors)
      const data: Release[] = []
      let pending = false
      for (const source of system.catalogs) {
        progress('Loading ' + source)
        try {
          data.push(...(await this.catalog(source)))
        } catch (e) {
          pending = true
          errors.push('Catalog unavailable: ' + source + ' • ' + String(e))
        }
      }
      const lookup = indexCatalog(data)
      // Never mark unseen files missing until enumeration and matching have succeeded.
      const previous = new Map(
        this.all('select * from files where folder=?', id).map((row) => [fileKey(row), row]),
      )
      const matches = new Map<Item, Awaited<ReturnType<typeof identify>>>()
      progress('Matching games')
      for (const f of batch.roots) {
        const old = previous.get(fileKey(f))
        if (old?.stamp === f.stamp && old.hashes) f.hashes = JSON.parse(old.hashes)
        try {
          matches.set(
            f,
            await identify(
              f.member || f.name,
              lookup,
              f.read ? async () => (f.hashes ??= await f.read!()) : undefined,
            ),
          )
        } catch (e) {
          errors.push(f.name + ' • ' + String(e))
          matches.set(f, await identify(f.member || f.name, lookup))
        }
        if (matches.size % 100 === 0) {
          progress('Matched ' + matches.size + ' / ' + batch.roots.length)
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      }
      this.db.transaction(() => {
        const ids = new Map<Item, number>()
        const unseen = new Map(previous)
        for (const f of batch.files) {
          const key = fileKey(f)
          unseen.delete(key)
          const file = this.all(
            `insert into files(folder,name,member,occurrence,size,stamp,hashes) values(?,?,?,?,?,?,?)
on conflict(folder,name,member,occurrence) do update set missing=0,size=excluded.size,stamp=excluded.stamp,hashes=excluded.hashes returning id`,
            id,
            f.name,
            f.member,
            f.occurrence,
            f.size,
            f.stamp,
            f.hashes ? JSON.stringify(f.hashes) : null,
          )[0].id
          ids.set(f, file)
          if (!f.incomplete) this.run('delete from file_links where parent=?', file)
          if (!matches.has(f) && !batch.failed.has(f.name))
            this.run('delete from game_sources where file=?', file)
        }
        for (const f of unseen.values())
          if (!batch.failed.has(f.name)) this.run('update files set missing=1 where id=?', f.id)
        for (const f of batch.files)
          f.parts.forEach((part, pos) =>
            this.run(
              'insert or replace into file_links values(?,?,?)',
              ids.get(f),
              ids.get(part),
              f.positions?.[pos] ?? pos,
            ),
          )
        for (const [f, m] of matches) {
          const file = ids.get(f)!
          if (this.saveMatch(file, f, m, system, lookup.years, pending))
            errors.push('Review emulator choice after rematching ' + f.name)
        }
      })()
    } catch (err) {
      errors.push(String(err))
    }
    const status = errors.length ? 'Needs attention' : 'Complete'
    const error = errors.slice(0, 4).join('\n')
    this.run('update scans set status=?,error=? where id=?', status, error, scan)
    this.run('update folders set status=?,error=? where id=?', status, error, id)
    notify()
  }

  private saveMatch(
    file: number,
    f: Item,
    m: Awaited<ReturnType<typeof identify>>,
    system: System,
    years: Map<string, number>,
    pending: boolean,
  ) {
    const { group, release: r, info } = m
    const old = this.all(
      'select v.game,v.id,g.identity from game_sources s join game_versions v on v.id=s.version join games g on g.id=v.game where s.file=?',
      file,
    )[0]
    const identity = group ?? 'file:' + file
    const year = group ? (years.get(group) ?? null) : null
    if (group && old?.identity === 'file:' + file)
      this.run(
        'update or ignore games set identity=?,title=?,year=? where id=?',
        identity,
        r?.names[0] ?? info.base,
        year,
        old.game,
      )
    const game = this.all(
      'insert into games(system,identity,title,year) values(?,?,?,?) on conflict(system,identity) do update set year=excluded.year returning id',
      system.id,
      identity,
      r?.names[0] ?? info.base,
      year,
    )[0].id
    if (group && old?.identity === 'file:' + file && old.game !== game)
      this.run('insert or replace into game_redirects values(?,?)', old.game, game)
    const region = m.region || info.region || null
    const languages = m.languages || info.languages || null
    const rev = m.revision || info.revision || null
    const versionKey = r ? 'release:' + r.id : 'file:' + file
    if (old && old.game === game)
      this.run(
        'update or ignore game_versions set identity=? where id=? and identity=?',
        versionKey,
        old.id,
        'file:' + file,
      )
    const version = this.all(
      `insert into game_versions(game,identity,region,languages,revision,details) values(?,?,?,?,?,?)
on conflict(game,identity) do update set details=excluded.details,region=excluded.region,languages=excluded.languages,revision=excluded.revision returning id`,
      game,
      versionKey,
      region,
      languages,
      rev,
      JSON.stringify({ info, tags: r?.tags }),
    )[0].id
    this.run('delete from version_regions where version=?', version)
    this.run('delete from version_languages where version=?', version)
    for (const part of region?.split(/[,/:]/) ?? [])
      this.run('insert or ignore into version_regions values(?,?)', version, part.trim())
    for (const part of languages?.split(/[,/:]/) ?? [])
      this.run(
        'insert or ignore into version_languages values(?,?)',
        version,
        part.trim().toLowerCase(),
      )
    this.run(
      'insert or replace into game_sources values(?,?,?,?,?,?,?)',
      file,
      version,
      pending && !group ? 'pending' : m.method,
      r?.id ?? null,
      JSON.stringify(m.candidates),
      Number(f.incomplete || f.parts.some((p) => p.incomplete)),
      JSON.stringify(info),
    )
    indexVersion(this, version)
    return (
      old &&
      old.id !== version &&
      this.all('select 1 from version_overrides where version=?', old.id).length
    )
  }
}

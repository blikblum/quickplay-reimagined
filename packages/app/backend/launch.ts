import type { LibraryDB } from './library'
import type { Associations, LaunchRequest, Options, Choice, SystemSetup } from '../src/launch'
import type { ProcessSpec } from './session'

export const launchSchema = `
create table emulator_installations(id integer primary key,adapter text not null unique,settings text not null);
create table launch_profiles(id integer primary key,installation integer not null references emulator_installations,choice text not null,label text not null,available integer not null,unique(installation,choice));
create table system_profiles(system text references systems,profile integer references launch_profiles,is_default integer not null default 0,primary key(system,profile));
create unique index system_default on system_profiles(system) where is_default=1;
create table version_overrides(version integer primary key references game_versions,system text not null,profile integer not null,foreign key(system,profile) references system_profiles);
pragma user_version=4;`

export type Adapter = {
  prepare(settings: unknown, key: string, file: string): Promise<ProcessSpec>
}
export class Launcher {
  constructor(
    private db: LibraryDB,
    private adapters: Record<string, Adapter>,
  ) {}
  save(adapter: string, settings: object, choices: Choice[]) {
    const db = this.db
    db.db.transaction(() => {
      if (!Object.hasOwn(this.adapters, adapter)) throw Error('Unknown adapter.')
      const id = db.all(
        'insert into emulator_installations(adapter,settings) values(?,?) on conflict(adapter) do update set settings=excluded.settings returning id',
        adapter,
        JSON.stringify(settings),
      )[0].id
      db.run('update launch_profiles set available=0 where installation=?', id)
      for (const { key, label, systems } of choices) {
        const profile = db.all(
          'insert into launch_profiles(installation,choice,label,available) values(?,?,?,1) on conflict(installation,choice) do update set label=excluded.label,available=1 returning id',
          id,
          key,
          label,
        )[0].id
        for (const link of db.all('select system from system_profiles where profile=?', profile)) {
          if (!systems.includes(link.system)) this.unlink(link.system, profile)
        }
        for (const system of systems)
          db.run(
            'insert or ignore into system_profiles(system,profile) values(?,?)',
            system,
            profile,
          )
      }
    })()
  }
  setup(system: string): SystemSetup {
    const db = this.db
    const links = db.all('select * from system_profiles where system=?', system)
    return {
      system,
      profiles: db.all('select id,label,available from launch_profiles order by label'),
      ids: links.map((x) => x.profile),
      defaultId: links.find((x) => x.is_default)?.profile,
    }
  }
  private unlink(system: string, profile: number) {
    const db = this.db
    if (
      db.all('select 1 from version_overrides where system=? and profile=?', system, profile).length
    )
      throw Error('Clear version overrides for this profile before removing it.')
    db.run('delete from system_profiles where system=? and profile=?', system, profile)
  }
  associate({ system, ids, defaultId }: Associations) {
    const db = this.db
    if (
      !Array.isArray(ids) ||
      !ids.every(Number.isSafeInteger) ||
      (defaultId != null && !ids.includes(defaultId))
    )
      throw Error('Invalid profile selection.')
    db.db.transaction(() => {
      db.run('update system_profiles set is_default=0 where system=?', system)
      for (const { profile } of db.all(
        'select profile from system_profiles where system=?',
        system,
      )) {
        if (!ids.includes(profile)) this.unlink(system, profile)
      }
      for (const id of ids)
        db.run(
          'insert into system_profiles values(?,?,?) on conflict(system,profile) do update set is_default=excluded.is_default',
          system,
          id,
          Number(id === defaultId),
        )
    })()
  }
  private version(id: number) {
    if (!Number.isSafeInteger(id)) throw Error('Invalid version.')
    const row = this.db.all(
      'select g.system,o.profile from game_versions v join games g on g.id=v.game left join version_overrides o on o.version=v.id where v.id=?',
      id,
    )[0]
    if (!row) throw Error('Version no longer available. Refresh the library.')
    return row
  }
  options(id: number): Options {
    const row = this.version(id)
    const profiles = this.db.all(
      'select p.id,p.label,p.available,s.is_default from system_profiles s join launch_profiles p on p.id=s.profile where s.system=? order by p.label',
      row.system,
    )
    return {
      profiles,
      defaultId: profiles.find((p) => p.is_default)?.id,
      overrideId: row.profile ?? undefined,
    }
  }
  override(id: number, profile: number | null) {
    const { system } = this.version(id)
    if (profile === null) this.db.run('delete from version_overrides where version=?', id)
    else {
      if (!this.options(id).profiles.some((p) => p.id === profile && p.available))
        throw Error('Choose an installed profile for this system.')
      this.db.run(
        'insert into version_overrides values(?,?,?) on conflict(version) do update set profile=excluded.profile',
        id,
        system,
        profile,
      )
    }
  }
  // Follow CUE and playlist links, but open arcade archives only as whole files.
  private async source(id: number) {
    const db = this.db
    const sql = `select f.id,d.path,f.name,f.member,s.incomplete from game_sources s join files f on s.file=f.id join folders d on d.id=f.folder
 where s.version=? and d.active=1 and f.missing=0 order by d.id,f.id`
    let reason = 'Game unavailable. Reconnect the folder or rescan.'
    for (const row of db.all(sql, id)) {
      if (row.member) {
        reason = 'Unpack this ROM from its ZIP and rescan the folder.'
        continue
      }
      if (row.incomplete) {
        reason = 'Incomplete disc set. Restore missing tracks and rescan.'
        continue
      }
      const parts = db.all(
        `with recursive parts(id) as (select ? union select child from file_links join parts on parent=parts.id)
 select name,missing from files join parts using(id) where member=''`,
        row.id,
      )
      let missing = false
      for (const part of parts) {
        try {
          if (part.missing || !(await tjs.stat(row.path + '/' + part.name)).isFile) throw Error()
          const handle = await tjs.open(row.path + '/' + part.name, 'r')
          await handle.close()
        } catch {
          reason = 'Cannot read ' + part.name + '. Check the folder and rescan.'
          missing = true
          break
        }
      }
      if (!missing) return { file: row.path + '/' + row.name, id: row.id }
    }
    throw Error(reason)
  }
  async prepare({ versionId, profileId }: LaunchRequest) {
    const options = this.options(versionId)
    const id = profileId ?? options.overrideId ?? options.defaultId
    if (id == null) throw Error('Choose a default emulator in Systems or use Run With.')
    if (!options.profiles.some((p) => p.id === id && p.available))
      throw Error('Profile unavailable. Use Run With or check Systems.')
    const profile = this.db.all(
      'select i.adapter,i.settings,p.choice from launch_profiles p join emulator_installations i on i.id=p.installation where p.id=?',
      id,
    )[0]
    if (!Object.hasOwn(this.adapters, profile.adapter))
      throw Error('Emulator unavailable. Choose another profile.')
    const source = await this.source(versionId)
    const spec = await this.adapters[profile.adapter].prepare(
      JSON.parse(profile.settings),
      profile.choice,
      source.file,
    )
    if (
      !this.db.all(
        'select 1 from game_sources s join files f on f.id=s.file join folders d on d.id=f.folder where s.file=? and s.version=? and d.active=1 and f.missing=0 and s.incomplete=0',
        source.id,
        versionId,
      ).length
    )
      throw Error('Library changed. Select the game again.')
    return spec
  }
}

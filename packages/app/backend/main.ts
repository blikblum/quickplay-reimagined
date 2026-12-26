import { launchApi } from './launch-api'
export { onBeforeQuit } from './launch-api'
import { Views } from './views'
import type { BrowseRequest } from '../src/views'
import { LibraryDB } from './library'
let ready: Promise<LibraryDB> | undefined
function library(app: TinyApp) {
  return (ready ??= app.paths().then((paths) => new LibraryDB(paths.data + '/library.sqlite')))
}
export async function init(app: TinyApp) {
  await library(app)
}
let queue = Promise.resolve()
const scheduled = new Set<number>()
function schedule(db: LibraryDB, id: number, app: TinyApp) {
  if (scheduled.has(id)) return
  scheduled.add(id)
  db.run("update folders set status='Queued' where id=?", id)
  const notify = () => app.push('libraryChanged', {})
  queue = queue
    .then(() => db.scan(id, () => app.push('libraryChanged', { progress: true })))
    .catch((e) => {
      db.run("update folders set status='Needs attention',error=? where id=?", String(e), id)
    })
    .finally(() => {
      scheduled.delete(id)
      notify()
    })
}
export const api = {
  ...launchApi(library),
  async viewState(_: unknown, app: TinyApp) {
    return new Views(await library(app)).list()
  },
  async browse(data: BrowseRequest, app: TinyApp) {
    return new Views(await library(app)).browse(data)
  },
  async changeView(data: Parameters<Views['change']>[0], app: TinyApp) {
    new Views(await library(app)).change(data)
  },
  async classify(data: Parameters<Views['classify']>[0], app: TinyApp) {
    new Views(await library(app)).classify(data)
  },
  async listSystems(_: unknown, app: TinyApp) {
    return (await library(app)).list()
  },
  async createSystem({ name, extensions }: { name: string; extensions: string }, app: TinyApp) {
    return (await library(app)).create(name, extensions)
  },
  async addFolder({ system }: { system: string }, app: TinyApp) {
    const path = await app.dialog.pickFolder()
    if (!path) return
    const db = await library(app)
    const id = await db.add(system, path)
    schedule(db, id, app)
    return id
  },
  async rescan({ id }: { id: number }, app: TinyApp) {
    schedule(await library(app), id, app)
  },
  async removeFolder({ id }: { id: number }, app: TinyApp) {
    if (scheduled.has(id)) throw Error('Wait for this scan to finish.')
    const db = await library(app)
    db.run('update folders set active=0 where id=?', id)
  },
}

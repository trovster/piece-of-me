import type { Puzzle } from './sim/Table.ts'

export interface Saved {
  id: string
  /** One of ours, or else the photo is stored separately, so that a move doesn't write it again. */
  sample?: string
  puzzle: Puzzle
  /** A small picture of the board so far. */
  picture: string
  updated: number
}

/** Whatever the browser won't store lasts until the page is closed, and is newer than any stored copy. */
const spare = { puzzles: new Map<string, unknown>(), photos: new Map<string, unknown>() }
type Shelf = keyof typeof spare
/** Whether everything is really being kept. */
export let keeping = true

const database = new Promise<IDBDatabase>((done, failed) => {
  const request = indexedDB.open('piece-of-me', 1)
  request.onupgradeneeded = () => { request.result.createObjectStore('puzzles'); request.result.createObjectStore('photos') }
  request.onsuccess = () => done(request.result)
  request.onerror = () => failed(request.error)
}).catch(() => { keeping = false; return null })

async function ask<T>(shelf: Shelf, write: boolean, run: (store: IDBObjectStore) => IDBRequest<T>, otherwise: (map: Map<string, unknown>) => unknown): Promise<T> {
  const db = await database
  if (!db) return otherwise(spare[shelf]) as T
  return new Promise((done, failed) => {
    const work = db.transaction(shelf, write ? 'readwrite' : 'readonly'), request = run(work.objectStore(shelf))
    work.oncomplete = () => done(request.result)
    work.onerror = work.onabort = () => failed(work.error ?? request.error)
  })
}
const put = async (shelf: Shelf, id: string, value: unknown) => {
  // A full disk mustn't stop the game, or bring back an older copy of it.
  try { await ask(shelf, true, (s) => s.put(value, id), (m) => m.set(id, value)); if (await database) spare[shelf].delete(id) } catch (error) { console.warn(error); spare[shelf].set(id, value) }
  keeping = !spare.puzzles.size && !spare.photos.size
}

export const save = (saved: Saved) => put('puzzles', saved.id, saved)
export const savePhoto = (id: string, photo: ArrayBuffer) => put('photos', id, photo)
export const load = async (id: string) => spare.puzzles.get(id) as Saved | undefined ?? ask<Saved | undefined>('puzzles', false, (s) => s.get(id), (m) => m.get(id))
export const loadPhotoOf = async (id: string) => spare.photos.get(id) as ArrayBuffer | undefined ?? ask<ArrayBuffer | undefined>('photos', false, (s) => s.get(id), (m) => m.get(id))
/** Unfinished puzzles first, then the latest. */
export async function shelf() {
  const stored = await ask<Saved[]>('puzzles', false, (s) => s.getAll(), () => [])
  const all = [...stored.filter((s) => !spare.puzzles.has(s.id)), ...spare.puzzles.values() as Iterable<Saved>]
  const done = (s: Saved) => Number(!s.puzzle.loose.length)
  return all.sort((a, b) => done(a) - done(b) || b.updated - a.updated)
}
export async function remove(id: string) {
  spare.puzzles.delete(id); spare.photos.delete(id)
  await Promise.all([ask('puzzles', true, (s) => s.delete(id), (m) => m.delete(id)), ask('photos', true, (s) => s.delete(id), (m) => m.delete(id))])
}

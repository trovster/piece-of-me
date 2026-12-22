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

/** Used when the browser won't store anything: the puzzles last until the page is closed. */
const spare = { puzzles: new Map<string, unknown>(), photos: new Map<string, unknown>() }
type Shelf = keyof typeof spare
/** Whether puzzles are really being kept. */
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
  // A full disk mustn't stop the game.
  try { await ask(shelf, true, (s) => s.put(value, id), (m) => m.set(id, value)); keeping = !!(await database); return true } catch (error) { console.warn(error); keeping = false; return false }
}

export const save = (saved: Saved) => put('puzzles', saved.id, saved)
export const savePhoto = (id: string, photo: ArrayBuffer) => put('photos', id, photo)
export const load = (id: string) => ask<Saved | undefined>('puzzles', false, (s) => s.get(id), (m) => m.get(id))
export const loadPhotoOf = (id: string) => ask<ArrayBuffer | undefined>('photos', false, (s) => s.get(id), (m) => m.get(id))
/** Unfinished puzzles first, then the latest. */
export async function shelf() {
  const all = await ask<Saved[]>('puzzles', false, (s) => s.getAll(), (m) => [...m.values()])
  const done = (s: Saved) => Number(!s.puzzle.loose.length)
  return all.sort((a, b) => done(a) - done(b) || b.updated - a.updated)
}
export async function remove(id: string) {
  await Promise.all([ask('puzzles', true, (s) => s.delete(id), (m) => m.delete(id)), ask('photos', true, (s) => s.delete(id), (m) => m.delete(id))])
}

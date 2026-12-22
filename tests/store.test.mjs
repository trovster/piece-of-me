import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

// As much of IndexedDB as the store uses, with a disk that can fill up.
let full = false
const disk = { puzzles: new Map(), photos: new Map() }, later = (object, event) => setTimeout(() => object[event]?.())
globalThis.indexedDB = { open() {
  const db = { transaction(name) {
    const work = {}, map = disk[name], answer = (result) => ({ result })
    later(work, 'oncomplete')
    return Object.assign(work, { objectStore: () => ({
      put(value, id) { if (full) throw new Error('full'); map.set(id, structuredClone(value)); return answer() },
      get: (id) => answer(structuredClone(map.get(id))), getAll: () => answer(structuredClone([...map.values()])), delete: (id) => answer(map.delete(id)),
    }) })
  } }, request = { result: db }
  later(request, 'onsuccess')
  return request
} }
const { server, result: [store] } = await modules(['store'])
after(() => server.close())
const saved = (id, loose, updated) => ({ id, puzzle: { loose }, picture: '', updated })

test('a full disk never brings back an older copy of a puzzle', async () => {
  await store.save(saved('a', [1, 2], 1)); await store.save(saved('b', [1], 2))
  assert.equal(store.keeping, true)
  full = true
  await store.save(saved('a', [], 3)); await store.savePhoto('a', new ArrayBuffer(4))
  assert.equal(store.keeping, false)
  assert.deepEqual(disk.puzzles.get('a').puzzle.loose, [1, 2])
  assert.deepEqual((await store.load('a')).puzzle.loose, [])
  assert.equal((await store.loadPhotoOf('a')).byteLength, 4)
  assert.deepEqual((await store.shelf()).map((s) => [s.id, s.puzzle.loose.length]), [['b', 1], ['a', 0]])
})
test('it is stored once there is room, and nothing counts as kept until the photo is too', async () => {
  full = false
  await store.save(saved('a', [], 4))
  assert.deepEqual(disk.puzzles.get('a').puzzle.loose, [])
  assert.equal(store.keeping, false)
  await store.savePhoto('a', new ArrayBuffer(4))
  assert.equal(store.keeping, true)
})
test('deleting removes both copies', async () => {
  full = true; await store.save(saved('a', [], 5)); full = false
  await store.remove('a')
  assert.equal(await store.load('a'), undefined)
  assert.deepEqual((await store.shelf()).map((s) => s.id), ['b'])
})

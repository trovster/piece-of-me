import { trim } from './sim/Cut.ts'
import { canvas } from './game/Pieces.ts'

/** The long side of a photo once it is in the game, in pixels. */
const LONG = 2048, SHORTEST = 120

export const SAMPLES = [
  { id: 'piccadilly-circus', name: 'Piccadilly Circus', alt: 'A red, white and blue Underground sign on cream tiles' },
  { id: 'reindeer-drive', name: 'Reindeer Drive', alt: 'A candle lantern and a wooden sign on a snowy tree at dusk' },
  { id: 'the-gherkin', name: 'The Gherkin', alt: 'London’s glass towers against a blue sky' },
  { id: 'church-in-the-trees', name: 'Church in the Trees', alt: 'A small stone church in a clearing, seen from above' },
] as const
export const sampleUrl = (id: string, small = false) => `${import.meta.env.BASE_URL}assets/samples/${id}${small ? '-small' : ''}.webp`

/** Something about the picture, rather than the game, is wrong. The message is for the player. */
export class PhotoError extends Error {}

/** Draws a picture upright, trimmed and no bigger than it needs to be. Browsers turn an <img> the right way up themselves. */
async function draw(url: string) {
  const img = new Image()
  img.src = url
  try { await img.decode() } catch { throw new PhotoError('That picture won’t open here. Try a JPEG or PNG.') }
  const { naturalWidth: w, naturalHeight: h } = img
  if (Math.min(w, h) < SHORTEST) throw new PhotoError('That picture is too small to cut up. Try a bigger one.')
  const from = trim(w, h), scale = Math.min(1, LONG / Math.max(from.w, from.h)), c = canvas(from.w * scale, from.h * scale), g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) // in case it is see-through
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, from.x, from.y, from.w, from.h, 0, 0, c.width, c.height)
  return c
}
export const loadSample = (id: string) => draw(sampleUrl(id))
export async function loadPhoto(photo: Blob) {
  const url = URL.createObjectURL(photo)
  try { return await draw(url) } finally { URL.revokeObjectURL(url) }
}
/** For the shelf. It has to be JPEG: Safari can't write WebP, and gives a much bigger PNG instead. */
export async function pack(photo: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((done) => photo.toBlob(done, 'image/jpeg', 0.86))
  if (!blob) throw new Error('The photo could not be saved')
  return blob.arrayBuffer()
}

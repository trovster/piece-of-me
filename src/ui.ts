import { Game } from './game/Game.ts'
import { Input } from './game/Input.ts'
import { Sound, readMuted, saveMuted } from './game/Sound.ts'
import { Haptics } from './Haptics.ts'
import { PhotoError, SAMPLES, loadPhoto, loadSample, pack, sampleUrl } from './photo.ts'
import { LEVELS, cut, gridFor } from './sim/Cut.ts'
import type { Level } from './sim/Cut.ts'
import { MODES, deal, place } from './sim/Table.ts'
import type { Mode } from './sim/Table.ts'
import { keeping, load, loadPhotoOf, remove, save, savePhoto, shelf } from './store.ts'
import type { Saved } from './store.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const UNSAVED = 'This browser won’t let us save, so finish it in one go.'
const HOW: Record<Mode, [name: string, what: string]> = {
  easy: ['Easy', 'Every piece is face up and the right way round.'],
  medium: ['Medium', 'They land in a pile, and some are face down.'],
  hard: ['Hard', 'A pile, some face down, and all of them turned.'],
}
const coarse = matchMedia('(pointer: coarse)'), newSeed = () => Math.floor(Math.random() * 2 ** 31)
const nameOf = (level: Level) => LEVELS.find((l) => l.pieces === level)!.name

/** The screens, and moving between them. Each has its own address, so the browser's Back button works. */
export class UI {
  readonly game: Game
  private app = $('#app')
  private muted = readMuted()
  private photo: HTMLCanvasElement | null = null
  private sample: string | undefined
  private level: Level = 20
  private mode: Mode = 'easy'
  private seed = newSeed()
  private saved: Saved | null = null
  private toasting = 0
  private picturing = 0

  constructor(ready: () => void) {
    const canvas = $<HTMLCanvasElement>('#table')
    this.game = new Game(canvas, $('#area'), new Haptics($('#cloth')), {
      changed: () => this.keep(),
      placed: () => { this.count(); $('#toast').classList.remove('on'); clearTimeout(this.picturing); this.picturing = window.setTimeout(() => this.keep(true), 500) },
      finished: () => this.show('done'),
      say: (text) => { $('#live').textContent = text },
    }, () => { ready(); this.app.classList.toggle('zoomed', this.game.zoomed) })
    new Input(canvas, $('#cloth'), this.game, () => this.mute(), () => $('#leave').focus())

    // iOS only lets sound start inside a touch.
    const wake = () => {
      try { this.game.sound ??= new Sound(this.muted) } catch { /* No sound here. */ }
      this.game.sound?.setActive(true)
    }
    for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, wake, { capture: true })
    document.addEventListener('visibilitychange', () => { this.game.sound?.setActive(!document.hidden); if (document.hidden && this.saved) this.keep(true) })
    $('#mute').onclick = () => this.mute()
    this.mute(this.muted)

    $('#samples').append(...SAMPLES.map((s) => {
      const b = document.createElement('button'), img = new Image(360, 480), name = document.createElement('span')
      b.type = 'button'; img.src = sampleUrl(s.id, true); img.alt = s.alt; name.className = 'name'; name.textContent = s.name
      b.append(img, name)
      b.onclick = () => void this.choose(() => loadSample(s.id), s.id)
      return b
    }))
    const file = $<HTMLInputElement>('#file'), take = (f: File | null | undefined) => { if (f) void this.choose(() => loadPhoto(f)) }
    file.onchange = () => { take(file.files?.[0]); file.value = '' }
    addEventListener('dragover', (e) => e.preventDefault())
    addEventListener('drop', (e) => { e.preventDefault(); if (this.choosing) take(e.dataTransfer?.files[0]) })
    addEventListener('paste', (e) => { if (this.choosing) take(e.clipboardData?.files[0]) })

    const option = (group: string, value: string, name: string, extra = '') => {
      const l = document.createElement('label')
      l.innerHTML = `<input type="radio" name="${group}" value="${value}"><span class="name">${name}</span>${extra}`
      return l
    }
    $('#levels').append(...LEVELS.map((l) => option('level', String(l.pieces), l.name, '<span class="number"></span>')))
    $('#modes div').append(...MODES.map((m) => option('mode', m, HOW[m][0])))
    const form = $<HTMLFormElement>('#setup form')
    form.onchange = () => { const data = new FormData(form); this.level = Number(data.get('level')) as Level; this.mode = data.get('mode') as Mode; this.preview() }
    form.onsubmit = (e) => { e.preventDefault(); void this.start() }
    new ResizeObserver(() => { if (this.screen === 'setup') this.preview() }).observe($('#setup'))
    $('#cancel').onclick = $('#leave').onclick = $('#new').onclick = () => this.go('')
    $('#again').onclick = () => { this.seed = newSeed(); this.go('setup') }
    $('#whole').onclick = () => { this.game.whole(); $('#table').focus({ preventScroll: true }) }
    // In a tab on an iPhone or iPad. The game on the Home Screen keeps its puzzles, but starts with none.
    $('#keep').hidden = !('standalone' in navigator && !navigator.standalone && navigator.maxTouchPoints > 1)
    addEventListener('hashchange', () => void this.route())
  }

  private get screen() { return this.app.dataset.screen! }
  private get choosing() { return this.screen === 'home' || this.screen === 'setup' }
  private show(screen: string) { this.app.dataset.screen = screen; if (screen !== 'play') $('#toast').classList.remove('on') }
  private go(hash: string) { if (location.hash.slice(1) === hash) void this.route(); else location.hash = hash }
  toast(text: string, seconds = 4, start = false) {
    const el = $('#toast')
    el.textContent = text; el.classList.add('on'); el.classList.toggle('start', start)
    clearTimeout(this.toasting)
    this.toasting = window.setTimeout(() => el.classList.remove('on'), seconds * 1000)
  }
  private mute(to = !this.muted) {
    this.muted = to
    saveMuted(to); this.game.sound?.setMuted(to)
    $('#mute').setAttribute('aria-pressed', String(to))
  }

  /** Shows whatever the address says. */
  async route() {
    const hash = location.hash.slice(1)
    if (this.saved && hash !== this.saved.id) { await this.keep(true); this.saved = null }
    if (hash === 'setup' && this.photo) {
      this.game.close(); this.show('setup'); this.preview()
      return
    }
    if (hash && hash !== 'setup') {
      if (this.saved?.id === hash) return // just dealt
      try {
        const saved = await load(hash), bytes = saved && !saved.sample ? await loadPhotoOf(hash) : undefined
        if (saved && (saved.sample || bytes)) {
          this.photo = saved.sample ? await loadSample(saved.sample) : await loadPhoto(new Blob([bytes!], { type: 'image/jpeg' }))
          this.sample = saved.sample; this.level = saved.puzzle.level; this.mode = saved.puzzle.mode
          if (location.hash.slice(1) !== hash) return // gone somewhere else meanwhile
          this.saved = saved
          this.play(false)
          return
        }
      } catch (error) { console.error(error) }
      this.toast('That puzzle isn’t here any more.')
    }
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
    this.game.close()
    await this.stock()
    this.show('home')
  }

  /** Opens a photo, then asks how it should be cut. */
  private async choose(open: () => Promise<HTMLCanvasElement>, sample?: string) {
    try {
      this.photo = await open(); this.sample = sample; this.seed = newSeed()
      this.go('setup')
    } catch (error) {
      if (!(error instanceof PhotoError)) console.error(error)
      this.toast(error instanceof PhotoError ? error.message : 'That didn’t work. Please try again.', 6)
    }
  }
  private get aspect() { return this.photo!.width / this.photo!.height }
  /** The photo with the real cut drawn on it, and the real number of pieces. */
  private preview() {
    const { photo, aspect } = this
    if (!photo) return
    for (const [group, value] of [['level', this.level], ['mode', this.mode]]) $<HTMLInputElement>(`#setup input[name=${group}][value='${value}']`).checked = true
    document.querySelectorAll('#levels .number').forEach((el, i) => { const { cols, rows } = gridFor(LEVELS[i]!.pieces, aspect); el.textContent = `${cols * rows} pieces` })
    $('#modes p').textContent = HOW[this.mode][1]
    const wide = innerWidth > innerHeight && innerWidth >= 640, room = $('#setup').clientWidth
    const w = wide ? Math.min(460, room * 0.42) : Math.min(400, room - 60), h = wide ? innerHeight * 0.78 : Math.max(104, innerHeight - 510)
    const k = Math.min(w / photo.width, h / photo.height), el = $<HTMLCanvasElement>('#preview'), g = el.getContext('2d')!, dpr = Math.min(3, devicePixelRatio)
    el.width = photo.width * k * dpr; el.height = photo.height * k * dpr; el.style.width = `${photo.width * k + 12}px`
    el.setAttribute('aria-label', `The photo, cut into ${nameOf(this.level)}`)
    g.imageSmoothingQuality = 'high'; g.drawImage(photo, 0, 0, el.width, el.height)
    const c = cut(this.seed, this.level, aspect), s = el.width / c.w
    g.lineJoin = 'round'
    for (const [colour, width, off] of [['rgb(255 255 255 / 0.5)', 1, 0.7], ['rgb(30 10 24 / 0.75)', 1.1, 0]] as const) {
      g.strokeStyle = colour; g.lineWidth = (width * dpr) / s
      c.outlines.forEach((o, i) => {
        g.setTransform(s, 0, 0, s, ((i % c.cols) + 0.5) * c.pw * s + off * dpr, (Math.floor(i / c.cols) + 0.5) * c.ph * s + off * dpr)
        g.beginPath(); g.moveTo(o[0]!, o[1]!)
        for (let k = 2; k < o.length; k += 6) g.bezierCurveTo(o[k]!, o[k + 1]!, o[k + 2]!, o[k + 3]!, o[k + 4]!, o[k + 5]!)
        g.stroke()
      })
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
  }

  /** Deals a new puzzle. `placed` starts it part done, for pictures and testing. */
  private async start(placed = 0) {
    const { photo, sample, level, mode, seed, aspect } = this
    if (!photo) return
    const id = crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), 'j')
    this.show('play') // so that the space for the table can be measured
    const c = cut(seed, level, aspect), puzzle = deal(c, level, mode, seed, aspect, this.game.shape)
    for (const i of [...puzzle.pieces.keys()].slice(0, Math.min(puzzle.pieces.length - 1, Math.round(placed * puzzle.pieces.length)))) place(puzzle, c, i)
    this.saved = { id, sample, puzzle, picture: '', updated: Date.now() }
    history.replaceState(null, '', `#${id}`)
    this.play(!placed)
    void navigator.storage?.persist?.()
    if (!sample) await pack(photo).then((bytes) => savePhoto(id, bytes)).catch(console.warn)
    await this.keep(true)
    if (!keeping) this.toast(UNSAVED, 7)
  }
  private play(fresh: boolean) {
    const { puzzle } = this.saved!, done = !puzzle.loose.length
    this.show(done ? 'done' : 'play')
    $('#well').textContent = `${nameOf(puzzle.level)}: done.`
    this.game.open(puzzle, this.photo!, fresh)
    this.count()
    $('#table').focus({ preventScroll: true })
    if (!fresh) return
    const tap = coarse.matches ? 'Tap' : 'Click'
    const how = { easy: 'Drag the pieces onto the board.', medium: `${tap} a face-down piece to turn it over.`, hard: `${tap} a piece to turn it. Or hold it and ${coarse.matches ? 'twist with a second finger' : 'scroll'}.` }[puzzle.mode]
    this.toast(puzzle.level === 200 ? `${how} ${coarse.matches ? 'Pinch' : 'Scroll'} to zoom in.` : how, 7, true)
  }
  private count() {
    const { pieces, loose } = this.saved!.puzzle
    $('#count').textContent = `${pieces.length - loose.length} of ${pieces.length}`
  }
  /** Saves the puzzle, and its picture for the shelf if asked. */
  private async keep(picture = false) {
    const { saved } = this
    if (!saved) return
    clearTimeout(picture ? this.picturing : undefined)
    if (picture) saved.picture = this.game.picture() || saved.picture
    saved.updated = Date.now()
    const kept = keeping
    await save(saved)
    if (kept && !keeping) this.toast(UNSAVED, 7)
  }

  /** Puts the saved puzzles on the shelf. */
  private async stock() {
    const all = await shelf().catch(() => []), list = $('#shelf ul')
    $('#shelf').hidden = !all.length
    list.replaceChildren(...all.map(({ id, picture, puzzle }) => {
      const li = document.createElement('li'), n = puzzle.pieces.length, placed = n - puzzle.loose.length
      li.innerHTML = '<button class="open" type="button"><img alt=""><span class="name"></span><small></small></button><button class="delete" type="button"><span>✕</span></button>'
      const [open, bin] = li.querySelectorAll('button') as unknown as [HTMLButtonElement, HTMLButtonElement]
      if (picture) li.querySelector('img')!.src = picture
      li.querySelector('.name')!.textContent = nameOf(puzzle.level)
      li.querySelector('small')!.textContent = `${HOW[puzzle.mode][0]}, ${placed === n ? 'finished' : `${placed} of ${n}`}`
      open.onclick = () => this.go(id)
      bin.setAttribute('aria-label', `Delete ${nameOf(puzzle.level)}`)
      let sure = 0
      bin.onclick = async () => {
        if (!sure) {
          bin.firstElementChild!.textContent = 'Sure?'
          sure = window.setTimeout(() => { sure = 0; bin.firstElementChild!.textContent = '✕' }, 3000)
          return
        }
        clearTimeout(sure)
        await remove(id)
        await this.stock()
      }
      return li
    }))
  }

  /** ?photo=2&level=200&mode=hard&seed=7&placed=0.9 goes straight to a puzzle. */
  async quick(params: URLSearchParams) {
    const wanted = SAMPLES[Number(params.get('photo') ?? 2) - 1] ?? SAMPLES[1], level = Number(params.get('level')), mode = params.get('mode')
    this.photo = await loadSample(wanted.id); this.sample = wanted.id
    this.level = LEVELS.find((l) => l.pieces === level)?.pieces ?? 20
    this.mode = MODES.find((m) => m === mode) ?? 'easy'
    this.seed = Number(params.get('seed')) || newSeed()
    await this.start(Number(params.get('placed')) || 0)
  }
}

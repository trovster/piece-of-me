const KEY = 'piece-of-me:muted', LOUD = 0.9
export function readMuted() { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
export function saveMuted(muted: boolean) { try { localStorage.setItem(KEY, muted ? '1' : '0') } catch { /* Storage may be disabled. */ } }
const mix = (a: number, b: number, t: number) => a + (b - a) * t, about = (v: number, by = 0.08) => v * (1 + (Math.random() * 2 - 1) * by)

/** Card on felt, all synthesised. `heft` is how heavy the piece is, from 0 to 1. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  private noise: AudioBuffer

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -4; limit.knee.value = 0; limit.ratio.value = 12
    this.master.connect(limit).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.03) }
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  /** A short burst of filtered noise. */
  private puff(type: BiquadFilterType, frequency: number, q: number, level: number, length: number, delay = 0, attack = 0.001) {
    const { ctx } = this, t = ctx.currentTime + delay, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.noise; filter.type = type; filter.frequency.value = about(frequency); filter.Q.value = q
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + attack); gain.gain.exponentialRampToValueAtTime(level * 0.004, t + attack + length)
    source.connect(filter).connect(gain).connect(this.master)
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(t, Math.random() * 0.8, attack + length + 0.02)
  }
  /** A tone that dies away, falling from one pitch to another. */
  private tone(from: number, to: number, level: number, length: number, delay = 0, type: OscillatorType = 'sine') {
    const { ctx } = this, t = ctx.currentTime + delay, osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.type = type; osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + length * 0.6)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + 0.0015); gain.gain.exponentialRampToValueAtTime(level * 0.004, t + length)
    osc.connect(gain).connect(this.master)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
    osc.start(t); osc.stop(t + length + 0.02)
  }

  /** Fingertips and card, as a piece leaves the table. */
  lift(heft: number) { this.puff('bandpass', mix(3400, 2200, heft), 0.8, 0.3, 0.06, 0, 0.012) }
  /** Landing on the felt. `force` is about 0.5 for a careful drop. */
  thud(heft: number, force: number) {
    const f = about(mix(210, 105, heft)), loud = Math.min(1, force) * mix(0.9, 1.4, heft)
    this.tone(f, f * 0.55, 1.1 * loud, mix(0.09, 0.2, heft))
    // Small speakers can't play that, so the knock of the card carries the weight on a phone.
    this.tone(f * 2.6, f * 1.7, 0.6 * loud, mix(0.05, 0.09, heft), 0, 'triangle')
    this.puff('lowpass', mix(1900, 950, heft), 0.7, 1.7 * loud, mix(0.045, 0.09, heft))
    this.puff('bandpass', 2600, 0.7, 0.3 * loud, 0.02)
  }
  /** Turning over: the flat of the card. */
  slap(heft: number) {
    this.puff('bandpass', mix(1700, 950, heft), 0.7, 1.5, mix(0.035, 0.06, heft))
    this.thud(heft, 0.5)
  }
  /** Clicking in: the tab snaps past the neck, then the piece is home. */
  click(heft: number) {
    this.puff('bandpass', mix(3600, 2700, heft), 3.5, 2.4, 0.016)
    this.tone(mix(1500, 1050, heft), mix(900, 620, heft), 0.4, 0.035, 0, 'triangle')
    this.puff('bandpass', mix(2100, 1500, heft), 2.5, 2, 0.022, 0.024)
    this.tone(mix(330, 200, heft), mix(210, 120, heft), 0.8, mix(0.08, 0.15, heft), 0.024)
  }
  /** The picture is whole. */
  chime() {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, f, 0.24, 1.6 - i * 0.1, 0.12 + i * 0.11)
      this.tone(f * 2.01, f * 2, 0.05, 0.7, 0.12 + i * 0.11)
    })
  }
}

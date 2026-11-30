import { FFT, toMono } from './fft'
import type { DrumAnalysis, DrumHit, DrumPiece } from './DrumAnalysis'
import { SPECTRUM_BANDS, type AudioFrame } from './types'

const FFT_SIZE = 2048
const WAVE_SIZE = 1024
const MIN_DB = -80
const MAX_DB = -12
const SPEC_LO = 30
const SPEC_HI = 16000

// Spectrum fall-off: instant attack, exponential release
const SPECTRUM_RELEASE = 0.12  // s
const DECAY: Record<DrumPiece, number> = { kick: 0.14, snare: 0.16, hat: 0.07 }

/** Index of the last hit with time <= t, or -1. */
function lastHitIndex(hits: DrumHit[], t: number): number {
  let lo = 0, hi = hits.length - 1, ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (hits[mid]!.time <= t) { ans = mid; lo = mid + 1 } else hi = mid - 1
  }
  return ans
}

/**
 * Computes an AudioFrame for any time directly from the decoded buffers.
 * The full mix drives the spectrum / waveform; the drum analysis (from the
 * drums stem when provided) drives kick / snare / hat and the beat grid.
 * Frames are deterministic given the sequence of times, so offline export
 * reproduces the live preview exactly.
 */
export class FeatureExtractor {
  private mono: Float32Array
  private sampleRate: number
  private duration: number
  private fft = new FFT(FFT_SIZE)
  private mags = new Float32Array(FFT_SIZE / 2)
  private bins = new Float32Array(FFT_SIZE / 2)
  private spectrum = new Float32Array(SPECTRUM_BANDS)
  private waveform = new Float32Array(WAVE_SIZE)
  private bandEdges: Float32Array  // fractional bin index per band edge
  private lastTime = -1

  constructor(mix: AudioBuffer, private drums: DrumAnalysis | null) {
    this.mono = toMono(mix)
    this.sampleRate = mix.sampleRate
    this.duration = mix.duration
    const binHz = this.sampleRate / FFT_SIZE
    this.bandEdges = new Float32Array(SPECTRUM_BANDS + 1)
    for (let i = 0; i <= SPECTRUM_BANDS; i++) {
      const hz = SPEC_LO * Math.pow(SPEC_HI / SPEC_LO, i / SPECTRUM_BANDS)
      this.bandEdges[i] = hz / binHz
    }
  }

  get analysis(): DrumAnalysis | null { return this.drums }

  setAnalysis(a: DrumAnalysis | null): void { this.drums = a }

  reset(): void {
    this.lastTime = -1
    this.bins.fill(0)
    this.spectrum.fill(0)
  }

  frameAt(time: number): AudioFrame {
    const continuous = this.lastTime >= 0 && time >= this.lastTime && time - this.lastTime < 0.25
    const dt = continuous ? time - this.lastTime : 0
    const prevTime = continuous ? this.lastTime : time
    this.lastTime = time

    const end = Math.round(time * this.sampleRate)

    // ── Spectrum ────────────────────────────────────────────────────────────
    this.fft.magnitudes(this.mono, end, this.mags)
    const release = continuous ? Math.exp(-dt / SPECTRUM_RELEASE) : 0
    for (let i = 0; i < this.mags.length; i++) {
      const db = 20 * Math.log10(this.mags[i]! + 1e-9)
      const v = Math.min(1, Math.max(0, (db - MIN_DB) / (MAX_DB - MIN_DB)))
      this.bins[i] = Math.max(v, this.bins[i]! * release)
    }
    for (let b = 0; b < SPECTRUM_BANDS; b++) {
      const lo = this.bandEdges[b]!, hi = this.bandEdges[b + 1]!
      let v: number
      if (hi - lo < 1) {
        // Narrow low bands: interpolate between bins
        const c = (lo + hi) / 2
        const i0 = Math.floor(c), f = c - i0
        v = (this.bins[i0] ?? 0) * (1 - f) + (this.bins[i0 + 1] ?? 0) * f
      } else {
        v = 0
        for (let i = Math.floor(lo); i < Math.ceil(hi); i++) v = Math.max(v, this.bins[i] ?? 0)
      }
      // Gentle tilt so the top end isn't always lower than the bass
      this.spectrum[b] = Math.min(1, v * (0.9 + 0.25 * (b / SPECTRUM_BANDS)))
    }

    // ── Waveform + RMS ───────────────────────────────────────────────────────
    let rms = 0
    for (let i = 0; i < WAVE_SIZE; i++) {
      const idx = end - WAVE_SIZE + i
      const s = idx >= 0 && idx < this.mono.length ? this.mono[idx]! : 0
      this.waveform[i] = s
      rms += s * s
    }
    const amplitude = Math.sqrt(rms / WAVE_SIZE)

    const third = SPECTRUM_BANDS / 3
    const bass = avg(this.spectrum, 0, Math.round(third * 0.9))
    const mid = avg(this.spectrum, Math.round(third * 0.9), Math.round(third * 2.1))
    const treble = avg(this.spectrum, Math.round(third * 2.1), SPECTRUM_BANDS)

    // ── Drums ────────────────────────────────────────────────────────────────
    const d = this.drums
    const drum = (piece: DrumPiece) => {
      if (!d) return { impulse: 0, hit: 0, energy: 0 }
      const hits = d.hits[piece]
      const idx = lastHitIndex(hits, time)
      let impulse = 0
      // Take the strongest still-ringing recent hit
      for (let i = idx; i >= 0 && i > idx - 4; i--) {
        const h = hits[i]!
        const age = time - h.time
        if (age > DECAY[piece] * 6) break
        impulse = Math.max(impulse, h.strength * Math.exp(-age / DECAY[piece]))
      }
      let hit = 0
      if (continuous) {
        for (let i = idx; i >= 0 && hits[i]!.time > prevTime; i--) hit = Math.max(hit, hits[i]!.strength)
      }
      const env = d.env[piece]
      const energy = env[Math.min(env.length - 1, Math.max(0, Math.round(time * d.rate)))] ?? 0
      return { impulse, hit, energy }
    }
    const kick = drum('kick'), snare = drum('snare'), hat = drum('hat')

    // ── Beat grid ────────────────────────────────────────────────────────────
    let bpm = 120, beatPhase = 0, barPhase = 0, onBeat = false, onDownbeat = false
    if (d && d.beats.length >= 2) {
      bpm = d.bpm
      const beats = d.beats
      let i = lastIndexLE(beats, time)
      if (i < 0) i = 0
      const b0 = beats[i]!
      const b1 = beats[i + 1] ?? b0 + (b0 - (beats[i - 1] ?? b0 - 0.5))
      beatPhase = Math.min(1, Math.max(0, (time - b0) / (b1 - b0)))
      const beatInBar = (((i - d.downbeatOffset) % 4) + 4) % 4
      barPhase = (beatInBar + beatPhase) / 4
      if (continuous && b0 > prevTime && b0 <= time) {
        onBeat = true
        onDownbeat = beatInBar === 0
      }
    }

    return {
      time,
      dt,
      duration: this.duration,
      amplitude,
      frequencyBins: this.bins,
      spectrum: this.spectrum,
      waveform: this.waveform,
      bass, mid, treble,
      kick: kick.impulse, snare: snare.impulse, hat: hat.impulse,
      kickHit: kick.hit, snareHit: snare.hit, hatHit: hat.hit,
      kickEnergy: kick.energy, snareEnergy: snare.energy, hatEnergy: hat.energy,
      transient: kick.hit > 0 || snare.hit > 0,
      bpm,
      beatPhase,
      barPhase,
      onBeat,
      onDownbeat,
    }
  }
}

function avg(a: Float32Array, lo: number, hi: number): number {
  let s = 0
  for (let i = lo; i < hi; i++) s += a[i]!
  return hi > lo ? s / (hi - lo) : 0
}

function lastIndexLE(a: Float64Array, t: number): number {
  let lo = 0, hi = a.length - 1, ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (a[mid]! <= t) { ans = mid; lo = mid + 1 } else hi = mid - 1
  }
  return ans
}

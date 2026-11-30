import { toMono } from './fft'

// Offline drum analysis. Runs once over the whole file (ideally the drums-only
// stem) and produces per-piece hit lists, energy envelopes and a beat grid.
// Everything downstream is a pure lookup by time, so preview and export match.

export type DrumPiece = 'kick' | 'snare' | 'hat'

export interface DrumHit {
  time: number      // seconds
  strength: number  // 0–1
}

export interface DrumAnalysis {
  source: 'drums' | 'mix'
  /** Envelope frame rate (frames per second). */
  rate: number
  hits: Record<DrumPiece, DrumHit[]>
  /** Per-piece band energy, normalised 0–1, sampled at `rate`. */
  env: Record<DrumPiece, Float32Array>
  /** Beat times in seconds. */
  beats: Float64Array
  /** Index into `beats` of the first downbeat (0–3). */
  downbeatOffset: number
  /** Median tempo over the song. */
  bpm: number
}

const RATE = 200          // analysis frames per second (5 ms hop)

type FilterSpec = { type: 'lp' | 'hp' | 'bp'; freq: number; q?: number }

interface BandSpec {
  filters: FilterSpec[][]  // each inner list is one cascaded path; paths are summed in energy
  minGap: number           // seconds between hits
  diffFrames: number       // novelty look-back (slower attacks need longer)
}

const BANDS: Record<DrumPiece, BandSpec> = {
  kick:  { filters: [[{ type: 'lp', freq: 100 }, { type: 'lp', freq: 100 }, { type: 'hp', freq: 30 }]], minGap: 0.07, diffFrames: 3 },
  // Snare body + crack; the crack keeps toms and kick bleed from dominating
  snare: {
    filters: [
      [{ type: 'bp', freq: 220, q: 1.2 }, { type: 'bp', freq: 220, q: 1.2 }],
      [{ type: 'hp', freq: 1500 }, { type: 'lp', freq: 5000 }, { type: 'hp', freq: 1500 }],
    ],
    minGap: 0.07, diffFrames: 2,
  },
  hat:   { filters: [[{ type: 'hp', freq: 7000 }, { type: 'hp', freq: 7000 }]], minGap: 0.045, diffFrames: 1 },
}

const PIECES: DrumPiece[] = ['kick', 'snare', 'hat']

function percentile(data: Float32Array, p: number): number {
  const sorted = Float32Array.from(data).sort()
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
}

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0))

/** RBJ biquad, applied in place. */
function biquad(x: Float32Array, sr: number, f: FilterSpec): void {
  const w0 = (2 * Math.PI * Math.min(f.freq, sr * 0.45)) / sr
  const q = f.q ?? Math.SQRT1_2
  const cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q)
  let b0: number, b1: number, b2: number
  if (f.type === 'lp') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0 }
  else if (f.type === 'hp') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0 }
  else { b0 = alpha; b1 = 0; b2 = -alpha }
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha
  b0 /= a0; b1 /= a0; b2 /= a0
  const c1 = a1 / a0, c2 = a2 / a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const xi = x[i]!
    const y = b0 * xi + b1 * x1 + b2 * x2 - c1 * y1 - c2 * y2
    x2 = x1; x1 = xi; y2 = y1; y1 = y
    x[i] = y
  }
}

export async function analyzeDrums(
  buffer: AudioBuffer,
  source: 'drums' | 'mix',
  onProgress?: (p: number) => void,
): Promise<DrumAnalysis> {
  const sr = buffer.sampleRate
  const mono = toMono(buffer)
  const hop = sr / RATE
  const frames = Math.max(1, Math.floor(buffer.length / hop))

  const novelty = {} as Record<DrumPiece, Float32Array>
  const energy = {} as Record<DrumPiece, Float32Array>

  let step = 0
  const totalSteps = PIECES.reduce((n, p) => n + BANDS[p].filters.length, 0)
  for (const piece of PIECES) {
    const { filters, diffFrames: k } = BANDS[piece]
    const en = new Float32Array(frames)
    const nv = new Float32Array(frames).fill(1)
    for (const path of filters) {
      const x = Float32Array.from(mono)
      for (const f of path) biquad(x, sr, f)
      // Per-hop RMS energy of this path
      const pe = new Float32Array(frames)
      for (let f = 0; f < frames; f++) {
        const a = Math.round(f * hop), b = Math.min(x.length, Math.round((f + 1) * hop))
        let e = 0
        for (let i = a; i < b; i++) e += x[i]! * x[i]!
        pe[f] = Math.sqrt(e / Math.max(1, b - a))
        en[f] = en[f]! + pe[f]! * pe[f]!
      }
      // Novelty: positive rise of log energy relative to the path's loud level
      const ref = percentile(pe, 0.98) || 1
      const log = Float32Array.from(pe, (v) => Math.log1p((50 * v) / ref))
      const pn = new Float32Array(frames)
      for (let f = k; f < frames; f++) pn[f] = Math.max(0, log[f]! - log[f - k]!)
      const scale = percentile(pn, 0.995) || 1
      // Multi-path bands (snare body + crack) need every path to rise together:
      // geometric mean, with ±1 frame slack between paths
      for (let f = 0; f < frames; f++) {
        const v = Math.max(pn[f - 1] ?? 0, pn[f]!, pn[f + 1] ?? 0) / scale
        nv[f] = nv[f]! * Math.pow(v, 1 / filters.length)
      }
      onProgress?.(0.8 * (++step / totalSteps))
      await yieldToUi()
    }
    for (let f = 0; f < frames; f++) en[f] = Math.sqrt(en[f]!)
    energy[piece] = en
    novelty[piece] = nv
  }

  // Normalise novelty and energy per band
  const env = {} as Record<DrumPiece, Float32Array>
  for (const piece of PIECES) {
    const nv = novelty[piece]
    const nScale = percentile(nv, 0.995) || 1
    for (let i = 0; i < frames; i++) nv[i] = Math.min(1.5, nv[i]! / nScale)
    const en = energy[piece]
    const eScale = percentile(en, 0.99) || 1
    for (let i = 0; i < frames; i++) en[i] = Math.min(1, en[i]! / eScale)
    env[piece] = en
  }
  onProgress?.(0.85)
  await yieldToUi()

  const hits = {} as Record<DrumPiece, DrumHit[]>
  for (const piece of PIECES) hits[piece] = pickPeaks(novelty[piece], BANDS[piece].minGap)

  // Low-pass group delay makes kick onsets read a few ms late
  for (const h of hits.kick) h.time = Math.max(0, h.time - 0.005)

  // Kick ↔ snare bleed: when both fire together, the weaker one is bleed unless
  // it is nearly as strong (a genuine unison hit)
  const BLEED_RATIO = 0.92
  const coincident = (a: DrumHit, list: DrumHit[]) => {
    let best: DrumHit | null = null
    for (const b of list) {
      if (Math.abs(b.time - a.time) < 0.03 && (!best || b.strength > best.strength)) best = b
    }
    return best
  }
  const kicks = hits.kick.filter((h) => {
    if (h.strength < 0.2) return false
    const s = coincident(h, hits.snare)
    return !s || h.strength >= s.strength * BLEED_RATIO
  })
  const snares = hits.snare.filter((h) => {
    if (h.strength < 0.2) return false
    const k = coincident(h, hits.kick)
    return !k || h.strength >= k.strength * BLEED_RATIO
  })
  hits.kick = kicks
  hits.snare = snares

  onProgress?.(0.9)
  await yieldToUi()

  // Beat tracking on kick + snare novelty
  const onset = new Float32Array(frames)
  for (let i = 0; i < frames; i++) onset[i] = novelty.kick[i]! + novelty.snare[i]! * 0.8 + novelty.hat[i]! * 0.2
  const period = estimatePeriod(onset)
  const beats = trackBeats(onset, period)
  const downbeatOffset = findDownbeat(beats, hits.kick)

  const iois: number[] = []
  for (let i = 1; i < beats.length; i++) iois.push(beats[i]! - beats[i - 1]!)
  iois.sort((a, b) => a - b)
  const medianIoi = iois[Math.floor(iois.length / 2)] ?? period / RATE
  onProgress?.(1)

  return {
    source,
    rate: RATE,
    hits,
    env,
    beats,
    downbeatOffset,
    bpm: 60 / medianIoi,
  }
}

function pickPeaks(nv: Float32Array, minGap: number): DrumHit[] {
  const out: DrumHit[] = []
  const w = Math.round(0.1 * RATE)      // ±100 ms for adaptive threshold
  const peakW = Math.round(0.03 * RATE) // ±30 ms local max
  const gap = Math.round(minGap * RATE)
  // Running sum for local mean
  const prefix = new Float64Array(nv.length + 1)
  for (let i = 0; i < nv.length; i++) prefix[i + 1] = prefix[i]! + nv[i]!
  let last = -Infinity
  for (let i = 0; i < nv.length; i++) {
    const v = nv[i]!
    if (v < 0.12) continue
    const lo = Math.max(0, i - w), hi = Math.min(nv.length, i + w + 1)
    const mean = (prefix[hi]! - prefix[lo]!) / (hi - lo)
    if (v < mean * 1.5 + 0.06) continue
    let isMax = true
    for (let j = Math.max(0, i - peakW); j <= Math.min(nv.length - 1, i + peakW); j++) {
      if (nv[j]! > v || (nv[j]! === v && j < i)) { isMax = false; break }
    }
    if (!isMax) continue
    if (i - last < gap) {
      // Keep the stronger of two close peaks
      const prev = out[out.length - 1]
      if (prev && v > prev.strength) { prev.time = i / RATE; prev.strength = Math.min(1, v) ; last = i }
      continue
    }
    out.push({ time: i / RATE, strength: Math.min(1, v) })
    last = i
  }
  return out
}

/** Autocorrelation tempo estimate, returns beat period in frames. */
function estimatePeriod(onset: Float32Array): number {
  const minLag = Math.round((60 / 190) * RATE)
  const maxLag = Math.round((60 / 65) * RATE)
  let mean = 0
  for (let i = 0; i < onset.length; i++) mean += onset[i]!
  mean /= onset.length
  const x = Float32Array.from(onset, (v) => v - mean)
  const ac = new Float32Array(maxLag + 2)
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let s = 0
    for (let i = lag; i < x.length; i++) s += x[i]! * x[i - lag]!
    ac[lag] = s / (x.length - lag)
  }
  let best = minLag, bestScore = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * RATE) / lag
    // Prefer tempi near 120 BPM (log-Gaussian, 1 octave σ)
    const weight = Math.exp(-0.5 * Math.log2(bpm / 120) ** 2)
    const score = ac[lag]! * weight
    if (score > bestScore) { bestScore = score; best = lag }
  }
  // Parabolic refinement
  const a = ac[best - 1]!, b = ac[best]!, c = ac[best + 1]!
  const denom = a - 2 * b + c
  return denom !== 0 ? best + 0.5 * (a - c) / denom : best
}

/** Dynamic-programming beat tracker (Ellis 2007) — follows tempo drift. */
function trackBeats(onset: Float32Array, period: number): Float64Array {
  const n = onset.length
  const score = new Float32Array(n)
  const back = new Int32Array(n).fill(-1)
  const TIGHTNESS = 4
  const lo = Math.round(period * 0.5)
  const hi = Math.round(period * 2)
  const penalty = new Float32Array(hi + 1)
  for (let d = lo; d <= hi; d++) penalty[d] = TIGHTNESS * Math.log(d / period) ** 2
  for (let t = 0; t < n; t++) {
    let best = 0
    let bestIdx = -1
    for (let d = lo; d <= hi; d++) {
      const tau = t - d
      if (tau < 0) break
      const s = score[tau]! - penalty[d]!
      if (bestIdx === -1 || s > best) { best = s; bestIdx = tau }
    }
    score[t] = onset[t]! + (bestIdx >= 0 ? Math.max(0, best) : 0)
    back[t] = bestIdx >= 0 && best > 0 ? bestIdx : -1
  }
  // Start from the best-scoring frame in the final beat period
  let t = n - 1
  let bestEnd = -Infinity
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) {
    if (score[i]! > bestEnd) { bestEnd = score[i]!; t = i }
  }
  const out: number[] = []
  while (t >= 0) { out.push(t / RATE); t = back[t]! }
  out.reverse()
  // Extend grid back to the start if the chain stopped early (silence intro)
  if (out.length >= 2) {
    const p = out[1]! - out[0]!
    while (out[0]! - p > 0) out.unshift(out[0]! - p)
  }
  return Float64Array.from(out)
}

/** Guess which of every four beats is the downbeat: the one with most kick weight. */
function findDownbeat(beats: Float64Array, kicks: DrumHit[]): number {
  const weight = [0, 0, 0, 0]
  let k = 0
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i]!
    while (k < kicks.length && kicks[k]!.time < b - 0.04) k++
    let j = k
    while (j < kicks.length && kicks[j]!.time <= b + 0.04) { weight[i % 4] += kicks[j]!.strength; j++ }
  }
  return weight.indexOf(Math.max(...weight))
}

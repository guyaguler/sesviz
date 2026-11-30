// Minimal in-place radix-2 FFT, used for deterministic analysis straight from
// AudioBuffer samples (so live preview and offline export see identical data).

export class FFT {
  readonly size: number
  private cos: Float32Array
  private sin: Float32Array
  private rev: Uint32Array
  readonly window: Float32Array
  private re: Float32Array
  private im: Float32Array

  constructor(size: number) {
    if ((size & (size - 1)) !== 0) throw new Error('FFT size must be a power of two')
    this.size = size
    this.cos = new Float32Array(size / 2)
    this.sin = new Float32Array(size / 2)
    for (let i = 0; i < size / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size)
      this.sin[i] = -Math.sin((2 * Math.PI * i) / size)
    }
    this.rev = new Uint32Array(size)
    const bits = Math.log2(size)
    for (let i = 0; i < size; i++) {
      let r = 0
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b)
      this.rev[i] = r
    }
    // Hann window
    this.window = new Float32Array(size)
    for (let i = 0; i < size; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))
    this.re = new Float32Array(size)
    this.im = new Float32Array(size)
  }

  /**
   * Windowed magnitude spectrum of `samples[end - size, end)` (zero-padded outside the buffer).
   * Writes size/2 linear magnitudes, normalised so a full-scale sine ≈ 1, into `out`.
   */
  magnitudes(samples: Float32Array, end: number, out: Float32Array): void {
    const n = this.size
    const start = end - n
    const { re, im, rev, window } = this
    for (let i = 0; i < n; i++) {
      const idx = start + i
      const s = idx >= 0 && idx < samples.length ? samples[idx]! : 0
      const j = rev[i]!
      re[j] = s * window[i]!
      im[j] = 0
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1
      const step = n / len
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step]!
          const wi = this.sin[k * step]!
          const a = i + k
          const b = a + half
          const tr = re[b]! * wr - im[b]! * wi
          const ti = re[b]! * wi + im[b]! * wr
          re[b] = re[a]! - tr
          im[b] = im[a]! - ti
          re[a] = re[a]! + tr
          im[a] = im[a]! + ti
        }
      }
    }
    const norm = 4 / n // Hann coherent gain 0.5, one-sided ×2
    for (let i = 0; i < n / 2; i++) out[i] = Math.hypot(re[i]!, im[i]!) * norm
  }
}

/** Mix an AudioBuffer down to a single mono Float32Array. */
export function toMono(buffer: AudioBuffer): Float32Array {
  const out = new Float32Array(buffer.length)
  const ch = buffer.numberOfChannels
  for (let c = 0; c < ch; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < data.length; i++) out[i] = out[i]! + data[i]! / ch
  }
  return out
}

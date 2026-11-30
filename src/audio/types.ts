export interface AudioFrame {
  time: number
  /** Seconds since the previous frame (0 after a seek). */
  dt: number
  duration: number
  /** RMS loudness of the full mix, roughly 0–0.5. */
  amplitude: number
  /** Linear-frequency magnitudes, 0–1 (size FFT/2). */
  frequencyBins: Float32Array
  /** Log-spaced spectrum, 30 Hz – 16 kHz, 0–1 (SPECTRUM_BANDS entries). */
  spectrum: Float32Array
  /** Time-domain samples of the mix ending at `time`, −1…1. */
  waveform: Float32Array
  bass: number
  mid: number
  treble: number

  /** Decaying drum impulses, 0–1: jump on each hit, fall off quickly. */
  kick: number
  snare: number
  hat: number
  /** Strength of a hit that landed since the previous frame (0 if none). */
  kickHit: number
  snareHit: number
  hatHit: number
  /** Continuous band energy of each piece, 0–1. */
  kickEnergy: number
  snareEnergy: number
  hatEnergy: number

  /** Any kick/snare hit this frame (kept for older visualizers). */
  transient: boolean
  bpm: number
  /** 0–1 position within the current beat. */
  beatPhase: number
  /** 0–1 position within the current 4-beat bar. */
  barPhase: number
  /** True on the frame a beat passes. */
  onBeat: boolean
  onDownbeat: boolean
}

export const SPECTRUM_BANDS = 96

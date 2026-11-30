import type * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import type { GradientName } from '../utils/colorPalettes'

export interface VisualizerParams {
  primaryColor: string
  secondaryColor: string
  sensitivity: number
  /** Multi-color gradient used by the 3D visualizers. */
  gradient: GradientName
  /** Bloom strength, 0 = off. */
  glow: number
}

export abstract class BaseVisualizer {
  abstract init(scene: THREE.Scene): void
  abstract update(frame: AudioFrame, params: VisualizerParams): void
  abstract dispose(scene: THREE.Scene): void
  /** Drawing-buffer size in pixels; lets pixel-based effects scale with resolution. */
  resize?(width: number, height: number): void
}

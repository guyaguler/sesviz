import * as THREE from 'three'
import { SPECTRUM_BANDS, type AudioFrame } from '../audio/types'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'

const BAR_COUNT = SPECTRUM_BANDS
const TOTAL_WIDTH = 18          // visible width at 16:9 ≈ ±10.26
const GAP_RATIO = 0.28
const MAX_HEIGHT = 7.5
const FLOOR_Y = -5.6
// Bars below this index cover roughly the kick range (log scale 30 Hz → 16 kHz)
const KICK_BARS = Math.round(BAR_COUNT * 0.22)

export class SpectrumBars extends BaseVisualizer {
  private mesh: THREE.InstancedMesh | null = null
  private dummy = new THREE.Object3D()
  private primaryColor = new THREE.Color()
  private secondaryColor = new THREE.Color()
  private white = new THREE.Color(0xffffff)
  private barColor = new THREE.Color()

  init(scene: THREE.Scene): void {
    const step = TOTAL_WIDTH / BAR_COUNT
    const geo = new THREE.PlaneGeometry(step * (1 - GAP_RATIO), 1)
    geo.translate(0, 0.5, 0) // grow upward from the floor
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
    this.mesh = new THREE.InstancedMesh(geo, mat, BAR_COUNT)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(this.mesh)
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.mesh) return
    const { spectrum, kick, snare, hat } = frame
    const step = TOTAL_WIDTH / BAR_COUNT
    this.primaryColor.set(params.primaryColor)
    this.secondaryColor.set(params.secondaryColor)

    for (let i = 0; i < BAR_COUNT; i++) {
      const v = Math.min(1, (spectrum[i] ?? 0) * params.sensitivity * 0.75)
      // Kick lifts the low end, hats lift the top end, snare lifts everything a little
      const lowW = i < KICK_BARS ? 1 - i / KICK_BARS : 0
      const highW = Math.max(0, (i / BAR_COUNT - 0.7) / 0.3)
      const boost = 1 + kick * 0.6 * lowW + hat * 0.4 * highW + snare * 0.15
      const height = Math.max(0.03, Math.pow(v, 1.6) * MAX_HEIGHT * boost)

      this.dummy.position.set(-TOTAL_WIDTH / 2 + (i + 0.5) * step, FLOOR_Y, 0)
      this.dummy.scale.set(1, height, 1)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)

      this.barColor.copy(this.primaryColor).lerp(this.secondaryColor, Math.min(1, v * 1.1))
      this.barColor.lerp(this.white, snare * 0.35)
      this.mesh.setColorAt(i, this.barColor)
    }
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  dispose(scene: THREE.Scene): void {
    if (this.mesh) {
      scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      ;(this.mesh.material as THREE.Material).dispose()
      this.mesh = null
    }
  }
}

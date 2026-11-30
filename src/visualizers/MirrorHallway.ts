import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import { makeStops, sampleStops } from '../utils/colorPalettes'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'
import { GradientUniform, disposeObject, resampleSpectrum } from './shared3d'

const BANDS = 40          // bars along each wall, bass nearest the camera
const LAYERS = 4          // live wall + fading echoes stacked behind it
const ECHO_RATE = 10      // echo snapshots per second
const NEAR_Z = 3
const FAR_Z = -60
const WALL_X = 3.4
const LAYER_GAP = 1.1
const MAX_H = 3.2

/**
 * A corridor whose walls are mirrored spectrum bars running off into the
 * distance — bass right beside you, treble far down the hall. Behind each wall
 * sit fading echoes of the last few moments, so hits leave trails. Kicks lift
 * the near bars, hats the far ones, snares flash the live wall white.
 */
export class MirrorHallway extends BaseVisualizer {
  private mesh: THREE.InstancedMesh | null = null
  private layers = new Float32Array(LAYERS * BANDS)
  private current = new Float32Array(BANDS)
  private acc = 0
  private stops = new GradientUniform()
  private local = makeStops()
  private dummy = new THREE.Object3D()
  private color = new THREE.Color()
  private white = new THREE.Color(0xffffff)

  init(scene: THREE.Scene): void {
    const step = (NEAR_Z - FAR_Z) / BANDS
    const geo = new THREE.BoxGeometry(0.22, 1, step * 0.55)
    // Solid, depth-tested bars: near bars hide far ones instead of piling up light
    const mat = new THREE.MeshBasicMaterial()
    this.mesh = new THREE.InstancedMesh(geo, mat, LAYERS * BANDS * 2)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.setColorAt(0, this.color)
    scene.add(this.mesh)
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.mesh) return
    const sens = Math.min(params.sensitivity, 3) / 1.5

    resampleSpectrum(frame.spectrum, this.current, 0.02, 0.95)
    for (let b = 0; b < BANDS; b++) {
      const u = b / (BANDS - 1)
      const lowW = Math.max(0, 1 - u / 0.2), highW = Math.max(0, (u - 0.65) / 0.35)
      this.current[b] = Math.min(1.3, Math.pow(this.current[b]!, 1.4) * sens * (1 + frame.kick * 0.9 * lowW + frame.hat * 0.8 * highW))
    }

    // Echo layers shift outward at a fixed rate; layer 0 is always live
    this.acc += frame.dt
    while (this.acc >= 1 / ECHO_RATE) {
      this.acc -= 1 / ECHO_RATE
      this.layers.copyWithin(BANDS, 0, (LAYERS - 1) * BANDS)
      this.layers.set(this.current, 0)
    }
    this.layers.set(this.current, 0)

    this.stops.update(params)
    for (let i = 0; i < 5; i++) this.local[i]!.copy(this.stops.value[i]!)

    const step = (NEAR_Z - FAR_Z) / BANDS
    let k = 0
    for (let l = 0; l < LAYERS; l++) {
      const x = WALL_X + l * LAYER_GAP
      const dim = Math.pow(0.45, l)
      for (let b = 0; b < BANDS; b++) {
        const v = this.layers[l * BANDS + b]!
        const h = Math.max(0.05, v * MAX_H * (1 - l * 0.12))
        const z = NEAR_Z - (b + 0.5) * step
        const depthFade = 1 - (b / BANDS) * 0.55
        sampleStops(this.local, b / (BANDS - 1), this.color)
        if (l === 0) this.color.lerp(this.white, Math.min(0.7, frame.snare * 0.6))
        this.color.multiplyScalar(dim * depthFade * (0.28 + v * 1.1))
        for (const side of [-1, 1]) {
          this.dummy.position.set(side * x, 0, z)
          this.dummy.scale.set(1, h * 2, 1) // mirrored: grows up and down from the centre line
          this.dummy.updateMatrix()
          this.mesh.setMatrixAt(k, this.dummy.matrix)
          this.mesh.setColorAt(k, this.color)
          k++
        }
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  dispose(scene: THREE.Scene): void {
    disposeObject(scene, this.mesh)
    this.mesh = null
  }
}

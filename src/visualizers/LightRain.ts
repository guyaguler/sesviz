import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import { makeStops, sampleStops } from '../utils/colorPalettes'
import { createRng } from '../utils/random'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'
import { GradientUniform, disposeObject } from './shared3d'

const STREAKS = 1600
const FAR_Z = -70
const NEAR_Z = 10

interface Streak {
  angle: number
  radius: number
  z: number
  hue: number
  glow: number   // hit-driven brightness, decays
}

/**
 * Streaks of light rushing past the camera. The kick surges the speed (and
 * stretches the streaks), each snare lights up a burst of streaks, hats add
 * thin glints, and the whole field slowly rolls.
 */
export class LightRain extends BaseVisualizer {
  private lines: THREE.LineSegments | null = null
  private streaks: Streak[] = []
  private positions = new Float32Array(STREAKS * 2 * 3)
  private colors = new Float32Array(STREAKS * 2 * 3)
  private rng = createRng(23)
  private stops = new GradientUniform()
  private local = makeStops()
  private color = new THREE.Color()

  init(scene: THREE.Scene): void {
    const rnd = this.rng
    for (let i = 0; i < STREAKS; i++) {
      this.streaks.push({
        angle: rnd() * Math.PI * 2,
        radius: 1.2 + Math.pow(rnd(), 0.7) * 11,
        z: FAR_Z + rnd() * (NEAR_Z - FAR_Z),
        hue: rnd(),
        glow: 0,
      })
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage))
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    this.lines = new THREE.LineSegments(geo, mat)
    this.lines.frustumCulled = false
    scene.add(this.lines)
  }

  private light(count: number, strength: number): void {
    for (let j = 0; j < count; j++) {
      const s = this.streaks[Math.floor(this.rng() * STREAKS)]!
      s.glow = Math.max(s.glow, strength * (0.6 + this.rng() * 0.4))
    }
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.lines) return
    const sens = Math.min(params.sensitivity, 3) / 1.5
    const dt = frame.dt
    const tempo = Math.min(1.6, Math.max(0.6, frame.bpm / 120))
    const speed = (12 + frame.kick * 45 * sens) * tempo
    const len = 0.6 + speed * 0.09

    if (frame.snareHit > 0) this.light(Math.floor(120 + 160 * frame.snareHit), 1.2 * frame.snareHit)
    if (frame.hatHit > 0) this.light(Math.floor(20 + 30 * frame.hatHit), 0.6 * frame.hatHit)

    this.stops.update(params)
    for (let i = 0; i < 5; i++) this.local[i]!.copy(this.stops.value[i]!)
    const decay = dt > 0 ? Math.exp(-dt / 0.35) : 1
    const base = 0.1 + frame.amplitude * 0.5 + frame.kick * 0.25 * sens
    const roll = frame.time * 0.08

    const P = this.positions, C = this.colors
    for (let i = 0; i < STREAKS; i++) {
      const s = this.streaks[i]!
      s.z += speed * dt
      if (s.z > NEAR_Z) s.z -= NEAR_Z - FAR_Z
      s.glow *= decay

      const a = s.angle + roll
      const x = Math.cos(a) * s.radius, y = Math.sin(a) * s.radius
      const o = i * 6
      P[o] = x; P[o + 1] = y; P[o + 2] = s.z
      P[o + 3] = x; P[o + 4] = y; P[o + 5] = s.z - len * (0.6 + s.glow)

      // Fade in from the far end; head bright, tail dark
      const fadeIn = Math.min(1, (s.z - FAR_Z) / 25)
      const b = (base + s.glow) * fadeIn
      sampleStops(this.local, s.hue, this.color)
      C[o] = this.color.r * b; C[o + 1] = this.color.g * b; C[o + 2] = this.color.b * b
      C[o + 3] = 0; C[o + 4] = 0; C[o + 5] = 0
    }
    const geo = this.lines.geometry
    ;(geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    ;(geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true
  }

  dispose(scene: THREE.Scene): void {
    disposeObject(scene, this.lines)
    this.lines = null
    this.streaks = []
  }
}

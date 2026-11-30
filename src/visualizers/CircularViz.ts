import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { AudioFrame } from '../audio/types'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'

/** Soft ring of light, peaking just outside the circle's edge. */
function glowTexture(): THREE.CanvasTexture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(0.42, 'rgba(255,255,255,0)')
  g.addColorStop(0.52, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.7, 'rgba(255,255,255,0.25)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(c)
}

const SEGMENTS = 256
const BASE_RADIUS = 2.6
const OUTER_PX = 3
const INNER_PX = 4

/**
 * Kick-driven ring. The outer edge spikes with the log spectrum (mirrored left/right,
 * bass at the bottom, so there is no seam), the whole ring and inner disk punch
 * on each kick, the inner ring flashes on snare, and hats add shimmer.
 */
export class CircularViz extends BaseVisualizer {
  private group = new THREE.Group()
  private outerGeo: LineGeometry | null = null
  private outerMat: LineMaterial | null = null
  private innerDisk: THREE.Mesh | null = null
  private innerDiskMat: THREE.MeshBasicMaterial | null = null
  private innerRingGeo: LineGeometry | null = null
  private innerRingMat: LineMaterial | null = null
  private haloMat: THREE.MeshBasicMaterial | null = null
  private halo: THREE.Mesh | null = null

  private outerPositions = new Float32Array((SEGMENTS + 1) * 3)
  private innerPositions = new Float32Array((SEGMENTS + 1) * 3)
  private smoothSpikes = new Float32Array(SEGMENTS + 1)
  private primary = new THREE.Color()
  private secondary = new THREE.Color()
  private white = new THREE.Color(0xffffff)
  private tmp = new THREE.Color()
  private pxScale = 1
  private rotation = 0

  init(scene: THREE.Scene): void {
    // Soft halo behind everything that blooms on kicks
    this.haloMat = new THREE.MeshBasicMaterial({
      map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    })
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), this.haloMat)
    this.halo.position.z = -0.1
    this.group.add(this.halo)

    this.innerDiskMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
    this.innerDisk = new THREE.Mesh(new THREE.CircleGeometry(1, 128), this.innerDiskMat)
    this.innerDisk.position.z = -0.05
    this.group.add(this.innerDisk)

    this.outerGeo = new LineGeometry()
    this.outerGeo.setPositions(this.outerPositions)
    this.outerMat = new LineMaterial({ color: 0xffffff, linewidth: OUTER_PX, transparent: true })
    this.group.add(new Line2(this.outerGeo, this.outerMat))

    this.innerRingGeo = new LineGeometry()
    this.innerRingGeo.setPositions(this.innerPositions)
    this.innerRingMat = new LineMaterial({ color: 0xffffff, linewidth: INNER_PX, transparent: true })
    this.group.add(new Line2(this.innerRingGeo, this.innerRingMat))

    scene.add(this.group)
  }

  resize(width: number, height: number): void {
    this.outerMat?.resolution.set(width, height)
    this.innerRingMat?.resolution.set(width, height)
    this.pxScale = height / 1080
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.outerGeo || !this.innerRingGeo || !this.innerDisk || !this.halo) return
    const { spectrum, kick, snare, hat, amplitude, dt } = frame
    const sens = params.sensitivity
    this.primary.set(params.primaryColor)
    this.secondary.set(params.secondaryColor)

    // Slow drift, nudged by hats
    this.rotation += dt * (0.05 + hat * 0.6)
    this.group.rotation.z = this.rotation * 0.25
    // Whole ring punches on the kick
    this.group.scale.setScalar(1 + kick * 0.12 * sens)

    const outerRadius = BASE_RADIUS + kick * 0.35 * sens
    const n = spectrum.length
    const settle = dt > 0 ? Math.exp(-dt / 0.06) : 0
    for (let i = 0; i <= SEGMENTS; i++) {
      const u = i / SEGMENTS
      const angle = -Math.PI / 2 + u * Math.PI * 2 // start at the bottom
      // Mirror: 0 at the bottom (bass) → 1 at the top (treble), symmetric both sides
      const m = u <= 0.5 ? u * 2 : (1 - u) * 2
      const mag = (spectrum[Math.min(n - 1, Math.floor(m * (n - 1) * 0.85))] ?? 0) * sens
      const target = Math.pow(mag, 1.8) * (1.4 + amplitude * 3) + hat * 0.08 * Math.sin(u * 80 + frame.time * 30)
      this.smoothSpikes[i] = Math.max(target, this.smoothSpikes[i]! * settle)
      const r = outerRadius + this.smoothSpikes[i]!
      this.outerPositions[i * 3] = Math.cos(angle) * r
      this.outerPositions[i * 3 + 1] = Math.sin(angle) * r
      this.outerPositions[i * 3 + 2] = 0
    }
    this.outerGeo.setPositions(this.outerPositions)

    const innerRadius = BASE_RADIUS * 0.42 + (kick * 0.55 + amplitude * 0.4) * sens
    this.innerDisk.scale.setScalar(innerRadius)
    for (let i = 0; i <= SEGMENTS; i++) {
      const angle = (i / SEGMENTS) * Math.PI * 2
      this.innerPositions[i * 3] = Math.cos(angle) * innerRadius
      this.innerPositions[i * 3 + 1] = Math.sin(angle) * innerRadius
      this.innerPositions[i * 3 + 2] = 0
    }
    this.innerRingGeo.setPositions(this.innerPositions)

    this.halo.scale.setScalar(outerRadius * (1 + kick * 0.15))
    this.haloMat!.color.copy(this.secondary)
    this.haloMat!.opacity = Math.min(0.55, kick * 0.45 + snare * 0.15)

    this.outerMat!.color.copy(this.primary)
    this.outerMat!.linewidth = OUTER_PX * this.pxScale
    this.innerDiskMat!.color.copy(this.tmp.copy(this.secondary).lerp(this.white, kick * 0.15))
    this.innerRingMat!.color.copy(this.tmp.copy(this.primary).lerp(this.white, snare * 0.8))
    this.innerRingMat!.linewidth = INNER_PX * this.pxScale * (1 + snare * 1.5)
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group)
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      const m = mesh.material as THREE.MeshBasicMaterial | undefined
      m?.map?.dispose()
      m?.dispose()
    })
    this.group = new THREE.Group()
    this.outerGeo = this.innerRingGeo = null
    this.innerDisk = this.halo = null
  }
}

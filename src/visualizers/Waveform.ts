import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { AudioFrame } from '../audio/types'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'

const POINTS = 400
const WIDTH = 18
const LINE_PX_AT_1080 = 3

/** Time-domain oscilloscope of the mix; snare flashes it, kick thickens it. */
export class Waveform extends BaseVisualizer {
  private line: Line2 | null = null
  private geo: LineGeometry | null = null
  private mat: LineMaterial | null = null
  private positions = new Float32Array(POINTS * 3)
  private color = new THREE.Color()
  private white = new THREE.Color(0xffffff)
  private pxScale = 1

  init(scene: THREE.Scene): void {
    this.geo = new LineGeometry()
    this.geo.setPositions(this.positions)
    this.mat = new LineMaterial({ color: 0xffffff, linewidth: LINE_PX_AT_1080, transparent: true })
    this.line = new Line2(this.geo, this.mat)
    this.line.position.z = 0.2
    scene.add(this.line)
  }

  resize(width: number, height: number): void {
    this.mat?.resolution.set(width, height)
    this.pxScale = height / 1080
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.line || !this.geo || !this.mat) return
    const { waveform, kick, snare } = frame
    const n = waveform.length
    const gain = 2.2 * params.sensitivity * (1 + kick * 0.5)
    for (let i = 0; i < POINTS; i++) {
      const u = i / (POINTS - 1)
      const s = waveform[Math.floor(u * (n - 1))] ?? 0
      // Taper the ends so the line meets the edges calmly
      const taper = Math.sin(Math.PI * u)
      this.positions[i * 3] = u * WIDTH - WIDTH / 2
      this.positions[i * 3 + 1] = s * gain * taper
      this.positions[i * 3 + 2] = 0
    }
    this.geo.setPositions(this.positions)
    this.color.set(params.primaryColor).lerp(this.white, snare * 0.6)
    this.mat.color.copy(this.color)
    this.mat.linewidth = LINE_PX_AT_1080 * this.pxScale * (1 + kick * 0.8)
  }

  dispose(scene: THREE.Scene): void {
    if (this.line) {
      scene.remove(this.line)
      this.geo?.dispose()
      this.mat?.dispose()
      this.line = null
    }
  }
}

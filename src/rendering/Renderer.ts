import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import type { BaseVisualizer, VisualizerParams } from '../visualizers/BaseVisualizer'
import type { VizName } from '../visualizers/index'
import { VIZ_REGISTRY } from '../visualizers/index'
import { TextOverlay } from './TextOverlay'

export interface RendererOptions {
  /** Device pixel ratio for the live preview; 1 for export at an exact size. */
  pixelRatio?: number
  /** Needed when frames are read back from the canvas (export). */
  preserveDrawingBuffer?: boolean
}

const BASE_BG = new THREE.Color(0x07070a)
const CAMERA_Z = 10

export class Renderer {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private rafId: number | null = null
  private visualizers = new Map<VizName, BaseVisualizer>()
  private textOverlay: TextOverlay | null = null
  private bg = new THREE.Color()
  private accent = new THREE.Color()
  private shake = { x: 0, y: 0 }
  private pixelSize = { w: 1920, h: 1080 }
  lastFrame: AudioFrame | null = null

  constructor(canvas: HTMLCanvasElement, opts: RendererOptions = {}) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
    })
    this.renderer.setPixelRatio(opts.pixelRatio ?? window.devicePixelRatio)

    this.scene = new THREE.Scene()
    this.scene.background = this.bg.copy(BASE_BG)

    // Straight-on camera — visible Y at z=0 is ±tan(30°)×10 ≈ ±5.77
    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100)
    this.camera.position.set(0, 0, CAMERA_Z)
    this.camera.lookAt(0, 0, 0)

    this.resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height)
  }

  // Diffs old vs new list — disposes removed, inits added, preserves unchanged
  setVisualizers(names: VizName[]): void {
    const incoming = new Set(names)
    for (const [name, viz] of this.visualizers) {
      if (!incoming.has(name)) {
        viz.dispose(this.scene)
        this.visualizers.delete(name)
      }
    }
    for (const name of names) {
      if (!this.visualizers.has(name)) {
        const viz = VIZ_REGISTRY[name].create()
        viz.init(this.scene)
        viz.resize?.(this.pixelSize.w, this.pixelSize.h)
        this.visualizers.set(name, viz)
      }
    }
  }

  /** Draw one frame. Shared by the live loop and the offline exporter. */
  renderFrame(frame: AudioFrame, params: VisualizerParams): void {
    this.lastFrame = frame
    for (const viz of this.visualizers.values()) viz.update(frame, params)

    // Global drum response: kick pushes the camera in, snare kicks a small shake,
    // and the background breathes with the kick in the secondary color.
    const s = Math.min(params.sensitivity, 3) / 1.5
    const punch = frame.kick * 0.45 * s
    if (frame.snareHit > 0) {
      const a = frame.time * 7919  // deterministic pseudo-random direction
      this.shake.x = Math.cos(a) * 0.12 * frame.snareHit * s
      this.shake.y = Math.sin(a) * 0.12 * frame.snareHit * s
    }
    const settle = frame.dt > 0 ? Math.exp(-frame.dt / 0.05) : 0
    this.shake.x *= settle
    this.shake.y *= settle
    this.camera.position.set(this.shake.x, this.shake.y, CAMERA_Z - punch)

    this.accent.set(params.secondaryColor)
    this.bg.copy(BASE_BG).lerp(this.accent, Math.min(0.07, frame.kick * 0.05 * s + frame.snare * 0.02 * s))

    this.renderer.render(this.scene, this.camera)
  }

  start(getFrame: () => AudioFrame | null, getParams: () => VisualizerParams): void {
    const loop = () => {
      this.rafId = requestAnimationFrame(loop)
      const frame = getFrame()
      if (frame) this.renderFrame(frame, getParams())
      else this.renderer.render(this.scene, this.camera)
    }
    loop()
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }

  /** CSS size in, drawing-buffer size forwarded to visualizers. */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    const pr = this.renderer.getPixelRatio()
    this.pixelSize = { w: Math.round(width * pr), h: Math.round(height * pr) }
    for (const viz of this.visualizers.values()) viz.resize?.(this.pixelSize.w, this.pixelSize.h)
  }

  /** Resolves once the text texture has been drawn (fonts loaded). */
  setOverlayText(text: string): Promise<void> {
    if (!text.trim()) {
      if (this.textOverlay) {
        this.textOverlay.dispose(this.scene)
        this.textOverlay = null
      }
      return Promise.resolve()
    }
    if (!this.textOverlay) {
      this.textOverlay = new TextOverlay()
      this.textOverlay.init(this.scene)
    }
    return this.textOverlay.setText(text)
  }

  dispose(): void {
    this.stop()
    for (const viz of this.visualizers.values()) viz.dispose(this.scene)
    this.visualizers.clear()
    this.textOverlay?.dispose(this.scene)
    this.renderer.dispose()
  }
}

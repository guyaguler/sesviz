import * as THREE from 'three'
import { fillGradientStops, makeStops } from '../utils/colorPalettes'
import type { VisualizerParams } from './BaseVisualizer'

/**
 * Fixed-rate history of a scalar (e.g. drum energy). Steps are driven by the
 * frame clock, not wall time, so preview and export produce the same buffer.
 */
export class History {
  readonly values: Float32Array
  private acc = 0
  constructor(size: number, private rate = 60) {
    this.values = new Float32Array(size)
  }
  /** Push `value` once per 1/rate seconds elapsed. Returns steps taken. */
  advance(dt: number, value: number): number {
    if (dt <= 0) return 0
    this.acc += dt
    let steps = 0
    const v = this.values
    while (this.acc >= 1 / this.rate) {
      this.acc -= 1 / this.rate
      v.copyWithin(1, 0, v.length - 1)
      v[0] = value
      steps++
    }
    return steps
  }
  /** Fraction (0–1) of the way to the next step — for smooth scrolling. */
  get phase(): number {
    return this.acc * this.rate
  }
}

/** Keeps a shader's `uStops` uniform in sync with the params' gradient. */
export class GradientUniform {
  readonly value = makeStops()
  private key = ''
  update(params: VisualizerParams): void {
    const key = `${params.gradient}|${params.primaryColor}|${params.secondaryColor}`
    if (key === this.key) return
    this.key = key
    fillGradientStops(this.value, params.gradient, params.primaryColor, params.secondaryColor)
  }
}

/** Soft round point with a bright core; expects `vColor` and `vAlpha`. */
export const SOFT_POINT_FRAG = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 18.0);
    gl_FragColor = vec4(vColor * (0.6 + core), vAlpha * core);
  }
`

export function additiveShader(params: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    ...params,
  })
}

/** Resample a spectrum into `out.length` bands (max within each band). */
export function resampleSpectrum(spectrum: Float32Array, out: Float32Array, lo = 0, hi = 1): void {
  const n = spectrum.length
  const a = Math.floor(lo * n), b = Math.floor(hi * n)
  const span = (b - a) / out.length
  for (let i = 0; i < out.length; i++) {
    let m = 0
    const s = a + Math.floor(i * span), e = Math.max(s + 1, a + Math.floor((i + 1) * span))
    for (let j = s; j < e && j < n; j++) m = Math.max(m, spectrum[j]!)
    out[i] = m
  }
}

export function disposeObject(scene: THREE.Scene, obj: THREE.Object3D | null): void {
  if (!obj) return
  scene.remove(obj)
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
    else mat?.dispose()
  })
}

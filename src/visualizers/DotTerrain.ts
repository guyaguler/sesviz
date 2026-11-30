import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import { GRADIENT_GLSL } from '../utils/colorPalettes'
import { createRng } from '../utils/random'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'
import { GradientUniform, History, SOFT_POINT_FRAG, additiveShader, disposeObject } from './shared3d'

const COLS = 200
const ROWS = 130
const HIST = 120          // ripple history samples (60/s → 2 s of travel)
const SPACING = 0.32      // world units a ripple travels per history sample
const CENTER_Z = -10

const vertexShader = /* glsl */`
  ${GRADIENT_GLSL}
  uniform float uHist[${HIST}];
  uniform float uAmp;
  uniform float uPx;
  uniform float uHat;
  uniform float uTime;
  attribute float aRand;
  varying vec3 vColor;
  varying float vAlpha;

  float hist(float d) {
    float x = clamp(d / ${SPACING.toFixed(3)}, 0.0, ${(HIST - 1.001).toFixed(3)});
    int i = int(floor(x));
    return mix(uHist[i], uHist[i + 1], fract(x));
  }

  void main() {
    vec3 p = position;
    float d = length(p.xz - vec2(0.0, ${CENTER_Z.toFixed(1)}));
    float e = hist(d);
    // Ripples flatten slightly as they travel outward
    float h = e * uAmp * (0.35 + 0.65 * exp(-d * 0.045));
    // Gentle ambient swell so the field never looks dead
    h += 0.12 * sin(d * 0.6 - uTime * 1.4) * (0.4 + 0.6 * e);
    p.y += h;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float sparkle = uHat * step(0.86, aRand);
    gl_PointSize = uPx * (2.2 + e * 4.0 + sparkle * 5.0) * (26.0 / -mv.z);

    float fog = smoothstep(62.0, 14.0, -mv.z);
    vColor = gradient(0.12 + e * 0.75 + d * 0.006) * (0.3 + 0.75 * min(e, 1.0) + 0.6 * sparkle);
    vAlpha = fog * (0.45 + 0.55 * min(1.0, e * 1.5 + sparkle));
  }
`

/**
 * A wide field of glowing dots seen at an angle. Every kick (and to a lesser
 * degree snare) sends a ring travelling outward from the centre; hats make
 * scattered dots sparkle; the view slowly drifts.
 */
export class DotTerrain extends BaseVisualizer {
  private points: THREE.Points | null = null
  private mat: THREE.ShaderMaterial | null = null
  private hist = new History(HIST)
  private stops = new GradientUniform()

  init(scene: THREE.Scene): void {
    const pos = new Float32Array(COLS * ROWS * 3)
    const rand = new Float32Array(COLS * ROWS)
    const rng = createRng(7)
    let k = 0
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c
        pos[k++] = (c / (COLS - 1) - 0.5) * 64
        pos[k++] = -3.2
        pos[k++] = 8 - (r / (ROWS - 1)) * 58
        rand[i] = rng()
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1))

    this.mat = additiveShader({
      vertexShader,
      fragmentShader: SOFT_POINT_FRAG,
      uniforms: {
        uHist: { value: this.hist.values },
        uAmp: { value: 3 },
        uPx: { value: 1 },
        uHat: { value: 0 },
        uTime: { value: 0 },
        uStops: { value: this.stops.value },
      },
    })
    this.points = new THREE.Points(geo, this.mat)
    this.points.frustumCulled = false
    scene.add(this.points)
  }

  resize(_w: number, height: number): void {
    if (this.mat) this.mat.uniforms['uPx']!.value = height / 1080
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.points || !this.mat) return
    const s = params.sensitivity
    const energy = Math.min(1.6, (frame.kick * 1.0 + frame.snare * 0.45 + frame.amplitude * 0.8) * s * 0.75)
    this.hist.advance(frame.dt, energy)
    this.stops.update(params)

    const u = this.mat.uniforms
    u['uAmp']!.value = 3.2
    u['uHat']!.value = frame.hat
    u['uTime']!.value = frame.time

    // Slow drift around the field, deterministic from song time
    const t = frame.time
    this.points.rotation.set(0.34 + Math.sin(t * 0.07) * 0.04, Math.sin(t * 0.05) * 0.3, 0)
  }

  dispose(scene: THREE.Scene): void {
    disposeObject(scene, this.points)
    this.points = null
    this.mat = null
  }
}

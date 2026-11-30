import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import { GRADIENT_GLSL } from '../utils/colorPalettes'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'
import { GradientUniform, SOFT_POINT_FRAG, additiveShader, disposeObject, resampleSpectrum } from './shared3d'

const RINGS = 64
const DOTS = 110
const GAP = 1.1
const LENGTH = RINGS * GAP
const NEAR_Z = 9.2
const RADIUS = 3.4
const BANDS = 32

const vertexShader = /* glsl */`
  ${GRADIENT_GLSL}
  uniform float uRingZ[${RINGS}];
  uniform float uRingE[${RINGS}];
  uniform float uSpec[${BANDS}];
  uniform float uTime;
  uniform float uPx;
  uniform float uSnare;
  attribute float aRing;
  attribute float aAngle;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    int ri = int(aRing);
    float z = uRingZ[ri];
    float e = uRingE[ri];
    // Mirrored spectrum around the ring: bass at the bottom, treble at the top
    float m = abs(aAngle * 2.0 - 1.0);
    float x = (1.0 - m) * ${(BANDS - 1).toFixed(1)};
    int bi = int(min(floor(x), ${(BANDS - 2).toFixed(1)}));
    float s = mix(uSpec[bi], uSpec[bi + 1], fract(x));

    float a = aAngle * 6.2832 - 1.5708 + z * 0.07 + uTime * 0.25;
    float r = ${RADIUS.toFixed(2)} * (1.0 + e * 0.35) + s * 1.1 * smoothstep(-40.0, 0.0, z);
    vec3 p = vec3(cos(a) * r, sin(a) * r, z);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = max(0.5, -mv.z);
    gl_PointSize = min(uPx * 60.0, uPx * (4.0 + e * 6.0 + s * 4.0) * (30.0 / depth));

    float hue = abs(fract(aAngle + z * 0.012 + uTime * 0.03) * 2.0 - 1.0);
    vColor = gradient(hue) * (0.55 + e * 1.2 + s * 0.6 + uSnare * 0.4);
    // Fade in from the far end, fade out right before passing the camera
    vAlpha = smoothstep(-${(LENGTH - NEAR_Z).toFixed(1)}, -30.0, z) * smoothstep(${NEAR_Z.toFixed(1)}, 4.0, z);
  }
`

/**
 * A spiralling tunnel of dot rings rushing toward the camera. Each new ring
 * carries the drum energy of the moment it was born, so kicks become bright
 * rings that travel at you; speed follows the tempo and surges on kicks.
 */
export class SpiralTunnel extends BaseVisualizer {
  private points: THREE.Points | null = null
  private mat: THREE.ShaderMaterial | null = null
  private ringZ = new Float32Array(RINGS)
  private ringE = new Float32Array(RINGS)
  private spec = new Float32Array(BANDS)
  private stops = new GradientUniform()
  private travel = 0

  init(scene: THREE.Scene): void {
    const n = RINGS * DOTS
    const pos = new Float32Array(n * 3) // real positions are computed in the shader
    const ring = new Float32Array(n)
    const angle = new Float32Array(n)
    for (let r = 0; r < RINGS; r++) {
      for (let d = 0; d < DOTS; d++) {
        const i = r * DOTS + d
        ring[i] = r
        angle[i] = d / DOTS
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aRing', new THREE.BufferAttribute(ring, 1))
    geo.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1))

    this.mat = additiveShader({
      vertexShader,
      fragmentShader: SOFT_POINT_FRAG,
      uniforms: {
        uRingZ: { value: this.ringZ },
        uRingE: { value: this.ringE },
        uSpec: { value: this.spec },
        uTime: { value: 0 },
        uPx: { value: 1 },
        uSnare: { value: 0 },
        uStops: { value: this.stops.value },
      },
    })
    this.points = new THREE.Points(geo, this.mat)
    this.points.frustumCulled = false
    scene.add(this.points)
    this.layout()
  }

  resize(_w: number, height: number): void {
    if (this.mat) this.mat.uniforms['uPx']!.value = height / 1080
  }

  private layout(): number[] {
    const wrapped: number[] = []
    for (let i = 0; i < RINGS; i++) {
      const prev = this.ringZ[i]!
      const z = NEAR_Z - LENGTH + ((i * GAP + this.travel) % LENGTH)
      if (z < prev - 1) wrapped.push(i) // jumped from the front back to the far end
      this.ringZ[i] = z
    }
    return wrapped
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.mat) return
    const sens = Math.min(params.sensitivity, 3) / 1.5
    const speed = (5 + frame.kick * 16 * sens) * Math.min(1.6, Math.max(0.6, frame.bpm / 120))
    this.travel += frame.dt * speed

    const energy = Math.min(1.5, (frame.kick * 1.1 + frame.snare * 0.6 + frame.amplitude * 0.6) * sens)
    for (const i of this.layout()) this.ringE[i] = energy

    resampleSpectrum(frame.spectrum, this.spec, 0, 0.9)
    this.stops.update(params)
    const u = this.mat.uniforms
    u['uTime']!.value = frame.time
    u['uSnare']!.value = frame.snare
  }

  dispose(scene: THREE.Scene): void {
    disposeObject(scene, this.points)
    this.points = null
    this.mat = null
  }
}

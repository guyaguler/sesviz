import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import { GRADIENT_GLSL } from '../utils/colorPalettes'
import { createRng } from '../utils/random'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'
import { GradientUniform, additiveShader, disposeObject, resampleSpectrum } from './shared3d'

const STRANDS = 7000
const BANDS = 48
const RADIUS = 2.35

const vertexShader = /* glsl */`
  ${GRADIENT_GLSL}
  uniform float uSpec[${BANDS}];
  uniform float uRadius;
  uniform float uKick;
  uniform float uSnare;
  uniform float uSnareAge;
  uniform vec3 uRipple;
  uniform float uHat;
  uniform float uTime;
  uniform float uSens;
  attribute float aEnd;
  attribute float aRand;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 dir = normalize(position);
    float lat = dir.y * 0.5 + 0.5;                   // 0 bottom (bass) → 1 top (treble)
    float x = lat * ${(BANDS - 1).toFixed(1)};
    int i = int(min(floor(x), ${(BANDS - 2).toFixed(1)}));
    float s = mix(uSpec[i], uSpec[i + 1], fract(x)) * uSens;

    // Snare: a wave races across the surface from a random point
    float ang = acos(clamp(dot(dir, uRipple), -1.0, 1.0));
    float w = (ang - uSnareAge * 7.0) * 2.5;
    float ring = exp(-w * w) * uSnare;   // (pow() of a negative base is NaN in GLSL)

    float len = 0.12 + pow(s, 1.4) * 1.5 + aRand * 0.12 + ring * 0.7
              + uHat * 0.25 * step(0.8, aRand) * sin(uTime * 40.0 + aRand * 50.0);
    float r = uRadius * (1.0 + uKick * 0.22) + ring * 0.25;
    vec3 p = dir * (r + aEnd * len);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);

    float hue = lat * 0.75 + atan(dir.z, dir.x) / 6.2832 * 0.35 + uTime * 0.02;
    hue = abs(fract(hue) * 2.0 - 1.0);               // mirrored so colours never jump
    // Thousands of strands overlap additively, so each one is kept faint — and
    // edge-on strands (which pile up on the silhouette) fainter still
    float facing = abs(normalize(normalMatrix * dir).z);
    float pile = 0.12 + 0.88 * facing * facing;
    vColor = gradient(hue) * pile * (0.1 + aEnd * (0.22 + s * 0.3 + ring * 0.5));
    vAlpha = 1.0;
  }
`

const fragmentShader = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  void main() { gl_FragColor = vec4(vColor, vAlpha); }
`

/**
 * A furry ball of glowing strands. Strand length follows the spectrum by latitude
 * (bass at the bottom, treble on top), the kick swells the whole ball, each snare
 * sends a wave across the surface, and hats make stray strands flicker.
 */
export class PulseSphere extends BaseVisualizer {
  private group: THREE.Group | null = null
  private mat: THREE.ShaderMaterial | null = null
  private core: THREE.Mesh | null = null
  private coreMat: THREE.MeshBasicMaterial | null = null
  private spec = new Float32Array(BANDS)
  private stops = new GradientUniform()
  private lastSnare = -10
  private ripple = new THREE.Vector3(0, 1, 0)
  private spin = 0

  init(scene: THREE.Scene): void {
    const pos = new Float32Array(STRANDS * 2 * 3)
    const end = new Float32Array(STRANDS * 2)
    const rand = new Float32Array(STRANDS * 2)
    const rng = createRng(11)
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < STRANDS; i++) {
      // Fibonacci sphere with a little jitter
      const y = 1 - ((i + 0.5) / STRANDS) * 2
      const rr = Math.sqrt(1 - y * y)
      const th = i * golden + (rng() - 0.5) * 0.05
      const d = [Math.cos(th) * rr, y, Math.sin(th) * rr]
      const r = rng()
      for (let k = 0; k < 2; k++) {
        const v = i * 2 + k
        pos.set(d, v * 3)
        end[v] = k
        rand[v] = r
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1))

    this.mat = additiveShader({
      vertexShader,
      fragmentShader,
      depthTest: true,
      uniforms: {
        uSpec: { value: this.spec },
        uRadius: { value: RADIUS },
        uKick: { value: 0 },
        uSnare: { value: 0 },
        uSnareAge: { value: 10 },
        uRipple: { value: this.ripple },
        uHat: { value: 0 },
        uTime: { value: 0 },
        uSens: { value: 1 },
        uStops: { value: this.stops.value },
      },
    })
    const strands = new THREE.LineSegments(geo, this.mat)
    strands.frustumCulled = false

    // Dark core hides the strands on the far side so the ball reads as solid
    this.coreMat = new THREE.MeshBasicMaterial({ color: 0x050508 })
    this.core = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 0.985, 64, 48), this.coreMat)

    this.group = new THREE.Group()
    this.group.add(this.core, strands)
    this.group.rotation.x = 0.35
    scene.add(this.group)
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.group || !this.mat || !this.core) return
    resampleSpectrum(frame.spectrum, this.spec, 0, 0.92)
    this.stops.update(params)

    if (frame.snareHit > 0) {
      this.lastSnare = frame.time
      // Deterministic pseudo-random ripple origin
      const a = frame.time * 12.9898, b = frame.time * 78.233
      this.ripple.set(Math.sin(a), Math.cos(b) * 0.6, Math.cos(a)).normalize()
    }

    const sens = Math.min(params.sensitivity, 3) / 1.5
    const u = this.mat.uniforms
    u['uKick']!.value = frame.kick * sens
    u['uSnare']!.value = frame.snare
    u['uSnareAge']!.value = frame.time - this.lastSnare
    u['uHat']!.value = frame.hat
    u['uTime']!.value = frame.time
    u['uSens']!.value = Math.min(params.sensitivity, 3) / 1.5

    this.core.scale.setScalar(1 + frame.kick * 0.22 * sens)
    this.spin += frame.dt * (0.12 + frame.hat * 0.5)
    this.group.rotation.y = this.spin
  }

  dispose(scene: THREE.Scene): void {
    disposeObject(scene, this.group)
    this.group = null
    this.mat = null
    this.core = null
  }
}

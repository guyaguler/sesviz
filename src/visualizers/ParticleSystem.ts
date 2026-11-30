import * as THREE from 'three'
import type { AudioFrame } from '../audio/types'
import { BaseVisualizer, type VisualizerParams } from './BaseVisualizer'
import { createRng } from '../utils/random'

const MAX_PARTICLES = 8000
const LIFETIME = 2.5
// Spawn area — covers the full visible canvas (camera at z=10, FOV 60, z=0 gives ±5.77 in Y)
const SPAWN_HALF_W = 10
const SPAWN_HALF_H = 6

const vertexShader = /* glsl */`
  attribute float age;
  attribute float maxAge;
  attribute float size;
  uniform float uPxScale;
  varying float vAlpha;
  void main() {
    float life = age / maxAge;
    // Fade in quickly, hold, then fade out
    vAlpha = life < 0.1 ? life / 0.1 : 1.0 - smoothstep(0.5, 1.0, life);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uPxScale * (400.0 / -mvPosition.z) * (1.0 - life * 0.4);
    gl_Position = projectionMatrix * mvPosition;
  }
`

const fragmentShader = /* glsl */`
  uniform vec3 uColor;
  uniform vec3 uColorB;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    // Soft glow: bright core, dim edge
    float glow = exp(-d * 5.0);
    vec3 col = mix(uColorB, uColor, glow);
    gl_FragColor = vec4(col, vAlpha * glow * 2.0);
  }
`

interface Particle {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  age: number; maxAge: number; size: number
  active: boolean
}

export class ParticleSystem extends BaseVisualizer {
  private points: THREE.Points | null = null
  private particles: Particle[] = []
  private positions = new Float32Array(MAX_PARTICLES * 3)
  private ages = new Float32Array(MAX_PARTICLES)
  private maxAges = new Float32Array(MAX_PARTICLES)
  private sizes = new Float32Array(MAX_PARTICLES)
  private nextFreeIdx = 0  // round-robin cursor for fast free slot lookup

  init(scene: THREE.Scene): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 1, size: 0, active: false })
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('age',      new THREE.BufferAttribute(this.ages,      1).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('maxAge',   new THREE.BufferAttribute(this.maxAges,   1).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('size',     new THREE.BufferAttribute(this.sizes,     1).setUsage(THREE.DynamicDrawUsage))

    const mat = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uColor:  { value: new THREE.Color() },
        uColorB: { value: new THREE.Color() },
        uPxScale: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    this.points = new THREE.Points(geo, mat)
    // Particles fly everywhere; a stale bounding sphere would cull the whole cloud
    this.points.frustumCulled = false
    scene.add(this.points)
  }

  private rng = createRng()

  /**
   * kind: 'ambient' drifts anywhere; 'kick' bursts outward from a ring around the
   * centre; 'snare' sprays fast sparks across the frame; 'hat' adds small glints.
   */
  private emit(count: number, kind: 'ambient' | 'kick' | 'snare' | 'hat', strength: number, params: VisualizerParams): void {
    const rnd = this.rng
    for (let j = 0; j < count; j++) {
      const i = this.nextFreeIdx % MAX_PARTICLES
      this.nextFreeIdx++
      const p = this.particles[i]!
      const angle = rnd() * Math.PI * 2
      let speed: number
      if (kind === 'kick') {
        const r = 2.4 + rnd() * 0.6
        p.x = Math.cos(angle) * r
        p.y = Math.sin(angle) * r
        speed = (2.5 + rnd() * 6 * strength) * params.sensitivity
        p.size = 0.35 + rnd() * 0.5 * strength
        p.maxAge = LIFETIME * (0.35 + rnd() * 0.5)
      } else if (kind === 'snare') {
        p.x = (rnd() * 2 - 1) * SPAWN_HALF_W * 0.6
        p.y = (rnd() * 2 - 1) * SPAWN_HALF_H * 0.6
        speed = (4 + rnd() * 8 * strength) * params.sensitivity
        p.size = 0.15 + rnd() * 0.3
        p.maxAge = LIFETIME * (0.2 + rnd() * 0.35)
      } else if (kind === 'hat') {
        p.x = (rnd() * 2 - 1) * SPAWN_HALF_W
        p.y = (rnd() * 2 - 1) * SPAWN_HALF_H
        speed = 0.5 + rnd()
        p.size = 0.08 + rnd() * 0.12
        p.maxAge = LIFETIME * (0.1 + rnd() * 0.15)
      } else {
        p.x = (rnd() * 2 - 1) * SPAWN_HALF_W
        p.y = (rnd() * 2 - 1) * SPAWN_HALF_H
        speed = 0.3 + rnd() * 1.2 * params.sensitivity
        p.size = 0.08 + rnd() * 0.2
        p.maxAge = LIFETIME * (0.6 + rnd() * 0.8)
      }
      // Bursts fly outward from the centre
      const outAngle = kind === 'kick' || kind === 'snare' ? Math.atan2(p.y, p.x) + (rnd() - 0.5) * 0.6 : angle
      p.z = (rnd() - 0.5) * 2
      p.vx = Math.cos(outAngle) * speed
      p.vy = Math.sin(outAngle) * speed
      p.vz = (rnd() - 0.5) * speed * 0.3
      p.age = 0
      p.active = true
    }
  }

  update(frame: AudioFrame, params: VisualizerParams): void {
    if (!this.points) return
    const dt = Math.min(frame.dt, 0.1)
    const rnd = this.rng

    const mat = this.points.material as THREE.ShaderMaterial
    mat.uniforms['uColor']!.value.set(params.primaryColor)
    mat.uniforms['uColorB']!.value.set(params.secondaryColor)

    if (frame.kickHit > 0)  this.emit(Math.floor(80 + 220 * frame.kickHit), 'kick', frame.kickHit, params)
    if (frame.snareHit > 0) this.emit(Math.floor(60 + 160 * frame.snareHit), 'snare', frame.snareHit, params)
    if (frame.hatHit > 0)   this.emit(Math.floor(6 + 20 * frame.hatHit), 'hat', frame.hatHit, params)

    // Continuous ambient emission — always visible even in quiet passages
    const ambientCount = Math.floor((frame.amplitude * params.sensitivity * 40 + 8) * dt * 60)
    if (ambientCount > 0) this.emit(ambientCount, 'ambient', 0, params)

    // Kick and snare give every live particle a push
    const energyKick = (frame.kick * 1.2 + frame.snare * 0.8) * params.sensitivity
    const drag = Math.exp(-dt * 1.2)

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!
      if (!p.active) {
        this.positions[i * 3]     = 0
        this.positions[i * 3 + 1] = 0
        this.positions[i * 3 + 2] = 0
        this.ages[i]    = 1
        this.maxAges[i] = 1
        this.sizes[i]   = 0
        continue
      }

      p.age += dt
      if (p.age >= p.maxAge) { p.active = false; continue }

      p.vx += energyKick * (rnd() - 0.5) * 4 * dt
      p.vy += energyKick * (rnd() - 0.5) * 4 * dt
      p.vz += (-p.z * 0.03) * dt
      p.vx *= drag
      p.vy *= drag
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt

      this.positions[i * 3]     = p.x
      this.positions[i * 3 + 1] = p.y
      this.positions[i * 3 + 2] = p.z
      this.ages[i]    = p.age
      this.maxAges[i] = p.maxAge
      this.sizes[i]   = p.size
    }

    const geo = this.points.geometry
    ;(geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    ;(geo.getAttribute('age')      as THREE.BufferAttribute).needsUpdate = true
    ;(geo.getAttribute('maxAge')   as THREE.BufferAttribute).needsUpdate = true
    ;(geo.getAttribute('size')     as THREE.BufferAttribute).needsUpdate = true
  }

  resize(_width: number, height: number): void {
    // Point sizes are in pixels; keep them proportional to the frame height
    const mat = this.points?.material as THREE.ShaderMaterial | undefined
    if (mat) mat.uniforms['uPxScale']!.value = height / 1080
  }

  dispose(scene: THREE.Scene): void {
    if (this.points) {
      scene.remove(this.points)
      this.points.geometry.dispose()
      ;(this.points.material as THREE.Material).dispose()
      this.points = null
    }
    this.particles = []
    this.rng = createRng()
    this.nextFreeIdx = 0
  }
}

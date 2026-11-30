import { SpectrumBars } from './SpectrumBars'
import { Waveform } from './Waveform'
import { CircularViz } from './CircularViz'
import { ParticleSystem } from './ParticleSystem'
import { DotTerrain } from './DotTerrain'
import { PulseSphere } from './PulseSphere'
import { SpiralTunnel } from './SpiralTunnel'
import { MirrorHallway } from './MirrorHallway'
import { LightRain } from './LightRain'
import type { BaseVisualizer } from './BaseVisualizer'

export type VizName =
  | 'spectrum' | 'waveform' | 'circular' | 'particles'
  | 'terrain' | 'sphere' | 'tunnel' | 'hallway' | 'rain'

export const VIZ_REGISTRY: Record<VizName, { label: string; is3d?: boolean; create: () => BaseVisualizer }> = {
  spectrum:  { label: 'Spectrum',  create: () => new SpectrumBars() },
  waveform:  { label: 'Waveform',  create: () => new Waveform() },
  circular:  { label: 'Circular',  create: () => new CircularViz() },
  particles: { label: 'Particles', create: () => new ParticleSystem() },
  terrain:   { label: 'Dot Terrain', is3d: true, create: () => new DotTerrain() },
  sphere:    { label: 'Pulse Sphere', is3d: true, create: () => new PulseSphere() },
  tunnel:    { label: 'Spiral Tunnel', is3d: true, create: () => new SpiralTunnel() },
  hallway:   { label: 'Hallway', is3d: true, create: () => new MirrorHallway() },
  rain:      { label: 'Light Rain', is3d: true, create: () => new LightRain() },
}

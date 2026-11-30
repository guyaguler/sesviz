import * as THREE from 'three'

export interface ColorPalette {
  name: string
  primary: string
  secondary: string
}

export const PALETTES: ColorPalette[] = [
  { name: 'Neon',     primary: '#00d4ff', secondary: '#ff006e' },
  { name: 'Sunset',   primary: '#ff6b35', secondary: '#f7c948' },
  { name: 'Forest',   primary: '#00c896', secondary: '#007a4d' },
  { name: 'Violet',   primary: '#b44fff', secondary: '#ff44cc' },
  { name: 'Mono',     primary: '#ffffff', secondary: '#888888' },
]

// ── Multi-stop gradients for the 3D visualizers ──────────────────────────────

export type GradientName = 'duo' | 'rainbow' | 'aurora' | 'sunset' | 'gold' | 'ice' | 'fire'

/** Five stops each; 'duo' is built from the primary/secondary colors. */
export const GRADIENTS: Record<Exclude<GradientName, 'duo'>, string[]> = {
  rainbow: ['#ff2a6d', '#ffb800', '#3cff8f', '#00c2ff', '#a64dff'],
  aurora:  ['#00ffa3', '#00d4ff', '#5b5bff', '#c13cff', '#ff4fd8'],
  sunset:  ['#7b2cff', '#ff2e88', '#ff6b35', '#ffb347', '#ffe66d'],
  gold:    ['#8a5a00', '#c88a12', '#ffc93c', '#ffe08a', '#fff4d6'],
  ice:     ['#0b3d91', '#1a73e8', '#00c2ff', '#8ef6ff', '#ffffff'],
  fire:    ['#7a0000', '#d62800', '#ff6a00', '#ffb000', '#fff1a8'],
}

export const GRADIENT_NAMES: GradientName[] = ['duo', 'rainbow', 'aurora', 'sunset', 'gold', 'ice', 'fire']

export const GRADIENT_STOPS = 5

/** Fills `out` (length 5) with the gradient's stops. */
export function fillGradientStops(
  out: THREE.Color[],
  name: GradientName,
  primary: string,
  secondary: string,
): void {
  if (name === 'duo') {
    const a = new THREE.Color(primary), b = new THREE.Color(secondary)
    for (let i = 0; i < GRADIENT_STOPS; i++) out[i]!.copy(a).lerp(b, i / (GRADIENT_STOPS - 1))
    return
  }
  const stops = GRADIENTS[name] ?? GRADIENTS.rainbow
  for (let i = 0; i < GRADIENT_STOPS; i++) out[i]!.set(stops[i]!)
}

/** CSS linear-gradient for UI swatches. */
export function gradientCss(name: GradientName, primary: string, secondary: string): string {
  const stops = name === 'duo' ? [primary, secondary] : GRADIENTS[name]
  return `linear-gradient(90deg, ${stops.join(', ')})`
}

/** GLSL: `vec3 gradient(float t)` reading `uniform vec3 uStops[5]`. */
export const GRADIENT_GLSL = /* glsl */`
  uniform vec3 uStops[5];
  vec3 gradient(float t) {
    t = clamp(t, 0.0, 1.0) * 4.0;
    if (t < 1.0) return mix(uStops[0], uStops[1], t);
    if (t < 2.0) return mix(uStops[1], uStops[2], t - 1.0);
    if (t < 3.0) return mix(uStops[2], uStops[3], t - 2.0);
    return mix(uStops[3], uStops[4], t - 3.0);
  }
`

export function makeStops(): THREE.Color[] {
  return Array.from({ length: GRADIENT_STOPS }, () => new THREE.Color())
}

/** Sample a stops array on the CPU (same curve as GRADIENT_GLSL). */
export function sampleStops(stops: THREE.Color[], t: number, out: THREE.Color): THREE.Color {
  const x = Math.min(1, Math.max(0, t)) * (GRADIENT_STOPS - 1)
  const i = Math.min(GRADIENT_STOPS - 2, Math.floor(x))
  return out.copy(stops[i]!).lerp(stops[i + 1]!, x - i)
}

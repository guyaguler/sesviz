import { create } from 'zustand'
import type { VizName } from '../visualizers/index'
import type { KeyframeTracks, TrackName } from '../keyframing/types'
import { emptyTracks } from '../keyframing/types'
import { colorToKeyframeValue } from '../keyframing/KeyframeInterpolator'
import type { GradientName } from '../utils/colorPalettes'

export interface Preset {
  id: string
  name: string
  activeVizList: VizName[]
  primaryColor: string
  secondaryColor: string
  sensitivity: number
  gradient?: GradientName
  glow?: number
  keyframeTracks: KeyframeTracks
}

export interface AnalysisSummary {
  source: 'drums' | 'mix'
  drumsFileName: string | null
  bpm: number
  kicks: number
  snares: number
  hats: number
  /** Set when the drums stem and song lengths differ noticeably. */
  warning: string | null
}

interface AppState {
  fileName: string | null
  analysis: AnalysisSummary | null
  isPlaying: boolean
  currentTime: number
  duration: number
  primaryColor: string
  secondaryColor: string
  sensitivity: number
  gradient: GradientName
  glow: number
  activeVizList: VizName[]
  overlayText: string
  keyframeTracks: KeyframeTracks
  presets: Preset[]

  setFile: (name: string, duration: number) => void
  setAnalysis: (a: AnalysisSummary | null) => void
  setPlaying: (playing: boolean) => void
  setCurrentTime: (t: number) => void
  setDuration: (d: number) => void
  setPrimaryColor: (c: string) => void
  setSecondaryColor: (c: string) => void
  setSensitivity: (s: number) => void
  setGradient: (g: GradientName) => void
  setGlow: (g: number) => void
  toggleViz: (v: VizName) => void
  setOverlayText: (t: string) => void

  addKeyframe: (track: TrackName, time: number) => void
  removeKeyframe: (track: TrackName, time: number) => void
  clearTrack: (track: TrackName) => void

  savePreset: (name: string) => void
  loadPreset: (id: string) => void
  deletePreset: (id: string) => void
}

function insertSorted(keyframes: { time: number; value: number }[], kf: { time: number; value: number }) {
  const idx = keyframes.findIndex(k => k.time === kf.time)
  if (idx !== -1) {
    const copy = [...keyframes]
    copy[idx] = kf
    return copy
  }
  return [...keyframes, kf].sort((a, b) => a.time - b.time)
}

function loadPresets(): Preset[] {
  try {
    return JSON.parse(localStorage.getItem('sesviz-presets') ?? '[]')
  } catch {
    return []
  }
}

function savePresets(presets: Preset[]): void {
  localStorage.setItem('sesviz-presets', JSON.stringify(presets))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Starting caption: placeholder title, "Drum Cover", today's date (e.g. 29 Nov 2026), name. */
function defaultCaption(now = new Date()): string {
  const date = `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`
  return ['Artist - Song', 'Drum Cover', date, 'Barış Güyagüler'].join('\n')
}

export const useAppStore = create<AppState>((set) => ({
  fileName: null,
  analysis: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  primaryColor: '#00d4ff',
  secondaryColor: '#ff006e',
  sensitivity: 1.5,
  gradient: 'rainbow',
  glow: 0.9,
  activeVizList: ['terrain'],
  overlayText: defaultCaption(),
  keyframeTracks: emptyTracks(),
  presets: loadPresets(),

  setFile: (name, duration) => set({ fileName: name, duration, currentTime: 0, isPlaying: false, keyframeTracks: emptyTracks() }),
  setAnalysis: (analysis) => set({ analysis }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setCurrentTime: (currentTime) => set({ currentTime }),
  setDuration: (duration) => set({ duration }),
  setPrimaryColor: (primaryColor) => set({ primaryColor }),
  setSecondaryColor: (secondaryColor) => set({ secondaryColor }),
  setSensitivity: (sensitivity) => set({ sensitivity }),
  setGradient: (gradient) => set({ gradient }),
  setGlow: (glow) => set({ glow }),

  setOverlayText: (overlayText) => set({ overlayText }),

  toggleViz: (v) => set((s) => {
    const has = s.activeVizList.includes(v)
    // Always keep at least one visualizer active
    if (has && s.activeVizList.length === 1) return {}
    return {
      activeVizList: has
        ? s.activeVizList.filter(x => x !== v)
        : [...s.activeVizList, v],
    }
  }),

  addKeyframe: (track, time) => set((s) => {
    const value = track === 'sensitivity'
      ? s.sensitivity
      : colorToKeyframeValue(track === 'primaryColor' ? s.primaryColor : s.secondaryColor)
    return {
      keyframeTracks: {
        ...s.keyframeTracks,
        [track]: insertSorted(s.keyframeTracks[track], { time, value }),
      },
    }
  }),

  removeKeyframe: (track, time) => set((s) => ({
    keyframeTracks: {
      ...s.keyframeTracks,
      [track]: s.keyframeTracks[track].filter(k => k.time !== time),
    },
  })),

  clearTrack: (track) => set((s) => ({
    keyframeTracks: { ...s.keyframeTracks, [track]: [] },
  })),

  savePreset: (name) => set((s) => {
    const preset: Preset = {
      id: crypto.randomUUID(),
      name,
      activeVizList: s.activeVizList,
      primaryColor: s.primaryColor,
      secondaryColor: s.secondaryColor,
      sensitivity: s.sensitivity,
      gradient: s.gradient,
      glow: s.glow,
      keyframeTracks: s.keyframeTracks,
    }
    const presets = [...s.presets, preset]
    savePresets(presets)
    return { presets }
  }),

  loadPreset: (id) => set((s) => {
    const preset = s.presets.find(p => p.id === id)
    if (!preset) return {}
    return {
      activeVizList: preset.activeVizList ?? ['spectrum'],
      primaryColor: preset.primaryColor,
      secondaryColor: preset.secondaryColor,
      sensitivity: preset.sensitivity,
      gradient: preset.gradient ?? s.gradient,
      glow: preset.glow ?? s.glow,
      keyframeTracks: preset.keyframeTracks,
    }
  }),

  deletePreset: (id) => set((s) => {
    const presets = s.presets.filter(p => p.id !== id)
    savePresets(presets)
    return { presets }
  }),
}))

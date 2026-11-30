import type { AudioEngine } from './AudioEngine'
import { analyzeDrums, type DrumAnalysis } from './DrumAnalysis'
import type { AnalysisSummary } from '../store/appStore'

export interface AnalysisResult {
  analysis: DrumAnalysis
  summary: AnalysisSummary
}

/**
 * Decode the optional drums stem and run drum analysis on it — or on the full
 * mix when no stem is given.
 */
export async function analyzeSession(
  engine: AudioEngine,
  mix: AudioBuffer,
  drumsFile: File | null,
  onProgress?: (p: number) => void,
): Promise<AnalysisResult> {
  let target = mix
  let warning: string | null = null
  if (drumsFile) {
    target = await engine.decode(drumsFile)
    const diff = Math.abs(target.duration - mix.duration)
    if (diff > 1) {
      warning = `Drums stem is ${diff.toFixed(1)}s ${target.duration > mix.duration ? 'longer' : 'shorter'} than the song — make sure both bounces start at the same point.`
    }
  }
  const analysis = await analyzeDrums(target, drumsFile ? 'drums' : 'mix', onProgress)
  return {
    analysis,
    summary: {
      source: analysis.source,
      drumsFileName: drumsFile?.name ?? null,
      bpm: analysis.bpm,
      kicks: analysis.hits.kick.length,
      snares: analysis.hits.snare.length,
      hats: analysis.hits.hat.length,
      warning,
    },
  }
}

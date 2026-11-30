import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  canEncodeVideo,
  getFirstEncodableAudioCodec,
} from 'mediabunny'
import { FeatureExtractor } from '../audio/FeatureExtractor'
import type { DrumAnalysis } from '../audio/DrumAnalysis'
import { Renderer } from '../rendering/Renderer'
import type { VisualizerParams } from '../visualizers/BaseVisualizer'
import type { VizName } from '../visualizers/index'

export type ExportResolution = '720p' | '1080p' | '1440p' | '2160p'

export const RESOLUTIONS: Record<ExportResolution, { width: number; height: number; label: string }> = {
  '720p':  { width: 1280, height: 720,  label: '720p' },
  '1080p': { width: 1920, height: 1080, label: '1080p' },
  '1440p': { width: 2560, height: 1440, label: '1440p' },
  '2160p': { width: 3840, height: 2160, label: '4K' },
}

export interface ExportOptions {
  fps: 30 | 60
  resolution: ExportResolution
}

export interface ExportJob {
  mix: AudioBuffer
  analysis: DrumAnalysis | null
  vizList: VizName[]
  overlayText: string
  getParams: (time: number) => VisualizerParams
}

export interface ExportProgress {
  frame: number
  totalFrames: number
  /** Seconds of video rendered per wall-clock second. */
  speed: number
  /** Set when the export had to restart, e.g. on the software encoder. */
  note?: string
}

// setTimeout is throttled to ≥1 s in background tabs; a MessageChannel hop is not
const channel = new MessageChannel()
const yieldToEventLoop = () => new Promise<void>((resolve) => {
  channel.port1.onmessage = () => resolve()
  channel.port2.postMessage(null)
})

/** YouTube's recommended upload bitrates for SDR, with headroom for particles. */
function videoBitrate({ width, height }: { width: number; height: number }, fps: number): number {
  const px = width * height
  const base = px >= 3840 * 2160 ? 45e6 : px >= 2560 * 1440 ? 20e6 : px >= 1920 * 1080 ? 12e6 : 7.5e6
  return Math.round(base * (fps > 30 ? 1.5 : 1))
}

export async function checkExportSupport(opts: ExportOptions): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') {
    return 'This browser does not support WebCodecs video encoding. Use a recent Chrome, Edge or Safari.'
  }
  const size = RESOLUTIONS[opts.resolution]
  const ok = await canEncodeVideo('avc', { ...size, bitrate: videoBitrate(size, opts.fps) })
  if (!ok) return `This browser can't encode H.264 at ${size.label}. Try a lower resolution.`
  return null
}

/**
 * Renders the visualizer frame by frame (not in real time) and muxes it with the
 * original audio into an H.264 MP4. Every frame is computed from the audio at
 * exactly t = frame / fps, so there are no dropped frames and no A/V drift.
 */
export async function renderVideo(
  job: ExportJob,
  opts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal,
): Promise<Blob> {
  // The live preview keeps the GPU busy; pause it while exporting
  Renderer.livePaused = true
  try {
    try {
      return await renderOnce(job, opts, onProgress, signal, 'no-preference')
    } catch (err) {
      if (signal.aborted) throw err
      // Hardware H.264 encoders occasionally fail mid-stream; the software one is
      // slower but dependable, so retry once with it.
      console.warn('Hardware encode failed, retrying with software encoder:', err)
      const note = 'Retrying with the software encoder'
      return await renderOnce(job, opts, (p) => onProgress({ ...p, note }), signal, 'prefer-software')
    }
  } finally {
    Renderer.livePaused = false
  }
}

async function renderOnce(
  job: ExportJob,
  opts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal,
  hardwareAcceleration: 'no-preference' | 'prefer-software',
): Promise<Blob> {
  const size = RESOLUTIONS[opts.resolution]
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  // Keep it in the DOM (offscreen) so the WebGL context behaves like a visible one
  canvas.style.cssText = `position:fixed;left:-99999px;top:0;width:${size.width}px;height:${size.height}px;pointer-events:none`
  document.body.appendChild(canvas)

  const renderer = new Renderer(canvas, { pixelRatio: 1, preserveDrawingBuffer: true })
  renderer.resize(size.width, size.height)
  renderer.setVisualizers(job.vizList)
  await renderer.setOverlayText(job.overlayText)
  const features = new FeatureExtractor(job.mix, job.analysis)

  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], {
    numberOfChannels: job.mix.numberOfChannels,
    sampleRate: job.mix.sampleRate,
    bitrate: 320_000,
  })

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  })
  const video = new CanvasSource(canvas, {
    codec: 'avc',
    bitrate: videoBitrate(size, opts.fps),
    keyFrameInterval: 2,
    hardwareAcceleration,
  })
  output.addVideoTrack(video, { frameRate: opts.fps })
  let audio: AudioBufferSource | null = null
  if (audioCodec) {
    audio = new AudioBufferSource({ codec: audioCodec, bitrate: 320_000 })
    output.addAudioTrack(audio)
  }

  const cleanup = () => {
    renderer.dispose()
    canvas.remove()
  }

  try {
    await output.start()
    if (audio) {
      await audio.add(job.mix)
      audio.close()
    }

    const totalFrames = Math.ceil(job.mix.duration * opts.fps)
    const started = performance.now()
    let lastYield = performance.now()
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError')
      const t = i / opts.fps
      renderer.renderFrame(features.frameAt(t), job.getParams(t))
      await video.add(t, 1 / opts.fps)

      // Report progress and let the UI breathe ~10× a second
      if (performance.now() - lastYield > 100 || i === totalFrames - 1) {
        const elapsed = (performance.now() - started) / 1000
        onProgress({ frame: i + 1, totalFrames, speed: elapsed > 0 ? (i + 1) / opts.fps / elapsed : 0 })
        await yieldToEventLoop()
        lastYield = performance.now()
      }
    }
    video.close()
    await output.finalize()
    const buffer = (output.target as BufferTarget).buffer
    if (!buffer) throw new Error('Encoder produced no output')
    return new Blob([buffer], { type: 'video/mp4' })
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {})
    throw err
  } finally {
    cleanup()
  }
}

export function triggerDownload(blob: Blob, trackName: string, opts: ExportOptions): void {
  const name = `${trackName.replace(/\.[^.]+$/, '')}-sesviz-${RESOLUTIONS[opts.resolution].label}${opts.fps}.mp4`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoke later — revoking immediately can cancel the download in Safari
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  RESOLUTIONS, checkExportSupport, renderVideo, triggerDownload,
  type ExportOptions, type ExportProgress, type ExportResolution,
} from '../../export/ExportEngine'
import type { AudioEngine } from '../../audio/AudioEngine'
import type { DrumAnalysis } from '../../audio/DrumAnalysis'
import { useAppStore } from '../../store/appStore'
import { resolveParams } from '../../keyframing/KeyframeInterpolator'

type Phase = 'idle' | 'rendering' | 'done' | 'error'

interface Props {
  engine: AudioEngine
  analysis: DrumAnalysis | null
  onClose: () => void
}

function formatTime(s: number) {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

const RES_KEYS = Object.keys(RESOLUTIONS) as ExportResolution[]

export function ExportDialog({ engine, analysis, onClose }: Props) {
  const fileName = useAppStore((s) => s.fileName)
  const [opts, setOpts] = useState<ExportOptions>({ fps: 60, resolution: '1080p' })
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [support, setSupport] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const blobRef = useRef<Blob | null>(null)

  useEffect(() => {
    let live = true
    checkExportSupport(opts).then((msg) => { if (live) setSupport(msg) })
    return () => { live = false }
  }, [opts])

  const start = useCallback(async () => {
    const mix = engine.audioBuffer
    if (!mix) return
    engine.pause()
    useAppStore.getState().setPlaying(false)

    const s = useAppStore.getState()
    const base = { primaryColor: s.primaryColor, secondaryColor: s.secondaryColor, sensitivity: s.sensitivity, gradient: s.gradient, glow: s.glow }
    const ac = new AbortController()
    abortRef.current = ac
    setPhase('rendering')
    setProgress(null)
    setError(null)
    try {
      const blob = await renderVideo(
        {
          mix,
          analysis,
          vizList: s.activeVizList,
          overlayText: s.overlayText,
          getParams: (t) => resolveParams(s.keyframeTracks, t, base),
        },
        opts,
        setProgress,
        ac.signal,
      )
      blobRef.current = blob
      setPhase('done')
    } catch (err) {
      if (ac.signal.aborted) return
      setError(err instanceof Error ? err.message : String(err))
      setPhase('error')
    }
  }, [engine, analysis, opts])

  const cancel = useCallback(() => {
    abortRef.current?.abort()
    onClose()
  }, [onClose])

  const download = useCallback(() => {
    if (blobRef.current && fileName) triggerDownload(blobRef.current, fileName, opts)
  }, [fileName, opts])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [cancel])

  const frac = progress ? progress.frame / progress.totalFrames : 0
  const remaining = progress && progress.speed > 0
    ? ((progress.totalFrames - progress.frame) / opts.fps) / progress.speed
    : null
  const sizeMb = blobRef.current ? (blobRef.current.size / 1e6).toFixed(0) : null

  const choice = (active: boolean) =>
    `flex-1 py-2 rounded-lg text-sm font-medium border transition-colors
     ${active ? 'border-cyan-500 bg-cyan-500/10 text-cyan-400' : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'}`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 w-[26rem] shadow-2xl">
        <h2 className="text-sm font-semibold text-white mb-1">Export video</h2>
        <p className="text-xs text-zinc-500 mb-5">
          Renders every frame offline into an H.264 MP4 with your original audio — no dropped
          frames, perfect sync. Keep this tab open while it runs.
        </p>

        {phase === 'idle' && (
          <>
            <p className="text-xs text-zinc-500 mb-2">Resolution</p>
            <div className="flex gap-2 mb-4">
              {RES_KEYS.map((r) => (
                <button key={r} onClick={() => setOpts((o) => ({ ...o, resolution: r }))} className={choice(opts.resolution === r)}>
                  {RESOLUTIONS[r].label}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-500 mb-2">Frame rate</p>
            <div className="flex gap-2 mb-4">
              {([30, 60] as const).map((f) => (
                <button key={f} onClick={() => setOpts((o) => ({ ...o, fps: f }))} className={choice(opts.fps === f)}>
                  {f} fps
                </button>
              ))}
            </div>
            {support && <p className="text-xs text-amber-400 mb-4">{support}</p>}
          </>
        )}

        {phase === 'rendering' && (
          <div className="mb-5">
            <div className="flex justify-between text-xs text-zinc-500 mb-2">
              <span>
                Rendering {RESOLUTIONS[opts.resolution].label} · {opts.fps} fps
                {progress && ` · ${progress.speed.toFixed(1)}× realtime`}
              </span>
              <span>{remaining !== null ? `~${formatTime(remaining)} left` : 'Starting…'}</span>
            </div>
            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${frac * 100}%` }} />
            </div>
            {progress?.note && <p className="text-[11px] text-amber-400 mt-2">{progress.note}</p>}
            {progress && (
              <p className="text-[11px] text-zinc-600 mt-2 tabular-nums">
                Frame {progress.frame.toLocaleString()} / {progress.totalFrames.toLocaleString()}
              </p>
            )}
          </div>
        )}

        {phase === 'done' && (
          <div className="mb-5 flex items-center gap-2 text-green-400 text-sm">
            <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Done{sizeMb && ` · ${sizeMb} MB`}
          </div>
        )}

        {phase === 'error' && <p className="mb-5 text-xs text-red-400 break-words">Export failed: {error}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={cancel} className="px-4 py-2 text-sm text-zinc-400 hover:text-white transition-colors">
            {phase === 'done' ? 'Close' : 'Cancel'}
          </button>
          {(phase === 'idle' || phase === 'error') && (
            <button
              onClick={start}
              disabled={!!support}
              className="px-4 py-2 text-sm bg-cyan-500 hover:bg-cyan-400 disabled:bg-zinc-700 disabled:text-zinc-500 text-black font-medium rounded-lg transition-colors"
            >
              {phase === 'error' ? 'Try again' : 'Render MP4'}
            </button>
          )}
          {phase === 'done' && (
            <button
              onClick={download}
              className="px-4 py-2 text-sm bg-cyan-500 hover:bg-cyan-400 text-black font-medium rounded-lg transition-colors"
            >
              Download
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

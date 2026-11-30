import { useEffect, useRef } from 'react'
import { useAppStore } from '../../store/appStore'
import type { AudioFrame } from '../../audio/types'

interface Props {
  getLastFrame: () => AudioFrame | null
  onDrumsFile: (f: File) => void
  busy: number | null  // analysis progress 0–1 while re-analysing
}

const LIGHTS = [
  { key: 'kick', label: 'Kick' },
  { key: 'snare', label: 'Snare' },
  { key: 'hat', label: 'Hats' },
] as const

export function DrumPanel({ getLastFrame, onDrumsFile, busy }: Props) {
  const analysis = useAppStore((s) => s.analysis)
  const lightRefs = useRef<(HTMLDivElement | null)[]>([])

  // Live hit lights, driven straight from the renderer's last frame (no React re-render)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const f = getLastFrame()
      LIGHTS.forEach((l, i) => {
        const el = lightRefs.current[i]
        if (el) el.style.opacity = String(0.15 + 0.85 * (f ? f[l.key] : 0))
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [getLastFrame])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Drums</p>
        <span className="text-2xl font-bold tabular-nums text-cyan-400">
          {analysis ? Math.round(analysis.bpm) : '–'}
          <span className="text-xs font-medium text-zinc-500 ml-1">BPM</span>
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {LIGHTS.map((l, i) => (
          <div key={l.key} className="flex flex-col items-center gap-1">
            <div
              ref={(el) => { lightRefs.current[i] = el }}
              className="w-full h-6 rounded-md bg-cyan-400"
              style={{ opacity: 0.15 }}
            />
            <span className="text-[10px] text-zinc-500">
              {l.label} {analysis ? `· ${analysis[l.key === 'kick' ? 'kicks' : l.key === 'snare' ? 'snares' : 'hats']}` : ''}
            </span>
          </div>
        ))}
      </div>

      <p className="text-xs text-zinc-500 leading-snug">
        {analysis?.source === 'drums'
          ? <>Following <span className="text-zinc-300">{analysis.drumsFileName}</span></>
          : 'Following the full mix. Add a drums-only bounce for tighter hits.'}
      </p>
      {analysis?.warning && <p className="text-xs text-amber-400 leading-snug">{analysis.warning}</p>}

      {busy !== null ? (
        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
          <div className="h-full bg-cyan-500" style={{ width: `${busy * 100}%` }} />
        </div>
      ) : (
        <label className="text-xs text-center py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-300 cursor-pointer transition-colors">
          {analysis?.source === 'drums' ? 'Replace drums stem' : 'Add drums stem'}
          <input
            type="file"
            className="hidden"
            accept=".mp3,.wav,.aif,.aiff,.flac,.m4a,audio/*"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onDrumsFile(f); e.target.value = '' }}
          />
        </label>
      )}
    </div>
  )
}

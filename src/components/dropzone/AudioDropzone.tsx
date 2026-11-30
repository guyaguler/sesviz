import { useCallback, useState } from 'react'
import { AudioEngine } from '../../audio/AudioEngine'

interface Props {
  onLoad: (song: File, drums: File | null) => void
}

const ACCEPT = '.mp3,.wav,.aif,.aiff,.flac,.m4a,audio/*'
const looksLikeDrums = (f: File) => /drum|kit|perc/i.test(f.name)

interface SlotProps {
  title: string
  subtitle: string
  file: File | null
  onFile: (f: File) => void
  onClear?: () => void
  primary?: boolean
}

function Slot({ title, subtitle, file, onFile, onClear, primary }: SlotProps) {
  const [dragging, setDragging] = useState(false)
  return (
    <label
      className={`relative flex flex-col items-center justify-center w-72 h-52 border-2 border-dashed rounded-2xl cursor-pointer transition-colors px-4 text-center
        ${dragging ? 'border-cyan-400 bg-cyan-400/10'
          : file ? 'border-cyan-600 bg-cyan-500/5'
          : 'border-zinc-600 bg-zinc-900 hover:border-zinc-400'}`}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault(); e.stopPropagation(); setDragging(false)
        const f = e.dataTransfer.files[0]
        if (f) onFile(f)
      }}
    >
      <p className={`text-sm font-semibold ${primary ? 'text-zinc-100' : 'text-zinc-300'}`}>{title}</p>
      <p className="text-zinc-500 text-xs mt-1">{subtitle}</p>
      {file ? (
        <p className="mt-4 text-cyan-400 text-xs font-medium truncate max-w-full">{file.name}</p>
      ) : (
        <p className="mt-4 text-zinc-500 text-xs">Drop a file or click to browse</p>
      )}
      {file && onClear && (
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); onClear() }}
          className="absolute top-2 right-3 text-zinc-500 hover:text-zinc-200 text-xs"
        >
          Remove
        </button>
      )}
      <input
        type="file"
        className="hidden"
        accept={ACCEPT}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }}
      />
    </label>
  )
}

export function AudioDropzone({ onLoad }: Props) {
  const [song, setSong] = useState<File | null>(null)
  const [drums, setDrums] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)

  const accept = useCallback((f: File, set: (f: File) => void) => {
    setError(null)
    if (!AudioEngine.isSupported(f)) {
      setError(`${f.name}: unsupported format. Use MP3, WAV, AIFF, FLAC, or M4A.`)
      return
    }
    set(f)
  }, [])

  // Dropping both files anywhere: the one named like "drums" goes to the drums slot
  const onDropBoth = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files)
    if (files.length < 2) return
    const d = files.find(looksLikeDrums) ?? files[1]!
    const s = files.find((f) => f !== d)!
    accept(s, setSong)
    accept(d, setDrums)
  }, [accept])

  return (
    <div
      className="flex flex-col items-center justify-center w-full h-full gap-6"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDropBoth}
    >
      <div className="flex gap-4">
        <Slot
          primary
          title="Full song"
          subtitle="The final mix you'll hear in the video"
          file={song}
          onFile={(f) => accept(f, setSong)}
        />
        <Slot
          title="Drums only (optional)"
          subtitle="Same length & start as the song. Makes visuals follow just your playing."
          file={drums}
          onFile={(f) => accept(f, setDrums)}
          onClear={() => setDrums(null)}
        />
      </div>
      <button
        disabled={!song}
        onClick={() => song && onLoad(song, drums)}
        className="px-6 py-2.5 text-sm font-medium rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black disabled:bg-zinc-800 disabled:text-zinc-500 transition-colors"
      >
        {drums ? 'Analyze drums & visualize' : 'Visualize'}
      </button>
      <p className="text-zinc-600 text-xs">MP3, WAV, AIFF, FLAC, M4A · tip: drop both files at once</p>
      {error && <p className="text-red-400 text-sm">{error}</p>}
    </div>
  )
}

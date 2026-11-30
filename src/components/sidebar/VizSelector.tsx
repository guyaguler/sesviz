import { VIZ_REGISTRY, type VizName } from '../../visualizers/index'

interface Props {
  activeList: VizName[]
  onToggle: (v: VizName) => void
}

const ICONS: Partial<Record<VizName, React.ReactNode>> = {
  spectrum: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
      <rect x="2" y="10" width="3" height="12" rx="1"/><rect x="7" y="6" width="3" height="16" rx="1"/>
      <rect x="12" y="3" width="3" height="19" rx="1"/><rect x="17" y="7" width="3" height="15" rx="1"/>
    </svg>
  ),
  waveform: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
      <path d="M2 12 Q5 4 8 12 Q11 20 14 12 Q17 4 20 12 Q21.5 16 22 12"/>
    </svg>
  ),
  circular: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
      <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>
    </svg>
  ),
  particles: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
      <circle cx="12" cy="12" r="2"/><circle cx="5" cy="7" r="1.5"/><circle cx="19" cy="7" r="1.5"/>
      <circle cx="5" cy="17" r="1.5"/><circle cx="19" cy="17" r="1.5"/><circle cx="12" cy="3" r="1.5"/>
      <circle cx="12" cy="21" r="1.5"/>
    </svg>
  ),
  terrain: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
      {[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4, 5].map((c) => (
        <circle key={`${r}-${c}`} cx={3 + c * 3.6} cy={9 + r * 3.5 - (r === 1 && c > 1 && c < 4 ? 2 : 0)} r={0.6 + r * 0.25} />
      )))}
    </svg>
  ),
  sphere: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
      <circle cx="12" cy="12" r="5" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2
        return <line key={i} x1={12 + Math.cos(a) * 6} y1={12 + Math.sin(a) * 6} x2={12 + Math.cos(a) * (8.5 + (i % 3))} y2={12 + Math.sin(a) * (8.5 + (i % 3))} />
      })}
    </svg>
  ),
  tunnel: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
      <circle cx="12" cy="12" r="10" strokeDasharray="1.5 2" />
      <circle cx="12" cy="12" r="6.5" strokeDasharray="1.2 1.8" />
      <circle cx="12" cy="12" r="3" strokeDasharray="1 1.5" />
    </svg>
  ),
  hallway: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
      <rect x="1" y="5" width="2" height="14" rx="0.5" /><rect x="4.5" y="8" width="1.6" height="8" rx="0.5" /><rect x="7.5" y="10" width="1.2" height="4" rx="0.5" />
      <rect x="21" y="6" width="2" height="12" rx="0.5" /><rect x="17.9" y="8.5" width="1.6" height="7" rx="0.5" /><rect x="15.3" y="10.5" width="1.2" height="3" rx="0.5" />
    </svg>
  ),
  rain: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-5 h-5">
      <line x1="12" y1="12" x2="3" y2="3" /><line x1="12" y1="12" x2="21" y2="4" /><line x1="12" y1="12" x2="2" y2="15" />
      <line x1="12" y1="12" x2="20" y2="20" /><line x1="12" y1="12" x2="9" y2="22" /><line x1="12" y1="12" x2="22" y2="12" />
    </svg>
  ),
}


export function VizSelector({ activeList, onToggle }: Props) {
  const keys = Object.keys(VIZ_REGISTRY) as VizName[]
  const groups: [string, VizName[]][] = [
    ['3D', keys.filter((k) => VIZ_REGISTRY[k].is3d)],
    ['Classic', keys.filter((k) => !VIZ_REGISTRY[k].is3d)],
  ]
  return (
    <div>
      <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider mb-3">Visualizers</p>
      {groups.map(([title, list]) => (
        <div key={title} className="mb-3">
          <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-1.5">{title}</p>
          <div className="grid grid-cols-2 gap-2">
            {list.map((key) => {
              const isActive = activeList.includes(key)
              return (
                <button
                  key={key}
                  onClick={() => onToggle(key)}
                  className={`relative flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-colors text-xs font-medium
                    ${isActive
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-400'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-400 hover:border-zinc-500'}`}
                >
                  {isActive && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400" />
                  )}
                  {ICONS[key]}
                  {VIZ_REGISTRY[key].label}
                </button>
              )
            })}
          </div>
        </div>
      ))}
      {activeList.length > 1 && (
        <p className="text-zinc-600 text-xs">{activeList.length} active</p>
      )}
    </div>
  )
}

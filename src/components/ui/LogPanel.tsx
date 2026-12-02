import { useHangarStore } from '@/store/useHangarStore'
import type { LogLevel } from '@/types/mecha'
import { Panel } from './primitives'

const LEVEL_COLOR: Record<LogLevel, string> = {
  info: '#7dd3fc',
  success: '#5eead4',
  warning: '#fbbf24',
  critical: '#f87171'
}

/** Registro eventi: equipaggiamenti, test fisici, bersagli e diagnostica. */
export function LogPanel() {
  const logs = useHangarStore((state) => state.logs)

  return (
    <Panel
      title="Registro telemetria"
      subtitle="Eventi di sistema"
      right={
        <span className="flex items-center gap-1.5 font-tech text-[8px] uppercase tracking-[0.12em] text-slate-400/70">
          <span className="h-1.5 w-1.5 rounded-full bg-holo shadow-[0_0_8px_rgba(94,234,212,0.8)]" />
          LIVE
        </span>
      }
      scroll
      className="h-[176px] shrink-0"
      bodyClassName="!px-2.5 !py-1.5"
    >
      <div>
        {logs.map((entry) => (
          <div key={entry.id} className="log-row">
            <span className="text-slate-500/60">{entry.time}</span>
            <span className="mt-1 h-1.5 w-1.5 rounded-full" style={{ background: LEVEL_COLOR[entry.level] }} />
            <span style={{ color: LEVEL_COLOR[entry.level] }}>{entry.message}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}

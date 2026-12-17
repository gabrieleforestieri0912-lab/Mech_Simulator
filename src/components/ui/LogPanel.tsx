import { useHangarStore } from '@/store/useHangarStore'
import { Dot, LEVEL_STATUS, Meta, Panel } from './primitives'

/** Registro eventi: montaggi, collaudi, bersagli e avvisi, dal più recente. */
export function LogPanel() {
  const logs = useHangarStore((state) => state.logs)

  return (
    <Panel
      title="Registro"
      right={<Meta>{logs.length} eventi</Meta>}
      scroll
      className="h-[184px] shrink-0"
      bodyClassName="py-2"
    >
      {logs.map((entry) => (
        <div key={entry.id} className="log-row">
          <span className="num text-meta text-fg-3">{entry.time}</span>
          <span className="translate-y-[-1px]">
            <Dot status={LEVEL_STATUS[entry.level]} />
          </span>
          <span className={entry.level === 'critical' ? 'text-fg' : undefined}>{entry.message}</span>
        </div>
      ))}
    </Panel>
  )
}

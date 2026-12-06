import type { QuickFilter } from '../api'

type Props = { filters: QuickFilter[]; active: string | null; onSelect: (slug: string | null) => void }

export default function QuickFilters({ filters, active, onSelect }: Props) {
  if (!filters.length) return null
  return (
    <section className="container section">
      <h2 className="section-title">Подберите автомобиль</h2>
      <div className="quick-filters">
        {filters.map((f) => (
          <button
            key={f.slug}
            className={`quick-filter ${f.kind === 'taxi' ? 'taxi' : ''} ${active === f.slug ? 'active' : ''}`}
            aria-pressed={active === f.slug}
            onClick={() => onSelect(active === f.slug ? null : f.slug)}
          >
            {f.icon && <span className="qf-icon">{f.icon}</span>}
            <span className="qf-title">{f.title}</span>
            <span className="qf-count">{f.count} авто</span>
          </button>
        ))}
      </div>
    </section>
  )
}

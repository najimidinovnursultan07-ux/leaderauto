import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, usd, type CarCard, type QuickFilter } from '../api'

const FUELS = [
  ['', 'Любое топливо'], ['petrol', 'Бензин'], ['hybrid', 'Гибрид'], ['phev', 'Плагин-гибрид'], ['ev', 'Электро'], ['diesel', 'Дизель'],
]
const STATUSES = [['', 'Любой статус'], ['in_stock', 'В наличии'], ['in_transit', 'В пути из Китая'], ['customs', 'На растаможке'], ['on_order', 'Под заказ']]
const SORTS = [['new', 'Сначала новые'], ['cheap', 'Сначала дешевле'], ['expensive', 'Сначала дороже'], ['year', 'По году выпуска']]
const FILTER_KEYS = ['brand', 'fuel', 'status', 'price_min', 'price_max', 'sort']
const EXTRA_KEYS = ['fuel', 'status', 'price_min', 'price_max']

export function CarCardView({ car }: { car: CarCard }) {
  const photo = car.photos[0]?.image
  const km = car.mileage_km ? `${car.mileage_km.toLocaleString('ru-RU')} км` : 'Без пробега'
  return (
    <Link to={`/cars/${car.slug}`} className="car-card">
      <div className="car-photo">
        {photo ? <img src={photo} alt={car.title} loading="lazy" /> : <div className="car-photo-empty"><span>{car.brand}</span></div>}
        <span className={`status status-${car.status}`}>{car.status_label}</span>
        {car.is_taxi && <span className="taxi-tag">Такси</span>}
      </div>
      <div className="car-body">
        <h3>{car.brand} {car.model} <span>{car.trim}</span></h3>
        <ul className="car-specs">
          <li>{car.year}</li><li>{km}</li><li>{car.fuel_label}</li>{car.transmission_label && <li>{car.transmission_label}</li>}
        </ul>
        <div className="car-foot">
          <p className="car-price">{usd(car.price_usd)}</p>
          <span className="car-more">Подробнее</span>
        </div>
      </div>
    </Link>
  )
}

type Props = { quick: string | null; quickFilters: QuickFilter[]; onQuick: (slug: string | null) => void }

export default function Catalog({ quick, quickFilters, onQuick }: Props) {
  const [params, setParams] = useSearchParams()
  const [cars, setCars] = useState<CarCard[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [brands, setBrands] = useState<{ id: number; name: string }[]>([])
  const extraActive = EXTRA_KEYS.filter((k) => params.get(k)).length
  const [open, setOpen] = useState(extraActive > 0)

  useEffect(() => { api.brands().then(setBrands).catch(() => {}) }, [])

  const query = FILTER_KEYS.map((k) => `${k}=${params.get(k) ?? ''}`).join('&') + `&quick=${quick ?? ''}`

  useEffect(() => { setPage(1) }, [query])

  useEffect(() => {
    const q = new URLSearchParams()
    FILTER_KEYS.forEach((k) => { const v = params.get(k); if (v) q.set(k, v) })
    if (quick) q.set('quick', quick)
    q.set('page', String(page))
    setLoading(true)
    api.cars(q)
      .then((d) => {
        setCars((prev) => (page === 1 ? d.results : [...prev, ...d.results]))
        setCount(d.count)
        setHasMore(!!d.next)
      })
      .catch(() => { setCars([]); setCount(0) })
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, page])

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v); else next.delete(k)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const brand = params.get('brand') ?? ''
  const anyFilter = !!quick || FILTER_KEYS.some((k) => k !== 'sort' && params.get(k))
  const reset = () => {
    const next = new URLSearchParams(params)
    FILTER_KEYS.forEach((k) => next.delete(k)); next.delete('cat')
    setParams(next, { replace: true, preventScrollReset: true })
  }

  return (
    <section className="container section" id="catalog">
      <div className="catalog-head">
        <h2 className="section-title">Каталог <span className="count-chip">{count}</span></h2>
        <label className="sort">
          <span>Сортировка</span>
          <select value={params.get('sort') ?? 'new'} onChange={(e) => set('sort', e.target.value)}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      <div className="cat-panel">
        {quickFilters.length > 0 && (
          <div className="pills">
            {quickFilters.map((f) => (
              <button key={f.slug} className={`pill-btn ${quick === f.slug ? 'on' : ''}`} aria-pressed={quick === f.slug}
                onClick={() => onQuick(quick === f.slug ? null : f.slug)}>
                {f.kind === 'taxi' && '🚕 '}{f.title} <small>{f.count}</small>
              </button>
            ))}
          </div>
        )}
        <div className="pills">
          <button className={`pill-btn ${!brand ? 'on' : ''}`} onClick={() => set('brand', '')}>Все марки</button>
          {brands.map((b) => (
            <button key={b.id} className={`pill-btn ${brand === b.name ? 'on' : ''}`} onClick={() => set('brand', brand === b.name ? '' : b.name)}>{b.name}</button>
          ))}
        </div>

        <div className="cat-tools">
          <button className={`more-filters ${open ? 'open' : ''}`} onClick={() => setOpen((v) => !v)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Ещё фильтры{extraActive > 0 && <b>{extraActive}</b>}
          </button>
          {anyFilter && <button className="reset" onClick={reset}>Сбросить всё ×</button>}
        </div>

        {open && (
          <div className="filters">
            <select value={params.get('fuel') ?? ''} onChange={(e) => set('fuel', e.target.value)}>
              {FUELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
              {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <div className="price-range">
              <input type="number" inputMode="numeric" placeholder="Цена от, $" value={params.get('price_min') ?? ''} onChange={(e) => set('price_min', e.target.value)} />
              <span>—</span>
              <input type="number" inputMode="numeric" placeholder="до, $" value={params.get('price_max') ?? ''} onChange={(e) => set('price_max', e.target.value)} />
            </div>
          </div>
        )}
      </div>

      {!loading && cars.length === 0 ? (
        <div className="empty-box">
          <b>По этим условиям машин пока нет</b>
          <p>Напишите нам — привезём под заказ из Китая.</p>
          {anyFilter && <button className="btn btn-outline" onClick={reset}>Сбросить фильтры</button>}
        </div>
      ) : (
        <div className={`car-grid ${loading && page === 1 ? 'is-loading' : ''}`}>
          {cars.map((c) => <CarCardView key={c.id} car={c} />)}
        </div>
      )}
      {hasMore && (
        <div className="center">
          <button className="btn btn-outline" disabled={loading} onClick={() => setPage((p) => p + 1)}>
            {loading ? 'Загрузка…' : 'Показать ещё'}
          </button>
        </div>
      )}
    </section>
  )
}

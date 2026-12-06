import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, usd, type CarCard, type QuickFilter } from '../api'

const FUELS = [
  ['', 'Любое топливо'], ['petrol', 'Бензин'], ['hybrid', 'Гибрид'], ['phev', 'Плагин-гибрид'], ['ev', 'Электро'], ['diesel', 'Дизель'],
]
const STATUSES = [['', 'Любой статус'], ['in_stock', 'В наличии'], ['in_transit', 'В пути из Китая'], ['customs', 'На растаможке'], ['on_order', 'Под заказ']]
const SORTS = [['new', 'Сначала новые'], ['cheap', 'Дешевле'], ['expensive', 'Дороже'], ['year', 'По году']]
const FILTER_KEYS = ['brand', 'fuel', 'status', 'price_min', 'price_max', 'sort']

export function CarCardView({ car }: { car: CarCard }) {
  const photo = car.photos[0]?.image
  return (
    <Link to={`/cars/${car.slug}`} className="car-card">
      <div className="car-photo">
        {photo ? <img src={photo} alt={car.title} loading="lazy" /> : <div className="car-photo-empty">{car.brand}</div>}
        <span className={`status status-${car.status}`}>{car.status_label}</span>
        {car.is_taxi && <span className="taxi-tag">🚕 Такси</span>}
      </div>
      <div className="car-body">
        <h3>{car.title} <span className="muted">{car.trim}</span></h3>
        <p className="car-meta">{car.year} · {car.mileage_km ? `${car.mileage_km.toLocaleString('ru-RU')} км` : 'Без пробега'} · {car.fuel_label} · {car.transmission_label}</p>
        <p className="car-price">{usd(car.price_usd)}</p>
      </div>
    </Link>
  )
}

export default function Catalog({ quick, quickFilters }: { quick: string | null; quickFilters: QuickFilter[] }) {
  const [params, setParams] = useSearchParams()
  const [cars, setCars] = useState<CarCard[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [brands, setBrands] = useState<{ id: number; name: string }[]>([])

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
  const activeQuick = quickFilters.find((f) => f.slug === quick)

  return (
    <section className="container section" id="catalog">
      <div className="catalog-head">
        <h2 className="section-title">
          Каталог {activeQuick && <span className="chip">{activeQuick.title} <button onClick={() => set('cat', '')} aria-label="Сбросить">×</button></span>}
        </h2>
        <span className="muted">Найдено: {count}</span>
      </div>

      <div className="filters">
        <select value={params.get('brand') ?? ''} onChange={(e) => set('brand', e.target.value)}>
          <option value="">Все марки</option>
          {brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
        </select>
        <select value={params.get('fuel') ?? ''} onChange={(e) => set('fuel', e.target.value)}>
          {FUELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input type="number" inputMode="numeric" placeholder="Цена от, $" value={params.get('price_min') ?? ''} onChange={(e) => set('price_min', e.target.value)} />
        <input type="number" inputMode="numeric" placeholder="до, $" value={params.get('price_max') ?? ''} onChange={(e) => set('price_max', e.target.value)} />
        <select value={params.get('sort') ?? 'new'} onChange={(e) => set('sort', e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {!loading && cars.length === 0 ? (
        <p className="empty">По этим условиям машин пока нет. Напишите нам — привезём под заказ из Китая.</p>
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

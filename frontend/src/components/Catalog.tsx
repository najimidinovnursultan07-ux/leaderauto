import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, usd, type CarCard, type QuickFilter, type Salon } from '../api'
import { WhatsAppIcon } from './Icons'
import { waUrl } from './SalonHeader'

const FUELS = [
  ['', 'Любое топливо'], ['petrol', 'Бензин'], ['hybrid', 'Гибрид'], ['phev', 'Плагин-гибрид'], ['ev', 'Электро'], ['diesel', 'Дизель'],
]
const STATUSES = [['', 'Любой статус'], ['in_stock', 'В наличии'], ['in_transit', 'В пути из Китая'], ['customs', 'На растаможке'], ['on_order', 'Под заказ']]
const SORTS = [['new', 'Сначала новые'], ['cheap', 'Сначала дешевле'], ['expensive', 'Сначала дороже'], ['year', 'По году выпуска']]
const FILTER_KEYS = ['brand', 'fuel', 'status', 'price_min', 'price_max', 'sort']
const EXTRA_KEYS = ['fuel', 'status', 'price_min', 'price_max']

type Loaded = { cars: CarCard[]; count: number; page: number; hasMore: boolean }
// Уже загруженные списки: после «Назад» каталог открывается сразу и на том же месте
const loaded = new Map<string, Loaded>()
let lastSearch = ''
/** Ссылка на каталог с последними выбранными фильтрами. */
export const catalogUrl = () => `/${lastSearch}#catalog`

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
          <div>
            <p className="car-price">{usd(car.price_usd)}</p>
            {!!car.monthly_from && <p className="car-monthly">от {usd(car.monthly_from)} в месяц</p>}
          </div>
          <span className="car-more">Подробнее</span>
        </div>
      </div>
    </Link>
  )
}

export default function Catalog({ quickFilters, salon }: { quickFilters: QuickFilter[]; salon: Salon }) {
  const [params, setParams] = useSearchParams()
  const quick = (params.get('cat') ?? '').split(',').filter(Boolean)
  const query = [...FILTER_KEYS, 'cat'].map((k) => `${k}=${params.get(k) ?? ''}`).join('&')
  const [brands, setBrands] = useState<{ id: number; name: string }[]>([])
  const [, redraw] = useState(0)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [shown, setShown] = useState(query) // пока грузится новый список, виден прежний
  const extraActive = EXTRA_KEYS.filter((k) => params.get(k)).length
  const [open, setOpen] = useState(extraActive > 0)

  useEffect(() => { api.brands().then(setBrands).catch(() => {}) }, [])
  useEffect(() => { lastSearch = params.size ? `?${params}` : '' }, [params])

  const fetchPage = (page: number) => {
    const q = new URLSearchParams()
    FILTER_KEYS.forEach((k) => { const v = params.get(k); if (v) q.set(k, v) })
    if (quick.length) q.set('quick', quick.join(','))
    q.set('page', String(page))
    return api.cars(q)
  }

  useEffect(() => {
    let stale = false
    const ready = loaded.get(query)
    setFailed(false)
    if (ready) setShown(query)
    else setBusy(true)
    // Небольшая пауза, чтобы не спрашивать сервер на каждую цифру цены
    const t = setTimeout(() => {
      fetchPage(1).then((d) => {
        // В памяти уже несколько страниц — не обрезаем список до первой
        if (!ready || ready.page === 1) loaded.set(query, { cars: d.results, count: d.count, page: 1, hasMore: !!d.next })
        if (!stale) { setShown(query); redraw((n) => n + 1) }
      }).catch(() => { if (!stale && !ready) setFailed(true) })
        .finally(() => { if (!stale) setBusy(false) })
    }, loaded.size && !ready ? 250 : 0)
    return () => { stale = true; clearTimeout(t); setBusy(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, attempt])

  const list = loaded.get(shown)
  const [moreState, setMoreState] = useState<'' | 'busy' | 'failed'>('')
  const more = () => {
    if (!list) return
    setMoreState('busy')
    fetchPage(list.page + 1).then((d) => {
      loaded.set(query, { cars: [...list.cars, ...d.results], count: d.count, page: list.page + 1, hasMore: !!d.next })
      setMoreState('')
    }).catch(() => setMoreState('failed'))
  }

  const update = (change: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(params)
    change(next)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const set = (k: string, v: string) => update((p) => {
    if (v) p.set(k, v); else p.delete(k)
    // Своя цена заменяет кнопку с готовым диапазоном
    if (k.startsWith('price_') && v) setQuick(p, quick.filter((s) => quickFilters.find((f) => f.slug === s)?.kind !== 'price'))
  })
  const setQuick = (p: URLSearchParams, slugs: string[]) => { if (slugs.length) p.set('cat', slugs.join(',')); else p.delete('cat') }
  /** «Для такси» и цена работают вместе, а из диапазонов цены выбран только один. */
  const toggleQuick = (f: QuickFilter) => update((p) => {
    if (quick.includes(f.slug)) return setQuick(p, quick.filter((s) => s !== f.slug))
    const others = quick.filter((s) => { const x = quickFilters.find((y) => y.slug === s); return x && x.kind !== f.kind })
    setQuick(p, [...others, f.slug])
    if (f.kind === 'price') { p.delete('price_min'); p.delete('price_max') }
  })
  const brand = params.get('brand') ?? ''
  const anyFilter = quick.length > 0 || FILTER_KEYS.some((k) => k !== 'sort' && params.get(k))
  const reset = () => update((p) => [...FILTER_KEYS, 'cat'].forEach((k) => { if (k !== 'sort') p.delete(k) }))

  return (
    <section className="container section" id="catalog">
      <div className="catalog-head">
        <h2 className="section-title">Каталог {list && !failed && <span className="count-chip">{list.count}</span>}</h2>
        <select aria-label="Сортировка" value={params.get('sort') ?? 'new'} onChange={(e) => set('sort', e.target.value === 'new' ? '' : e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      <div className="cat-panel">
        {quickFilters.length > 0 && (
          <div className="pills">
            {quickFilters.map((f) => (
              <button key={f.slug} className={`pill-btn ${quick.includes(f.slug) ? 'on' : ''}`} aria-pressed={quick.includes(f.slug)} onClick={() => toggleQuick(f)}>
                {f.kind === 'taxi' && '🚕 '}{f.title}
              </button>
            ))}
          </div>
        )}

        <div className="cat-tools">
          <select aria-label="Марка" className={brand ? 'on' : ''} value={brand} onChange={(e) => set('brand', e.target.value)}>
            <option value="">Все марки</option>
            {brand && !brands.some((b) => b.name === brand) && <option>{brand}</option>}
            {brands.map((b) => <option key={b.id}>{b.name}</option>)}
          </select>
          <button className={`more-filters ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Ещё фильтры{extraActive > 0 && <b>{extraActive}</b>}
          </button>
          {anyFilter && <button className="reset" onClick={reset}>Сбросить фильтры ×</button>}
        </div>

        {open && (
          <div className="filters">
            <select aria-label="Топливо" value={params.get('fuel') ?? ''} onChange={(e) => set('fuel', e.target.value)}>
              {FUELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select aria-label="Наличие" value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
              {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <div className="price-range">
              <input type="number" inputMode="numeric" min="0" aria-label="Цена от, $" placeholder="Цена от, $" value={params.get('price_min') ?? ''} onChange={(e) => set('price_min', e.target.value)} />
              <span>—</span>
              <input type="number" inputMode="numeric" min="0" aria-label="Цена до, $" placeholder="до, $" value={params.get('price_max') ?? ''} onChange={(e) => set('price_max', e.target.value)} />
            </div>
          </div>
        )}
      </div>

      {failed ? (
        <div className="empty-box">
          <b>Нет связи с сервером</b>
          <p>Каталог не загрузился. Проверьте интернет и попробуйте ещё раз.</p>
          <button className="btn btn-gold" onClick={() => setAttempt((n) => n + 1)}>Повторить</button>
        </div>
      ) : !list ? (
        <div className="car-grid" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="car-skeleton" />)}</div>
      ) : list.cars.length === 0 ? (
        <div className={`empty-box ${busy ? 'is-busy' : ''}`}>
          <b>По этим условиям машин пока нет</b>
          <p>Напишите, какая машина нужна: привезём под заказ из Китая.</p>
          <div className="empty-actions">
            {salon.whatsapp && <a className="btn btn-green" target="_blank" rel="noreferrer"
              href={waUrl(salon, `Здравствуйте! В каталоге нет нужной машины${brand ? ` (${brand})` : ''}. Можете привезти под заказ?`)}><WhatsAppIcon /> Написать</a>}
            {anyFilter && <button className="btn btn-outline" onClick={reset}>Сбросить фильтры</button>}
          </div>
        </div>
      ) : (
        <div className={`car-grid ${busy ? 'is-loading' : ''}`}>
          {list.cars.map((c) => <CarCardView key={c.id} car={c} />)}
        </div>
      )}
      {list?.hasMore && !failed && (
        <div className="center">
          <button className="btn btn-outline" disabled={moreState === 'busy' || busy} onClick={more}>
            {moreState === 'busy' ? 'Загрузка…' : moreState === 'failed' ? 'Не загрузилось. Повторить' : 'Показать ещё'}
          </button>
        </div>
      )}
    </section>
  )
}

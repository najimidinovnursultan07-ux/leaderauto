import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, usd, type CarDetail, type Salon } from '../api'
import { PhoneIcon, WhatsAppIcon } from '../components/Icons'
import { waUrl } from '../components/SalonHeader'
import SiteBar from '../components/SiteBar'

type Calc = { markup: number; total: number; monthly: number; financed: number }
type Config = { terms: number[]; min_down_payment_percent: number }

function MurabahaCalc({ price, slug }: { price: number; slug: string }) {
  const navigate = useNavigate()
  const [cfg, setCfg] = useState<Config | null>(null)
  const [term, setTerm] = useState(12)
  const [down, setDown] = useState(0)
  const [res, setRes] = useState<Calc | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    fetch('/api/murabaha/config/').then((r) => r.json()).then((c: Config) => {
      setCfg(c)
      setTerm(c.terms.includes(12) ? 12 : c.terms[0])
      setDown(Math.ceil((price * c.min_down_payment_percent) / 100))
    })
  }, [price])

  useEffect(() => {
    if (!cfg) return
    const t = setTimeout(() => {
      fetch('/api/murabaha/calculate/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price, down_payment: down, term_months: term }),
      })
        .then(async (r) => {
          const d = await r.json()
          if (r.ok) { setRes(d); setErr('') } else { setRes(null); setErr(Object.values(d).flat().join(' ')) }
        })
    }, 250)
    return () => clearTimeout(t)
  }, [cfg, price, down, term])

  if (!cfg) return null
  return (
    <div className="calc">
      <h3>Мурабаха без процентов</h3>
      <label>Срок
        <div className="term-row">
          {cfg.terms.map((t) => (
            <button key={t} className={`term ${t === term ? 'active' : ''}`} onClick={() => setTerm(t)}>{t} мес</button>
          ))}
        </div>
      </label>
      <label>Первоначальный взнос, $ (от {cfg.min_down_payment_percent}%)
        <input type="number" value={down} min={0} max={price} onChange={(e) => setDown(Number(e.target.value))} />
      </label>
      {err && <p className="error">{err}</p>}
      {res && (
        <dl className="calc-result">
          <div><dt>Ежемесячно</dt><dd className="big">{usd(res.monthly)}</dd></div>
          <div><dt>Наценка салона (фиксированная)</dt><dd>{usd(res.markup)}</dd></div>
          <div><dt>Итоговая стоимость</dt><dd>{usd(res.total)}</dd></div>
        </dl>
      )}
      <button className="btn btn-gold wide" disabled={!res} onClick={() => navigate(`/apply/${slug}?term=${term}&down=${down}`)}>Оформить мурабаху</button>
      <button className="btn btn-outline wide" onClick={() => navigate(`/apply/${slug}?kind=cash`)}>Купить сразу</button>
    </div>
  )
}

export default function CarPage() {
  const { slug = '' } = useParams()
  const [car, setCar] = useState<CarDetail | null>(null)
  const [salon, setSalon] = useState<Salon | null>(null)
  const [photo, setPhoto] = useState(0)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    window.scrollTo(0, 0)
    api.car(slug).then(setCar).catch(() => setNotFound(true))
    api.salon().then(setSalon).catch(() => {})
  }, [slug])

  if (notFound) return <><SiteBar /><div className="container section"><p className="empty">Автомобиль не найден или уже продан.</p><Link to="/">← На главную</Link></div></>
  if (!car) return <><SiteBar /><div className="page-loader" /></>

  const specs: [string, string | number | null][] = [
    ['Год', car.year],
    ['Пробег', car.mileage_km ? `${car.mileage_km.toLocaleString('ru-RU')} км` : 'Без пробега'],
    ['Топливо', car.fuel_label],
    ['Объём', car.engine_volume ? `${car.engine_volume} л` : null],
    ['Мощность', car.power_hp ? `${car.power_hp} л.с.` : null],
    ['Батарея', car.battery_kwh ? `${car.battery_kwh} кВт·ч` : null],
    ['Запас хода', car.range_km ? `${car.range_km} км` : null],
    ['КПП', car.transmission_label],
    ['Привод', car.drive_label],
    ['Кузов', car.body_label],
    ['Цвет', car.color],
    ['VIN', car.vin_masked],
  ]
  const msg = `Здравствуйте! Интересует ${car.title} ${car.year}, ${usd(car.price_usd)}: ${window.location.href}`

  return (
    <>
    <SiteBar />
    <div className="container car-page">
      <Link to="/#catalog" className="back">← Все автомобили</Link>
      <div className="car-layout">
        <div className="car-gallery">
          <div className="gallery-main">
            {car.photos.length ? <img src={car.photos[photo]?.image} alt={car.title} /> : <div className="car-photo-empty"><span>{car.brand}</span></div>}
            <span className={`status status-${car.status}`}>{car.status_label}</span>
          </div>
          {car.photos.length > 1 && (
            <div className="thumbs">
              {car.photos.map((p, i) => (
                <button key={p.id} className={i === photo ? 'active' : ''} onClick={() => setPhoto(i)}><img src={p.image} alt="" /></button>
              ))}
            </div>
          )}
        </div>

        <div className="car-details">
          <h2 className="section-title">Характеристики</h2>
          <dl className="specs">
            {specs.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>

          {(car.china_city || car.delivery_events.length > 0) && (
            <>
              <h2 className="section-title">Доставка из Китая</h2>
              {car.china_city && <p className="muted">Откуда: {car.china_city}{car.eta_date && ` · ожидается ${new Date(car.eta_date).toLocaleDateString('ru-RU')}`}</p>}
              <ol className="timeline">
                {car.delivery_events.map((e, i) => (
                  <li key={i}><b>{e.stage_label}</b> <span className="muted">{new Date(e.date).toLocaleDateString('ru-RU')}</span>{e.note && <p>{e.note}</p>}</li>
                ))}
              </ol>
              {car.inspection_report && <a href={car.inspection_report} target="_blank" rel="noreferrer">Отчёт об осмотре →</a>}
            </>
          )}

          {car.description && <><h2 className="section-title">Описание</h2><p className="pre">{car.description}</p></>}
        </div>

        <aside className="car-aside">
          <h1>{car.title} <span className="muted">{car.trim}</span></h1>
          <p className="car-price big">{usd(car.price_usd)}</p>
          {car.price_includes && <p className="muted small">Включено: {car.price_includes}</p>}
          {salon && (
            <div className="actions-row two">
              {salon.phone && <a className="btn btn-gold" href={`tel:${salon.phone.replace(/\s/g, "")}`}><PhoneIcon /> Позвонить</a>}
              {salon.whatsapp && <a className="btn btn-green" href={waUrl(salon, msg)} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
            </div>
          )}
          <MurabahaCalc price={car.price_usd} slug={car.slug} />
        </aside>
      </div>
    </div>
    </>
  )
}

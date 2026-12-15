import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, usd, type CarCard, type CarDetail, type Salon } from '../api'
import { CarCardView } from '../components/Catalog'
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
      <h3>Мурабаха без процентов <small>рассчитайте платёж</small></h3>
      <label>Срок
        <div className="term-row">
          {cfg.terms.map((t) => (
            <button key={t} className={`term ${t === term ? 'active' : ''}`} onClick={() => setTerm(t)}>{t} мес</button>
          ))}
        </div>
      </label>
      <div className="down">
        <div className="down-head"><span>Первый взнос</span><b>{usd(down)} <small>· {Math.round((down / price) * 100)}%</small></b></div>
        <input type="range" min={Math.ceil((price * cfg.min_down_payment_percent) / 100)} max={Math.round(price * 0.9)} step={100}
          value={down} onChange={(e) => setDown(Number(e.target.value))} />
        <div className="down-chips">
          {[cfg.min_down_payment_percent, 40, 50, 70].filter((v, i, a) => v >= cfg.min_down_payment_percent && a.indexOf(v) === i).map((pc) => (
            <button key={pc} className={Math.round((down / price) * 100) === pc ? 'on' : ''} onClick={() => setDown(Math.ceil((price * pc) / 100))}>{pc}%</button>
          ))}
          <input type="number" value={down} min={0} max={price} onChange={(e) => setDown(Number(e.target.value))} aria-label="Сумма взноса" />
        </div>
      </div>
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

const Chevron = ({ dir }: { dir: 1 | -1 }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d={dir === 1 ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
  </svg>
)

export default function CarPage() {
  const { slug = '' } = useParams()
  const [car, setCar] = useState<CarDetail | null>(null)
  const [salon, setSalon] = useState<Salon | null>(null)
  const [similar, setSimilar] = useState<CarCard[]>([])
  const [photo, setPhoto] = useState(0)
  const [notFound, setNotFound] = useState(false)
  const [shared, setShared] = useState(false)
  const [touchX, setTouchX] = useState<number | null>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    setPhoto(0); setCar(null); setNotFound(false)
    api.car(slug).then((c) => {
      setCar(c)
      // Похожие: та же марка, иначе — любые другие
      api.cars(new URLSearchParams({ brand: c.brand })).then((d) => {
        const same = d.results.filter((x) => x.slug !== c.slug)
        if (same.length >= 2) setSimilar(same.slice(0, 4))
        else api.cars(new URLSearchParams()).then((all) => setSimilar([...same, ...all.results.filter((x) => x.slug !== c.slug && !same.some((y) => y.id === x.id))].slice(0, 4)))
      }).catch(() => {})
    }).catch(() => setNotFound(true))
    api.salon().then(setSalon).catch(() => {})
  }, [slug])

  useEffect(() => { if (car) document.title = `${car.title} ${car.year} — LeaderAuto` }, [car])

  if (notFound) return <><SiteBar /><div className="container section"><p className="empty">Автомобиль не найден или уже продан.</p><Link to="/">← На главную</Link></div></>
  if (!car) return <><SiteBar /><div className="page-loader" /></>

  const n = car.photos.length
  const go = (d: number) => n > 1 && setPhoto((p) => (p + d + n) % n)
  const km = car.mileage_km ? `${car.mileage_km.toLocaleString('ru-RU')} км` : 'Без пробега'
  const keySpecs: [string, string | number][] = [
    ['Год', car.year], ['Пробег', km], ['Топливо', car.fuel_label], ['Коробка', car.transmission_label],
  ]
  const specs: [string, string | number | null][] = [
    ['Объём двигателя', car.engine_volume ? `${car.engine_volume} л` : null],
    ['Мощность', car.power_hp ? `${car.power_hp} л.с.` : null],
    ['Батарея', car.battery_kwh ? `${car.battery_kwh} кВт·ч` : null],
    ['Запас хода', car.range_km ? `${car.range_km} км` : null],
    ['Привод', car.drive_label],
    ['Кузов', car.body_label],
    ['Цвет', car.color],
    ['VIN', car.vin_masked],
  ]
  const includes = (car.price_includes || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1))
  const msg = `Здравствуйте! Интересует ${car.title} ${car.year}, ${usd(car.price_usd)}: ${window.location.href}`
  const tel = salon?.phone ? `tel:${salon.phone.replace(/\s/g, '')}` : null

  const share = async () => {
    const data = { title: `${car.title} ${car.year}`, url: window.location.href }
    if (navigator.share) await navigator.share(data).catch(() => {})
    else { await navigator.clipboard.writeText(data.url).catch(() => {}); setShared(true); setTimeout(() => setShared(false), 1500) }
  }

  return (
    <>
    <SiteBar />
    <div className="container car-page">
      <div className="car-top">
        <Link to="/#catalog" className="back">← Все автомобили</Link>
        <button className="share-btn" onClick={share}>{shared ? 'Ссылка скопирована ✓' : 'Поделиться'}</button>
      </div>
      <div className="car-layout">
        <div className="car-gallery">
          <div className="gallery-main"
            onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
            onTouchEnd={(e) => { if (touchX !== null) { const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); setTouchX(null) } }}>
            {n ? <img src={car.photos[photo]?.image} alt={car.title} /> : <div className="car-photo-empty"><span>{car.brand}</span></div>}
            <span className={`status status-${car.status}`}>{car.status_label}</span>
            {car.is_taxi && <span className="taxi-tag">Подходит для такси</span>}
            {n > 1 && <>
              <button className="g-nav prev" onClick={() => go(-1)} aria-label="Предыдущее фото"><Chevron dir={-1} /></button>
              <button className="g-nav next" onClick={() => go(1)} aria-label="Следующее фото"><Chevron dir={1} /></button>
              <span className="g-count">{photo + 1} / {n}</span>
            </>}
          </div>
          {n > 1 && (
            <div className="thumbs">
              {car.photos.map((p, i) => (
                <button key={p.id} className={i === photo ? 'active' : ''} onClick={() => setPhoto(i)}><img src={p.image} alt="" /></button>
              ))}
            </div>
          )}
        </div>

        <aside className="car-aside">
          <div className="car-aside-head">
            <h1>{car.brand} {car.model} <span>{car.trim}</span></h1>
            <ul className="car-specs">{keySpecs.map(([k, v]) => <li key={k}>{v}</li>)}</ul>
          </div>
          <p className="car-price big">{usd(car.price_usd)}</p>
          {includes.length > 0 && (
            <ul className="includes">{includes.map((x) => <li key={x}>{x}</li>)}</ul>
          )}
          {salon && (
            <div className="actions-row two">
              {tel && <a className="btn btn-gold" href={tel}><PhoneIcon /> Позвонить</a>}
              {salon.whatsapp && <a className="btn btn-green" href={waUrl(salon, msg)} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
            </div>
          )}
          <MurabahaCalc price={car.price_usd} slug={car.slug} />
        </aside>

        <div className="car-details">
          <section className="car-block">
            <h2>Характеристики</h2>
            <div className="key-specs">
              {keySpecs.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
            </div>
            {specs.some(([, v]) => v) && (
              <dl className="specs">
                {specs.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            )}
          </section>

          {car.description && <section className="car-block"><h2>Описание</h2><p className="pre">{car.description}</p></section>}

          {(car.china_city || car.delivery_events.length > 0) && (
            <section className="car-block">
              <h2>Доставка из Китая</h2>
              {car.china_city && <p className="muted">Откуда: {car.china_city}{car.eta_date && ` · ожидается ${new Date(car.eta_date).toLocaleDateString('ru-RU')}`}</p>}
              {car.delivery_events.length > 0 && (
                <ol className="timeline">
                  {car.delivery_events.map((e, i) => (
                    <li key={i}><b>{e.stage_label}</b> <span className="muted">{new Date(e.date).toLocaleDateString('ru-RU')}</span>{e.note && <p>{e.note}</p>}</li>
                  ))}
                </ol>
              )}
              {car.inspection_report && <a className="cab-link" href={car.inspection_report} target="_blank" rel="noreferrer">Отчёт об осмотре →</a>}
            </section>
          )}
        </div>
      </div>

      {similar.length > 0 && (
        <section className="similar">
          <h2 className="section-title">Похожие автомобили</h2>
          <div className="car-grid">{similar.map((c) => <CarCardView key={c.id} car={c} />)}</div>
        </section>
      )}
    </div>

    {/* Телефон: цена и связь всегда под рукой */}
    <div className="buy-bar">
      <div><small>{car.brand} {car.model}</small><b>{usd(car.price_usd)}</b></div>
      {tel && <a className="btn btn-gold" href={tel} aria-label="Позвонить"><PhoneIcon /></a>}
      {salon?.whatsapp && <a className="btn btn-green" href={waUrl(salon, msg)} target="_blank" rel="noreferrer"><WhatsAppIcon /> Написать</a>}
    </div>
    </>
  )
}

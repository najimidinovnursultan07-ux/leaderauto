import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, usd, type CarCard, type CarDetail, type Salon } from '../api'
import { CarCardView, catalogUrl } from '../components/Catalog'
import { PhoneIcon, WhatsAppIcon } from '../components/Icons'
import { MurabahaFields, useMurabaha } from '../components/Murabaha'
import { waUrl } from '../components/SalonHeader'
import SiteBar from '../components/SiteBar'

const Chevron = ({ dir }: { dir: 1 | -1 }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d={dir === 1 ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
  </svg>
)

const fmtDate = (s: string) => new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

/** Фото на весь экран: листание стрелками и пальцем, закрытие по Esc, крестику или фону. */
function Lightbox({ car, photo, go, onClose }: { car: CarDetail; photo: number; go: (d: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const touch = useRef<number | null>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { d?.close(); document.body.style.overflow = '' }
  }, [])
  const many = car.photos.length > 1
  return (
    <dialog ref={ref} className="lightbox" aria-label={`Фото ${car.title}`} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1) }}
      onTouchStart={(e) => { touch.current = e.touches.length === 1 ? e.touches[0].clientX : null }}
      onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); touch.current = null }}>
      <img src={car.photos[photo].image} alt={`${car.title}, фото ${photo + 1}`} />
      <button className="lb-close" onClick={onClose} aria-label="Закрыть">×</button>
      {many && <>
        <button className="g-nav prev" onClick={() => go(-1)} aria-label="Предыдущее фото"><Chevron dir={-1} /></button>
        <button className="g-nav next" onClick={() => go(1)} aria-label="Следующее фото"><Chevron dir={1} /></button>
        <span className="g-count">{photo + 1} / {car.photos.length}</span>
      </>}
    </dialog>
  )
}

export default function CarPage() {
  const { slug = '' } = useParams()
  return <CarView key={slug} slug={slug} /> // другой автомобиль — расчёт и фото с чистого листа
}

function CarView({ slug }: { slug: string }) {
  const [car, setCar] = useState<CarDetail | null>(null)
  const [salon, setSalon] = useState<Salon | null>(null)
  const [similar, setSimilar] = useState<CarCard[]>([])
  const [photo, setPhoto] = useState(0)
  const [zoom, setZoom] = useState(false)
  const [failed, setFailed] = useState<'' | 'gone' | 'offline'>('')
  const [shared, setShared] = useState(false)
  const [touchX, setTouchX] = useState<number | null>(null)
  const m = useMurabaha(car?.price_usd)

  const load = useCallback(() => {
    setFailed('')
    api.salon().then(setSalon).catch(() => {})
    api.car(slug).then((c) => {
      setCar(c)
      // Похожие: та же марка, иначе — любые другие
      api.cars(new URLSearchParams({ brand: c.brand })).then((d) => {
        const same = d.results.filter((x) => x.slug !== c.slug)
        if (same.length >= 2) setSimilar(same.slice(0, 4))
        else api.cars(new URLSearchParams()).then((all) => setSimilar([...same, ...all.results.filter((x) => x.slug !== c.slug && !same.some((y) => y.id === x.id))].slice(0, 4))).catch(() => {})
      }).catch(() => {})
    }).catch((e: Error) => setFailed(e.message.startsWith('API 404') ? 'gone' : 'offline'))
  }, [slug])

  useEffect(() => { window.scrollTo(0, 0); load() }, [load])

  useEffect(() => { if (car) document.title = `${car.title} ${car.year} — LeaderAuto` }, [car])

  if (failed) return (
    <>
      <SiteBar />
      <div className="container narrow section">
        <div className="panel apply-stop">
          {failed === 'gone' ? <>
            <h2>Этого автомобиля уже нет</h2>
            <p className="muted">Скорее всего, его купили. Посмотрите другие в каталоге.</p>
            <Link to="/#catalog" className="btn btn-gold">Открыть каталог</Link>
          </> : <>
            <h2>Нет связи с сервером</h2>
            <p className="muted">Проверьте интернет и попробуйте ещё раз.</p>
            <button className="btn btn-gold" onClick={load}>Повторить</button>
          </>}
        </div>
      </div>
    </>
  )
  if (!car) return <><SiteBar /><div className="page-loader" /></>

  const n = car.photos.length
  const go = (d: number) => n > 1 && setPhoto((p) => (p + d + n) % n)
  const km = car.mileage_km ? `${car.mileage_km.toLocaleString('ru-RU')} км` : 'Без пробега'
  const chips = [car.year, km, car.fuel_label, car.transmission_label]
  const specs: [string, string | number | null][] = [
    ['Год', car.year], ['Пробег', km], ['Топливо', car.fuel_label], ['Коробка', car.transmission_label],
    ['Объём двигателя', car.engine_volume ? `${car.engine_volume} л` : null],
    ['Мощность', car.power_hp ? `${car.power_hp} л.с.` : null],
    ['Батарея', car.battery_kwh ? `${car.battery_kwh} кВт·ч` : null],
    ['Запас хода', car.range_km ? `${car.range_km} км` : null],
    ['Привод', car.drive_label],
    ['Кузов', car.body_label],
    ['Цвет', car.color],
    ['VIN', car.vin_masked],
  ]
  const includes = (car.price_includes || '').trim().replace(/[.;,\s]+$/, '')
  const applyUrl = `/apply/${car.slug}${m.cfg ? `?term=${m.term}&down=${m.down}` : ''}`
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
        <Link to={catalogUrl()} className="back">← Все автомобили</Link>
        <button className="share-btn" onClick={share}>{shared ? 'Ссылка скопирована ✓' : 'Поделиться'}</button>
      </div>
      <div className="car-layout">
        <div className="car-gallery">
          <div className="gallery-main"
            onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
            onTouchEnd={(e) => { if (touchX !== null) { const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); setTouchX(null) } }}>
            {n ? <button className="g-open" onClick={() => setZoom(true)} aria-label="Открыть фото на весь экран"><img src={car.photos[photo]?.image} alt={car.title} /></button> : <div className="car-photo-empty"><span>{car.brand}</span></div>}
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
                <button key={p.id} className={i === photo ? 'active' : ''} aria-label={`Фото ${i + 1}`} onClick={() => setPhoto(i)}><img src={p.image} alt="" /></button>
              ))}
            </div>
          )}
        </div>

        <aside className="car-aside">
          <div className="car-aside-head">
            <h1>{car.brand} {car.model} <span>{car.trim}</span></h1>
            <ul className="car-specs">{chips.map((v) => <li key={v}>{v}</li>)}</ul>
          </div>
          <div className="car-cost">
            <p className="car-price big">{usd(car.price_usd)}</p>
            {includes && <p className="muted">В цену входит: {includes[0].toLowerCase() + includes.slice(1)}</p>}
          </div>

          {m.cfg && (
            <div className="calc">
              <h3>Рассрочка без процентов <small>мурабаха</small></h3>
              <MurabahaFields price={car.price_usd} m={m} />
              {m.err && <p className="error">{m.err}</p>}
              {m.res && (
                <div className={`calc-sum ${m.ready ? '' : 'stale'}`}>
                  <div><span>Ежемесячно</span><b>{usd(m.res.monthly)}</b></div>
                  <p>Наценка салона {usd(m.res.markup)}, фиксированная. Всего {usd(m.res.total)}.</p>
                </div>
              )}
            </div>
          )}
          <div className="car-buy">
            {m.cfg && (m.res
              ? <Link className="btn btn-gold wide" to={applyUrl}>Оформить рассрочку</Link>
              : <button className="btn btn-gold wide" disabled>Оформить рассрочку</button>)}
            <Link className="btn btn-outline wide" to={`/apply/${car.slug}?kind=cash`}>Купить сразу за {usd(car.price_usd)}</Link>
          </div>
          {salon && (
            <div className="car-ask">
              <span>Есть вопрос?</span>
              {tel && <a href={tel}><PhoneIcon size={17} /> Позвонить</a>}
              {salon.whatsapp && <a className="wa" href={waUrl(salon, msg)} target="_blank" rel="noreferrer"><WhatsAppIcon size={17} /> WhatsApp</a>}
            </div>
          )}
        </aside>

        <div className="car-details">
          <section className="car-block">
            <h2>Характеристики</h2>
            <dl className="specs">
              {specs.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
            {car.video_url && <a className="cab-link" href={car.video_url} target="_blank" rel="noreferrer">Смотреть видео →</a>}
          </section>

          {car.description && <section className="car-block"><h2>Описание</h2><p className="pre">{car.description}</p></section>}

          {(car.china_city || car.eta_date || car.inspection_report || car.delivery_events.length > 0) && (
            <section className="car-block">
              <h2>Доставка из Китая</h2>
              <p className="muted">{car.china_city && <>Откуда: {car.china_city}</>}{car.china_city && car.eta_date && ' · '}{car.eta_date && <>ожидаем {fmtDate(car.eta_date)}</>}</p>
              {car.delivery_events.length > 0 && (
                <ol className="timeline">
                  {car.delivery_events.map((e, i) => (
                    <li key={i}><b>{e.stage_label}</b> <span className="muted">{fmtDate(e.date)}</span>{e.note && <p>{e.note}</p>}</li>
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

    {zoom && n > 0 && <Lightbox car={car} photo={photo} go={go} onClose={() => setZoom(false)} />}

    {/* Телефон: платёж и оформление всегда под рукой */}
    <div className="buy-bar">
      <div>{m.res
        ? <><b>{usd(m.res.monthly)} <small>в месяц</small></b><small>цена {usd(car.price_usd)}</small></>
        : <><small>{car.brand} {car.model}</small><b>{usd(car.price_usd)}</b></>}</div>
      {salon?.whatsapp && <a className="btn btn-green" href={waUrl(salon, msg)} target="_blank" rel="noreferrer" aria-label="Написать в WhatsApp"><WhatsAppIcon /></a>}
      <Link className="btn btn-gold" to={applyUrl}>Оформить</Link>
    </div>
    </>
  )
}

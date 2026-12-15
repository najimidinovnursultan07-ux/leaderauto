import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, usd, type CarCard, type Salon } from '../api'
import { useToken } from '../auth'
import { CheckBadge, ClockIcon, PhoneIcon, PinIcon, RouteIcon, ShareIcon, WhatsAppIcon } from './Icons'

export function routeUrl(s: Salon) {
  if (s.gis_url) return s.gis_url
  if (s.lat && s.lng) return `https://2gis.kg/bishkek/directions/points/%7C${s.lng}%2C${s.lat}`
  return `https://2gis.kg/bishkek/search/${encodeURIComponent(s.address)}`
}

export function waUrl(s: Salon, text?: string) {
  return `https://wa.me/${s.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text ?? s.whatsapp_text)}`
}

export const telUrl = (phone: string) => `tel:${phone.replace(/\s/g, '')}`

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

const CopyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
)

/** Витрина: свежие машины из каталога (фото, если есть, иначе фирменная заглушка). */
function Showcase({ cars }: { cars: CarCard[] }) {
  if (!cars.length) return null
  const [main, ...rest] = cars
  const photo = main.photos[0]?.image
  return (
    <div className="hx-show">
      <Link to={`/cars/${main.slug}`} className="hx-car main">
        <div className={`hx-car-img ${photo ? '' : 'empty'}`}>
          {photo ? <img src={photo} alt={main.title} /> : <span>{main.brand}</span>}
          {main.is_new && <em>Новый</em>}
        </div>
        <div className="hx-car-body">
          <div><small>{main.year} · {main.fuel_label}</small><b>{main.brand} {main.model}</b></div>
          <strong>{usd(main.price_usd)}</strong>
        </div>
      </Link>
      <div className="hx-mini">
        {rest.slice(0, 2).map((c) => (
          <Link key={c.id} to={`/cars/${c.slug}`} className="hx-car">
            <div className={`hx-car-img ${c.photos[0] ? '' : 'empty'}`}>
              {c.photos[0] ? <img src={c.photos[0].image} alt={c.title} /> : <span>{c.brand}</span>}
            </div>
            <div className="hx-car-body"><div><small>{c.year}</small><b>{c.brand} {c.model}</b></div><strong>{usd(c.price_usd)}</strong></div>
          </Link>
        ))}
      </div>
    </div>
  )
}

export default function SalonHeader({ salon }: { salon: Salon }) {
  const token = useToken()
  const [copied, setCopied] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const [cars, setCars] = useState<CarCard[]>([])
  const logoSrc = logoFailed ? null : salon.logo || '/logo.png'
  const { cars_total, brands_total } = salon.stats
  const highlights = salon.highlights.split(',').map((s) => s.trim()).filter(Boolean)
  const initials = salon.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  useEffect(() => { api.cars(new URLSearchParams()).then((p) => setCars(p.results.slice(0, 3))).catch(() => {}) }, [])

  const share = async () => {
    const data = { title: salon.name, url: window.location.href }
    if (navigator.share) await navigator.share(data).catch(() => {})
    else { await navigator.clipboard.writeText(data.url); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  }
  const copyPhone = async () => {
    await navigator.clipboard.writeText(salon.phone).catch(() => {})
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }

  return (
    <header className="hx">
      <nav className="container hx-nav">
        <a href="#top" className="hx-brand">
          <span className="hx-logo">{logoSrc ? <img src={logoSrc} alt="" onError={() => setLogoFailed(true)} /> : initials}</span>
          <span>{salon.name}</span>
        </a>
        <div className="hx-links">
          <a href="#catalog">Каталог</a>
          <a href="#video">Видео</a>
          <a href="#contacts">Контакты</a>
        </div>
        <div className="hx-nav-right">
          {salon.phone && <a className="hx-nav-phone" href={telUrl(salon.phone)}>{salon.phone}</a>}
          <Link to={token ? '/cabinet' : '/login'} className="hx-cab">{token ? 'Мои заявки' : 'Кабинет'}</Link>
          <button className="hx-icon" onClick={share} aria-label="Поделиться" title={copied ? 'Скопировано' : 'Поделиться'}><ShareIcon /></button>
        </div>
      </nav>

      <div className="container hx-body" id="top">
        <div className="hx-copy">
          <div className="hx-tags">
            {salon.verified && <span className="hx-verified"><CheckBadge size={14} /> Проверенный дилер</span>}
            {salon.address && <span><PinIcon size={14} /> {salon.address}</span>}
          </div>
          <h1>Авто из Китая —<br /><em>в рассрочку без&nbsp;процентов</em></h1>
          <p className="hx-lead">Мурабаха: цена фиксируется в договоре и не растёт — никаких процентов и штрафов. Каждую машину проверяем перед продажей.</p>
          <div className="hx-cta">
            <a href="#catalog" className="btn btn-gold hx-main-btn">Смотреть {cars_total} авто <Arrow /></a>
            {salon.whatsapp && <a className="btn hx-wa" href={waUrl(salon)} target="_blank" rel="noreferrer"><WhatsAppIcon /> Написать</a>}
            {salon.phone && <a className="btn hx-ghost hx-call" href={telUrl(salon.phone)} aria-label="Позвонить"><PhoneIcon /></a>}
          </div>
          <dl className="hx-facts">
            <div><dt>{cars_total}</dt><dd>авто в наличии</dd></div>
            <div><dt>{brands_total}</dt><dd>{plural(brands_total, 'марка', 'марки', 'марок')}</dd></div>
            <div><dt>0%</dt><dd>переплаты</dd></div>
          </dl>
        </div>
        <Showcase cars={cars} />
      </div>

      <div className="container">
        <div className="hx-info" id="contacts">
          {highlights.length > 0 && <ul className="hx-hl">{highlights.map((h) => <li key={h}>{h}</li>)}</ul>}
          <div className="hx-contacts">
            {salon.work_hours && <span><ClockIcon size={16} /> {salon.work_hours}</span>}
            <a href={routeUrl(salon)} target="_blank" rel="noreferrer"><RouteIcon size={16} /> Маршрут</a>
            {salon.phone && <span className="hx-phone"><a href={telUrl(salon.phone)}>{salon.phone}</a>
              <button onClick={copyPhone} aria-label="Скопировать номер">{copied ? '✓' : <CopyIcon />}</button></span>}
          </div>
        </div>
      </div>
    </header>
  )
}

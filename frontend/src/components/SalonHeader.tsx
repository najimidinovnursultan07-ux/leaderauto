import { Link } from 'react-router-dom'
import type { Salon } from '../api'
import { useToken } from '../auth'
import { CheckBadge, PhoneIcon, PinIcon, RouteIcon, ShareIcon, WhatsAppIcon } from './Icons'

export function routeUrl(s: Salon) {
  if (s.gis_url) return s.gis_url
  if (s.lat && s.lng) return `https://2gis.kg/bishkek/directions/points/%7C${s.lng}%2C${s.lat}`
  return `https://2gis.kg/bishkek/search/${encodeURIComponent(s.address)}`
}

export function waUrl(s: Salon, text?: string) {
  return `https://wa.me/${s.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text ?? s.whatsapp_text)}`
}

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export default function SalonHeader({ salon }: { salon: Salon }) {
  const share = async () => {
    const data = { title: salon.name, url: window.location.href }
    if (navigator.share) await navigator.share(data).catch(() => {})
    else await navigator.clipboard.writeText(data.url)
  }
  const { cars_total, brands_total, new_total } = salon.stats
  const token = useToken()

  return (
    <header className="hero">
      <div className="hero-cover" style={salon.cover ? { backgroundImage: `url(${salon.cover})` } : undefined}>
        <div className="container hero-top">
          <Link to={token ? '/cabinet' : '/login'} className="pill glass">{token ? 'Мои заявки' : 'Личный кабинет'}</Link>
          <button className="icon-btn glass" onClick={share} aria-label="Поделиться"><ShareIcon /></button>
        </div>
      </div>

      <div className="container">
        <div className="profile-card">
          <div className="profile-main">
            <div className="profile-logo">
              {salon.logo ? <img src={salon.logo} alt={salon.name} /> : <span>{salon.name.slice(0, 2).toUpperCase()}</span>}
            </div>
            <div className="profile-info">
              <div className="profile-title">
                <h1>{salon.name}</h1>
                {salon.verified && <span className="badge-verified"><CheckBadge size={16} /> Проверенный дилер</span>}
              </div>
              <p className="muted">Пока нет отзывов</p>
              {salon.address && <p className="profile-address"><PinIcon size={18} /> {salon.address}</p>}
            </div>
            <div className="profile-actions">
              <div className="actions-row">
                {salon.phone && <a className="btn btn-blue" href={`tel:${salon.phone}`}><PhoneIcon /> Позвонить</a>}
                {salon.whatsapp && <a className="btn btn-green" href={waUrl(salon)} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
              </div>
              <a className="btn btn-outline" href={routeUrl(salon)} target="_blank" rel="noreferrer"><RouteIcon /> Маршрут</a>
              {salon.phone && <a className="profile-phone" href={`tel:${salon.phone}`}>{salon.phone}</a>}
            </div>
          </div>

          <div className="profile-bottom">
            <div className="stats">
              <div><b>{cars_total}</b><span>{plural(cars_total, 'автомобиль', 'автомобиля', 'автомобилей')} в наличии</span></div>
              <div><b>{brands_total}</b><span>{plural(brands_total, 'марка', 'марки', 'марок')}</span></div>
              <div><b>{new_total}</b><span>новых авто</span></div>
            </div>
            {salon.about_ru && (
              <div className="about">
                <h3>О салоне</h3>
                <p>{salon.about_ru}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

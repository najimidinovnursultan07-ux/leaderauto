import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Salon } from '../api'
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

/** «Ежедневно 9:00–19:00» → открыт ли салон сейчас (время Бишкека). Другой формат — не показываем. */
function openState(hours: string): { open: boolean; text: string } | null {
  const m = hours.match(/^\s*ежедневно[^\d]*(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})\s*$/i)
  if (!m) return null
  const from = +m[1] * 60 + +m[2], to = +m[3] * 60 + +m[4]
  if (from >= to) return null
  const now = new Date(Date.now() + 6 * 3600_000)
  const cur = now.getUTCHours() * 60 + now.getUTCMinutes()
  return cur >= from && cur < to ? { open: true, text: `Открыто до ${m[3]}:${m[4]}` } : { open: false, text: `Закрыто, откроемся в ${m[1]}:${m[2]}` }
}

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

const CarIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 17h14M5 17a2 2 0 1 1-4 0v-4l2.5-6A2 2 0 0 1 5.4 6h13.2a2 2 0 0 1 1.9 1l2.5 6v4a2 2 0 1 1-4 0" /><path d="M3 13h18" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" />
  </svg>
)
const TagIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.5" />
  </svg>
)
const SparkIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" />
  </svg>
)
const CopyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

export default function SalonHeader({ salon }: { salon: Salon }) {
  const token = useToken()
  const [copied, setCopied] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  // Логотип из админки; если не загружен — файл public/logo.png
  const logoSrc = logoFailed ? null : salon.logo || '/logo.png'
  const { cars_total, brands_total, new_total } = salon.stats
  const highlights = salon.highlights.split(',').map((s) => s.trim()).filter(Boolean)
  const hours = openState(salon.work_hours)
  const initials = salon.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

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
    <header className="hero">
      <div className={`hero-cover ${salon.cover ? 'has-photo' : ''}`} style={salon.cover ? { backgroundImage: `linear-gradient(rgba(10,10,12,.35), rgba(10,10,12,.05) 40%, rgba(10,10,12,.45)), url(${salon.cover})` } : undefined}>
        <div className="container hero-top">
          <Link to={token ? '/cabinet' : '/login'} className="pill glass">{token ? 'Мои заявки' : 'Личный кабинет'}</Link>
          <button className="icon-btn glass" onClick={share} aria-label="Поделиться"><ShareIcon /></button>
        </div>
      </div>

      <div className="container">
        <div className="profile-card">
          <div className="profile-main">
            <div className="profile-logo">
              {logoSrc ? <img src={logoSrc} alt={salon.name} onError={() => setLogoFailed(true)} /> : <span>{initials}</span>}
            </div>

            <div className="profile-info">
              <div className="profile-title">
                <h1>{salon.name}</h1>
                {salon.verified && <span className="badge-verified"><CheckBadge size={15} /> Проверенный дилер</span>}
              </div>
              {salon.slogan && <p className="profile-slogan">{salon.slogan}</p>}
              <ul className="profile-meta">
                {salon.address && <li><PinIcon size={16} /> {salon.address}</li>}
                {salon.work_hours && <li><ClockIcon size={16} /> {salon.work_hours}</li>}
                {hours && <li className={`open-now ${hours.open ? 'on' : ''}`}><i />{hours.text}</li>}
              </ul>
              {highlights.length > 0 && (
                <ul className="profile-highlights">
                  {highlights.map((h) => <li key={h}>{h}</li>)}
                </ul>
              )}
              <div className="profile-stats">
                <a href="#catalog"><CarIcon /><b>{cars_total}</b> в наличии</a>
                <a href="#catalog"><TagIcon /><b>{brands_total}</b> {plural(brands_total, 'марка', 'марки', 'марок')}</a>
                {new_total > 0 && <a href="#catalog"><SparkIcon /><b>{new_total}</b> {plural(new_total, 'новое авто', 'новых авто', 'новых авто')}</a>}
              </div>
            </div>

            <div className="profile-actions">
              <div className="actions-row">
                {salon.phone && <a className="btn btn-gold" href={telUrl(salon.phone)}><PhoneIcon /> Позвонить</a>}
                {salon.whatsapp && <a className="btn btn-green" href={waUrl(salon)} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
                <a className="btn btn-outline" href={routeUrl(salon)} target="_blank" rel="noreferrer"><RouteIcon /> Маршрут</a>
              </div>
              {salon.phone && (
                <div className="profile-phone">
                  <a href={telUrl(salon.phone)}>{salon.phone}</a>
                  <button onClick={copyPhone} aria-label="Скопировать номер" title="Скопировать номер">{copied ? '✓' : <CopyIcon />}</button>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </header>
  )
}

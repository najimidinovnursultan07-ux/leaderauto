import type { Salon } from '../api'
import { ClockIcon, PhoneIcon, PinIcon, RouteIcon, WhatsAppIcon } from './Icons'
import { routeUrl, waUrl } from './SalonHeader'

function osmEmbed(lat: number, lng: number) {
  const d = 0.006
  const bbox = [lng - d, lat - d / 2, lng + d, lat + d / 2].join(',')
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`
}

export default function Footer({ salon }: { salon: Salon }) {
  const lat = Number(salon.lat), lng = Number(salon.lng)
  const hasMap = salon.lat && salon.lng && !Number.isNaN(lat)

  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-info">
          <h3>{salon.name}</h3>
          {salon.about_ru && <p className="footer-about">{salon.about_ru}</p>}
          <ul>
            {salon.address && <li><PinIcon size={18} /> {salon.address}</li>}
            {salon.phone && <li><PhoneIcon size={18} /> <a href={`tel:${salon.phone.replace(/\s/g, "")}`}>{salon.phone}</a></li>}
            {salon.phone_extra && <li><PhoneIcon size={18} /> <a href={`tel:${salon.phone_extra.replace(/\s/g, "")}`}>{salon.phone_extra}</a></li>}
            {salon.whatsapp && <li><WhatsAppIcon size={18} /> <a href={waUrl(salon)} target="_blank" rel="noreferrer">WhatsApp</a></li>}
            {salon.work_hours && <li><ClockIcon size={18} /> {salon.work_hours}</li>}
          </ul>
          <div className="footer-social">
            {salon.instagram && <a href={`https://instagram.com/${salon.instagram}`} target="_blank" rel="noreferrer">Instagram</a>}
            {salon.telegram && <a href={`https://t.me/${salon.telegram}`} target="_blank" rel="noreferrer">Telegram</a>}
          </div>
          <a className="btn btn-gold" href={routeUrl(salon)} target="_blank" rel="noreferrer"><RouteIcon /> Маршрут</a>
        </div>

        {hasMap && (
          <div className="footer-map">
            <iframe title="Карта" src={osmEmbed(lat, lng)} loading="lazy" />
            <a className="btn btn-outline map-btn" href={routeUrl(salon)} target="_blank" rel="noreferrer"><PinIcon size={18} /> Открыть в 2ГИС</a>
          </div>
        )}
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} {salon.name}</span>
        <span className="muted">Оплата производится в офисе салона</span>
      </div>
    </footer>
  )
}

export type Salon = {
  name: string
  logo: string | null
  cover: string | null
  verified: boolean
  slogan: string
  highlights: string
  about_ru: string
  about_ky: string
  address: string
  lat: string | null
  lng: string | null
  phone: string
  phone_extra: string
  whatsapp: string
  whatsapp_text: string
  telegram: string
  instagram: string
  work_hours: string
  gis_url: string
  stats: { cars_total: number; in_stock?: number; brands_total: number; new_total: number }
}

export type Reel = {
  id: number
  title: string
  source_type: 'mp4' | 'youtube' | 'instagram'
  src: string
  poster: string | null
  sound_default_on: boolean
  car_slug: string | null
  car_title: string | null
  car_price: number | null
}

export type QuickFilter = {
  slug: string
  title: string
  kind: 'taxi' | 'price'
  price_min: number | null
  price_max: number | null
  icon: string
  count: number
}

export type CarCard = {
  id: number
  slug: string
  title: string
  brand: string
  model: string
  trim: string
  year: number
  mileage_km: number
  fuel: string
  fuel_label: string
  transmission_label: string
  price_usd: number
  monthly_from?: number | null
  is_taxi: boolean
  is_new: boolean
  status: string
  status_label: string
  photos: { id: number; image: string }[]
}

export type CarDetail = CarCard & {
  vin_masked: string
  engine_volume: string | null
  power_hp: number | null
  battery_kwh: string | null
  range_km: number | null
  drive_label: string
  body_label: string
  color: string
  price_includes: string
  china_city: string
  purchase_date: string | null
  eta_date: string | null
  inspection_report: string | null
  description: string
  video_url: string
  delivery_events: { stage: string; stage_label: string; date: string; note: string }[]
}

export type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Сервер может «просыпаться» после простоя: при сбое сети или ошибке 5xx пробуем ещё несколько раз. */
async function get<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`/api/${path}`).catch(() => null)
    if (res?.ok) return res.json()
    if ((res && res.status < 500) || attempt >= 3) throw new Error(`API ${res?.status ?? 'network'}: ${path}`)
    await wait(1500 * (attempt + 1))
  }
}

/** Последний удачный ответ — чтобы повторный визит открывался сразу, а свежие данные приходили следом. */
const CACHE = 'la_cache:'
export function cached<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(CACHE + key) ?? 'null') } catch { return null }
}
export function remember<T>(key: string, value: T): T {
  try { localStorage.setItem(CACHE + key, JSON.stringify(value)) } catch { /* хранилище недоступно */ }
  return value
}

export const api = {
  salon: () => get<Salon>('salon/'),
  reels: () => get<Reel[]>('reels/'),
  quickFilters: () => get<QuickFilter[]>('quick-filters/'),
  brands: () => get<{ id: number; name: string }[]>('brands/'),
  cars: (params: URLSearchParams) => get<Page<CarCard>>(`cars/?${params}`),
  car: (slug: string) => get<CarDetail>(`cars/${slug}/`),
}

export const usd = (n: number) => '$' + n.toLocaleString('ru-RU')

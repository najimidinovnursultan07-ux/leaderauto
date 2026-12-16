import { useEffect, useState, useSyncExternalStore } from 'react'

const KEY = 'la_staff_token'
const listeners = new Set<() => void>()

export const getStaffToken = () => localStorage.getItem(KEY)
export function setStaffToken(t: string | null) {
  if (t) localStorage.setItem(KEY, t)
  else localStorage.removeItem(KEY)
  listeners.forEach((l) => l())
}
export function useStaffToken() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, getStaffToken)
}

export class PanelError extends Error {
  status: number
  fields: Record<string, string>
  constructor(status: number, data: Record<string, unknown>) {
    const fields: Record<string, string> = {}
    for (const [k, v] of Object.entries(data)) {
      if (k === 'detail') continue
      const text = Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(' ') : typeof v === 'string' ? v : ''
      if (text) fields[k] = text
    }
    super(typeof data.detail === 'string' ? data.detail : Object.values(fields)[0] || (status === 403 ? 'Недостаточно прав.' : 'Не удалось сохранить. Проверьте поля.'))
    this.status = status
    this.fields = fields
  }
}

type Opts = { method?: string; body?: unknown }

/** Запрос к /api/panel/… с токеном сотрудника. body — объект (JSON) или FormData. */
export async function panel<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = {}
  const t = getStaffToken()
  if (t) headers.Authorization = `Token ${t}`
  let body: BodyInit | undefined
  if (opts.body instanceof FormData) body = opts.body
  else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers['Content-Type'] = 'application/json' }
  const url = path.startsWith('/') ? path : `/api/panel/${path}`
  const method = opts.method ?? (body ? 'POST' : 'GET')
  let res: Response | null = null
  // Чтение повторяем: сервер может «просыпаться» после простоя. Сохранение не повторяем, чтобы не создать дубль.
  for (let attempt = 0; attempt < (method === 'GET' ? 4 : 1); attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1500 * attempt))
    res = await fetch(url, { method, headers, body }).catch(() => null)
    if (res && res.status < 500) break
  }
  if (!res) throw new PanelError(0, { detail: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.' })
  if (res.status >= 500) throw new PanelError(res.status, { detail: 'Сервер не ответил. Попробуйте ещё раз через минуту.' })
  if (res.status === 401) setStaffToken(null)
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new PanelError(res.status, data)
  return data as T
}

/** Приватный файл (документ клиента, договор) — открывается в новой вкладке. */
export async function openFile(apiPath: string) {
  const win = window.open('', '_blank')
  const res = await fetch(`/api/${apiPath}`, { headers: { Authorization: `Token ${getStaffToken()}` } })
  if (!res.ok) { win?.close(); alert('Файл недоступен'); return }
  const url = URL.createObjectURL(await res.blob())
  if (win) win.location.href = url
  else window.location.href = url
}

/** Закрытый файл как blob-ссылка (для превью картинок). Освобождается при размонтировании. */
export function usePrivateFileUrl(apiPath: string | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!apiPath) return
    let objectUrl: string | null = null
    let alive = true
    fetch(`/api/${apiPath}`, { headers: { Authorization: `Token ${getStaffToken()}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b && alive) { objectUrl = URL.createObjectURL(b); setUrl(objectUrl) } })
      .catch(() => {})
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [apiPath])
  return url
}

/** Загрузка данных с флагом и перезагрузкой. */
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!path) return
    let alive = true
    setError('')
    panel<T>(path).then((d) => alive && setData(d)).catch((e: Error) => alive && setError(e.message))
    return () => { alive = false }
  }, [path, tick])
  return { data, setData, error, reload: () => setTick((t) => t + 1) }
}

/** Объект → FormData (файлы, булевы, пустые значения). */
export function toForm(values: Record<string, unknown>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) continue
    if (v instanceof File) f.append(k, v)
    else if (v === null) f.append(k, '')
    else if (typeof v === 'boolean') f.append(k, v ? 'true' : 'false')
    else f.append(k, String(v))
  }
  return f
}

/** Сколько полных дней заявка без движения. */
export const idleDays = (s: string) => Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000)
export function plural(n: number, one: string, few: string, many: string) {
  const a = n % 10, b = n % 100
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many
}
export const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`

export const usd = (n: number | null | undefined) => (n == null ? '—' : '$' + n.toLocaleString('ru-RU'))
export const dt = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
export const d = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('ru-RU') : '—')

export type Role = 'admin' | 'content' | 'manager'
export type Me = { id: number; username: string; full_name: string; role: Role; role_label: string; roles: Role[] }
export type Pulse = { by_status: Record<string, number>; attention: number; last_id: number }
export type PageOf<T> = { count: number; next: string | null; previous: string | null; results: T[] }

export const STATUS_TONE: Record<string, string> = {
  new: 'blue', assigned: 'blue', collecting: 'amber', review: 'violet', approved: 'green', rejected: 'red',
  contract: 'gold', confirmed: 'gold', ready: 'green', closed: 'gray', cancelled: 'gray',
  in_stock: 'green', in_transit: 'blue', customs: 'amber', on_order: 'violet', sold: 'gray',
  published: 'green', draft: 'amber', hidden: 'gray', pending: 'amber', accepted: 'green',
}

import { useSyncExternalStore } from 'react'

const KEY = 'la_token'
const listeners = new Set<() => void>()

export const getToken = () => localStorage.getItem(KEY)
export function setToken(t: string | null) {
  if (t) localStorage.setItem(KEY, t)
  else localStorage.removeItem(KEY)
  listeners.forEach((l) => l())
}
export function useToken() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, getToken)
}

export class ApiError extends Error {
  data: Record<string, unknown>
  status: number
  constructor(status: number, data: Record<string, unknown>) {
    super(errorText(data))
    this.status = status
    this.data = data
  }
}

function errorText(d: Record<string, unknown>): string {
  if (typeof d.detail === 'string') return d.detail
  const parts = Object.values(d).flat().filter((v) => typeof v === 'string')
  return parts.join(' ') || 'Что-то пошло не так. Попробуйте ещё раз.'
}

/** Запрос к API с токеном клиента. body — объект (JSON) или FormData. */
export async function authFetch<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  const t = getToken()
  if (t) headers.Authorization = `Token ${t}`
  let body: BodyInit | undefined
  if (opts.body instanceof FormData) body = opts.body
  else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers['Content-Type'] = 'application/json' }
  const res = await fetch(`/api/${path}`, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body })
  if (res.status === 401) setToken(null)
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data)
  return data as T
}

/** Открыть приватный файл (документ, договор) в новой вкладке. */
export async function openPrivateFile(path: string) {
  const win = window.open('', '_blank')
  const res = await fetch(`/api/${path}`, { headers: { Authorization: `Token ${getToken()}` } })
  if (!res.ok) { win?.close(); alert('Файл недоступен'); return }
  const url = URL.createObjectURL(await res.blob())
  if (win) win.location.href = url
  else window.location.href = url
}

export type Profile = { full_name: string; phone: string; inn: string }

export type AppListItem = {
  id: number
  car_title: string
  car_slug: string
  car_photo: string | null
  kind: 'murabaha' | 'cash'
  kind_label: string
  status: string
  status_label: string
  total: number
  monthly: number
  term_months: number | null
  created_at: string
}

export type AppDetail = AppListItem & {
  price: number
  down_payment: number
  markup: number
  note: string
  can_upload: boolean
  manager: { full_name: string; phone: string; whatsapp: string; photo: string | null } | null
  documents: { id: number; doc_type: number; doc_type_name: string; status: string; status_label: string; comment: string; filename: string }[]
  doc_types: { id: number; name: string; is_required: boolean; for_guarantor: boolean }[]
  missing: string[]
  history: { status: string; label: string; at: string; comment: string }[]
  contract: { text: string; has_pdf: boolean; generated_at: string; confirmed_at: string | null } | null
  schedule: { n: number; due_date: string; amount: number }[]
}

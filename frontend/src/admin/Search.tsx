import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { can, NAV, useMe } from './AdminApp'
import { panel, usd, type PageOf } from './lib'
import { Icon } from './ui'
import type { AppRow } from './pages/Applications'

type Hit = { key: string; to: string; icon: string; title: string; sub: string }
type CarHit = { id: number; title: string; price_usd: number; status_label: string }

/** Быстрый поиск по заявкам, машинам и разделам (Ctrl+K). */
export default function Search({ onClose }: { onClose: () => void }) {
  const me = useMe()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Hit[]>([])
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  const text = q.trim().toLowerCase()
  const quick: Hit[] = [
    ...(can(me, 'content') ? [{ key: 'new-car', to: '/admin/cars/new', icon: 'plus', title: 'Добавить авто', sub: 'Действие' }] : []),
    ...NAV.flatMap((g) => g.items).filter((i) => i.role === 'any' || can(me, i.role)).map((i) => ({ key: i.to, to: i.to, icon: i.icon, title: i.label, sub: 'Раздел' })),
  ].filter((h) => !text || h.title.toLowerCase().includes(text))
  const hits = [...found, ...quick]

  useEffect(() => {
    setActive(0)
    if (text.length < 2) { setFound([]); setLoading(false); return }
    let alive = true
    setLoading(true)
    const s = encodeURIComponent(text)
    const t = setTimeout(async () => {
      const [apps, cars] = await Promise.all([
        can(me, 'manager') ? panel<PageOf<AppRow>>(`applications/?page_size=6&search=${s}`).catch(() => null) : null,
        can(me, 'content') ? panel<PageOf<CarHit>>(`cars/?page_size=6&search=${s}`).catch(() => null) : null,
      ])
      if (!alive) return
      setFound([
        ...(apps?.results ?? []).map((a) => ({ key: `a${a.id}`, to: `/admin/applications/${a.id}`, icon: 'apps', title: `№${a.id} · ${a.client_name || a.client_phone}`, sub: `${a.car_title} · ${a.status_label}` })),
        ...(cars?.results ?? []).map((c) => ({ key: `c${c.id}`, to: `/admin/cars/${c.id}`, icon: 'car', title: c.title, sub: `${usd(c.price_usd)} · ${c.status_label}` })),
      ])
      setLoading(false)
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { list.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' }) }, [active])

  const go = (h?: Hit) => { if (h) { nav(h.to); onClose() } }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, hits.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); go(hits[active]) }
  }

  return (
    <div className="a-modal-bg a-find-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="a-find" role="dialog" aria-modal aria-label="Поиск" onKeyDown={onKey}>
        <div className="a-find-input">
          <Icon name="search" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Клиент, телефон, машина или раздел" />
          <button className="a-icon-btn" onClick={onClose} aria-label="Закрыть"><Icon name="close" size={18} /></button>
        </div>
        <div className="a-find-list" ref={list}>
          {hits.map((h, i) => (
            <button key={h.key} className={i === active ? 'active' : ''} onMouseMove={() => setActive(i)} onClick={() => go(h)}>
              <span className="a-find-ico"><Icon name={h.icon} size={18} /></span>
              <span><b>{h.title}</b><small>{h.sub}</small></span>
            </button>
          ))}
          {loading && <p className="a-muted">Ищем…</p>}
          {!loading && hits.length === 0 && <p className="a-muted">Ничего не нашлось. Попробуйте фамилию, часть номера или марку.</p>}
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { can, useMe, usePulse } from '../AdminApp'
import { dt, idleDays, plural, useLoad, usd, waLink, type PageOf } from '../lib'
import { Badge, Card, Empty, Icon, PageHead, Pager, Spinner } from '../ui'

export type AppRow = {
  id: number; client_name: string; client_phone: string; car_title: string; manager: number | null; manager_name: string
  kind: 'murabaha' | 'cash'; kind_label: string; status: string; status_label: string; total: number; monthly: number
  term_months: number | null; created_at: string; updated_at: string; docs_pending: number
}

const TABS = [
  { key: 'open', label: 'В работе', q: 'open=1' },
  { key: 'new,review', label: 'Требуют внимания', q: 'status=new,review' },
  { key: 'collecting', label: 'Сбор документов', q: 'status=collecting' },
  { key: 'approved', label: 'Одобрены', q: 'status=approved' },
  { key: 'contract,confirmed', label: 'Договор', q: 'status=contract,confirmed' },
  { key: 'ready', label: 'К оплате', q: 'status=ready' },
  { key: 'closed,rejected,cancelled', label: 'Архив', q: 'status=closed,rejected,cancelled' },
  { key: 'all', label: 'Все', q: '' },
]

const OPEN = ['new', 'assigned', 'collecting', 'review', 'approved', 'contract', 'confirmed', 'ready']

/** «Без движения N дней» — чтобы открытые заявки не терялись. */
export function Idle({ a }: { a: AppRow }) {
  const n = idleDays(a.updated_at)
  if (!OPEN.includes(a.status) || n < 2) return null
  return <small className="a-dot-note">Без движения {n} {plural(n, 'день', 'дня', 'дней')}</small>
}

export default function Applications() {
  const me = useMe()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = params.get('status')
  const tab = params.get('open') ? 'open' : status ?? 'all'
  const [q, setQ] = useState(params.get('search') ?? '')
  const page = Number(params.get('page') ?? 1)
  const manager = params.get('manager') ?? ''
  const managers = useLoad<{ id: number; full_name: string }[]>(can(me, 'admin') ? 'managers/' : null)

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('search') ?? '') === q) return
      const n = new URLSearchParams(params); if (q) n.set('search', q); else n.delete('search'); n.delete('page'); setParams(n, { replace: true })
    }, 300)
    return () => clearTimeout(t)
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const query = new URLSearchParams(params)
  const { data, error, reload } = useLoad<PageOf<AppRow>>(`applications/?${query}`)
  const pulse = usePulse()
  const seen = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (seen.current !== undefined && pulse && pulse.last_id > seen.current) reload()
    seen.current = pulse?.last_id
  }, [pulse?.last_id]) // eslint-disable-line react-hooks/exhaustive-deps
  const countOf = (key: string) => {
    if (!pulse || key === 'all' || key.startsWith('closed')) return 0
    return (key === 'open' ? OPEN : key.split(',')).reduce((n, s) => n + (pulse.by_status[s] ?? 0), 0)
  }
  const setTab = (t: (typeof TABS)[number]) => {
    const n = new URLSearchParams(t.q); if (q) n.set('search', q); if (manager) n.set('manager', manager); setParams(n)
  }

  return (
    <>
      <PageHead title="Заявки" sub={can(me, 'admin') ? 'Все заявки салона' : 'Заявки, где вы ответственный менеджер'} />
      <div className="a-tabs" role="tablist">
        {TABS.map((t) => <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t)}>{t.label}{countOf(t.key) > 0 && <i>{countOf(t.key)}</i>}</button>)}
      </div>
      <Card pad={false}>
        <div className="a-toolbar">
          <label className="a-search"><Icon name="search" size={18} /><input placeholder="Имя, телефон или авто" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {managers.data && (
            <select value={manager} onChange={(e) => { const n = new URLSearchParams(params); if (e.target.value) n.set('manager', e.target.value); else n.delete('manager'); n.delete('page'); setParams(n) }}>
              <option value="">Все менеджеры</option>
              {managers.data.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </select>
          )}
          {data && <span className="a-muted a-toolbar-count">Найдено: {data.count}</span>}
        </div>
        {error && <p className="a-form-error">{error}</p>}
        {!data ? <Spinner /> : data.results.length === 0 ? <Empty icon="apps" title="Здесь пусто">Попробуйте другую вкладку или поиск.</Empty> : (
          <div className="a-table-wrap">
            <table className="a-table clickable cards">
              <thead><tr><th>№</th><th>Клиент</th><th>Автомобиль</th><th>Условия</th><th>Статус</th>{can(me, 'admin') && <th>Менеджер</th>}<th>Обновлена</th><th aria-label="Связаться" /></tr></thead>
              <tbody>
                {data.results.map((a) => (
                  <tr key={a.id} onClick={() => nav(`/admin/applications/${a.id}`)}>
                    <td className="t-no"><Link to={`/admin/applications/${a.id}`} className="a-strong">№{a.id}</Link></td>
                    <td><b>{a.client_name || '—'}</b><small>{a.client_phone}</small></td>
                    <td data-l="Авто"><span>{a.car_title}</span></td>
                    <td data-l="Условия">{a.kind === 'murabaha' ? <><b>{usd(a.monthly)}/мес</b><small>{a.term_months} мес · всего {usd(a.total)}</small></> : <><b>{usd(a.total)}</b><small>Покупка сразу</small></>}</td>
                    <td data-l="Статус"><Badge status={a.status}>{a.status_label}</Badge>{a.docs_pending > 0 && <small className="a-dot-note">Новых документов: {a.docs_pending}</small>}<Idle a={a} /></td>
                    {can(me, 'admin') && <td data-l="Менеджер"><span className={a.manager_name ? '' : 'a-muted'}>{a.manager_name || 'не назначен'}</span></td>}
                    <td className="a-nowrap" data-l="Обновлена"><span>{dt(a.updated_at)}</span></td>
                    <td className="t-act" onClick={(e) => e.stopPropagation()}>
                      <a className="a-btn sm" href={`tel:${a.client_phone}`} title="Позвонить" aria-label="Позвонить"><Icon name="phone" size={16} /><span>Позвонить</span></a>
                      <a className="a-btn sm ok" href={waLink(a.client_phone)} target="_blank" rel="noreferrer" title="Написать в WhatsApp">WhatsApp</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={page} count={data.count} onPage={(p) => { const n = new URLSearchParams(params); n.set('page', String(p)); setParams(n) }} />}
      </Card>
    </>
  )
}

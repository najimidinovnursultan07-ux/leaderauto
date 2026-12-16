import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { d, panel, STATUS_TONE, useLoad, usd, type PageOf } from '../lib'
import { Badge, Card, Empty, Icon, PageHead, Pager, Spinner, useUi } from '../ui'

type CarRow = {
  id: number; slug: string; title: string; trim: string; year: number; price_usd: number; status: string; status_label: string
  publish_state: string; publish_label: string; is_taxi: boolean; is_new: boolean; photo: string | null; photos_count: number; updated_at: string
}

export const CAR_STATUSES = [['in_stock', 'В наличии'], ['in_transit', 'В пути из Китая'], ['customs', 'На растаможке'], ['on_order', 'Под заказ'], ['sold', 'Продано']]
export const PUBLISH = [['published', 'Опубликовано'], ['draft', 'Черновик'], ['hidden', 'Скрыто']]

const SORTS = [['', 'Новые правки'], ['price_usd', 'Сначала дешевле'], ['-price_usd', 'Сначала дороже'], ['-year', 'Сначала новее'], ['-created_at', 'Новые в базе']]

export default function Cars() {
  const nav = useNavigate()
  const { toast } = useUi()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('search') ?? '')
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setParams(n, { replace: true }) }
  useEffect(() => { const t = setTimeout(() => { if ((params.get('search') ?? '') !== q) set('search', q) }, 300); return () => clearTimeout(t) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  const brands = useLoad<{ id: number; name: string }[]>('brands/')
  const { data, setData, error } = useLoad<PageOf<CarRow>>(`cars/?${params}`)

  const quickPublish = async (c: CarRow, e: React.MouseEvent) => {
    e.stopPropagation()
    const next = c.publish_state === 'published' ? 'hidden' : 'published'
    try {
      await panel(`cars/${c.id}/`, { method: 'PATCH', body: { publish_state: next } })
      setData((p) => p && { ...p, results: p.results.map((x) => x.id === c.id ? { ...x, publish_state: next, publish_label: next === 'published' ? 'Опубликовано' : 'Скрыто' } : x) })
      toast(next === 'published' ? `${c.title} — на сайте` : `${c.title} — скрыт с сайта`)
    } catch (err) { toast((err as Error).message, 'error') }
  }

  const setStatus = async (c: CarRow, status: string) => {
    try {
      await panel(`cars/${c.id}/`, { method: 'PATCH', body: { status } })
      const label = CAR_STATUSES.find(([v]) => v === status)![1]
      setData((p) => p && { ...p, results: p.results.map((x) => x.id === c.id ? { ...x, status, status_label: label } : x) })
      toast(`${c.title}: ${label.toLowerCase()}`)
    } catch (err) { toast((err as Error).message, 'error') }
  }
  const noPhoto = params.get('no_photo') === '1'

  return (
    <>
      <PageHead title="Автомобили" sub="Каталог на сайте: цены, фото, статус доставки из Китая">
        <Link to="/admin/cars/new" className="a-btn primary"><Icon name="plus" size={18} /> Добавить авто</Link>
      </PageHead>
      <Card pad={false}>
        <div className="a-toolbar">
          <label className="a-search"><Icon name="search" size={18} /><input placeholder="Марка, модель, VIN" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <select value={params.get('brand') ?? ''} onChange={(e) => set('brand', e.target.value)}>
            <option value="">Все марки</option>
            {brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">Любой статус</option>
            {CAR_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select value={params.get('publish_state') ?? ''} onChange={(e) => set('publish_state', e.target.value)}>
            <option value="">Публикация: все</option>
            {PUBLISH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select value={params.get('ordering') ?? ''} onChange={(e) => set('ordering', e.target.value)} aria-label="Сортировка">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className={`a-chip ${noPhoto ? 'on' : ''}`} aria-pressed={noPhoto} onClick={() => set('no_photo', noPhoto ? '' : '1')}>Без фото</button>
          {data && <span className="a-muted a-toolbar-count">Найдено: {data.count}</span>}
        </div>
        {error && <p className="a-form-error">{error}</p>}
        {!data ? <Spinner /> : data.results.length === 0 ? (
          <Empty icon="car" title="Машин не найдено">{[...params.keys()].length ? <button className="a-link" onClick={() => { setQ(''); setParams({}, { replace: true }) }}>Сбросить фильтры</button> : <Link to="/admin/cars/new" className="a-link">Добавить первую</Link>}</Empty>
        ) : (
          <div className="a-table-wrap">
            <table className="a-table clickable cards">
              <thead><tr><th>Автомобиль</th><th>Цена</th><th>Статус</th><th>На сайте</th><th>Изменён</th></tr></thead>
              <tbody>
                {data.results.map((c) => (
                  <tr key={c.id} onClick={() => nav(`/admin/cars/${c.id}`)}>
                    <td>
                      <div className="a-car-cell">
                        {c.photo ? <img src={c.photo} alt="" /> : <span className="a-car-noimg" title="Нет фото"><Icon name="car" size={18} /></span>}
                        <span><b>{c.title}</b>{c.photos_count ? <small>Фото: {c.photos_count}</small> : <small className="a-dot-note">Нет фото</small>}
                          <span className="a-tags">{c.is_taxi && <Badge tone="gold">Такси</Badge>}{c.is_new && <Badge tone="blue">Новый</Badge>}</span>
                        </span>
                      </div>
                    </td>
                    <td className="a-strong a-nowrap" data-l="Цена"><span>{usd(c.price_usd)}</span></td>
                    <td data-l="Статус" onClick={(e) => e.stopPropagation()}>
                      <select className={`a-status tone-${STATUS_TONE[c.status] ?? 'gray'}`} value={c.status} onChange={(e) => setStatus(c, e.target.value)} aria-label="Статус автомобиля">
                        {CAR_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </td>
                    <td data-l="На сайте">
                      <button className={`a-pub ${c.publish_state}`} onClick={(e) => quickPublish(c, e)} title={c.publish_state === 'published' ? 'Скрыть с сайта' : 'Опубликовать'}>
                        <span className="a-switch" />{c.publish_label}
                      </button>
                    </td>
                    <td className="a-nowrap" data-l="Изменён"><span>{d(c.updated_at)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={Number(params.get('page') ?? 1)} count={data.count} onPage={(p) => set('page', String(p))} />}
      </Card>
    </>
  )
}

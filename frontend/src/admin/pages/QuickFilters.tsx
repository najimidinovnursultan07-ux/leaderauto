import { useState } from 'react'
import { panel, PanelError, useLoad, usd } from '../lib'
import { Badge, Card, Empty, Field, Icon, Modal, PageHead, Spinner, Toggle, useUi } from '../ui'

type QF = { id: number; title: string; slug: string; kind: 'taxi' | 'price'; price_min: number | null; price_max: number | null; is_active: boolean; order: number; count: number }

const describe = (f: QF) => f.kind === 'taxi' ? 'Авто с отметкой «Подходит для такси»'
  : f.price_min != null && f.price_max != null ? `от ${usd(f.price_min)} до ${usd(f.price_max)}`
  : f.price_min != null ? `от ${usd(f.price_min)}` : `до ${usd(f.price_max)}`

export default function QuickFilters() {
  const { toast, confirm } = useUi()
  const { data, setData, reload, error } = useLoad<QF[]>('quick-filters/')
  const [edit, setEdit] = useState<Partial<QF> | null>(null)

  const move = async (i: number, dir: -1 | 1) => {
    if (!data) return
    const next = [...data]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    setData(next)
    await panel('quick-filters/reorder/', { body: { ids: next.map((r) => r.id) } }).catch((e) => toast(e.message, 'error'))
  }
  const toggle = async (f: QF) => {
    await panel(`quick-filters/${f.id}/`, { method: 'PATCH', body: { is_active: !f.is_active } })
    toast(f.is_active ? 'Кнопка скрыта' : 'Кнопка включена'); reload()
  }
  const remove = async (f: QF) => {
    if (!(await confirm(`Удалить кнопку «${f.title}»?`, 'Удалить', true))) return
    await panel(`quick-filters/${f.id}/`, { method: 'DELETE' }); toast('Удалено'); reload()
  }

  return (
    <>
      <PageHead title="Быстрые фильтры" sub="Кнопки над каталогом: «Для такси», «от $10 000» и другие">
        <button className="a-btn primary" onClick={() => setEdit({ kind: 'price', is_active: true, title: '', slug: '' })}><Icon name="plus" size={18} /> Добавить кнопку</button>
      </PageHead>
      {error && <p className="a-form-error">{error}</p>}
      {!data ? <Spinner /> : data.length === 0 ? <Empty icon="filter" title="Кнопок нет" /> : (
        <Card pad={false}>
          <ul className="a-list">
            {data.map((f, i) => (
              <li key={f.id} className={`a-list-row static ${f.is_active ? '' : 'off'}`}>
                <span className="a-order">
                  <button className="a-icon-btn xs" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Выше"><Icon name="up" size={16} /></button>
                  <button className="a-icon-btn xs" disabled={i === data.length - 1} onClick={() => move(i, 1)} aria-label="Ниже"><Icon name="down" size={16} /></button>
                </span>
                <span className="a-list-main">
                  <b>{f.title} {!f.is_active && <Badge tone="gray">скрыта</Badge>}</b>
                  <small>{describe(f)} · сейчас подходит авто: {f.count}</small>
                </span>
                <span className="a-list-side row">
                  <button className="a-icon-btn" onClick={() => toggle(f)} title={f.is_active ? 'Скрыть' : 'Показать'}><Icon name="eye" size={18} /></button>
                  <button className="a-icon-btn" onClick={() => setEdit(f)} aria-label="Изменить"><Icon name="edit" size={18} /></button>
                  <button className="a-icon-btn" onClick={() => remove(f)} aria-label="Удалить"><Icon name="trash" size={18} /></button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {edit && <QFForm f={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}

function QFForm({ f, onClose, onSaved }: { f: Partial<QF>; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi()
  const [v, setV] = useState(f)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = async () => {
    setErrors({})
    const slug = v.slug || (v.kind === 'taxi' ? 'taxi' : `price-${v.price_min ?? 0}-${v.price_max ?? 'up'}`)
    const body = { ...v, slug, price_min: v.kind === 'taxi' ? null : v.price_min ?? null, price_max: v.kind === 'taxi' ? null : v.price_max ?? null }
    try {
      await panel(f.id ? `quick-filters/${f.id}/` : 'quick-filters/', { method: f.id ? 'PATCH' : 'POST', body })
      toast('Сохранено'); onSaved()
    } catch (e) {
      if (e instanceof PanelError) setErrors(e.fields)
      toast((e as Error).message, 'error')
    }
  }
  const num = (k: 'price_min' | 'price_max') => (
    <input type="number" min={0} step={1000} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value === '' ? null : Number(e.target.value) })} />
  )
  return (
    <Modal title={f.id ? 'Изменить кнопку' : 'Новая кнопка'} size="sm" onClose={onClose} footer={<>
      <button className="a-btn ghost" onClick={onClose}>Отмена</button>
      <button className="a-btn primary" onClick={save} disabled={!v.title}>Сохранить</button>
    </>}>
      <div className="a-form-grid one">
        <Field label="Текст кнопки" error={errors.title}><input autoFocus value={v.title ?? ''} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="от $15 000" /></Field>
        <div className="a-seg">
          <button type="button" className={v.kind === 'price' ? 'active' : ''} onClick={() => setV({ ...v, kind: 'price' })}>По цене</button>
          <button type="button" className={v.kind === 'taxi' ? 'active' : ''} onClick={() => setV({ ...v, kind: 'taxi' })}>Для такси</button>
        </div>
        {v.kind === 'price' && (
          <div className="a-form-grid two">
            <Field label="Цена от, $" error={errors.price_min}>{num('price_min')}</Field>
            <Field label="Цена до, $" error={errors.price_max} hint="Пусто — без верхней границы">{num('price_max')}</Field>
          </div>
        )}
        <Field label="Код в адресе" error={errors.slug} hint="Латиницей, например from-15k. Можно оставить пустым."><input value={v.slug ?? ''} onChange={(e) => setV({ ...v, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} /></Field>
        <Toggle checked={v.is_active ?? true} onChange={(x) => setV({ ...v, is_active: x })} label="Показывать на сайте" />
      </div>
    </Modal>
  )
}

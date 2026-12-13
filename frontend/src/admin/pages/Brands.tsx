import { useState } from 'react'
import { panel, useLoad } from '../lib'
import { Card, Empty, Icon, PageHead, Spinner, useUi } from '../ui'

type Model = { id: number; brand: number; name: string; cars_count: number }
type Brand = { id: number; name: string; logo: string | null; models: Model[]; cars_count: number }

export default function Brands() {
  const { toast, confirm } = useUi()
  const { data, reload, error } = useLoad<Brand[]>('brands/')
  const [name, setName] = useState('')
  const [models, setModels] = useState<Record<number, string>>({})

  const call = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  const addBrand = () => name.trim() && call(() => panel('brands/', { body: { name: name.trim() } }), `Марка ${name.trim()} добавлена`).then(() => setName(''))
  const addModel = (b: Brand) => {
    const n = (models[b.id] ?? '').trim()
    if (!n) return
    call(() => panel('models/', { body: { brand: b.id, name: n } }), `Модель ${b.name} ${n} добавлена`).then(() => setModels({ ...models, [b.id]: '' }))
  }
  const rename = (path: string, current: string) => {
    const n = window.prompt('Новое название', current)?.trim()
    if (n && n !== current) call(() => panel(path, { method: 'PATCH', body: { name: n } }), 'Переименовано')
  }
  const remove = async (path: string, title: string) => {
    if (await confirm(`Удалить ${title}?`, 'Удалить', true)) call(() => panel(path, { method: 'DELETE' }), 'Удалено')
  }

  return (
    <>
      <PageHead title="Марки и модели" sub="Справочник для карточек автомобилей и фильтра каталога" />
      <Card>
        <form className="a-inline-form" onSubmit={(e) => { e.preventDefault(); addBrand() }}>
          <input placeholder="Новая марка, например Geely" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="a-btn primary" disabled={!name.trim()}><Icon name="plus" size={18} /> Добавить марку</button>
        </form>
      </Card>
      {error && <p className="a-form-error">{error}</p>}
      {!data ? <Spinner /> : data.length === 0 ? <Empty icon="tag" title="Марок пока нет" /> : (
        <div className="a-brands">
          {data.map((b) => (
            <Card key={b.id} title={<>{b.name} <small className="a-muted">· авто: {b.cars_count}</small></>} actions={<>
              <button className="a-icon-btn" onClick={() => rename(`brands/${b.id}/`, b.name)} aria-label="Переименовать"><Icon name="edit" size={18} /></button>
              <button className="a-icon-btn" onClick={() => remove(`brands/${b.id}/`, `марку ${b.name}`)} aria-label="Удалить"><Icon name="trash" size={18} /></button>
            </>}>
              <ul className="a-chips">
                {b.models.map((m) => (
                  <li key={m.id}>
                    <button onClick={() => rename(`models/${m.id}/`, m.name)} title="Переименовать">{m.name}</button>
                    <button onClick={() => remove(`models/${m.id}/`, `модель ${b.name} ${m.name}`)} aria-label={`Удалить ${m.name}`}><Icon name="close" size={14} /></button>
                  </li>
                ))}
                {b.models.length === 0 && <li className="a-muted small">Моделей нет</li>}
              </ul>
              <form className="a-inline-form sm" onSubmit={(e) => { e.preventDefault(); addModel(b) }}>
                <input placeholder="Новая модель" value={models[b.id] ?? ''} onChange={(e) => setModels({ ...models, [b.id]: e.target.value })} />
                <button className="a-btn sm" disabled={!(models[b.id] ?? '').trim()}><Icon name="plus" size={16} /></button>
              </form>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}

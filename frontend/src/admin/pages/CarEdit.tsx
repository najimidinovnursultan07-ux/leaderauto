import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { d, panel, PanelError, toForm, useLoad } from '../lib'
import { Card, Field, Icon, PageHead, Spinner, Toggle, useUi } from '../ui'
import { CAR_STATUSES, PUBLISH } from './Cars'

type Photo = { id: number; image: string; order: number }
type Delivery = { id: number; car: number; stage: string; stage_label: string; date: string; note: string }
type Car = Record<string, unknown> & {
  id?: number; slug?: string; title?: string; brand: number | ''; model: number | ''; inspection_report?: string | null
  photos?: Photo[]; delivery_events?: Delivery[]
}
type Brand = { id: number; name: string; models: { id: number; name: string }[] }

const FUEL = [['petrol', 'Бензин'], ['hybrid', 'Гибрид'], ['phev', 'Плагин-гибрид'], ['ev', 'Электро'], ['diesel', 'Дизель'], ['gas', 'Газ/бензин']]
const TRANS = [['auto', 'Автомат'], ['robot', 'Робот'], ['cvt', 'Вариатор'], ['reducer', 'Редуктор (EV)'], ['manual', 'Механика']]
const DRIVE = [['fwd', 'Передний'], ['rwd', 'Задний'], ['awd', 'Полный']]
const BODY = [['sedan', 'Седан'], ['suv', 'Кроссовер / SUV'], ['hatch', 'Хэтчбек'], ['wagon', 'Универсал'], ['minivan', 'Минивэн'], ['pickup', 'Пикап'], ['coupe', 'Купе']]
const STAGES = [['bought', 'Куплено в Китае'], ['shipped', 'Отправлено'], ['border', 'Пересекло границу'], ['customs', 'Растаможка'], ['arrived', 'В салоне']]

const EMPTY: Car = {
  brand: '', model: '', trim: '', year: new Date().getFullYear(), vin: '', mileage_km: 0, fuel: 'petrol', engine_volume: '', power_hp: '',
  battery_kwh: '', range_km: '', transmission: 'auto', drive: 'fwd', body: 'sedan', color: '', price_usd: '', price_includes: '',
  is_taxi: false, is_new: true, status: 'in_stock', publish_state: 'draft', china_city: '', purchase_date: '', eta_date: '',
  description: '', video_url: '',
}
const NULLABLE = ['engine_volume', 'power_hp', 'battery_kwh', 'range_km', 'purchase_date', 'eta_date']

export default function CarEdit() {
  const { id } = useParams()
  const isNew = !id
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const brands = useLoad<Brand[]>('brands/')
  const [car, setCar] = useState<Car | null>(isNew ? EMPTY : null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<File | null | undefined>(undefined)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (isNew) { setCar(EMPTY); return }
    panel<Car>(`cars/${id}/`).then(setCar).catch((e) => toast(e.message, 'error'))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Не дать случайно закрыть вкладку с несохранёнными изменениями
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  if (!car || !brands.data) return <Spinner />
  const ev = car.fuel === 'ev'
  const set = (k: string, v: unknown) => { setCar({ ...car, [k]: v }); setDirty(true); if (errors[k]) setErrors({ ...errors, [k]: '' }) }
  const val = (k: string) => (car[k] ?? '') as string | number
  const brand = brands.data.find((b) => b.id === Number(car.brand))

  const addModel = async () => {
    const name = window.prompt(`Новая модель ${brand?.name ?? ''}`)?.trim()
    if (!name || !brand) return
    try {
      const m = await panel<{ id: number; name: string }>('models/', { body: { brand: brand.id, name } })
      brands.setData(brands.data!.map((b) => b.id === brand.id ? { ...b, models: [...b.models, m] } : b))
      set('model', m.id)
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const save = async (e?: FormEvent, publish?: boolean) => {
    e?.preventDefault()
    setBusy(true); setErrors({})
    const body: Record<string, unknown> = {}
    for (const k of Object.keys(EMPTY)) {
      const v = car[k]
      body[k] = NULLABLE.includes(k) && v === '' ? null : v
    }
    if (publish) body.publish_state = 'published'
    if (report) body.inspection_report = report
    if (report === null) body.inspection_report_clear = '1'
    const hasFile = report instanceof File
    try {
      const saved = await panel<Car>(isNew ? 'cars/' : `cars/${id}/`, {
        method: isNew ? 'POST' : 'PATCH',
        body: hasFile ? toForm(Object.fromEntries(Object.entries(body).map(([k, v]) => [k, v === null ? '' : v]))) : body,
      })
      setDirty(false); setReport(undefined)
      toast(isNew ? 'Автомобиль создан. Теперь добавьте фото.' : publish ? 'Опубликовано на сайте' : 'Сохранено')
      if (isNew) nav(`/admin/cars/${saved.id}`, { replace: true })
      else setCar(saved)
    } catch (err) {
      if (err instanceof PanelError) setErrors(err.fields)
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!(await confirm(<>Удалить <b>{car.title}</b> вместе с фото? Это нельзя отменить. Если машину продали — лучше поставьте статус «Продано».</>, 'Удалить', true))) return
    try {
      await panel(`cars/${id}/`, { method: 'DELETE' })
      toast('Автомобиль удалён'); nav('/admin/cars')
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const duplicate = async () => {
    try {
      const c = await panel<Car>(`cars/${id}/duplicate/`, { method: 'POST' })
      toast('Создана копия-черновик (без фото и VIN)'); nav(`/admin/cars/${c.id}`)
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const sel = (k: string, opts: string[][]) => (
    <select value={val(k)} onChange={(e) => set(k, e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  )
  const num = (k: string, props: Record<string, unknown> = {}) => (
    <input type="number" inputMode="decimal" value={val(k)} onChange={(e) => set(k, e.target.value)} {...props} />
  )

  return (
    <form onSubmit={save}>
      <PageHead back={() => nav('/admin/cars')} title={isNew ? 'Новый автомобиль' : car.title} sub={!isNew && car.slug ? <a className="a-link" href={`/cars/${car.slug}`} target="_blank" rel="noreferrer">Страница на сайте <Icon name="external" size={14} /></a> : 'Заполните основное — фото добавите на следующем шаге'}>
        {!isNew && <>
          <button type="button" className="a-btn ghost" onClick={duplicate}><Icon name="copyCar" size={18} /> Копия</button>
          <button type="button" className="a-btn ghost danger" onClick={remove} aria-label="Удалить автомобиль"><Icon name="trash" size={18} /></button>
          <button className="a-btn primary" disabled={busy || !dirty}>{busy ? 'Сохраняем…' : dirty ? 'Сохранить' : 'Сохранено'}</button>
        </>}
      </PageHead>

      <div className="a-grid-detail">
        <div className="a-stack">
          <Card title="Основное">
            <div className="a-form-grid">
              <Field label="Марка" error={errors.brand}>
                <select value={car.brand} onChange={(e) => setCar({ ...car, brand: Number(e.target.value) || '', model: '' })} required>
                  <option value="">Выберите</option>
                  {brands.data.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
              <Field label="Модель" error={errors.model} hint={brand && <button type="button" className="a-link" onClick={addModel}>+ новая модель</button>}>
                <select value={car.model} onChange={(e) => set('model', Number(e.target.value) || '')} required disabled={!brand}>
                  <option value="">{brand ? 'Выберите' : 'Сначала марку'}</option>
                  {brand?.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </Field>
              <Field label="Комплектация" error={errors.trim}><input value={val('trim')} onChange={(e) => set('trim', e.target.value)} placeholder="Flagship, 4WD…" /></Field>
              <Field label="Год" error={errors.year}>{num('year', { min: 1990, max: 2100, required: true })}</Field>
              <Field label="Цена, $" error={errors.price_usd}>{num('price_usd', { min: 0, required: true, step: 100 })}</Field>
              <Field label="Цвет" error={errors.color}><input value={val('color')} onChange={(e) => set('color', e.target.value)} /></Field>
              <Field label="Что входит в цену" error={errors.price_includes} wide><input value={val('price_includes')} onChange={(e) => set('price_includes', e.target.value)} placeholder="Растаможка, доставка до Бишкека, постановка на учёт" /></Field>
              <Field label="VIN" error={errors.vin} hint="17 символов. На сайте показывается частично."><input value={val('vin')} maxLength={17} onChange={(e) => set('vin', e.target.value.toUpperCase())} /></Field>
              <Field label="Пробег, км" error={errors.mileage_km}>{num('mileage_km', { min: 0 })}</Field>
            </div>
          </Card>

          <Card title="Характеристики">
            <div className="a-form-grid">
              <Field label="Топливо">{sel('fuel', FUEL)}</Field>
              <Field label="Коробка">{sel('transmission', TRANS)}</Field>
              <Field label="Привод">{sel('drive', DRIVE)}</Field>
              <Field label="Кузов">{sel('body', BODY)}</Field>
              {!ev && <Field label="Объём, л" error={errors.engine_volume}>{num('engine_volume', { step: 0.1, min: 0 })}</Field>}
              <Field label="Мощность, л.с." error={errors.power_hp}>{num('power_hp', { min: 0 })}</Field>
              {['ev', 'phev'].includes(String(car.fuel)) && <>
                <Field label="Батарея, кВт·ч" error={errors.battery_kwh}>{num('battery_kwh', { step: 0.1, min: 0 })}</Field>
                <Field label="Запас хода, км" error={errors.range_km}>{num('range_km', { min: 0 })}</Field>
              </>}
            </div>
          </Card>

          <Card title="Описание и видео">
            <div className="a-form-grid">
              <Field label="Описание" wide><textarea rows={6} value={val('description')} onChange={(e) => set('description', e.target.value)} placeholder="Состояние, опции, история машины" /></Field>
              <Field label="Видео-обзор (ссылка)" error={errors.video_url} wide><input type="url" value={val('video_url')} onChange={(e) => set('video_url', e.target.value)} placeholder="https://youtube.com/…" /></Field>
              <div className="a-field wide">
                <span className="a-label">Отчёт об осмотре (PDF)</span>
                <div className="a-row-btns">
                  {car.inspection_report && report !== null && <a className="a-btn sm ghost" href={car.inspection_report} target="_blank" rel="noreferrer"><Icon name="file" size={16} /> Открыть</a>}
                  <label className="a-btn sm"><Icon name="upload" size={16} /> {report ? report.name : car.inspection_report ? 'Заменить' : 'Загрузить'}
                    <input type="file" accept=".pdf,image/*" hidden onChange={(e) => { setReport(e.target.files?.[0]); setDirty(true) }} />
                  </label>
                  {(car.inspection_report || report) && report !== null && <button type="button" className="a-btn sm ghost danger" onClick={() => { setReport(null); setDirty(true) }}>Убрать</button>}
                </div>
              </div>
            </div>
          </Card>

          {!isNew && car.id && <Photos carId={car.id} photos={car.photos ?? []} onChange={(photos) => setCar({ ...car, photos })} />}
        </div>

        <div className="a-stack">
          <Card title="Доставка из Китая">
            <div className="a-form-grid one">
              <Field label="Город в Китае"><input value={val('china_city')} onChange={(e) => set('china_city', e.target.value)} placeholder="Гуанчжоу" /></Field>
              <div className="a-form-grid two">
                <Field label="Куплено" error={errors.purchase_date}><input type="date" value={val('purchase_date')} onChange={(e) => set('purchase_date', e.target.value)} /></Field>
                <Field label="Прибытие" error={errors.eta_date}><input type="date" value={val('eta_date')} onChange={(e) => set('eta_date', e.target.value)} /></Field>
              </div>
            </div>
            {!isNew && car.id && <DeliveryEvents carId={car.id} events={car.delivery_events ?? []} onChange={(delivery_events) => setCar({ ...car, delivery_events })} />}
          </Card>

          <Card title="Публикация" className="a-sticky">
            <div className="a-form-grid one">
              <Field label="На сайте">{sel('publish_state', PUBLISH)}</Field>
              <Field label="Статус автомобиля">{sel('status', CAR_STATUSES)}</Field>
              <Toggle checked={!!car.is_taxi} onChange={(v) => set('is_taxi', v)} label="Подходит для такси" hint="Попадёт в фильтр «Для такси»" />
              <Toggle checked={!!car.is_new} onChange={(v) => set('is_new', v)} label="Новый, без пробега" />
            </div>
            <div className="a-save-bar">
              <button className="a-btn primary block" disabled={busy}>{busy ? 'Сохраняем…' : isNew ? 'Создать' : 'Сохранить'}</button>
              {!isNew && car.publish_state !== 'published' && <button type="button" className="a-btn block" disabled={busy} onClick={() => save(undefined, true)}>Сохранить и опубликовать</button>}
              {dirty && !isNew && <small className="a-muted">Есть несохранённые изменения</small>}
            </div>
          </Card>
        </div>
      </div>
    </form>
  )
}

function Photos({ carId, photos, onChange }: { carId: number; photos: Photo[]; onChange: (p: Photo[]) => void }) {
  const { toast, confirm } = useUi()
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    setBusy(true)
    const f = new FormData()
    list.forEach((x) => f.append('images', x))
    try {
      onChange(await panel<Photo[]>(`cars/${carId}/photos/`, { body: f }))
      toast(`Загружено фото: ${list.length}`)
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const move = async (i: number, dir: -1 | 1) => {
    const next = [...photos]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    onChange(next)
    await panel(`cars/${carId}/photos/reorder/`, { body: { ids: next.map((p) => p.id) } }).catch((e) => toast(e.message, 'error'))
  }
  const remove = async (p: Photo) => {
    if (!(await confirm('Удалить это фото?', 'Удалить', true))) return
    await panel(`cars/${carId}/photos/${p.id}/`, { method: 'DELETE' })
    onChange(photos.filter((x) => x.id !== p.id))
  }

  return (
    <Card title={`Фотографии · ${photos.length}`} actions={<button type="button" className="a-btn sm" onClick={() => input.current?.click()} disabled={busy}><Icon name="upload" size={16} /> Добавить</button>}>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = '' }} />
      <div
        className={`a-photos ${drag ? 'drag' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files) }}
      >
        {photos.map((p, i) => (
          <figure key={p.id} className="a-photo">
            <img src={p.image} alt="" />
            {i === 0 && <span className="a-photo-main">Обложка</span>}
            <div className="a-photo-tools">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Левее"><Icon name="arrowLeft" size={16} /></button>
              <button type="button" disabled={i === photos.length - 1} onClick={() => move(i, 1)} aria-label="Правее" className="flip"><Icon name="arrowLeft" size={16} /></button>
              <button type="button" onClick={() => remove(p)} aria-label="Удалить" className="danger"><Icon name="trash" size={16} /></button>
            </div>
          </figure>
        ))}
        <button type="button" className="a-photo-add" onClick={() => input.current?.click()} disabled={busy}>
          <Icon name="upload" size={24} />
          <span>{busy ? 'Загружаем…' : 'Перетащите фото сюда или нажмите'}</span>
          <small>Первое фото — обложка в каталоге</small>
        </button>
      </div>
    </Card>
  )
}

function DeliveryEvents({ carId, events, onChange }: { carId: number; events: Delivery[]; onChange: (e: Delivery[]) => void }) {
  const { toast } = useUi()
  const [stage, setStage] = useState('bought')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const add = async () => {
    try {
      const e = await panel<Delivery>('delivery-events/', { body: { car: carId, stage, date, note } })
      onChange([...events, e].sort((a, b) => a.date.localeCompare(b.date))); setNote('')
      toast('Этап доставки добавлен')
    } catch (err) { toast((err as Error).message, 'error') }
  }
  const remove = async (e: Delivery) => {
    await panel(`delivery-events/${e.id}/`, { method: 'DELETE' })
    onChange(events.filter((x) => x.id !== e.id))
  }
  return (
    <div className="a-delivery">
      <span className="a-label">Этапы (видны клиенту на странице авто)</span>
      {events.length === 0 ? <p className="a-muted small">Пока нет этапов</p> : (
        <ol className="a-timeline compact">
          {events.map((e) => (
            <li key={e.id}><b>{e.stage_label}</b><small>{d(e.date)}{e.note && ` · ${e.note}`}</small>
              <button type="button" className="a-icon-btn xs" onClick={() => remove(e)} aria-label="Удалить этап"><Icon name="close" size={14} /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="a-delivery-add">
        <select value={stage} onChange={(e) => setStage(e.target.value)}>{STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input placeholder="Комментарий" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="a-btn sm" onClick={add}><Icon name="plus" size={16} /> Добавить</button>
      </div>
    </div>
  )
}


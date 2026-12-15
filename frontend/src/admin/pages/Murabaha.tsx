import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { panel, PanelError, useLoad, usd } from '../lib'
import { Badge, Card, Field, Icon, PageHead, Spinner, Toggle, useUi } from '../ui'

type Settings = { markup_percent_per_year: string; terms_months: string; min_down_payment_percent: number; usd_rate: string; contract_template: string }
type DocType = { id: number; name: string; is_required: boolean; for_guarantor: boolean; for_cash: boolean; order: number }

const PLACEHOLDERS = ['number', 'date', 'salon', 'client', 'inn', 'phone', 'car', 'vin', 'price', 'down_payment', 'rest', 'markup', 'total', 'term', 'monthly']

export default function Murabaha() {
  const { toast } = useUi()
  const { data } = useLoad<Settings>('murabaha-settings/')
  const [s, setS] = useState<Settings | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setS(data) }, [data])

  const example = useMemo(() => {
    if (!s) return null
    const price = 20000, down = Math.ceil(price * s.min_down_payment_percent / 100)
    const term = Number(s.terms_months.split(',').map((x) => x.trim()).filter(Boolean).at(-2) ?? 12) || 12
    const markup = Math.round((price - down) * Number(s.markup_percent_per_year) / 100 * term / 12)
    return { price, down, term, markup, total: price + markup, monthly: Math.round((price - down + markup) / term) }
  }, [s])

  if (!s) return <Spinner />
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setErrors({})
    try { setS(await panel<Settings>('murabaha-settings/', { method: 'PATCH', body: s })); toast('Условия мурабахи сохранены') }
    catch (err) { if (err instanceof PanelError) setErrors(err.fields); toast((err as Error).message, 'error') }
    finally { setBusy(false) }
  }

  return (
    <>
      <form onSubmit={save}>
        <PageHead title="Мурабаха" sub="Условия рассрочки, калькулятор на сайте и шаблон договора">
          <button className="a-btn primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
        </PageHead>
        <div className="a-grid-detail">
          <div className="a-stack">
            <Card title="Условия">
              <div className="a-form-grid">
                <Field label="Наценка салона, % в год" error={errors.markup_percent_per_year} hint="Фиксируется в договоре — без процентов и штрафов">
                  <input type="number" step="0.01" min="0" value={s.markup_percent_per_year} onChange={(e) => setS({ ...s, markup_percent_per_year: e.target.value })} />
                </Field>
                <Field label="Минимальный первый взнос, %" error={errors.min_down_payment_percent}>
                  <input type="number" min="0" max="90" value={s.min_down_payment_percent} onChange={(e) => setS({ ...s, min_down_payment_percent: Number(e.target.value) })} />
                </Field>
                <Field label="Сроки, месяцев" error={errors.terms_months} hint="Через запятую: 6,12,18,24,36">
                  <input value={s.terms_months} onChange={(e) => setS({ ...s, terms_months: e.target.value })} />
                </Field>
                <Field label="Курс $ → сом" error={errors.usd_rate}>
                  <input type="number" step="0.01" min="0" value={s.usd_rate} onChange={(e) => setS({ ...s, usd_rate: e.target.value })} />
                </Field>
              </div>
            </Card>
            <Card title="Шаблон договора">
              <Field label="Текст договора" error={errors.contract_template} hint="Пусто — используется стандартный шаблон" wide>
                <textarea rows={14} className="a-mono" value={s.contract_template} onChange={(e) => setS({ ...s, contract_template: e.target.value })} />
              </Field>
              <p className="a-muted small">Подстановки: {PLACEHOLDERS.map((p) => <code key={p}>{`{${p}}`}</code>)}</p>
            </Card>
          </div>
          <div className="a-stack">
            {example && (
              <Card title="Пример расчёта" className="a-sticky">
                <dl className="a-dl">
                  <dt>Цена авто</dt><dd>{usd(example.price)}</dd>
                  <dt>Взнос {s.min_down_payment_percent}%</dt><dd>{usd(example.down)}</dd>
                  <dt>Срок</dt><dd>{example.term} мес.</dd>
                  <dt>Наценка</dt><dd>{usd(example.markup)}</dd>
                  <dt>Итого</dt><dd><b>{usd(example.total)}</b></dd>
                  <dt>В месяц</dt><dd><b className="a-gold">{usd(example.monthly)}</b></dd>
                </dl>
                <p className="a-muted small">Так увидит клиент в калькуляторе на странице авто.</p>
              </Card>
            )}
          </div>
        </div>
      </form>
      <DocTypes />
    </>
  )
}

function DocTypes() {
  const { toast, confirm } = useUi()
  const { data, setData, reload } = useLoad<DocType[]>('doc-types/')
  const [name, setName] = useState('')
  const patch = async (d: DocType, body: Partial<DocType>) => {
    try { const n = await panel<DocType>(`doc-types/${d.id}/`, { method: 'PATCH', body }); setData((x) => x && x.map((y) => (y.id === d.id ? n : y))) }
    catch (e) { toast((e as Error).message, 'error') }
  }
  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    await panel('doc-types/', { body: { name: name.trim(), is_required: true, order: data?.length ?? 0 } }).catch((er) => toast(er.message, 'error'))
    setName(''); reload()
  }
  const remove = async (d: DocType) => {
    if (!(await confirm(`Удалить документ «${d.name}»?`, 'Удалить', true))) return
    try { await panel(`doc-types/${d.id}/`, { method: 'DELETE' }); reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <Card title="Документы от клиента" actions={<span className="a-muted small">Клиент загружает их в кабинете. При покупке сразу — только с отметкой «И при покупке сразу»</span>} pad={false}>
      <ul className="a-list">
        {data?.map((d) => (
          <li key={d.id} className="a-list-row static">
            <span className="a-list-main"><b>{d.name} {d.for_guarantor && <Badge tone="violet">поручитель</Badge>}</b></span>
            <span className="a-list-side row">
              <Toggle checked={d.is_required} onChange={(v) => patch(d, { is_required: v })} label="Обязательный" />
              <Toggle checked={d.for_cash} onChange={(v) => patch(d, { for_cash: v })} label="И при покупке сразу" />
              <Toggle checked={d.for_guarantor} onChange={(v) => patch(d, { for_guarantor: v })} label="Поручитель" />
              <button className="a-icon-btn" onClick={() => remove(d)} aria-label="Удалить"><Icon name="trash" size={18} /></button>
            </span>
          </li>
        ))}
      </ul>
      <form className="a-inline-form pad" onSubmit={add}>
        <input placeholder="Новый документ, например «Справка о доходах»" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="a-btn" disabled={!name.trim()}><Icon name="plus" size={18} /> Добавить</button>
      </form>
    </Card>
  )
}

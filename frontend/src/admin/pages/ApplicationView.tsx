import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { can, useMe } from '../AdminApp'
import { d, dt, openFile, panel, useLoad, usd, usePrivateFileUrl } from '../lib'
import { Badge, Card, Empty, Field, Icon, Modal, PageHead, Spinner, useUi } from '../ui'
import type { AppRow } from './Applications'

type Doc = { id: number; doc_type_name: string; status: string; status_label: string; comment: string; uploaded_at: string; filename: string; file_path: string }
type Detail = AppRow & {
  client: { id: number; full_name: string; phone: string; inn: string }
  car: { id: number; slug: string; title: string; year: number; vin: string; price_usd: number; status_label: string; photo: string | null }
  price: number; down_payment: number; markup: number; note: string
  documents: Doc[]; missing: string[]
  contract: { generated_at: string; confirmed_at: string | null; confirm_ip: string | null; has_pdf: boolean; file_path: string } | null
  schedule: { n: number; due_date: string; amount: number }[]
  history: { from: string; to: string; at: string; comment: string; by: string }[]
  actions: { key: string; label: string }[]
}

const STEPS = [
  { key: ['new', 'assigned'], label: 'Заявка' },
  { key: ['collecting'], label: 'Документы' },
  { key: ['review'], label: 'Проверка' },
  { key: ['approved'], label: 'Одобрена' },
  { key: ['contract', 'confirmed'], label: 'Договор' },
  { key: ['ready'], label: 'К оплате' },
  { key: ['closed'], label: 'Закрыта' },
]

const ACTION_STYLE: Record<string, string> = { approve: 'primary', generate_contract: 'primary', close: 'primary', request_docs: '', reject: 'ghost danger' }
const ACTION_ICON: Record<string, string> = { approve: 'check', generate_contract: 'doc', close: 'tag', request_docs: 'upload', reject: 'close' }

const wa = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`

export default function ApplicationView() {
  const { id } = useParams()
  const me = useMe()
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const { data: a, setData, error } = useLoad<Detail>(`applications/${id}/`)
  const managers = useLoad<{ id: number; full_name: string; is_active: boolean }[]>(can(me, 'admin') ? 'managers/' : null)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<{ action: string; title: string; label: string; required: boolean; doc?: Doc } | null>(null)
  const [comment, setComment] = useState('')

  if (error) return <Empty icon="alert" title="Заявка не найдена">{error}</Empty>
  if (!a) return <Spinner />

  const run = async (action: string, text = '') => {
    setBusy(true)
    try {
      setData(await panel<Detail>(`applications/${a.id}/action/`, { body: { action, comment: text } }))
      toast({ approve: 'Заявка одобрена', request_docs: 'Клиенту отправлен запрос документов', reject: 'Заявка отклонена', generate_contract: 'Договор и график сформированы', close: 'Заявка закрыта, авто отмечено проданным' }[action] ?? 'Готово')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const onAction = async (key: string) => {
    if (key === 'reject') { setComment(''); setAsk({ action: key, title: 'Отклонить заявку', label: 'Причина отказа — клиент получит её в SMS', required: true }); return }
    if (key === 'request_docs') { setComment(''); setAsk({ action: key, title: 'Запросить документы', label: 'Что нужно донести или исправить (необязательно)', required: false }); return }
    if (key === 'generate_contract' && a.contract && !(await confirm('Договор уже сформирован. Сформировать заново? Клиенту нужно будет подтвердить его ещё раз.', 'Сформировать заново'))) return
    if (key === 'close' && !(await confirm(<>Клиент оплатил в офисе? Заявка будет закрыта, а <b>{a.car.title}</b> отмечен как проданный.</>, 'Да, оплачено'))) return
    run(key)
  }

  const reviewDoc = async (doc: Doc, status: 'accepted' | 'rejected', text = '') => {
    setBusy(true)
    try {
      const r = await panel<Detail>(`applications/${a.id}/documents/${doc.id}/`, { method: 'PATCH', body: { status, comment: text } })
      setData(r)
      toast(status === 'accepted' ? `Принят: ${doc.doc_type_name}` : `Отклонён: ${doc.doc_type_name}. Клиент увидит причину.`)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const submitAsk = async () => {
    if (!ask) return
    if (ask.required && !comment.trim()) return
    if (ask.doc) await reviewDoc(ask.doc, 'rejected', comment)
    else await run(ask.action, comment)
    setAsk(null)
  }

  const reassign = async (mid: string) => {
    try {
      setData(await panel<Detail>(`applications/${a.id}/`, { method: 'PATCH', body: { manager: mid ? Number(mid) : null } }))
      toast('Ответственный менеджер изменён')
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const stepIdx = STEPS.findIndex((s) => s.key.includes(a.status))
  const stopped = ['rejected', 'cancelled'].includes(a.status)
  const accepted = a.documents.filter((x) => x.status === 'accepted').length

  return (
    <>
      <PageHead back={() => nav(-1)} title={<>Заявка №{a.id} <Badge status={a.status}>{a.status_label}</Badge></>} sub={`${a.kind_label} · создана ${dt(a.created_at)}`}>
        {a.actions.map((x) => (
          <button key={x.key} className={`a-btn ${ACTION_STYLE[x.key] ?? ''}`} disabled={busy} onClick={() => onAction(x.key)}>
            <Icon name={ACTION_ICON[x.key] ?? 'check'} size={18} /> {x.label}
          </button>
        ))}
      </PageHead>

      {a.kind === 'murabaha' && (
        <div className={`a-steps ${stopped ? 'stopped' : ''}`}>
          {STEPS.map((s, i) => (
            <div key={s.label} className={`a-step ${i < stepIdx ? 'done' : ''} ${i === stepIdx ? 'current' : ''}`}>
              <span>{i < stepIdx ? <Icon name="check" size={14} /> : i + 1}</span>{s.label}
            </div>
          ))}
        </div>
      )}
      {stopped && <div className="a-banner danger"><Icon name="alert" /> {a.status === 'rejected' ? 'Заявка отклонена.' : 'Клиент отменил заявку.'} {a.history[0]?.comment}</div>}
      {a.status === 'review' && a.missing.length === 0 && accepted < a.documents.length && <div className="a-banner"><Icon name="clock" /> Клиент отправил документы. Проверьте каждый: примите или отклоните с причиной.</div>}
      {a.status === 'review' && a.documents.length > 0 && accepted === a.documents.length && <div className="a-banner ok"><Icon name="check" /> Все документы приняты — можно одобрять заявку.</div>}

      <div className="a-grid-detail">
        <div className="a-stack">
          {(a.kind === 'murabaha' || a.documents.length > 0) && (
            <Card title={`Документы ${a.documents.length ? `· принято ${accepted} из ${a.documents.length}` : ''}`} pad={false}>
              {a.missing.length > 0 && (
                <div className="a-missing"><Icon name="alert" size={16} /> Не хватает: {a.missing.join(', ')}</div>
              )}
              {a.documents.length === 0 ? <Empty icon="file" title="Клиент ещё не загрузил документы" /> : (
                <ul className="a-docs">
                  {a.documents.map((doc) => (
                    <li key={doc.id} className={`a-doc st-${doc.status}`}>
                      <button className="a-doc-file" onClick={() => openFile(doc.file_path)} title="Открыть файл">
                        <DocPreview doc={doc} />
                        <span><b>{doc.doc_type_name}</b><small>{doc.filename} · {dt(doc.uploaded_at)}</small></span>
                        <Icon name="external" size={16} />
                      </button>
                      <div className="a-doc-side">
                        <Badge status={doc.status}>{doc.status_label}</Badge>
                        {doc.comment && <small className="a-doc-comment">{doc.comment}</small>}
                        <div className="a-doc-actions">
                          {doc.status !== 'accepted' && <button className="a-btn sm ok" disabled={busy} onClick={() => reviewDoc(doc, 'accepted')}><Icon name="check" size={16} /> Принять</button>}
                          {doc.status !== 'rejected' && <button className="a-btn sm ghost danger" disabled={busy} onClick={() => { setComment(''); setAsk({ action: 'doc', title: `Отклонить: ${doc.doc_type_name}`, label: 'Причина — клиент увидит её и загрузит заново', required: true, doc }) }}>Отклонить</button>}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {a.contract && (
            <Card title="Договор" actions={a.contract.has_pdf && <button className="a-btn sm" onClick={() => openFile(a.contract!.file_path)}><Icon name="doc" size={16} /> Открыть PDF</button>}>
              <dl className="a-dl">
                <dt>Сформирован</dt><dd>{dt(a.contract.generated_at)}</dd>
                <dt>Подтверждён клиентом</dt><dd>{a.contract.confirmed_at ? <><Badge tone="green">по SMS-коду</Badge> {dt(a.contract.confirmed_at)}</> : <span className="a-muted">ожидаем подтверждения</span>}</dd>
                {a.contract.confirm_ip && <><dt>IP подтверждения</dt><dd>{a.contract.confirm_ip}</dd></>}
              </dl>
            </Card>
          )}

          {a.schedule.length > 0 && (
            <Card title={`График платежей · ${a.schedule.length} мес.`} pad={false}>
              <div className="a-table-wrap short">
                <table className="a-table">
                  <thead><tr><th>№</th><th>Дата</th><th className="r">Сумма</th></tr></thead>
                  <tbody>{a.schedule.map((p) => <tr key={p.n}><td>{p.n}</td><td>{d(p.due_date)}</td><td className="r">{usd(p.amount)}</td></tr>)}</tbody>
                </table>
              </div>
            </Card>
          )}

          <Card title="История">
            <ol className="a-timeline">
              {a.history.map((h, i) => (
                <li key={i}>
                  <b>{h.to}</b>
                  <small>{dt(h.at)} · {h.by}</small>
                  {h.comment && <p>{h.comment}</p>}
                </li>
              ))}
              <li><b>Заявка создана</b><small>{dt(a.created_at)}</small>{a.note && <p>Комментарий клиента: {a.note}</p>}</li>
            </ol>
          </Card>
        </div>

        <div className="a-stack">
          <Card title="Клиент">
            <p className="a-big">{a.client.full_name || 'Без имени'}</p>
            <p className="a-muted">{a.client.phone}{a.client.inn && ` · ИНН ${a.client.inn}`}</p>
            <div className="a-row-btns">
              <a className="a-btn sm" href={`tel:${a.client.phone}`}><Icon name="phone" size={16} /> Позвонить</a>
              <a className="a-btn sm" href={wa(a.client.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
            </div>
          </Card>

          <Card title="Автомобиль">
            <div className="a-car-mini">
              {a.car.photo ? <img src={a.car.photo} alt="" /> : <span className="a-car-mini-empty"><Icon name="car" /></span>}
              <div><b>{a.car.title}</b><small>{a.car.year} · {a.car.status_label}</small>{a.car.vin && <small>VIN {a.car.vin}</small>}</div>
            </div>
            <div className="a-row-btns">
              <a className="a-btn sm ghost" href={`/cars/${a.car.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> На сайте</a>
              {can(me, 'content') && <Link className="a-btn sm ghost" to={`/admin/cars/${a.car.id}`}><Icon name="edit" size={16} /> Карточка</Link>}
            </div>
          </Card>

          <Card title="Условия">
            <dl className="a-dl">
              <dt>Цена авто</dt><dd>{usd(a.price)}</dd>
              {a.kind === 'murabaha' && <>
                <dt>Первый взнос</dt><dd>{usd(a.down_payment)}</dd>
                <dt>Наценка салона</dt><dd>{usd(a.markup)}</dd>
                <dt>Срок</dt><dd>{a.term_months} мес.</dd>
                <dt>Ежемесячно</dt><dd><b>{usd(a.monthly)}</b></dd>
              </>}
              <dt>Итого</dt><dd><b>{usd(a.total)}</b></dd>
            </dl>
          </Card>

          <Card title="Ответственный">
            {can(me, 'admin') && managers.data ? (
              <select className="a-select" value={a.manager ?? ''} onChange={(e) => reassign(e.target.value)}>
                <option value="">Не назначен</option>
                {managers.data.map((m) => <option key={m.id} value={m.id}>{m.full_name}{m.is_active ? '' : ' (не принимает заявки)'}</option>)}
              </select>
            ) : <p>{a.manager_name || <span className="a-muted">Не назначен</span>}</p>}
          </Card>
        </div>
      </div>

      {ask && (
        <Modal title={ask.title} size="sm" onClose={() => setAsk(null)} footer={<>
          <button className="a-btn ghost" onClick={() => setAsk(null)}>Отмена</button>
          <button className={`a-btn ${ask.required ? 'danger' : 'primary'}`} disabled={busy || (ask.required && !comment.trim())} onClick={submitAsk}>
            {ask.action === 'request_docs' ? 'Отправить запрос' : 'Отклонить'}
          </button>
        </>}>
          <Field label={ask.label}>
            <textarea autoFocus rows={4} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={255} />
          </Field>
        </Modal>
      )}
    </>
  )
}

const IMAGE_RE = /\.(jpe?g|png|webp|gif)$/i

/** Миниатюра фото документа; для PDF и HEIC — значок файла. */
function DocPreview({ doc }: { doc: Doc }) {
  const url = usePrivateFileUrl(IMAGE_RE.test(doc.filename) ? doc.file_path : null)
  if (url) return <img className="a-doc-thumb" src={url} alt="" />
  return <span className="a-doc-thumb icon"><Icon name="file" size={22} /></span>
}

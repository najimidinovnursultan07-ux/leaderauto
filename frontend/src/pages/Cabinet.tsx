import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { api, usd, type Salon } from '../api'
import { authFetch, openPrivateFile, setToken, useToken, type AppDetail, type AppListItem, type Profile } from '../auth'
import { PhoneIcon, WhatsAppIcon } from '../components/Icons'

const STEPS: { key: string; label: string; statuses: string[] }[] = [
  { key: 'new', label: 'Заявка', statuses: ['new', 'assigned'] },
  { key: 'docs', label: 'Документы', statuses: ['collecting'] },
  { key: 'review', label: 'Проверка', statuses: ['review', 'approved'] },
  { key: 'contract', label: 'Договор', statuses: ['contract', 'confirmed'] },
  { key: 'ready', label: 'Готово к оплате', statuses: ['ready', 'closed'] },
]

const fmtDate = (s: string) => new Date(s).toLocaleDateString('ru-RU')

function useLoginGuard() {
  const token = useToken()
  return token ? null : <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
}

function CabinetHeader({ profile }: { profile?: Profile | null }) {
  const logout = async () => {
    await authFetch('auth/logout/', { method: 'POST' }).catch(() => {})
    setToken(null)
  }
  return (
    <div className="cabinet-head">
      <Link to="/" className="back">← На главную</Link>
      <div className="cabinet-user">
        {profile && <span className="muted">{profile.full_name}</span>}
        <button className="link" onClick={logout}>Выйти</button>
      </div>
    </div>
  )
}

export function CabinetList() {
  const guard = useLoginGuard()
  const [apps, setApps] = useState<AppListItem[] | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)

  useEffect(() => {
    if (guard) return
    authFetch<AppListItem[]>('applications/').then(setApps).catch(() => setApps([]))
    authFetch<{ profile: Profile | null }>('me/').then((d) => setProfile(d.profile)).catch(() => {})
  }, [guard])

  if (guard) return guard
  return (
    <div className="container narrow section">
      <CabinetHeader profile={profile} />
      <h1 className="page-title">Мои заявки</h1>
      {apps === null ? <div className="page-loader small-loader" /> : apps.length === 0 ? (
        <div className="panel"><p>Заявок пока нет. Выберите автомобиль в <Link to="/#catalog" className="link">каталоге</Link> и нажмите «Оформить мурабаху».</p></div>
      ) : (
        <div className="app-list">
          {apps.map((a) => (
            <Link key={a.id} to={`/cabinet/${a.id}`} className="app-item">
              <div>
                <b>{a.car_title}</b>
                <p className="muted small">№{a.id} · {a.kind_label} · {fmtDate(a.created_at)}</p>
              </div>
              <span className={`app-status st-${a.status}`}>{a.status_label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

function Stepper({ status }: { status: string }) {
  if (['rejected', 'cancelled'].includes(status)) return null
  const idx = STEPS.findIndex((s) => s.statuses.includes(status))
  return (
    <ol className="stepper">
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < idx || status === 'closed' ? 'done' : i === idx ? 'current' : ''}>
          <span className="dot">{i < idx || status === 'closed' ? '✓' : i + 1}</span>
          <span className="label">{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

function Documents({ app, reload }: { app: AppDetail; reload: () => void }) {
  const [busyType, setBusyType] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const upload = async (docType: number, file: File) => {
    setBusyType(docType); setError('')
    const fd = new FormData()
    fd.append('doc_type', String(docType))
    fd.append('file', file)
    try { await authFetch(`applications/${app.id}/documents/`, { body: fd }); reload() }
    catch (e) { setError((e as Error).message) } finally { setBusyType(null) }
  }
  const remove = async (id: number) => {
    try { await authFetch(`applications/${app.id}/documents/${id}/`, { method: 'DELETE' }); reload() }
    catch (e) { setError((e as Error).message) }
  }
  const submit = async () => {
    setSubmitting(true); setError('')
    try { await authFetch(`applications/${app.id}/submit/`, { method: 'POST' }); reload() }
    catch (e) { setError((e as Error).message) } finally { setSubmitting(false) }
  }

  return (
    <section className="panel">
      <h2>Документы</h2>
      {app.can_upload && <p className="muted small">Фото или скан: PDF, JPG, PNG, HEIC, до 10 МБ. Документы видит только ваш менеджер.</p>}
      <ul className="doc-list">
        {app.doc_types.map((t) => {
          const doc = app.documents.find((d) => d.doc_type === t.id)
          return (
            <li key={t.id} className={`doc-row ${doc ? 'doc-' + doc.status : ''}`}>
              <div className="doc-info">
                <b>{t.name}</b>{!t.is_required && <span className="muted small"> · по запросу</span>}
                {doc && (
                  <p className="small">
                    <button className="link" onClick={() => openPrivateFile(`files/document/${doc.id}/`)}>{doc.filename}</button>
                    {' · '}<span className={`doc-status ${doc.status}`}>{doc.status_label}</span>
                  </p>
                )}
                {doc?.status === 'rejected' && doc.comment && <p className="error small">Причина: {doc.comment}</p>}
              </div>
              {app.can_upload && doc?.status !== 'accepted' && (
                <div className="doc-actions">
                  <label className={`btn btn-outline small-btn ${busyType === t.id ? 'is-busy' : ''}`}>
                    {busyType === t.id ? 'Загрузка…' : doc ? 'Заменить' : 'Загрузить'}
                    <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.heic,.webp,image/*"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(t.id, f); e.target.value = '' }} />
                  </label>
                  {doc && doc.status === 'pending' && <button className="link danger" onClick={() => remove(doc.id)}>Удалить</button>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {error && <p className="error">{error}</p>}
      {app.can_upload && (
        <>
          {app.missing.length > 0 && <p className="muted small">Осталось загрузить: {app.missing.join(', ')}</p>}
          <button className="btn btn-blue wide" disabled={app.missing.length > 0 || submitting} onClick={submit}>
            {submitting ? 'Отправляем…' : 'Отправить на проверку'}
          </button>
        </>
      )}
      {app.status === 'review' && <p className="notice">Документы на проверке у менеджера. Мы сообщим по SMS.</p>}
    </section>
  )
}

function ContractBlock({ app, reload }: { app: AppDetail; reload: () => void }) {
  const [agree, setAgree] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const c = app.contract!
  const needConfirm = app.status === 'contract'

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <section className="panel">
      <div className="row-between">
        <h2>Договор</h2>
        {c.has_pdf && <button className="btn btn-outline small-btn" onClick={() => openPrivateFile(`files/contract/${app.id}/`)}>Скачать PDF</button>}
      </div>
      <div className="contract-text">{c.text}</div>
      {c.confirmed_at ? (
        <p className="notice ok">Вы подтвердили ознакомление с договором {fmtDate(c.confirmed_at)}.</p>
      ) : needConfirm && (
        <div className="confirm-box">
          <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> Я прочитал(а) договор и согласен(на) с условиями</label>
          {!codeSent ? (
            <button className="btn btn-blue wide" disabled={!agree || busy}
              onClick={() => run(async () => { await authFetch(`applications/${app.id}/contract/send-code/`, { method: 'POST' }); setCodeSent(true) })}>
              Подтвердить по SMS
            </button>
          ) : (
            <form className="code-row" onSubmit={(e) => { e.preventDefault(); run(async () => { await authFetch(`applications/${app.id}/contract/confirm/`, { body: { code, agree } }); reload() }) }}>
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Код из SMS" value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="code-input" autoFocus />
              <button className="btn btn-blue" disabled={code.length !== 6 || busy}>Подтвердить</button>
            </form>
          )}
          <p className="muted small">Подтверждение на сайте — это ознакомление с условиями. Подписание и оплата — в офисе салона.</p>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  )
}

export function CabinetDetail() {
  const guard = useLoginGuard()
  const { id = '' } = useParams()
  const [app, setApp] = useState<AppDetail | null>(null)
  const [salon, setSalon] = useState<Salon | null>(null)
  const [notFound, setNotFound] = useState(false)

  const load = useCallback(() => {
    authFetch<AppDetail>(`applications/${id}/`).then(setApp).catch(() => setNotFound(true))
  }, [id])

  useEffect(() => {
    if (guard) return
    load()
    api.salon().then(setSalon).catch(() => {})
  }, [guard, load])

  if (guard) return guard
  if (notFound) return <div className="container narrow section"><p className="empty">Заявка не найдена.</p><Link to="/cabinet" className="link">← Мои заявки</Link></div>
  if (!app) return <div className="page-loader" />

  const cancel = async () => {
    if (!confirm('Отменить заявку?')) return
    await authFetch(`applications/${app.id}/cancel/`, { method: 'POST' }).catch((e) => alert(e.message))
    load()
  }
  const showDocs = !['rejected', 'cancelled'].includes(app.status)

  return (
    <div className="container narrow section">
      <div className="cabinet-head"><Link to="/cabinet" className="back">← Мои заявки</Link></div>
      <div className="row-between">
        <h1 className="page-title">Заявка №{app.id}</h1>
        <span className={`app-status st-${app.status}`}>{app.status_label}</span>
      </div>
      <Stepper status={app.status} />

      {app.status === 'ready' && salon && (
        <div className="notice ok big-notice">
          <b>Всё готово к оплате!</b> Приходите в офис для подписания договора и оплаты: {salon.address}{salon.work_hours && `, ${salon.work_hours}`}.
          Возьмите с собой паспорт.
        </div>
      )}
      {app.status === 'rejected' && <div className="notice err">Заявка отклонена. Менеджер свяжется с вами и объяснит причину.</div>}

      <section className="panel">
        <div className="apply-car">
          <div>
            <Link to={`/cars/${app.car_slug}`} className="link"><b>{app.car_title}</b></Link>
            <p className="muted small">{app.kind_label} · создана {fmtDate(app.created_at)}</p>
          </div>
        </div>
        <dl className="calc-result">
          <div><dt>Цена автомобиля</dt><dd>{usd(app.price)}</dd></div>
          {app.kind === 'murabaha' && <>
            <div><dt>Первоначальный взнос</dt><dd>{usd(app.down_payment)}</dd></div>
            <div><dt>Наценка салона</dt><dd>{usd(app.markup)}</dd></div>
            <div><dt>Итого</dt><dd>{usd(app.total)}</dd></div>
            <div><dt>{app.term_months} мес. по</dt><dd className="big">{usd(app.monthly)}</dd></div>
          </>}
        </dl>
      </section>

      {app.manager && (
        <section className="panel manager">
          {app.manager.photo ? <img src={app.manager.photo} alt="" /> : <div className="manager-ava">{app.manager.full_name[0]}</div>}
          <div className="manager-info">
            <span className="muted small">Ваш менеджер</span>
            <b>{app.manager.full_name}</b>
          </div>
          <div className="manager-actions">
            <a className="icon-btn btn-blue" href={`tel:${app.manager.phone}`} aria-label="Позвонить"><PhoneIcon size={18} /></a>
            {app.manager.whatsapp && <a className="icon-btn btn-green" href={`https://wa.me/${app.manager.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Здравствуйте! Заявка №${app.id}`)}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><WhatsAppIcon size={18} /></a>}
          </div>
        </section>
      )}

      {app.contract && <ContractBlock app={app} reload={load} />}
      {showDocs && <Documents app={app} reload={load} />}

      {app.schedule.length > 0 && (
        <section className="panel">
          <h2>График платежей</h2>
          <table className="schedule">
            <thead><tr><th>№</th><th>Дата</th><th>Сумма</th></tr></thead>
            <tbody>{app.schedule.map((p) => <tr key={p.n}><td>{p.n}</td><td>{fmtDate(p.due_date)}</td><td>{usd(p.amount)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="panel">
        <h2>История</h2>
        <ol className="timeline">
          {app.history.map((h, i) => <li key={i}><b>{h.label}</b> <span className="muted">{new Date(h.at).toLocaleString('ru-RU')}</span>{h.comment && <p>{h.comment}</p>}</li>)}
        </ol>
      </section>

      {!['ready', 'closed', 'cancelled', 'rejected'].includes(app.status) && (
        <div className="center"><button className="link danger" onClick={cancel}>Отменить заявку</button></div>
      )}
    </div>
  )
}

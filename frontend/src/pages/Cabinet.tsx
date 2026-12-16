import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, useLocation, useParams } from 'react-router-dom'
import { api, usd, type Salon } from '../api'
import { authFetch, openPrivateFile, useToken, type AppDetail, type AppListItem } from '../auth'
import { PhoneIcon, PinIcon, WhatsAppIcon } from '../components/Icons'
import OtpInput from '../components/OtpInput'
import { routeUrl } from '../components/SalonHeader'
import './cabinet.css'

const STEPS: { label: string; statuses: string[] }[] = [
  { label: 'Заявка', statuses: ['new', 'assigned'] },
  { label: 'Документы', statuses: ['collecting'] },
  { label: 'Проверка', statuses: ['review', 'approved'] },
  { label: 'Договор', statuses: ['contract', 'confirmed'] },
  { label: 'Оплата', statuses: ['ready', 'closed'] },
]
const stepIndex = (status: string) => (status === 'closed' ? STEPS.length : STEPS.findIndex((s) => s.statuses.includes(status)))
const isStopped = (status: string) => ['rejected', 'cancelled'].includes(status)

type Tone = 'action' | 'wait' | 'ok' | 'stop'
/** Что сейчас происходит с заявкой и чего ждём от клиента. */
export function nextStep(status: string): { tone: Tone; title: string; text: string } {
  switch (status) {
    case 'new':
    case 'assigned':
      return { tone: 'action', title: 'Загрузите документы', text: 'Сфотографируйте паспорт и остальные документы прямо с телефона.' }
    case 'collecting':
      return { tone: 'action', title: 'Нужны документы', text: 'Менеджер попросил дозагрузить или заменить документы.' }
    case 'review':
      return { tone: 'wait', title: 'Документы на проверке', text: 'Обычно это занимает 1–2 рабочих дня. Сообщим по SMS.' }
    case 'approved':
      return { tone: 'ok', title: 'Заявка одобрена!', text: 'Готовим договор — пришлём SMS, когда он появится здесь.' }
    case 'contract':
      return { tone: 'action', title: 'Подтвердите договор', text: 'Прочитайте договор и подтвердите его кодом из SMS.' }
    case 'confirmed':
      return { tone: 'wait', title: 'Договор подтверждён', text: 'Менеджер готовит сделку к оплате.' }
    case 'ready':
      return { tone: 'ok', title: 'Всё готово к оплате', text: 'Приходите в офис с паспортом — подпишем договор и передадим ключи.' }
    case 'closed':
      return { tone: 'ok', title: 'Сделка завершена', text: 'Спасибо, что выбрали LeaderAuto! Хороших дорог.' }
    case 'rejected':
      return { tone: 'stop', title: 'Заявка отклонена', text: 'Менеджер свяжется с вами и объяснит причину.' }
    default:
      return { tone: 'stop', title: 'Заявка отменена', text: 'Вы можете выбрать другой автомобиль в каталоге.' }
  }
}

const fmtDate = (s: string) => new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
const fmtShort = (s: string) => new Date(s).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' })
const initials = (title: string) => title.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

export function useLoginGuard() {
  const token = useToken()
  return token ? null : <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
}

export function TopBar() {
  return (
    <div className="cab-top">
      <Link to="/" className="cab-logo"><img src="/logo.png" alt="" /><span>Leader Auto</span></Link>
      <nav>
        <Link to="/#catalog" className="cab-ghost">Каталог</Link>
        <NavLink to="/cabinet" className="cab-ghost">Заявки</NavLink>
        <NavLink to="/profile" className="cab-ghost">Профиль</NavLink>
      </nav>
    </div>
  )
}

function CarThumb({ src, title, className = '' }: { src: string | null; title: string; className?: string }) {
  return (
    <div className={`cab-thumb ${className}`}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span>{initials(title)}</span>}
    </div>
  )
}

function Progress({ status }: { status: string }) {
  const idx = stepIndex(status)
  const stopped = isStopped(status)
  return (
    <div className={`cab-progress ${stopped ? 'stopped' : ''}`}>
      <div className="cab-progress-bar">
        {STEPS.map((s, i) => <i key={s.label} className={!stopped && i < idx ? 'done' : !stopped && i === idx ? 'now' : ''} />)}
      </div>
      <span>{stopped ? 'Остановлена' : idx >= STEPS.length ? 'Все этапы пройдены' : `Этап ${idx + 1} из ${STEPS.length} · ${STEPS[idx].label}`}</span>
    </div>
  )
}

/* ---------------- Список заявок ---------------- */

/** Надпись на кнопке карточки, когда дело за клиентом. */
const actionLabel = (status: string) => (status === 'contract' ? 'Подтвердить договор' : 'Загрузить документы')

function AppCard({ a }: { a: AppListItem }) {
  const ns = nextStep(a.status)
  const action = ns.tone === 'action'
  return (
    <Link to={`/cabinet/${a.id}`} className={`cab-card tone-${ns.tone}`}>
      <CarThumb src={a.car_photo} title={a.car_title} />
      <div className="cab-card-body">
        <div className="cab-card-head">
          <div>
            <b>{a.car_title}</b>
            <span className="cab-sub">№{a.id} · {a.kind_label} · {fmtShort(a.created_at)}</span>
          </div>
          <div className="cab-monthly">
            {a.kind === 'murabaha' && a.monthly > 0
              ? <><b>{usd(a.monthly)}</b><span>в месяц · {a.term_months} мес.</span></>
              : <><b>{usd(a.total)}</b><span>полная цена</span></>}
          </div>
        </div>
        <Progress status={a.status} />
      </div>
      <div className="cab-card-foot">
        {action
          ? <span className="btn btn-gold">{actionLabel(a.status)} →</span>
          : <><i /><div><b>{ns.title}</b><span className="cab-sub">{ns.text}</span></div><span className="cab-arrow">→</span></>}
      </div>
    </Link>
  )
}

export function CabinetList() {
  const guard = useLoginGuard()
  const [apps, setApps] = useState<AppListItem[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    setFailed(false)
    authFetch<AppListItem[]>('applications/').then(setApps).catch(() => setFailed(true))
  }, [])

  useEffect(() => {
    if (guard) return
    document.title = 'Мои заявки — LeaderAuto'
    load()
  }, [guard, load])

  if (guard) return guard
  const isDone = (a: AppListItem) => a.status === 'closed' || isStopped(a.status)
  const needsClient = (a: AppListItem) => nextStep(a.status).tone === 'action'
  // Сначала те, где дело за клиентом; внутри групп порядок сервера — новые выше
  const active = (apps ?? []).filter((a) => !isDone(a)).sort((a, b) => Number(needsClient(b)) - Number(needsClient(a)))
  const done = (apps ?? []).filter(isDone)
  const waiting = active.filter(needsClient).length

  return (
    <div className="cab">
      <header className="cab-hero">
        <div className="cab-wrap">
          <TopBar />
          <div className="cab-hello">
            <h1>Мои заявки</h1>
            <p>{failed ? 'Не получилось загрузить заявки.'
              : apps === null ? 'Загружаем…'
              : waiting > 0 ? (waiting === active.length && waiting === 1 ? 'Заявка ждёт вашего действия.' : `Ждут вашего действия: ${waiting}`)
              : active.length > 0 ? 'От вас сейчас ничего не нужно. О каждом шаге сообщим по SMS.'
              : 'Сейчас нет заявок в работе.'}</p>
          </div>
        </div>
      </header>

      <main className="cab-wrap cab-body">
        {failed ? (
          <section className="cab-panel cab-fail">
            <h2>Нет связи с сервером</h2>
            <p className="cab-sub">Ваши заявки сохранены. Проверьте интернет и попробуйте ещё раз.</p>
            <button className="btn btn-gold" onClick={load}>Повторить</button>
          </section>
        ) : apps === null ? (
          <div className="cab-list">{[0, 1].map((i) => <div key={i} className="cab-skeleton" />)}</div>
        ) : apps.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="cab-list">
            {active.map((a) => <AppCard key={a.id} a={a} />)}
            <Link to="/#catalog" className="cab-add">+ Подобрать {active.length ? 'ещё один ' : ''}автомобиль</Link>
            {done.length > 0 && (
              <section className="cab-panel">
                <h2>Прошлые заявки</h2>
                <nav className="pf-links">
                  {done.map((a) => (
                    <Link key={a.id} to={`/cabinet/${a.id}`}>
                      <div><b>{a.car_title}</b><small>№{a.id} · {fmtShort(a.created_at)} · {nextStep(a.status).title}</small></div><span>→</span>
                    </Link>
                  ))}
                </nav>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  )
}

function EmptyState() {
  const how = [
    ['Выберите авто', 'в каталоге и нажмите «Оформить мурабаху»'],
    ['Загрузите документы', 'фото с телефона, без визита в офис'],
    ['Получите одобрение', 'и договор с графиком платежей'],
    ['Заберите ключи', 'после оплаты в офисе салона'],
  ]
  return (
    <div className="cab-empty">
      <div className="cab-empty-card">
        <div className="cab-empty-ico">
          <svg viewBox="0 0 64 64" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 40v-8l6-12c1-2 3-3 5-3h22c2 0 4 1 5 3l6 12v8" /><path d="M8 40h48v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-2H16v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z" />
            <path d="M14 32h36" /><circle cx="18" cy="40" r="2" /><circle cx="46" cy="40" r="2" />
          </svg>
        </div>
        <h2>Пока нет заявок</h2>
        <p>Выберите автомобиль из Китая — оформим честную рассрочку без процентов по исламским принципам.</p>
        <Link to="/#catalog" className="btn btn-gold">Выбрать автомобиль</Link>
      </div>
      <ol className="cab-how">
        {how.map(([t, d], i) => <li key={t}><span>{i + 1}</span><b>{t}</b><small>{d}</small></li>)}
      </ol>
    </div>
  )
}

/* ---------------- Страница заявки ---------------- */

function Stepper({ status }: { status: string }) {
  if (isStopped(status)) return null
  const idx = stepIndex(status)
  return (
    <ol className="cab-stepper">
      {STEPS.map((s, i) => (
        <li key={s.label} className={i < idx ? 'done' : i === idx ? 'now' : ''}>
          <span className="dot">{i < idx ? '✓' : i + 1}</span>
          <span className="label">{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

function Ring({ value, total }: { value: number; total: number }) {
  const r = 22, c = 2 * Math.PI * r, p = total ? value / total : 0
  return (
    <div className="cab-ring">
      <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r={r} /><circle cx="26" cy="26" r={r} className="val" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - p) }} /></svg>
      <span>{value}/{total}</span>
    </div>
  )
}

/** Второстепенный блок: одна строка с итогом, подробности по нажатию. */
function Fold({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <details className="cab-panel cab-fold">
      <summary><div><h2>{title}</h2><span className="cab-sub">{note}</span></div><i aria-hidden /></summary>
      <div className="cab-fold-body">{children}</div>
    </details>
  )
}

function DocIcon({ status }: { status?: string }) {
  if (status === 'accepted') return <span className="doc-ico ok">✓</span>
  if (status === 'rejected') return <span className="doc-ico bad">!</span>
  if (status === 'pending') return <span className="doc-ico wait">⏳</span>
  return <span className="doc-ico" />
}

function Documents({ app, reload, main }: { app: AppDetail; reload: () => void; main: boolean }) {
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

  const required = app.doc_types.filter((t) => t.is_required)
  const uploaded = required.filter((t) => app.documents.some((d) => d.doc_type === t.id && d.status !== 'rejected')).length

  // Когда загружать уже нельзя, незагруженные необязательные документы не показываем
  const types = app.doc_types.filter((t) => app.can_upload || t.is_required || app.documents.some((d) => d.doc_type === t.id))
  const accepted = app.documents.filter((d) => d.status === 'accepted').length

  const list = (
    <>
      <ul className="cab-docs">
        {types.map((t) => {
          const doc = app.documents.find((d) => d.doc_type === t.id)
          const canChange = app.can_upload && doc?.status !== 'accepted'
          return (
            <li key={t.id} className={`cab-doc ${doc ? 'st-' + doc.status : 'st-empty'}`}>
              <DocIcon status={doc?.status} />
              <div className="cab-doc-info">
                <b>{t.name}{!t.is_required && <small> · по запросу</small>}</b>
                {doc ? (
                  <span className="cab-sub">
                    <button className="cab-link" onClick={() => openPrivateFile(`files/document/${doc.id}/`)}>{doc.filename}</button>
                    {' · '}{doc.status_label}
                  </span>
                ) : <span className="cab-sub">Ещё не загружен</span>}
                {doc?.status === 'rejected' && doc.comment && <span className="cab-reason">Причина: {doc.comment}</span>}
              </div>
              {canChange && (
                <div className="cab-doc-actions">
                  <label className={`cab-upload ${doc ? '' : 'primary'} ${busyType === t.id ? 'busy' : ''}`}>
                    {busyType === t.id ? 'Загрузка…' : doc ? 'Заменить' : 'Загрузить'}
                    <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.heic,.webp,image/*"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(t.id, f); e.target.value = '' }} />
                  </label>
                  {doc?.status === 'pending' && <button className="cab-x" onClick={() => remove(doc.id)} aria-label="Удалить">×</button>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {error && <p className="error">{error}</p>}
      {app.can_upload && (
        <div className="cab-submit">
          {app.missing.length > 0 && <p className="cab-sub">Осталось: {app.missing.join(', ')}</p>}
          <button className="btn btn-gold wide" disabled={app.missing.length > 0 || submitting} onClick={submit}>
            {submitting ? 'Отправляем…' : 'Отправить на проверку'}
          </button>
        </div>
      )}
    </>
  )

  if (!app.can_upload) {
    if (app.documents.length === 0) return null
    return <Fold title="Документы" note={accepted === app.documents.length ? `Все приняты: ${accepted}` : `Принято ${accepted} из ${app.documents.length}`}>{list}</Fold>
  }
  const ns = nextStep(app.status)
  return (
    <section className={`cab-panel ${main ? 'cab-focus cab-first' : ''}`} id="docs">
      <div className="cab-panel-head">
        <div>
          <h2>{main ? ns.title : 'Документы'}</h2>
          <p className="cab-sub">{main && `${ns.text} `}PDF или фото до 10 МБ. Видит только ваш менеджер.</p>
        </div>
        {required.length > 0 && <Ring value={uploaded} total={required.length} />}
      </div>
      {list}
    </section>
  )
}

/** Текст договора → документ: заголовок, разделы «1. …», абзацы, сноска «ШАБЛОН». */
function ContractDoc({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim())
  const out: ReactNode[] = []
  lines.forEach((l, i) => {
    if (!l) return
    if (i === 0) out.push(<h3 key={i} className="cdoc-title">{l}</h3>)
    else if (/^г\.\s/.test(l)) out.push(<p key={i} className="cdoc-meta">{l}</p>)
    else if (/^\d+\.\s/.test(l)) out.push(<h4 key={i}>{l}</h4>)
    else if (/^ШАБЛОН/i.test(l)) out.push(<p key={i} className="cdoc-note">{l}</p>)
    else if (/^(Продавец|Покупатель):/.test(l)) {
      const [k, ...v] = l.split(':')
      out.push(<p key={i} className="cdoc-party"><span>{k}</span>{v.join(':').trim()}</p>)
    } else out.push(<p key={i}>{l}</p>)
  })
  return <>{out}</>
}

function ContractBlock({ app, reload }: { app: AppDetail; reload: () => void }) {
  const [agree, setAgree] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [full, setFull] = useState(false)
  const c = app.contract!
  const needConfirm = app.status === 'contract' && !c.confirmed_at
  const installments = app.kind === 'murabaha' && !!app.term_months && app.total > app.down_payment

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const sendCode = () => run(async () => { await authFetch(`applications/${app.id}/contract/send-code/`, { method: 'POST' }); setCodeSent(true); setCode('') })
  const confirm = (v = code) => run(async () => { await authFetch(`applications/${app.id}/contract/confirm/`, { body: { code: v, agree } }); reload() })

  return (
    <section className={`cab-panel ${needConfirm ? 'cab-focus cab-first' : ''}`} id="contract">
      <div className="cab-panel-head">
        <div>
          <h2>{needConfirm ? 'Подтвердите договор' : installments ? 'Договор мурабахи' : 'Договор купли-продажи'}</h2>
          <p className="cab-sub">{c.confirmed_at ? `Подтверждён ${fmtDate(c.confirmed_at)}` : needConfirm ? 'Прочитайте условия и подтвердите кодом из SMS' : 'Текст и условия договора'}</p>
        </div>
        {c.has_pdf && (
          <button className="cab-pdf" onClick={() => openPrivateFile(`files/contract/${app.id}/`)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /></svg>
            PDF
          </button>
        )}
      </div>

      {needConfirm || full ? (
        <div className={`cdoc ${full ? 'full' : ''}`}>
          <ContractDoc text={c.text} />
          {!full && <button className="cdoc-more" onClick={() => setFull(true)}>Читать договор полностью ↓</button>}
        </div>
      ) : <button className="cab-link" onClick={() => setFull(true)}>Показать текст договора</button>}

      {needConfirm && (
        <div className="csign">
          <label className={`csign-agree ${agree ? 'on' : ''}`}>
            <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); if (!e.target.checked) setCodeSent(false) }} />
            <i aria-hidden>{agree ? '✓' : ''}</i>
            <span>Я прочитал(а) договор и согласен(на) с условиями</span>
          </label>

          {!codeSent ? (
            <button className="btn btn-gold wide" disabled={!agree || busy} onClick={sendCode}>
              {busy ? 'Отправляем код…' : 'Подтвердить по SMS'}
            </button>
          ) : (
            <form className="csign-code" onSubmit={(e) => { e.preventDefault(); confirm() }}>
              <p>Код отправлен на ваш номер</p>
              <OtpInput value={code} onChange={setCode} onComplete={(v) => confirm(v)} autoFocus disabled={busy} />
              <button className="btn btn-gold wide" disabled={code.length !== 6 || busy}>{busy ? 'Проверяем…' : 'Подтвердить договор'}</button>
              <button type="button" className="cab-link" disabled={busy} onClick={sendCode}>Отправить код ещё раз</button>
            </form>
          )}
          {error && <p className="error center-text">{error}</p>}
          <p className="csign-hint">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            Это ознакомление с условиями. Подписание и оплата — в офисе салона.
          </p>
        </div>
      )}
    </section>
  )
}

function Schedule({ items }: { items: AppDetail['schedule'] }) {
  const today = new Date().toISOString().slice(0, 10)
  const next = items.find((p) => p.due_date >= today) ?? items[0]
  return (
    <Fold title="График платежей" note={`Ближайший: ${fmtDate(next.due_date)}, ${usd(next.amount)} · всего ${items.length}`}>
      <ol className="cab-schedule">
        {items.map((p) => (
          <li key={p.n}><span className="n">{p.n}</span><span>{fmtDate(p.due_date)}</span><b>{usd(p.amount)}</b></li>
        ))}
      </ol>
    </Fold>
  )
}

export function CabinetDetail() {
  const guard = useLoginGuard()
  const { id = '' } = useParams()
  const created = !!(useLocation().state as { created?: boolean } | null)?.created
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

  useEffect(() => { if (app) document.title = `Заявка №${app.id} — LeaderAuto` }, [app])

  if (guard) return guard
  if (notFound) return (
    <div className="cab"><div className="cab-hero"><div className="cab-wrap"><TopBar /><div className="cab-hello"><h1>Заявка не найдена</h1><p><Link to="/cabinet" className="cab-link light">← Мои заявки</Link></p></div></div></div></div>
  )
  if (!app) return <div className="cab"><div className="cab-hero" /><div className="cab-wrap cab-body"><div className="cab-skeleton tall" /></div></div>

  const cancel = async () => {
    if (!confirm('Отменить заявку? Это действие нельзя отменить.')) return
    await authFetch(`applications/${app.id}/cancel/`, { method: 'POST' }).catch((e) => alert(e.message))
    load()
  }
  const ns = nextStep(app.status)
  const showDocs = !isStopped(app.status)
  // Главное действие: сам блок стоит первым, отдельная подсказка над ним не нужна
  const main = app.status === 'contract' && app.contract && !app.contract.confirmed_at ? 'contract'
    : ['new', 'assigned', 'collecting'].includes(app.status) && app.can_upload ? 'docs' : null
  const history = [...app.history].sort((a, b) => b.at.localeCompare(a.at))
  const fmtTime = (at: string) => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const route = salon && routeUrl(salon)

  return (
    <div className="cab">
      <header className="cab-hero detail">
        <div className="cab-wrap">
          <TopBar />
          <Link to="/cabinet" className="cab-back">← Все заявки</Link>
          <div className="cab-detail-head">
            <CarThumb src={app.car_photo} title={app.car_title} className="big" />
            <div>
              <span className="cab-eyebrow">Заявка №{app.id} · {app.kind_label}</span>
              <h1><Link to={`/cars/${app.car_slug}`}>{app.car_title}</Link></h1>
              <p>от {fmtDate(app.created_at)}</p>
            </div>
          </div>
          <Stepper status={app.status} />
        </div>
      </header>

      <main className="cab-wrap cab-body">
        {created && app.status !== 'cancelled' && <p className="cab-created" role="status"><b>✓ Заявка отправлена.</b> Менеджер свяжется с вами. Документы можно загрузить прямо сейчас.</p>}
        {!main && (
          <div className={`cab-callout tone-${ns.tone}`}>
            <div>
              <b>{ns.title}</b>
              <p>{app.status === 'ready' && salon ? <>Ждём вас: {salon.address}{salon.work_hours && `, ${salon.work_hours}`}. Возьмите паспорт.</> : ns.text}</p>
            </div>
          </div>
        )}

        <div className="cab-grid">
          <div className="cab-col">
            {app.contract && <ContractBlock app={app} reload={load} />}
            {showDocs && <Documents app={app} reload={load} main={main === 'docs'} />}
            {app.schedule.length > 0 && <Schedule items={app.schedule} />}
            {history.length > 0 && (
              <Fold title="История" note={`${history[0].label} · ${fmtTime(history[0].at)}`}>
                <ol className="cab-timeline">
                  {history.map((h, i) => (
                    <li key={i} className={i === 0 ? 'last' : ''}>
                      <b>{h.label}</b>
                      <span className="cab-sub">{fmtTime(h.at)}</span>
                      {h.comment && <p>{h.comment}</p>}
                    </li>
                  ))}
                </ol>
              </Fold>
            )}
          </div>

          <aside className="cab-col">
            <section className="cab-panel cab-money">
              {app.kind === 'murabaha' ? <>
                <span className="cab-sub">Ежемесячный платёж</span>
                <b className="cab-big">{usd(app.monthly)}</b>
                <span className="cab-sub">{app.term_months} мес. · без процентов</span>
                <dl>
                  <div><dt>Цена автомобиля</dt><dd>{usd(app.price)}</dd></div>
                  <div><dt>Первый взнос</dt><dd>{usd(app.down_payment)}</dd></div>
                  <div><dt>Наценка салона</dt><dd>{usd(app.markup)}</dd></div>
                  <div className="total"><dt>Итого</dt><dd>{usd(app.total)}</dd></div>
                </dl>
              </> : <>
                <span className="cab-sub">Стоимость</span>
                <b className="cab-big">{usd(app.price)}</b>
                <span className="cab-sub">Оплата полностью в офисе</span>
              </>}
            </section>

            <section className="cab-panel cab-contact">
              {app.manager ? <>
                <div className="cab-manager">
                  {app.manager.photo ? <img src={app.manager.photo} alt="" /> : <div className="ava">{app.manager.full_name[0]}</div>}
                  <div className="info"><span className="cab-sub">Ваш менеджер</span><b>{app.manager.full_name}</b></div>
                </div>
                <div className="actions-row two">
                  <a className="btn btn-outline" href={`tel:${app.manager.phone}`}><PhoneIcon /> Позвонить</a>
                  {app.manager.whatsapp && <a className="btn btn-green" href={`https://wa.me/${app.manager.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Здравствуйте! Заявка №${app.id}`)}`} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
                </div>
              </> : !isStopped(app.status) && (
                <div className="cab-manager pending">
                  <div className="ava">…</div>
                  <div className="info"><span className="cab-sub">Менеджер</span><b>Скоро назначим</b></div>
                </div>
              )}
              {salon && route && (
                <a className="cab-office" href={route} target="_blank" rel="noreferrer">
                  <PinIcon size={18} />
                  <div><b>Офис LeaderAuto</b><span className="cab-sub">{salon.address}{salon.work_hours && ` · ${salon.work_hours}`}</span></div>
                  <span className="cab-arrow">→</span>
                </a>
              )}
            </section>

            {!['ready', 'closed', 'cancelled', 'rejected'].includes(app.status) && (
              <button className="cab-cancel" onClick={cancel}>Отменить заявку</button>
            )}
          </aside>
        </div>
      </main>
    </div>
  )
}

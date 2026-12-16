import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, type Salon } from '../api'
import { authFetch, setToken, type AppListItem, type Profile } from '../auth'
import { PhoneIcon, WhatsAppIcon } from '../components/Icons'
import { telUrl, waUrl } from '../components/SalonHeader'
import { nextStep, TopBar, useLoginGuard } from './Cabinet'
import './login.css'

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase()
const prettyPhone = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.length === 12 ? `+${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : p
}

/** Личные данные клиента: из них заполняются заявки и договор. */
export default function ProfilePage() {
  const guard = useLoginGuard()
  const [phone, setPhone] = useState('')
  const [saved, setSaved] = useState<Profile | null>(null)
  const [name, setName] = useState('')
  const [inn, setInn] = useState('')
  const [salon, setSalon] = useState<Salon | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState(false)
  const [apps, setApps] = useState<AppListItem[] | null>(null)

  const load = () => {
    setState('loading')
    authFetch<{ phone: string; profile: Profile | null }>('me/').then((d) => {
      setPhone(d.profile?.phone ?? d.phone)
      setSaved(d.profile)
      setName(d.profile?.full_name ?? '')
      setInn(d.profile?.inn ?? '')
      setEdit(!d.profile?.full_name)
      setState('ready')
    }).catch(() => setState('failed'))
  }

  useEffect(() => {
    if (guard) return
    document.title = 'Мой профиль — LeaderAuto'
    load()
    authFetch<AppListItem[]>('applications/').then(setApps).catch(() => {})
    api.salon().then(setSalon).catch(() => {})
  }, [!!guard])

  if (guard) return guard

  const dirty = name.trim() !== (saved?.full_name ?? '') || inn !== (saved?.inn ?? '')
  const nameOk = name.trim().split(/\s+/).length >= 2
  const innOk = inn === '' || inn.length === 14

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(''); setDone(false)
    try {
      const p = await authFetch<Profile>('me/', { method: 'PUT', body: { full_name: name, inn } })
      setSaved(p); setName(p.full_name); setInn(p.inn); setDone(true); setEdit(false)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  const openEdit = () => { setDone(false); setError(''); setEdit(true) }
  const cancel = () => { setName(saved?.full_name ?? ''); setInn(saved?.inn ?? ''); setError(''); setEdit(false) }
  const active = apps?.filter((a) => !['closed', 'rejected', 'cancelled'].includes(a.status)) ?? []

  const logout = async () => {
    await authFetch('auth/logout/', { method: 'POST' }).catch(() => {})
    setToken(null)
  }

  return (
    <div className="cab">
      <header className="cab-hero">
        <div className="cab-wrap">
          <TopBar />
          <div className="pf-hello">
            <span className="pf-ava">{initials(saved?.full_name ?? '') || '👤'}</span>
            <div>
              <span className="cab-eyebrow">Мой профиль</span>
              <h1>{saved?.full_name || 'Ваши данные'}</h1>
              {phone && <p>{prettyPhone(phone)}</p>}
            </div>
          </div>
        </div>
      </header>

      <main className="cab-wrap cab-body pf-grid">
        {state === 'loading' ? <div className="cab-skeleton" /> : state === 'failed' ? (
          <section className="cab-panel">
            <h2>Не удалось загрузить профиль</h2>
            <p className="cab-sub">Проверьте интернет и попробуйте ещё раз.</p>
            <button className="btn btn-gold" onClick={load}>Повторить</button>
          </section>
        ) : (
          <section className="cab-panel">
            <div className="pf-head">
              <h2>Личные данные</h2>
              {!edit && <button className="pf-edit" onClick={openEdit}>Изменить</button>}
            </div>
            {edit ? (
              <form className="pf-form" onSubmit={save}>
                <label className="lg-field"><span>Фамилия Имя Отчество <small>— как в паспорте</small></span>
                  <input autoFocus value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} placeholder="Асанов Бакыт Тологонович" />
                </label>
                <label className="lg-field"><span>ИНН <small>— 14 цифр из паспорта</small></span>
                  <input inputMode="numeric" maxLength={14} value={inn} onChange={(e) => setInn(e.target.value.replace(/\D/g, ''))} />
                  {!innOk && <small className="cab-sub">Введено {inn.length} из 14 цифр</small>}
                </label>
                {error && <p className="error">{error}</p>}
                <div className="pf-actions">
                  <button className="btn btn-gold" disabled={busy || !dirty || !nameOk || !innOk}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
                  {saved?.full_name && <button type="button" className="btn btn-outline" onClick={cancel}>Отмена</button>}
                </div>
              </form>
            ) : (
              <dl className="pf-data">
                <div><dt>ФИО</dt><dd>{saved?.full_name}</dd></div>
                <div><dt>ИНН</dt><dd>{saved?.inn || <button className="cab-link" onClick={openEdit}>Добавить</button>}</dd></div>
                <div><dt>Телефон для входа</dt><dd>{prettyPhone(phone)}</dd></div>
              </dl>
            )}
            <p className="cab-sub pf-note" role="status">{done && !edit ? <b>Сохранено ✓</b> : 'Эти данные подставляются в заявку и договор.'}</p>
          </section>
        )}

        <aside className="pf-side">
          {apps && (
            <section className="cab-panel">
              <h2>Мои заявки</h2>
              <nav className="pf-links">
                {active.slice(0, 3).map((a) => {
                  const step = nextStep(a.status)
                  return (
                    <Link key={a.id} to={`/cabinet/${a.id}`}>
                      <div><b>{a.car_title}</b><small className={step.tone === 'action' ? 'now' : ''}>{step.title}</small></div><span>→</span>
                    </Link>
                  )
                })}
                {active.length === 0 && <Link to="/#catalog"><div><b>Выбрать автомобиль</b><small>Сейчас нет открытых заявок</small></div><span>→</span></Link>}
                {apps.length > Math.min(active.length, 3) && <Link to="/cabinet"><div><b>Все заявки</b></div><span>{apps.length} →</span></Link>}
              </nav>
            </section>
          )}
          {salon && (salon.phone || salon.whatsapp) && (
            <section className="cab-panel">
              <h2>Нужна помощь?</h2>
              {salon.work_hours && <p className="cab-sub">{salon.work_hours}</p>}
              <div className="actions-row two">
                {salon.phone && <a className="btn btn-outline" href={telUrl(salon.phone)}><PhoneIcon /> Позвонить</a>}
                {salon.whatsapp && <a className="btn btn-green" href={waUrl(salon)} target="_blank" rel="noreferrer"><WhatsAppIcon /> WhatsApp</a>}
              </div>
            </section>
          )}
          <button className="pf-logout" onClick={logout}>Выйти из кабинета</button>
        </aside>
      </main>
    </div>
  )
}

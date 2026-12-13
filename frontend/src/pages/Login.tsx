import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { authFetch, setToken, useToken, type Profile } from '../auth'
import OtpInput from '../components/OtpInput'
import './cabinet.css'
import './login.css'

type Step = 'phone' | 'code' | 'profile'

/** +996 700 123 456 — по мере ввода. */
function formatPhone(raw: string) {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('0')) d = d.slice(1)
  if (!d.startsWith('996')) d = '996' + d
  d = d.slice(0, 12)
  const rest = d.slice(3)
  return ('+996 ' + [rest.slice(0, 3), rest.slice(3, 6), rest.slice(6, 9)].filter(Boolean).join(' ')).trimEnd() + (rest.length === 0 ? ' ' : '')
}

const PERKS = [
  ['📍', 'Статус заявки онлайн', 'видно каждый шаг — от документов до ключей'],
  ['📄', 'Документы с телефона', 'без поездок в офис и копий'],
  ['🤝', 'Договор и график', 'прозрачная мурабаха без процентов'],
]

/** Вход по номеру телефона и SMS-коду. После входа — заполнение ФИО, если профиля ещё нет. */
export default function Login() {
  const [params] = useSearchParams()
  const next = params.get('next') || '/cabinet'
  const navigate = useNavigate()
  const token = useToken()
  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('+996 ')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [inn, setInn] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendIn, setResendIn] = useState(0)

  useEffect(() => { document.title = 'Вход — LeaderAuto' }, [])

  // Уже вошёл: проверяем, есть ли профиль
  useEffect(() => {
    if (!token || step !== 'phone') return
    authFetch<{ profile: Profile | null }>('me/').then((d) => {
      if (d.profile) navigate(next, { replace: true }); else setStep('profile')
    }).catch(() => {})
  }, [token, step, next, navigate])

  useEffect(() => {
    if (resendIn <= 0) return
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const sendCode = () => run(async () => {
    await authFetch('auth/otp/send/', { body: { phone } })
    setStep('code'); setCode(''); setResendIn(60)
  })

  const verify = (c = code) => run(async () => {
    const d = await authFetch<{ token: string; profile: Profile | null }>('auth/otp/verify/', { body: { phone, code: c } })
    setToken(d.token)
    if (d.profile) navigate(next, { replace: true }); else setStep('profile')
  })

  const saveProfile = () => run(async () => {
    await authFetch('me/', { method: 'PUT', body: { full_name: name, inn } })
    navigate(next, { replace: true })
  })

  const phoneReady = phone.replace(/\D/g, '').length === 12
  const stepNo = step === 'phone' ? 1 : step === 'code' ? 2 : 3

  return (
    <div className="lg-page">
      <aside className="lg-brand">
        <Link to="/" className="cab-logo"><img src="/logo.png" alt="" /><span>Leader Auto</span></Link>
        <div className="lg-brand-body">
          <span className="cab-eyebrow">Личный кабинет</span>
          <h2>Ваш автомобиль из Китая — <em>под контролем</em></h2>
          <ul>
            {PERKS.map(([i, t, d]) => <li key={t}><span>{i}</span><div><b>{t}</b><small>{d}</small></div></li>)}
          </ul>
        </div>
        <small className="lg-foot">Без паролей — только номер телефона и код из SMS</small>
      </aside>

      <main className="lg-main">
        <Link to="/" className="lg-back">← На главную</Link>
        <div className="lg-card" key={step}>
          <div className="lg-dots">{[1, 2, 3].map((n) => <i key={n} className={n <= stepNo ? 'on' : ''} />)}</div>

          {step === 'phone' && (
            <form onSubmit={(e) => { e.preventDefault(); sendCode() }}>
              <h1>Вход в кабинет</h1>
              <p className="lg-lead">Отправим SMS с кодом. Если вы у нас впервые — кабинет создастся автоматически.</p>
              <label className="lg-phone">
                <span>Номер телефона</span>
                <input type="tel" inputMode="tel" autoComplete="tel" value={phone} autoFocus
                  onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="+996 700 123 456" />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-gold wide" disabled={busy || !phoneReady}>{busy ? 'Отправляем…' : 'Получить код'}</button>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={(e) => { e.preventDefault(); verify() }}>
              <h1>Введите код</h1>
              <p className="lg-lead">Отправили на <b>{phone}</b> · <button type="button" className="cab-link" onClick={() => { setStep('phone'); setError('') }}>изменить</button></p>
              <OtpInput value={code} onChange={setCode} onComplete={(v) => verify(v)} autoFocus disabled={busy} />
              {error && <p className="error center-text">{error}</p>}
              <button className="btn btn-gold wide" disabled={busy || code.length !== 6}>{busy ? 'Проверяем…' : 'Войти'}</button>
              <button type="button" className="lg-resend" disabled={resendIn > 0 || busy} onClick={sendCode}>
                {resendIn > 0 ? <>Новый код через <b>0:{String(resendIn).padStart(2, '0')}</b></> : 'Отправить код ещё раз'}
              </button>
            </form>
          )}

          {step === 'profile' && (
            <form onSubmit={(e) => { e.preventDefault(); saveProfile() }}>
              <h1>Знакомимся 👋</h1>
              <p className="lg-lead">Нужно для заявки и договора. Укажите как в паспорте.</p>
              <label className="lg-field"><span>Фамилия Имя Отчество</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus placeholder="Асанов Бакыт Тологонович" />
              </label>
              <label className="lg-field"><span>ИНН <small>— 14 цифр, можно позже</small></span>
                <input inputMode="numeric" maxLength={14} value={inn} onChange={(e) => setInn(e.target.value.replace(/\D/g, ''))} />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-gold wide" disabled={busy || name.trim().split(/\s+/).length < 2}>Продолжить</button>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}

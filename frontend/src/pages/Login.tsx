import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, type Salon } from '../api'
import { authFetch, setToken, useToken, type Profile } from '../auth'
import { WhatsAppIcon } from '../components/Icons'
import OtpInput from '../components/OtpInput'
import './cabinet.css'
import './login.css'

type Step = 'phone' | 'code' | 'profile'

/**
 * Девять цифр номера без кода страны: «+996» стоит рядом с полем.
 * Понимает и «0700 123 456», и «+996 700 123 456» — при вставке, автозаполнении и наборе.
 */
function localDigits(raw: string) {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('996') && (d.length >= 12 || raw.trim().startsWith('+'))) d = d.slice(3)
  d = d.replace(/^0+/, '')
  return d.slice(0, d.startsWith('996') ? 12 : 9)
}
const pretty = (d: string) => [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' ')

const PENDING = 'la_login' // номер и время отправки: страница могла перезагрузиться, пока клиент читал SMS
const RESEND = 60
const readPending = () => {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') as { digits: string; at: number } | null
    return p && Date.now() - p.at < 5 * 60_000 ? p : null
  } catch { return null }
}
const secondsLeft = (at: number) => Math.max(0, RESEND - Math.floor((Date.now() - at) / 1000))

/** Вход по номеру телефона и SMS-коду. После входа — заполнение ФИО, если профиля ещё нет. */
export default function Login() {
  const [params] = useSearchParams()
  const wanted = params.get('next') ?? ''
  const next = /^\/(?![/\\])/.test(wanted) ? wanted : '/cabinet' // только страницы этого сайта
  const navigate = useNavigate()
  const token = useToken()
  const [step, setStep] = useState<Step>(() => (readPending() ? 'code' : 'phone'))
  const [digits, setDigits] = useState(() => readPending()?.digits ?? '')
  const [sentTo, setSentTo] = useState(() => readPending()?.digits ?? '')
  const [attempt, setAttempt] = useState(0)
  const [salon, setSalon] = useState<Salon | null>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [inn, setInn] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendIn, setResendIn] = useState(() => { const p = readPending(); return p ? secondsLeft(p.at) : 0 })
  const phone = `+996 ${pretty(digits)}`

  useEffect(() => { document.title = 'Вход — LeaderAuto'; api.salon().then(setSalon).catch(() => {}) }, [])

  // Уже вошёл: проверяем, есть ли профиль
  useEffect(() => {
    if (!token || step === 'profile') return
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
    sessionStorage.setItem(PENDING, JSON.stringify({ digits, at: Date.now() }))
    setSentTo(digits); setStep('code'); setCode(''); setResendIn(RESEND)
  })
  // Вернулись к номеру и не изменили его: код уже в пути, второй раз не отправляем
  const submitPhone = () => {
    if (digits === sentTo && resendIn > 0) { setError(''); setStep('code') } else sendCode()
  }
  const changePhone = () => { sessionStorage.removeItem(PENDING); setStep('phone'); setCode(''); setError('') }

  const verify = (c = code) => run(async () => {
    try {
      const d = await authFetch<{ token: string; profile: Profile | null }>('auth/otp/verify/', { body: { phone, code: c } })
      sessionStorage.removeItem(PENDING)
      setToken(d.token)
      if (d.profile) navigate(next, { replace: true }); else setStep('profile')
    } catch (e) {
      setCode(''); setAttempt((n) => n + 1) // поля очищаются, курсор снова в первом
      throw e
    }
  })

  const saveProfile = () => run(async () => {
    await authFetch('me/', { method: 'PUT', body: { full_name: name, inn } })
    navigate(next, { replace: true })
  })

  const onPhone = (el: HTMLInputElement) => {
    const before = el.value.slice(0, el.selectionStart ?? el.value.length)
    const atEnd = before.length === el.value.length
    const d = localDigits(el.value)
    setDigits(d); setError('')
    if (atEnd) return
    // Правка в середине номера: оставляем курсор на месте, а не в конце
    const n = before.replace(/\D/g, '').length
    const pos = n + (n > 3 ? 1 : 0) + (n > 6 ? 1 : 0)
    requestAnimationFrame(() => phoneRef.current?.setSelectionRange(pos, pos))
  }
  const phoneReady = digits.length === 9
  const nameOk = name.trim().split(/\s+/).length >= 2
  const innOk = inn.length === 0 || inn.length === 14
  const lead = next.startsWith('/cabinet') || next.startsWith('/profile')
    ? 'Заявки, договор и график платежей — по номеру телефона.'
    : 'Подтвердите номер телефона, и сразу продолжим оформление.'

  return (
    <div className="cab lg-page">
      <header className="cab-hero">
        <div className="cab-wrap cab-top">
          <Link to="/" className="cab-logo"><img src="/logo.png" alt="" /><span>Leader Auto</span></Link>
          <Link to="/" className="cab-ghost">На главную</Link>
        </div>
      </header>

      <main className="lg-main">
        <div className="lg-card" key={step}>

          {step === 'phone' && (
            <form onSubmit={(e) => { e.preventDefault(); submitPhone() }}>
              <h1>Вход в кабинет</h1>
              <p className="lg-lead">{lead}</p>
              <label className="lg-phone">
                <span>Номер телефона</span>
                <div className="lg-tel">
                  <i>+996</i>
                  <input ref={phoneRef} type="tel" inputMode="tel" autoComplete="tel" value={pretty(digits)} autoFocus
                    onChange={(e) => onPhone(e.target)} placeholder="700 123 456" />
                </div>
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-gold wide" disabled={busy || !phoneReady}>{busy ? 'Отправляем…' : 'Получить код по SMS'}</button>
              <p className="lg-note">Пароль не нужен. Если вы у нас впервые, кабинет создастся сам.</p>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={(e) => { e.preventDefault(); verify() }}>
              <h1>Введите код</h1>
              <p className="lg-lead">Отправили на <b>{phone}</b><br /><button type="button" className="cab-link" onClick={changePhone}>Изменить номер</button></p>
              <OtpInput key={attempt} value={code} onChange={setCode} onComplete={(v) => verify(v)} autoFocus disabled={busy} />
              {error && <p className="error center-text">{error}</p>}
              {busy && <p className="lg-note">Проверяем…</p>}
              <button type="button" className="lg-resend" disabled={resendIn > 0 || busy} onClick={sendCode}>
                {resendIn > 0 ? <>Новый код через <b>0:{String(resendIn).padStart(2, '0')}</b></> : 'Отправить код ещё раз'}
              </button>
              {salon?.whatsapp && (
                <a className="lg-help" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${salon.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent('Здравствуйте! Не приходит код для входа в кабинет.')}`}>
                  <WhatsAppIcon size={18} /> Код не пришёл? Напишите нам
                </a>
              )}
            </form>
          )}

          {step === 'profile' && (
            <form onSubmit={(e) => { e.preventDefault(); saveProfile() }}>
              <h1>Как вас зовут?</h1>
              <p className="lg-lead">Как в паспорте: данные попадут в заявку и договор.</p>
              <label className="lg-field"><span>Фамилия Имя Отчество</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus placeholder="Асанов Бакыт Тологонович" />
              </label>
              <label className="lg-field"><span>ИНН <small>— 14 цифр, можно позже</small></span>
                <input inputMode="numeric" maxLength={14} value={inn} onChange={(e) => setInn(e.target.value.replace(/\D/g, ''))} />
                {!innOk && <small className="cab-sub">Введено {inn.length} из 14 цифр</small>}
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-gold wide" disabled={busy || !nameOk || !innOk}>{busy ? 'Сохраняем…' : 'Продолжить'}</button>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}

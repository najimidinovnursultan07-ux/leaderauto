import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, type Salon } from '../api'
import { authFetch, setToken, useToken, type Profile } from '../auth'
import { WhatsAppIcon } from '../components/Icons'
import './cabinet.css'
import './login.css'

type Step = 'phone' | 'login' | 'register' | 'ask_manager' | 'profile'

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


/** Вход по номеру телефона и паролю (новый номер — придумывает пароль). После входа — заполнение ФИО, если профиля ещё нет. */
export default function Login() {
  const [params] = useSearchParams()
  const wanted = params.get('next') ?? ''
  const next = /^\/(?![/\\])/.test(wanted) ? wanted : '/cabinet' // только страницы этого сайта
  const navigate = useNavigate()
  const token = useToken()
  const [step, setStep] = useState<Step>('phone')
  const [digits, setDigits] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [salon, setSalon] = useState<Salon | null>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [inn, setInn] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const phone = `+996 ${pretty(digits)}`

  useEffect(() => { document.title = 'Вход — LeaderAuto'; api.salon().then(setSalon).catch(() => {}) }, [])

  // Уже вошёл: проверяем, есть ли профиль
  useEffect(() => {
    if (!token || step === 'profile') return
    authFetch<{ profile: Profile | null }>('me/').then((d) => {
      if (d.profile) navigate(next, { replace: true }); else setStep('profile')
    }).catch(() => {})
  }, [token, step, next, navigate])


  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const checkPhone = () => run(async () => {
    const d = await authFetch<{ state: Step }>('auth/check/', { body: { phone } })
    setPassword(''); setStep(d.state)
  })
  const changePhone = () => { setStep('phone'); setPassword(''); setError('') }
  const enter = () => run(async () => {
    try {
      const d = await authFetch<{ token: string; profile: Profile | null }>(step === 'register' ? 'auth/register/' : 'auth/login/', { body: { phone, password } })
      setToken(d.token)
      if (d.profile) navigate(next, { replace: true }); else setStep('profile')
    } catch (e) { setPassword(''); throw e }
  })
  const wa = (text: string) => salon?.whatsapp ? `https://wa.me/${salon.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text)}` : ''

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
    : 'Войдите по номеру телефона, и сразу продолжим оформление.'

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
            <form onSubmit={(e) => { e.preventDefault(); checkPhone() }}>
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
              <button className="btn btn-gold wide" disabled={busy || !phoneReady}>{busy ? 'Проверяем…' : 'Продолжить'}</button>
              <p className="lg-note">Если вы у нас впервые, придумаете пароль на следующем шаге.</p>
            </form>
          )}

          {(step === 'login' || step === 'register') && (
            <form onSubmit={(e) => { e.preventDefault(); enter() }}>
              <h1>{step === 'login' ? 'Введите пароль' : 'Придумайте пароль'}</h1>
              <p className="lg-lead"><b>{phone}</b><br /><button type="button" className="cab-link" onClick={changePhone}>Изменить номер</button></p>
              <label className="lg-field"><span>{step === 'login' ? 'Пароль' : 'Пароль — не короче 6 символов'}</span>
                <input type={show ? 'text' : 'password'} value={password} autoFocus onChange={(e) => { setPassword(e.target.value); setError('') }}
                  autoComplete={step === 'login' ? 'current-password' : 'new-password'} />
              </label>
              <button type="button" className="cab-link" onClick={() => setShow((v) => !v)}>{show ? 'Скрыть пароль' : 'Показать пароль'}</button>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-gold wide" disabled={busy || password.length < (step === 'register' ? 6 : 1)}>{busy ? 'Входим…' : step === 'login' ? 'Войти' : 'Создать кабинет'}</button>
              {step === 'register' && (
                <button type="button" className="cab-link" onClick={() => { setPassword(''); setError(''); setStep('login') }}>У меня уже есть пароль</button>
              )}
              {step === 'login' && salon?.whatsapp && (
                <a className="lg-help" target="_blank" rel="noreferrer" href={wa(`Здравствуйте! Забыл пароль от кабинета, номер ${phone}.`)}>
                  <WhatsAppIcon size={18} /> Забыли пароль? Напишите нам
                </a>
              )}
            </form>
          )}

          {step === 'ask_manager' && (
            <div className="lg-form">
              <h1>Нужен пароль</h1>
              <p className="lg-lead">По номеру <b>{phone}</b> уже есть заявка. Чтобы никто другой не вошёл в ваш кабинет, пароль выдаёт менеджер. Напишите нам, и он пришлёт его.</p>
              {salon?.whatsapp && <a className="btn btn-green wide" target="_blank" rel="noreferrer" href={wa(`Здравствуйте! Прошу пароль для входа в кабинет, номер ${phone}.`)}><WhatsAppIcon /> Написать в WhatsApp</a>}
              <button type="button" className="cab-link" onClick={() => setStep('login')}>У меня уже есть пароль</button>
              <button type="button" className="cab-link" onClick={changePhone}>Изменить номер</button>
            </div>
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

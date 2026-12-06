import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { authFetch, setToken, useToken, type Profile } from '../auth'

type Step = 'phone' | 'code' | 'profile'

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
  const codeRef = useRef<HTMLInputElement>(null)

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
    setStep('code'); setResendIn(60)
    setTimeout(() => codeRef.current?.focus(), 50)
  })

  const verify = () => run(async () => {
    const d = await authFetch<{ token: string; profile: Profile | null }>('auth/otp/verify/', { body: { phone, code } })
    setToken(d.token)
    if (d.profile) navigate(next, { replace: true }); else setStep('profile')
  })

  const saveProfile = () => run(async () => {
    await authFetch('me/', { method: 'PUT', body: { full_name: name, inn } })
    navigate(next, { replace: true })
  })

  return (
    <div className="container narrow section">
      <Link to="/" className="back">← На главную</Link>
      <div className="panel">
        {step === 'phone' && (
          <form onSubmit={(e) => { e.preventDefault(); sendCode() }}>
            <h1>Вход в личный кабинет</h1>
            <p className="muted">Отправим SMS с кодом подтверждения. Пароль не нужен.</p>
            <label className="field">Номер телефона
              <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn btn-blue wide" disabled={busy}>{busy ? 'Отправляем…' : 'Получить код'}</button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={(e) => { e.preventDefault(); verify() }}>
            <h1>Введите код</h1>
            <p className="muted">Код отправлен на {phone}. <button type="button" className="link" onClick={() => { setStep('phone'); setCode('') }}>Изменить номер</button></p>
            <label className="field">Код из SMS
              <input ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="code-input" />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn btn-blue wide" disabled={busy || code.length !== 6}>Войти</button>
            <button type="button" className="link center-link" disabled={resendIn > 0 || busy} onClick={sendCode}>
              {resendIn > 0 ? `Отправить ещё раз через ${resendIn} с` : 'Отправить код ещё раз'}
            </button>
          </form>
        )}

        {step === 'profile' && (
          <form onSubmit={(e) => { e.preventDefault(); saveProfile() }}>
            <h1>Ваши данные</h1>
            <p className="muted">Нужны для заявки и договора. Укажите как в паспорте.</p>
            <label className="field">Фамилия Имя Отчество
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus />
            </label>
            <label className="field">ИНН (14 цифр, можно позже)
              <input inputMode="numeric" maxLength={14} value={inn} onChange={(e) => setInn(e.target.value.replace(/\D/g, ''))} />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn btn-blue wide" disabled={busy}>Продолжить</button>
          </form>
        )}
      </div>
    </div>
  )
}

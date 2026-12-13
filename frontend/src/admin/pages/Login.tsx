import { useState, type FormEvent } from 'react'
import { panel, setStaffToken, type Me } from '../lib'
import { Icon } from '../ui'

export default function Login({ onLogin }: { onLogin: (me: Me) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const r = await panel<{ token: string; me: Me }>('login/', { body: { username, password } })
      setStaffToken(r.token)
      onLogin(r.me)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="a-login">
      <div className="a-login-art">
        <img src="/logo.png" alt="Leader Auto" />
        <h2>Панель управления</h2>
        <p>Заявки на мурабаху, автомобили, рилсы и профиль салона — в одном месте.</p>
        <ul>
          <li><Icon name="apps" size={18} /> Документы и договоры клиентов</li>
          <li><Icon name="car" size={18} /> Каталог и доставка из Китая</li>
          <li><Icon name="video" size={18} /> Главная страница сайта</li>
        </ul>
      </div>
      <form className="a-login-form" onSubmit={submit}>
        <h1>Вход для сотрудников</h1>
        <p className="a-muted">Логин и пароль выдаёт администратор салона.</p>
        <label className="a-field">
          <span className="a-label">Логин</span>
          <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="a-field">
          <span className="a-label">Пароль</span>
          <span className="a-input-wrap">
            <input type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="a-input-btn" onClick={() => setShow(!show)} aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}><Icon name="eye" size={18} /></button>
          </span>
        </label>
        {error && <p className="a-form-error"><Icon name="alert" size={16} /> {error}</p>}
        <button className="a-btn primary lg block" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
        <a href="/" className="a-login-back">Вернуться на сайт</a>
      </form>
    </div>
  )
}

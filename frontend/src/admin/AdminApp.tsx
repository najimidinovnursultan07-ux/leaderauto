import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import './admin.css'
import { panel, setStaffToken, useStaffToken, type Me, type PanelError, type Pulse, type Role } from './lib'
import { Icon, Spinner, UiProvider, useUi } from './ui'
import Search from './Search'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Applications from './pages/Applications'
import ApplicationView from './pages/ApplicationView'
import Cars from './pages/Cars'
import CarEdit from './pages/CarEdit'
import Reels from './pages/Reels'
import QuickFilters from './pages/QuickFilters'
import Brands from './pages/Brands'
import Salon from './pages/Salon'
import Murabaha from './pages/Murabaha'
import Staff from './pages/Staff'
import Clients from './pages/Clients'

const MeCtx = createContext<Me | null>(null)
export const useMe = () => useContext(MeCtx)!
export const can = (me: Me, role: Role) => me.roles.includes(role)

const PulseCtx = createContext<Pulse | null>(null)
/** Счётчики заявок, обновляются раз в минуту. */
export const usePulse = () => useContext(PulseCtx)

type NavItem = { to: string; label: string; icon: string; role: Role | 'any' }
export const NAV: { title: string; items: NavItem[] }[] = [
  { title: 'Работа', items: [
    { to: '/admin', label: 'Сводка', icon: 'dashboard', role: 'any' },
    { to: '/admin/applications', label: 'Заявки', icon: 'apps', role: 'manager' },
    { to: '/admin/clients', label: 'Клиенты', icon: 'user', role: 'manager' },
  ] },
  { title: 'Каталог', items: [
    { to: '/admin/cars', label: 'Автомобили', icon: 'car', role: 'content' },
    { to: '/admin/brands', label: 'Марки и модели', icon: 'tag', role: 'content' },
  ] },
  { title: 'Главная страница', items: [
    { to: '/admin/salon', label: 'Профиль салона', icon: 'store', role: 'content' },
    { to: '/admin/reels', label: 'Рилсы', icon: 'video', role: 'content' },
    { to: '/admin/quick-filters', label: 'Быстрые фильтры', icon: 'filter', role: 'content' },
  ] },
  { title: 'Настройки', items: [
    { to: '/admin/murabaha', label: 'Мурабаха', icon: 'percent', role: 'admin' },
    { to: '/admin/staff', label: 'Сотрудники', icon: 'users', role: 'admin' },
  ] },
]

function Shell({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => { setOpen(false); window.scrollTo(0, 0) }, [loc.pathname])
  const { toast } = useUi()
  const [find, setFind] = useState(false)
  const [pulse, setPulse] = useState<Pulse | null>(null)
  const lastId = useRef<number | null>(null)

  // Раз в минуту (и при возврате на вкладку) проверяем новые заявки
  useEffect(() => {
    if (!can(me, 'manager')) return
    const check = () => {
      if (document.hidden) return
      panel<Pulse>('pulse/').then((p) => {
        if (lastId.current !== null && p.last_id > lastId.current) toast(`Новая заявка №${p.last_id}`)
        lastId.current = p.last_id
        setPulse(p)
      }).catch(() => {})
    }
    check()
    const t = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check) }
  }, [me, loc.pathname, toast])

  const attention = pulse?.attention ?? 0
  useEffect(() => { document.title = `${attention ? `(${attention}) ` : ''}Панель управления — Leader Auto` }, [attention])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); setFind((v) => !v) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const visible = (r: Role | 'any') => r === 'any' || can(me, r)
  const initials = me.full_name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <PulseCtx.Provider value={pulse}>
    <div className={`adm ${open ? 'nav-open' : ''}`}>
      <aside className="a-side">
        <Link to="/admin" className="a-brand">
          <img src="/logo.png" alt="" />
          <span><b>Leader Auto</b><small>Панель управления</small></span>
        </Link>
        <button className="a-find-btn" onClick={() => setFind(true)}><Icon name="search" size={18} /> Поиск <kbd>Ctrl K</kbd></button>
        <nav>
          {NAV.map((g) => {
            const items = g.items.filter((i) => visible(i.role))
            if (!items.length) return null
            return (
              <div key={g.title} className="a-nav-group">
                <span className="a-nav-title">{g.title}</span>
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.to === '/admin'} className="a-nav-link">
                    <Icon name={i.icon} /> {i.label}
                    {i.to === '/admin/applications' && attention > 0 && <span className="a-count" title="Требуют внимания">{attention}</span>}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
        <div className="a-side-foot">
          <a href="/" target="_blank" rel="noreferrer" className="a-nav-link"><Icon name="site" /> Открыть сайт</a>
          <div className="a-user">
            <span className="a-avatar">{initials}</span>
            <span className="a-user-text"><b>{me.full_name}</b><small>{me.role_label}</small></span>
            <button className="a-icon-btn" onClick={onLogout} title="Выйти" aria-label="Выйти"><Icon name="logout" size={18} /></button>
          </div>
        </div>
      </aside>
      <div className="a-scrim" onClick={() => setOpen(false)} />
      <div className="a-main">
        <header className="a-topbar">
          <button className="a-icon-btn" onClick={() => setOpen(true)} aria-label="Меню"><Icon name="menu" /></button>
          <Link to="/admin" className="a-topbar-brand"><img src="/logo.png" alt="" /> Leader Auto</Link>
          <button className="a-icon-btn" onClick={() => setFind(true)} aria-label="Поиск"><Icon name="search" /></button>
        </header>
        <main className="a-content">
          <Routes>
            <Route index element={<Dashboard />} />
            {can(me, 'manager') && <>
              <Route path="applications" element={<Applications />} />
              <Route path="applications/:id" element={<ApplicationView />} />
              <Route path="clients" element={<Clients />} />
            </>}
            {can(me, 'content') && <>
              <Route path="cars" element={<Cars />} />
              <Route path="cars/new" element={<CarEdit />} />
              <Route path="cars/:id" element={<CarEdit />} />
              <Route path="brands" element={<Brands />} />
              <Route path="salon" element={<Salon />} />
              <Route path="reels" element={<Reels />} />
              <Route path="quick-filters" element={<QuickFilters />} />
            </>}
            {can(me, 'admin') && <>
              <Route path="murabaha" element={<Murabaha />} />
              <Route path="staff" element={<Staff />} />
            </>}
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>
      <nav className="a-bottom" aria-label="Основные разделы">
        <NavLink to="/admin" end><Icon name="dashboard" />Сводка</NavLink>
        {can(me, 'manager') && <NavLink to="/admin/applications"><Icon name="apps" />Заявки{attention > 0 && <span className="a-count">{attention}</span>}</NavLink>}
        {can(me, 'content') && <NavLink to="/admin/cars"><Icon name="car" />Авто</NavLink>}
        {can(me, 'manager') && <NavLink to="/admin/clients"><Icon name="user" />Клиенты</NavLink>}
        <button onClick={() => setOpen(true)}><Icon name="menu" />Ещё</button>
      </nav>
      {find && <Search onClose={() => setFind(false)} />}
    </div>
    </PulseCtx.Provider>
  )
}

export default function AdminApp() {
  const token = useStaffToken()
  const [me, setMe] = useState<Me | null>(null)
  const [failed, setFailed] = useState<'' | 'login' | 'server'>('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    document.title = 'Панель управления — Leader Auto'
    if (!token) { setMe(null); return }
    setFailed('')
    // Сбой сервера — не повод разлогинивать: вход просим только при отказе в доступе
    panel<Me>('me/').then(setMe).catch((e: PanelError) => setFailed(e.status === 0 || e.status >= 500 ? 'server' : 'login'))
  }, [token, tick])

  const logout = async () => {
    await panel('logout/', { method: 'POST' }).catch(() => {})
    setStaffToken(null)
  }

  let body
  if (!token || failed === 'login') body = <Login onLogin={(m) => { setFailed(''); setMe(m) }} />
  else if (failed === 'server' && !me) body = (
    <div className="adm-center"><div className="a-empty"><b>Сервер не отвечает</b><p>Вы остались в системе. Попробуйте ещё раз через минуту.</p>
      <button className="a-btn primary" onClick={() => setTick((t) => t + 1)}>Повторить</button></div></div>
  )
  else if (!me) body = <div className="adm-center"><Spinner label="Открываем панель…" /></div>
  else body = <MeCtx.Provider value={me}><Shell me={me} onLogout={logout} /></MeCtx.Provider>
  return <UiProvider>{body}</UiProvider>
}

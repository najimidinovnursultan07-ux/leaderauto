import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useToken } from '../auth'

/** Тонкая тёмная шапка для внутренних страниц — в том же стиле, что и главная. */
export default function SiteBar() {
  const token = useToken()
  const [logoOk, setLogoOk] = useState(true)
  return (
    <header className="site-bar">
      <div className="container site-bar-in">
        <Link to="/" className="site-brand">
          {logoOk && <img src="/logo.png" alt="" onError={() => setLogoOk(false)} />}
          <span>Leader Auto</span>
        </Link>
        <nav>
          <Link to="/#catalog" className="site-link">Каталог</Link>
          <Link to={token ? '/cabinet' : '/login'} className="site-cab">{token ? 'Мои заявки' : 'Кабинет'}</Link>
        </nav>
      </div>
    </header>
  )
}

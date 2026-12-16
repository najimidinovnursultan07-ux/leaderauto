import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import SiteBar from '../components/SiteBar'

export default function NotFound() {
  useEffect(() => { document.title = 'Страница не найдена — LeaderAuto' }, [])
  return (
    <>
      <SiteBar />
      <div className="container nf">
        <b>404</b>
        <h1>Такой страницы нет</h1>
        <p className="muted">Возможно, ссылка устарела или автомобиль уже продан.</p>
        <Link to="/#catalog" className="btn btn-gold">Смотреть каталог</Link>
      </div>
    </>
  )
}

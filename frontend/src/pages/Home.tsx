import { useCallback, useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { api, cached, remember, type QuickFilter, type Reel, type Salon } from '../api'
import Catalog from '../components/Catalog'
import Footer from '../components/Footer'
import HowToBuy from '../components/HowToBuy'
import Reels, { ReelViewer } from '../components/Reels'
import SalonHeader from '../components/SalonHeader'

export default function Home() {
  const [salon, setSalon] = useState<Salon | null>(() => cached('salon'))
  const [reels, setReels] = useState<Reel[]>(() => cached('reels') ?? [])
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>(() => cached('quick') ?? [])
  const [error, setError] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)
  const closeViewer = useCallback(() => setViewer(null), [])
  const [params, setParams] = useSearchParams()
  const quick = params.get('cat')
  const { hash } = useLocation()

  // Переход вида /#catalog с других страниц — прокрутить к блоку после загрузки
  useEffect(() => {
    if (salon && hash) setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 350)
  }, [salon, hash])

  const load = useCallback(() => {
    setError(false)
    api.salon().then((s) => setSalon(remember('salon', s))).catch(() => setError(true))
    api.reels().then((r) => setReels(remember('reels', r))).catch(() => {})
    api.quickFilters().then((q) => setQuickFilters(remember('quick', q))).catch(() => {})
  }, [])
  useEffect(() => { document.title = 'LeaderAuto — автомобили из Китая, мурабаха'; load() }, [load])

  // Долгая загрузка: объясняем, что происходит
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (salon) return
    const t = setTimeout(() => setSlow(true), 4000)
    return () => clearTimeout(t)
  }, [salon])

  const selectQuick = (slug: string | null) => {
    const next = new URLSearchParams(params)
    if (slug) next.set('cat', slug); else next.delete('cat')
    setParams(next, { replace: true, preventScrollReset: true })
    if (slug) document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })
  }

  if (!salon) return (
    <div className="boot">
      <img src="/logo.png" alt="Leader Auto" className={error ? '' : 'pulse'} />
      {error ? <><p>Не удалось связаться с сервером.</p><button className="btn btn-gold" onClick={load}>Попробовать ещё раз</button></>
        : <p>{slow ? 'Загружаем каталог, это может занять до минуты…' : 'Загружаем…'}</p>}
    </div>
  )

  return (
    <>
      <SalonHeader salon={salon} />
      <main>
        <Reels reels={reels} onOpen={setViewer} />
        <Catalog quick={quick} quickFilters={quickFilters} onQuick={selectQuick} />
        <HowToBuy salon={salon} />
      </main>
      <Footer salon={salon} />
      {viewer !== null && <ReelViewer reels={reels} start={viewer} onClose={closeViewer} />}
    </>
  )
}

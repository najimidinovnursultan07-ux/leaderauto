import { useCallback, useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { api, type QuickFilter, type Reel, type Salon } from '../api'
import Catalog from '../components/Catalog'
import Footer from '../components/Footer'
import Reels, { ReelViewer } from '../components/Reels'
import SalonHeader from '../components/SalonHeader'

export default function Home() {
  const [salon, setSalon] = useState<Salon | null>(null)
  const [reels, setReels] = useState<Reel[]>([])
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>([])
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

  useEffect(() => {
    api.salon().then(setSalon).catch(() => setError(true))
    api.reels().then(setReels).catch(() => {})
    api.quickFilters().then(setQuickFilters).catch(() => {})
  }, [])

  const selectQuick = (slug: string | null) => {
    const next = new URLSearchParams(params)
    if (slug) next.set('cat', slug); else next.delete('cat')
    setParams(next, { replace: true, preventScrollReset: true })
    if (slug) document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })
  }

  if (error) return <p className="container empty">Сервер недоступен. Попробуйте обновить страницу.</p>
  if (!salon) return <div className="page-loader" />

  return (
    <>
      <SalonHeader salon={salon} />
      <main>
        <Reels reels={reels} onOpen={setViewer} />
        <Catalog quick={quick} quickFilters={quickFilters} onQuick={selectQuick} />
      </main>
      <Footer salon={salon} />
      {viewer !== null && <ReelViewer reels={reels} start={viewer} onClose={closeViewer} />}
    </>
  )
}

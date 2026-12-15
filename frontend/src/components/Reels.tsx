import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Reel } from '../api'
import { SoundOff, SoundOn } from './Icons'

function youtubeId(url: string) {
  const m = url.match(/(?:shorts\/|v=|youtu\.be\/|embed\/)([\w-]{11})/)
  return m?.[1] ?? ''
}
function instagramCode(url: string) {
  return url.match(/instagram\.com\/(?:reel|reels|p)\/([\w-]+)/)?.[1] ?? ''
}

/** Один ролик. muted управляется родителем, чтобы со звуком играл только один. */
function ReelPlayer({ reel, muted, active }: { reel: Reel; muted: boolean; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.muted = muted
    if (active) v.play().catch(() => { v.muted = true; v.play().catch(() => {}) })
    else v.pause()
  }, [muted, active])

  if (reel.source_type === 'youtube') {
    const id = youtubeId(reel.src)
    if (!active) return <img src={reel.poster ?? `https://i.ytimg.com/vi/${id}/oardefault.jpg`} alt="" />
    const qs = `autoplay=1&mute=${muted ? 1 : 0}&loop=1&playlist=${id}&controls=0&playsinline=1&rel=0`
    return <iframe src={`https://www.youtube.com/embed/${id}?${qs}`} allow="autoplay; encrypted-media" title={reel.title} />
  }
  if (reel.source_type === 'instagram') {
    return <iframe src={`https://www.instagram.com/reel/${instagramCode(reel.src)}/embed`} title={reel.title} loading="lazy" />
  }
  return <video ref={ref} src={reel.src} poster={reel.poster ?? undefined} loop playsInline muted preload="metadata" />
}

const usd = (n: number) => '$' + n.toLocaleString('ru-RU')

/** Сетка вертикальных роликов под карточкой салона: без прокрутки, играют без звука, пока видны. */
export default function Reels({ reels, onOpen }: { reels: Reel[]; onOpen: (i: number) => void }) {
  const [visible, setVisible] = useState(false)
  const [all, setAll] = useState(false)
  const [cols, setCols] = useState(6)
  const sectionRef = useRef<HTMLElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  // Сколько карточек помещается в одну строку при текущей ширине
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    // минимальная ширина карточки и отступ — как в CSS (на телефоне меньше)
    const ro = new ResizeObserver(() => {
      const mobile = window.innerWidth <= 760
      const min = mobile ? 140 : 190, gap = mobile ? 10 : 16
      setCols(Math.max(1, Math.floor((el.clientWidth + gap) / (min + gap))))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [reels.length])

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [reels.length])

  if (!reels.length) return null

  return (
    <section className="reels-band" ref={sectionRef} id="video">
      <div className="container reels-section">
      <div className="reels-head">
        <h2>Видео из салона <span>{reels.length}</span></h2>
      </div>
      <div className="reels" ref={gridRef}
        style={{ gridTemplateColumns: `repeat(${Math.min(cols, reels.length)}, minmax(0, ${reels.length < cols ? (window.innerWidth <= 760 ? '170px' : '220px') : '1fr'}))` }}>
        {(all ? reels : reels.slice(0, cols)).map((r, i) => (
          <article key={r.id} className="reel" onClick={() => onOpen(i)}>
            <ReelPlayer reel={r} muted active={visible} />
            <span className="reel-play" aria-hidden>▶</span>
            <div className="reel-overlay">
              {r.title && <p className="reel-title">{r.title}</p>}
              {r.car_slug && (
                <Link to={`/cars/${r.car_slug}`} className="reel-car-chip" onClick={(e) => e.stopPropagation()}>
                  <span><b>{r.car_title}</b>{r.car_price ? <small>{usd(r.car_price)}</small> : null}</span>
                  <i>›</i>
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
      {reels.length > cols && (
        <button className="reels-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Свернуть' : `Все видео · ${reels.length}`}
        </button>
      )}
      </div>
    </section>
  )
}

/** Полноэкранный просмотр с вертикальной прокруткой, как в Reels. */
export function ReelViewer({ reels, start, onClose }: { reels: Reel[]; start: number; onClose: () => void }) {
  const [soundId, setSoundId] = useState<number | null>(reels[start]?.sound_default_on ? reels[start].id : null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])

  return (
    <div className="reel-viewer" onClick={onClose}>
      <button className="reel-close" aria-label="Закрыть">×</button>
      <div className="reel-viewer-track" onClick={(e) => e.stopPropagation()}>
        {reels.map((r, i) => (
          <ViewerSlide
            key={r.id}
            reel={r}
            startHere={i === start}
            muted={soundId !== r.id}
            onActive={() => setSoundId((cur) => (cur !== null ? r.id : r.sound_default_on ? r.id : null))}
            onToggleSound={() => setSoundId((c) => (c === r.id ? null : r.id))}
          />
        ))}
      </div>
    </div>
  )
}

function ViewerSlide(props: { reel: Reel; startHere: boolean; muted: boolean; onActive: () => void; onToggleSound: () => void }) {
  const { reel, startHere, muted, onActive, onToggleSound } = props
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(false)

  useEffect(() => {
    const el = ref.current!
    if (startHere) el.scrollIntoView({ block: 'start' })
    const io = new IntersectionObserver(([e]) => {
      setActive(e.isIntersecting)
      if (e.isIntersecting) onActive()
    }, { threshold: 0.6 })
    io.observe(el)
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="reel-slide" ref={ref}>
      <ReelPlayer reel={reel} muted={muted} active={active} />
      {reel.source_type !== 'instagram' && (
        <button className="reel-sound big" onClick={onToggleSound} aria-label="Звук">
          {muted ? <SoundOff size={22} /> : <SoundOn size={22} />}
        </button>
      )}
      <div className="reel-slide-bottom">
        {reel.title && <p className="reel-slide-title">{reel.title}</p>}
        {reel.car_slug && (
          <Link className="reel-car-chip big" to={`/cars/${reel.car_slug}`}>
            <span><b>{reel.car_title}</b>{reel.car_price ? <small>{usd(reel.car_price)}</small> : null}</span>
            <i>Смотреть ›</i>
          </Link>
        )}
      </div>
    </div>
  )
}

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

/** Маленькое превью для кружка: постер, кадр YouTube или беззвучное видео. */
function ReelThumb({ reel }: { reel: Reel }) {
  if (reel.poster) return <img src={reel.poster} alt="" />
  if (reel.source_type === 'youtube') return <img src={`https://i.ytimg.com/vi/${youtubeId(reel.src)}/oardefault.jpg`} alt="" />
  if (reel.source_type === 'instagram') return <span className="story-ig">▶</span>
  return <video src={`${reel.src}#t=0.5`} muted playsInline autoPlay loop preload="metadata" />
}

/** Кружки «историй» в карточке салона — видны сразу, без прокрутки. */
export function ReelStories({ reels, onOpen }: { reels: Reel[]; onOpen: (i: number) => void }) {
  if (!reels.length) return null
  return (
    <div className="stories" aria-label="Видео из салона">
      {reels.map((r, i) => (
        <button key={r.id} className="story" onClick={() => onOpen(i)}>
          <span className="story-ring"><span className="story-img"><ReelThumb reel={r} /></span><span className="story-play">▶</span></span>
          <span className="story-label">{r.title || 'Видео'}</span>
        </button>
      ))}
    </div>
  )
}

/** Лента роликов на странице: играют без звука, пока видны. */
export default function Reels({ reels, onOpen }: { reels: Reel[]; onOpen: (i: number) => void }) {
  const [visible, setVisible] = useState(false)
  const [soundId, setSoundId] = useState<number | null>(null)
  const sectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [reels.length])

  if (!reels.length) return null

  return (
    <section className="container section reels-section" ref={sectionRef} id="video">
      <div className="reels-head">
        <h2 className="section-title">Видео из салона</h2>
        <button className="reels-all" onClick={() => onOpen(0)}>Смотреть на весь экран →</button>
      </div>
      <div className="reels">
        {reels.map((r, i) => (
          <div key={r.id} className="reel" onClick={() => onOpen(i)}>
            <ReelPlayer reel={r} muted={soundId !== r.id} active={visible} />
            {r.source_type !== 'instagram' && (
              <button
                className="reel-sound"
                aria-label={soundId === r.id ? 'Выключить звук' : 'Включить звук'}
                onClick={(e) => { e.stopPropagation(); setSoundId((c) => (c === r.id ? null : r.id)) }}
              >
                {soundId === r.id ? <SoundOn size={18} /> : <SoundOff size={18} />}
              </button>
            )}
            {r.title && <div className="reel-caption">{r.title}</div>}
          </div>
        ))}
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
      {reel.title && <div className="reel-slide-title">{reel.title}</div>}
      {reel.car_slug && <Link className="btn btn-gold reel-car" to={`/cars/${reel.car_slug}`}>Смотреть авто</Link>}
    </div>
  )
}

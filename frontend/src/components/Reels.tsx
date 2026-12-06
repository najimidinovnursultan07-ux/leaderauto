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
    if (!active) return reel.poster ? <img src={reel.poster} alt="" /> : <img src={`https://i.ytimg.com/vi/${id}/oardefault.jpg`} alt="" />
    const qs = `autoplay=1&mute=${muted ? 1 : 0}&loop=1&playlist=${id}&controls=0&playsinline=1&rel=0`
    return <iframe src={`https://www.youtube.com/embed/${id}?${qs}`} allow="autoplay; encrypted-media" title={reel.title} />
  }
  if (reel.source_type === 'instagram') {
    return <iframe src={`https://www.instagram.com/reel/${instagramCode(reel.src)}/embed`} title={reel.title} loading="lazy" />
  }
  return <video ref={ref} src={reel.src} poster={reel.poster ?? undefined} loop playsInline muted preload="metadata" />
}

export default function Reels({ reels }: { reels: Reel[] }) {
  const [visible, setVisible] = useState(false)
  const [soundId, setSoundId] = useState<number | null>(null)
  const [viewer, setViewer] = useState<number | null>(null)
  const sectionRef = useRef<HTMLElement>(null)

  // Ролики грузятся и играют, только когда блок виден на экране
  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  if (!reels.length) return null

  const toggleSound = (r: Reel) => setSoundId((cur) => (cur === r.id ? null : r.id))
  const openViewer = (i: number) => {
    setViewer(i)
    const r = reels[i]
    setSoundId(r.sound_default_on ? r.id : null)
  }

  return (
    <section className="container section" ref={sectionRef}>
      <h2 className="section-title">Видео из салона</h2>
      <div className="reels">
        {reels.map((r, i) => (
          <div key={r.id} className="reel" onClick={() => openViewer(i)}>
            <ReelPlayer reel={r} muted={soundId !== r.id || viewer !== null} active={visible && viewer === null} />
            {r.source_type !== 'instagram' && (
              <button
                className="reel-sound"
                aria-label={soundId === r.id ? 'Выключить звук' : 'Включить звук'}
                onClick={(e) => { e.stopPropagation(); toggleSound(r) }}
              >
                {soundId === r.id ? <SoundOn size={18} /> : <SoundOff size={18} />}
              </button>
            )}
            {r.title && <div className="reel-caption">{r.title}</div>}
          </div>
        ))}
      </div>

      {viewer !== null && (
        <div className="reel-viewer" onClick={() => setViewer(null)}>
          <button className="reel-close" aria-label="Закрыть">×</button>
          <div className="reel-viewer-track" onClick={(e) => e.stopPropagation()}>
            {reels.map((r, i) => (
              <ViewerSlide
                key={r.id}
                reel={r}
                startHere={i === viewer}
                muted={soundId !== r.id}
                onActive={() => setSoundId((cur) => (cur !== null ? r.id : r.sound_default_on ? r.id : null))}
                onToggleSound={() => toggleSound(r)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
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
      {reel.car_slug && <Link className="btn btn-blue reel-car" to={`/cars/${reel.car_slug}`}>Смотреть авто</Link>}
    </div>
  )
}

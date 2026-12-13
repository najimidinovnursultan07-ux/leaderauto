import { useState } from 'react'
import { panel, PanelError, toForm, useLoad, type PageOf } from '../lib'
import { Badge, Empty, Field, Icon, ImageInput, Modal, PageHead, Spinner, Toggle, useUi } from '../ui'

type Reel = {
  id: number; title: string; source_type: 'mp4' | 'youtube' | 'instagram'; url: string; file: string | null; poster: string | null
  sound_default_on: boolean; car: number | null; car_title: string | null; is_active: boolean; order: number
}
const SOURCE: Record<string, string> = { mp4: 'Видео-файл', youtube: 'YouTube Shorts', instagram: 'Instagram Reels' }

function detect(url: string): Reel['source_type'] {
  if (/youtu\.?be/.test(url)) return 'youtube'
  if (/instagram\.com/.test(url)) return 'instagram'
  return 'mp4'
}
const ytThumb = (url: string) => {
  const id = url.match(/(?:shorts\/|v=|youtu\.be\/|embed\/)([\w-]{11})/)?.[1]
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null
}

export default function Reels() {
  const { toast, confirm } = useUi()
  const { data, setData, reload, error } = useLoad<Reel[]>('reels/')
  const [edit, setEdit] = useState<Partial<Reel> | null>(null)

  const patch = async (r: Reel, body: Partial<Reel>, ok: string) => {
    try {
      const n = await panel<Reel>(`reels/${r.id}/`, { method: 'PATCH', body })
      setData((d) => d && d.map((x) => (x.id === r.id ? n : x))); toast(ok)
    } catch (e) { toast((e as Error).message, 'error') }
  }
  const move = async (i: number, dir: -1 | 1) => {
    if (!data) return
    const next = [...data]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    setData(next)
    await panel('reels/reorder/', { body: { ids: next.map((r) => r.id) } }).catch((e) => toast(e.message, 'error'))
  }
  const remove = async (r: Reel) => {
    if (!(await confirm(`Удалить рилс «${r.title || SOURCE[r.source_type]}»?`, 'Удалить', true))) return
    await panel(`reels/${r.id}/`, { method: 'DELETE' }); toast('Рилс удалён'); reload()
  }

  const active = data?.filter((r) => r.is_active) ?? []

  return (
    <>
      <PageHead title="Рилсы" sub="На главной показываются первые 4 включённых видео — сразу после профиля салона">
        <button className="a-btn primary" onClick={() => setEdit({ source_type: 'youtube', is_active: true, sound_default_on: false, url: '', title: '' })}><Icon name="plus" size={18} /> Добавить рилс</button>
      </PageHead>
      {error && <p className="a-form-error">{error}</p>}
      {!data ? <Spinner /> : data.length === 0 ? (
        <Empty icon="video" title="Рилсов пока нет">Вставьте ссылку на YouTube Shorts, Instagram Reels или загрузите видео-файл.</Empty>
      ) : (
        <div className="a-reels">
          {data.map((r, i) => {
            const onSite = r.is_active && active.indexOf(r) < 4
            const thumb = r.poster || (r.source_type === 'youtube' ? ytThumb(r.url) : null)
            return (
              <article key={r.id} className={`a-reel ${r.is_active ? '' : 'off'}`}>
                <div className="a-reel-phone">
                  {thumb ? <img src={thumb} alt="" /> : r.file ? <video src={r.file} muted preload="metadata" /> : <span className="a-reel-ph"><Icon name="video" size={32} /></span>}
                  <span className="a-reel-num">{i + 1}</span>
                  {onSite ? <Badge tone="green">На сайте</Badge> : r.is_active ? <Badge tone="amber">Вне первых 4</Badge> : <Badge tone="gray">Выключен</Badge>}
                  <button className={`a-reel-sound ${r.sound_default_on ? 'on' : ''}`} title={r.sound_default_on ? 'Звук включён по умолчанию' : 'Без звука по умолчанию'}
                    onClick={() => patch(r, { sound_default_on: !r.sound_default_on }, r.sound_default_on ? 'Звук по умолчанию выключен' : 'Звук по умолчанию включён')}>
                    <Icon name={r.sound_default_on ? 'soundOn' : 'soundOff'} size={18} />
                  </button>
                </div>
                <div className="a-reel-info">
                  <b>{r.title || 'Без подписи'}</b>
                  <small>{SOURCE[r.source_type]}{r.car_title && ` · ${r.car_title}`}</small>
                </div>
                <div className="a-reel-tools">
                  <button className="a-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Раньше"><Icon name="arrowLeft" size={18} /></button>
                  <button className="a-icon-btn flip" disabled={i === data.length - 1} onClick={() => move(i, 1)} aria-label="Позже"><Icon name="arrowLeft" size={18} /></button>
                  <button className="a-icon-btn" onClick={() => patch(r, { is_active: !r.is_active }, r.is_active ? 'Рилс скрыт' : 'Рилс включён')} aria-label="Показывать" title={r.is_active ? 'Скрыть' : 'Показывать'}><Icon name="eye" size={18} /></button>
                  <button className="a-icon-btn" onClick={() => setEdit(r)} aria-label="Изменить"><Icon name="edit" size={18} /></button>
                  <button className="a-icon-btn" onClick={() => remove(r)} aria-label="Удалить"><Icon name="trash" size={18} /></button>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {edit && <ReelForm reel={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}

function ReelForm({ reel, onClose, onSaved }: { reel: Partial<Reel>; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi()
  const cars = useLoad<PageOf<{ id: number; title: string; year: number }>>('cars/?page_size=200&ordering=-updated_at')
  const [r, setR] = useState(reel)
  const [mode, setMode] = useState<'link' | 'file'>(reel.file ? 'file' : 'link')
  const [file, setFile] = useState<File | null | undefined>(undefined)
  const [poster, setPoster] = useState<File | null | undefined>(undefined)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true); setErrors({})
    const body: Record<string, unknown> = {
      title: r.title ?? '', sound_default_on: !!r.sound_default_on, is_active: r.is_active ?? true, car: r.car ?? '',
      url: mode === 'link' ? r.url ?? '' : '', source_type: mode === 'link' ? detect(r.url ?? '') : 'mp4',
    }
    if (mode === 'file' && file) body.file = file
    if (mode === 'link' && reel.file) body.file_clear = '1'
    if (poster) body.poster = poster
    if (poster === null) body.poster_clear = '1'
    try {
      await panel(reel.id ? `reels/${reel.id}/` : 'reels/', { method: reel.id ? 'PATCH' : 'POST', body: toForm(body) })
      toast(reel.id ? 'Рилс сохранён' : 'Рилс добавлен'); onSaved()
    } catch (e) {
      if (e instanceof PanelError) setErrors(e.fields)
      toast((e as Error).message, 'error')
    } finally { setBusy(false) }
  }

  return (
    <Modal title={reel.id ? 'Изменить рилс' : 'Новый рилс'} onClose={onClose} footer={<>
      <button className="a-btn ghost" onClick={onClose}>Отмена</button>
      <button className="a-btn primary" disabled={busy} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
    </>}>
      <div className="a-form-grid one">
        <div className="a-seg">
          <button type="button" className={mode === 'link' ? 'active' : ''} onClick={() => setMode('link')}>По ссылке</button>
          <button type="button" className={mode === 'file' ? 'active' : ''} onClick={() => setMode('file')}>Загрузить файл</button>
        </div>
        {mode === 'link' ? (
          <Field label="Ссылка на видео" error={errors.url} hint={r.url ? `Определено: ${SOURCE[detect(r.url)]}` : 'YouTube Shorts, Instagram Reels или прямая ссылка на MP4'}>
            <input type="url" autoFocus value={r.url ?? ''} onChange={(e) => setR({ ...r, url: e.target.value })} placeholder="https://youtube.com/shorts/…" />
          </Field>
        ) : (
          <ImageInput label="Видео-файл (MP4, вертикальное)" accept="video/mp4,video/*" value={reel.file ?? null} onChange={(f) => setFile(f)} />
        )}
        {errors.url && mode === 'file' && <p className="a-form-error">{errors.url}</p>}
        <Field label="Подпись"><input value={r.title ?? ''} onChange={(e) => setR({ ...r, title: e.target.value })} placeholder="Обзор BYD Song Plus" maxLength={120} /></Field>
        <Field label="Автомобиль из каталога" hint="Под видео появится кнопка «Смотреть авто»">
          <select value={r.car ?? ''} onChange={(e) => setR({ ...r, car: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Не привязан</option>
            {cars.data?.results.map((c) => <option key={c.id} value={c.id}>{c.title} {c.year}</option>)}
          </select>
        </Field>
        <ImageInput label="Обложка (необязательно)" value={reel.poster ?? null} onChange={(f) => setPoster(f)} />
        <Toggle checked={!!r.sound_default_on} onChange={(v) => setR({ ...r, sound_default_on: v })} label="Звук включён по умолчанию" hint="Браузеры часто запускают видео без звука — посетитель сможет включить его кнопкой" />
        <Toggle checked={r.is_active ?? true} onChange={(v) => setR({ ...r, is_active: v })} label="Показывать на сайте" />
      </div>
    </Modal>
  )
}

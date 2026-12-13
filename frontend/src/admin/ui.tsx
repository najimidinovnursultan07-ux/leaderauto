import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { STATUS_TONE } from './lib'

/* ---------- Иконки (контурные, 24×24) ---------- */

const paths: Record<string, ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  apps: <><path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" /><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><path d="M8 12h8M8 16h5" /></>,
  car: <><path d="M5 17h14M5 17a2 2 0 1 1-4 0v-4l2.5-6A2 2 0 0 1 5.4 6h13.2a2 2 0 0 1 1.9 1l2.5 6v4a2 2 0 1 1-4 0" /><path d="M3 13h18" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /></>,
  video: <><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="m10.5 9.5 4 2.5-4 2.5z" /></>,
  filter: <path d="M3 5h18l-7 8v5l-4 2v-7z" />,
  tag: <><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
  store: <><path d="M3 9 4.5 4h15L21 9" /><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z" /><path d="M5 13v8h14v-8M10 21v-5h4v5" /></>,
  percent: <><path d="M19 5 5 19" /><circle cx="6.5" cy="6.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l5-5-5-5M15 12H3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12 5 5L20 7" />,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  edit: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  arrowLeft: <path d="M19 12H5M11 18l-6-6 6-6" />,
  up: <path d="m6 15 6-6 6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  soundOn: <><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>,
  soundOff: <><path d="M11 5 6 9H3v6h3l5 4z" /><path d="m22 9-6 6M16 9l6 6" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17h.01" /></>,
  doc: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7M9 8h3" /></>,
  site: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  copyCar: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths[name]}
    </svg>
  )
}

/* ---------- Мелкие элементы ---------- */

export function Badge({ tone, status, children }: { tone?: string; status?: string; children: ReactNode }) {
  return <span className={`a-badge tone-${tone ?? STATUS_TONE[status ?? ''] ?? 'gray'}`}>{children}</span>
}

export function Spinner({ label = 'Загрузка…' }: { label?: string }) {
  return <div className="a-spinner"><span />{label}</div>
}

export function Empty({ icon = 'search', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="a-empty">
      <span className="a-empty-ico"><Icon name={icon} size={28} /></span>
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  )
}

export function PageHead({ title, sub, back, children }: { title: ReactNode; sub?: ReactNode; back?: () => void; children?: ReactNode }) {
  return (
    <div className="a-pagehead">
      <div className="a-pagehead-text">
        {back && <button className="a-back" onClick={back}><Icon name="arrowLeft" size={18} /> Назад</button>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="a-pagehead-actions">{children}</div>}
    </div>
  )
}

export function Card({ title, actions, children, className = '', pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`a-card ${className}`}>
      {(title || actions) && (
        <header className="a-card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="a-card-actions">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'a-card-body' : ''}>{children}</div>
    </section>
  )
}

/* ---------- Поля формы ---------- */

type FieldProps = { label: string; hint?: ReactNode; error?: string; children: ReactNode; wide?: boolean }
export function Field({ label, hint, error, children, wide }: FieldProps) {
  return (
    <label className={`a-field ${wide ? 'wide' : ''} ${error ? 'has-error' : ''}`}>
      <span className="a-label">{label}</span>
      {children}
      {error ? <span className="a-field-error">{error}</span> : hint ? <span className="a-hint">{hint}</span> : null}
    </label>
  )
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="a-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="a-switch" />
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    </label>
  )
}

/** Загрузка картинки с превью; null — удалить текущую. */
export function ImageInput({ value, onChange, label, accept = 'image/*', round }: {
  value: string | null; onChange: (f: File | null) => void; label: string; accept?: string; round?: boolean
}) {
  const [preview, setPreview] = useState<string | null>(value)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => setPreview(value), [value])
  const isImage = accept.startsWith('image')
  return (
    <div className="a-image-input">
      <span className="a-label">{label}</span>
      <div className="a-image-row">
        <div className={`a-image-preview ${round ? 'round' : ''}`}>
          {preview ? (isImage ? <img src={preview} alt="" /> : <Icon name="video" size={28} />) : <Icon name="upload" size={22} />}
        </div>
        <div className="a-image-buttons">
          <button type="button" className="a-btn sm" onClick={() => ref.current?.click()}>{preview ? 'Заменить' : 'Загрузить'}</button>
          {preview && <button type="button" className="a-btn sm ghost danger" onClick={() => { setPreview(null); onChange(null) }}>Убрать</button>}
        </div>
        <input ref={ref} type="file" accept={accept} hidden onChange={(e) => {
          const f = e.target.files?.[0]
          if (!f) return
          setPreview(isImage ? URL.createObjectURL(f) : f.name)
          onChange(f)
          e.target.value = ''
        }} />
      </div>
    </div>
  )
}

/* ---------- Модальное окно ---------- */

export function Modal({ title, onClose, children, footer, size = 'md' }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  return (
    <div className="a-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`a-modal ${size}`} role="dialog" aria-modal>
        <header><h3>{title}</h3><button className="a-icon-btn" onClick={onClose} aria-label="Закрыть"><Icon name="close" /></button></header>
        <div className="a-modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  )
}

/* ---------- Уведомления и подтверждение ---------- */

type Toast = { id: number; text: string; tone: 'ok' | 'error' }
type ConfirmReq = { text: ReactNode; ok: string; danger?: boolean; resolve: (v: boolean) => void }
const UiCtx = createContext<{ toast: (text: string, tone?: 'ok' | 'error') => void; confirm: (text: ReactNode, ok?: string, danger?: boolean) => Promise<boolean> }>({
  toast: () => {}, confirm: async () => false,
})
export const useUi = () => useContext(UiCtx)

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [ask, setAsk] = useState<ConfirmReq | null>(null)
  const toast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500)
  }, [])
  const confirm = useCallback((text: ReactNode, ok = 'Подтвердить', danger = false) =>
    new Promise<boolean>((resolve) => setAsk({ text, ok, danger, resolve })), [])
  const close = (v: boolean) => { ask?.resolve(v); setAsk(null) }
  return (
    <UiCtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="a-ui">
      <div className="a-toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`a-toast ${t.tone}`}><Icon name={t.tone === 'ok' ? 'check' : 'alert'} size={18} />{t.text}</div>)}
      </div>
      {ask && (
        <Modal title="Подтвердите действие" size="sm" onClose={() => close(false)} footer={<>
          <button className="a-btn ghost" onClick={() => close(false)}>Отмена</button>
          <button className={`a-btn ${ask.danger ? 'danger' : 'primary'}`} onClick={() => close(true)}>{ask.ok}</button>
        </>}>
          <div className="a-confirm-text">{ask.text}</div>
        </Modal>
      )}
      </div>
    </UiCtx.Provider>
  )
}

/* ---------- Пагинация ---------- */

export function Pager({ page, count, size = 20, onPage }: { page: number; count: number; size?: number; onPage: (p: number) => void }) {
  const pages = Math.ceil(count / size)
  if (pages <= 1) return null
  return (
    <div className="a-pager">
      <button className="a-btn sm ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Назад</button>
      <span>Стр. {page} из {pages}</span>
      <button className="a-btn sm ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Вперёд</button>
    </div>
  )
}

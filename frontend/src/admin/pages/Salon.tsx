import { useEffect, useState, type FormEvent } from 'react'
import { panel, PanelError, toForm, useLoad } from '../lib'
import { Card, Field, ImageInput, PageHead, Spinner, Toggle, useUi } from '../ui'

type Salon = Record<string, string | number | boolean | null>
const FILES = ['logo', 'cover']

export default function Salon() {
  const { toast } = useUi()
  const { data } = useLoad<Salon>('salon/')
  const [s, setS] = useState<Salon | null>(null)
  const [files, setFiles] = useState<Record<string, File | null>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setS(data) }, [data])
  if (!s) return <Spinner />

  const set = (k: string, v: unknown) => setS({ ...s, [k]: v as string })
  const txt = (k: string, label: string, props: Record<string, unknown> = {}, hint?: string, wide = false) => (
    <Field label={label} error={errors[k]} hint={hint} wide={wide}>
      <input value={(s[k] ?? '') as string} onChange={(e) => set(k, e.target.value)} {...props} />
    </Field>
  )

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setErrors({})
    const body: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(s)) if (!FILES.includes(k) && v !== null) body[k] = v
    for (const [k, f] of Object.entries(files)) { if (f) body[k] = f; else body[`${k}_clear`] = '1' }
    try {
      const r = await panel<Salon>('salon/', { method: 'PATCH', body: toForm(body) })
      setS(r); setFiles({}); toast('Профиль салона сохранён — уже на сайте')
    } catch (err) {
      if (err instanceof PanelError) setErrors(err.fields)
      toast((err as Error).message, 'error')
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={save}>
      <PageHead title="Профиль салона" sub="Шапка главной страницы, контакты и карта в подвале">
        <a className="a-btn ghost" href="/" target="_blank" rel="noreferrer">Посмотреть на сайте</a>
        <button className="a-btn primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
      </PageHead>
      <div className="a-grid-detail">
        <div className="a-stack">
          <Card title="Оформление">
            <div className="a-form-grid">
              <ImageInput label="Логотип" round value={s.logo as string | null} onChange={(f) => setFiles({ ...files, logo: f })} />
              <ImageInput label="Обложка (баннер)" value={s.cover as string | null} onChange={(f) => setFiles({ ...files, cover: f })} />
              {txt('name', 'Название', { required: true })}
              {txt('slogan', 'Слоган')}
              {txt('highlights', 'Преимущества', {}, 'Через запятую — показываются плашками под названием', true)}
              <Field label="О салоне" wide><textarea rows={5} value={(s.about_ru ?? '') as string} onChange={(e) => set('about_ru', e.target.value)} /></Field>
              <Field label="О салоне на кыргызском" wide><textarea rows={3} value={(s.about_ky ?? '') as string} onChange={(e) => set('about_ky', e.target.value)} /></Field>
            </div>
          </Card>
          <Card title="Адрес и карта">
            <div className="a-form-grid">
              {txt('address', 'Адрес', {}, undefined, true)}
              {txt('work_hours', 'Режим работы')}
              {txt('gis_url', 'Ссылка 2ГИС', { type: 'url' }, 'Для кнопки «Построить маршрут»')}
              {txt('lat', 'Широта', { type: 'number', step: 'any' }, 'Для карты в подвале, например 42.8746')}
              {txt('lng', 'Долгота', { type: 'number', step: 'any' }, 'Например 74.5698')}
            </div>
          </Card>
        </div>
        <div className="a-stack">
          <Card title="Контакты">
            <div className="a-form-grid one">
              {txt('phone', 'Телефон', { type: 'tel' })}
              {txt('phone_extra', 'Доп. телефон', { type: 'tel' })}
              {txt('whatsapp', 'WhatsApp', { inputMode: 'numeric' }, 'Только цифры: 996559032222')}
              {txt('whatsapp_text', 'Первое сообщение в WhatsApp')}
              {txt('telegram', 'Telegram', {}, 'Имя пользователя без @')}
              {txt('instagram', 'Instagram', {}, 'Имя пользователя без @')}
              <Toggle checked={!!s.verified} onChange={(v) => set('verified', v)} label="Значок «Проверенный дилер»" />
            </div>
          </Card>
        </div>
      </div>
    </form>
  )
}

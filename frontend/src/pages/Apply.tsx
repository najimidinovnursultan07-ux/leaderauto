import SiteBar from '../components/SiteBar'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, usd, type CarDetail } from '../api'
import { authFetch, useToken, type Profile } from '../auth'

type Calc = { markup: number; total: number; monthly: number }

/** Подтверждение заявки: авто + выбранные условия → создание заявки. */
export default function Apply() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const token = useToken()
  const kind = params.get('kind') === 'cash' ? 'cash' : 'murabaha'
  const term = Number(params.get('term')) || 12
  const down = Number(params.get('down')) || 0

  const [car, setCar] = useState<CarDetail | null>(null)
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [calc, setCalc] = useState<Calc | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    api.car(slug).then(setCar).catch(() => setError('Автомобиль недоступен'))
    authFetch<{ profile: Profile | null }>('me/').then((d) => setProfile(d.profile)).catch(() => setProfile(null))
  }, [slug, token])

  useEffect(() => {
    if (!car || kind !== 'murabaha') return
    authFetch<Calc>('murabaha/calculate/', { body: { price: car.price_usd, down_payment: down, term_months: term } })
      .then(setCalc).catch((e) => setError(e.message))
  }, [car, kind, down, term])

  const next = location.pathname + location.search
  if (!token) return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  if (profile === null) return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />

  const submit = async () => {
    setBusy(true); setError('')
    try {
      const body = kind === 'murabaha' ? { car_slug: slug, kind, term_months: term, down_payment: down, note } : { car_slug: slug, kind, note }
      const r = await authFetch<{ id: number }>('applications/', { body })
      navigate(`/cabinet/${r.id}`)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
    <SiteBar />
    <div className="container narrow section">
      <Link to={`/cars/${slug}`} className="back">← К автомобилю</Link>
      <div className="panel">
        <h1>{kind === 'murabaha' ? 'Заявка на мурабаху' : 'Заявка на покупку'}</h1>
        {!car ? <div className="page-loader small-loader" /> : (
          <>
            <div className="apply-car">
              {car.photos[0] && <img src={car.photos[0].image} alt="" />}
              <div>
                <b>{car.title} {car.trim}</b>
                <p className="muted">{car.year} · {car.status_label}</p>
                <p className="car-price">{usd(car.price_usd)}</p>
              </div>
            </div>
            {kind === 'murabaha' && calc && (
              <dl className="calc-result">
                <div><dt>Первоначальный взнос</dt><dd>{usd(down)}</dd></div>
                <div><dt>Срок</dt><dd>{term} мес.</dd></div>
                <div><dt>Наценка салона (фиксированная)</dt><dd>{usd(calc.markup)}</dd></div>
                <div><dt>Итоговая стоимость</dt><dd>{usd(calc.total)}</dd></div>
                <div><dt>Ежемесячно</dt><dd className="big">{usd(calc.monthly)}</dd></div>
              </dl>
            )}
            {kind === 'cash' && (
              <dl className="calc-result">
                <div><dt>Способ оплаты</dt><dd>Полная сумма сразу</dd></div>
                <div><dt>К оплате</dt><dd className="big">{usd(car.price_usd)}</dd></div>
                <div><dt>Документы</dt><dd>Только паспорт</dd></div>
              </dl>
            )}
            {profile && <p className="muted small">Заявитель: {profile.full_name}, {profile.phone}</p>}
            <label className="field">Комментарий (необязательно)
              <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Удобное время для звонка, вопросы…" />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn btn-gold wide" disabled={busy || (kind === 'murabaha' && !calc)} onClick={submit}>
              {busy ? 'Отправляем…' : 'Отправить заявку'}
            </button>
            <p className="muted small">{kind === 'murabaha'
              ? 'Дальше: менеджер свяжется с вами, вы загрузите документы в личном кабинете. Оплата — только в офисе салона.'
              : 'Дальше: менеджер свяжется с вами, вы загрузите паспорт в личном кабинете. Без рассрочки и наценки — оплата полной суммы в офисе салона.'}</p>
          </>
        )}
      </div>
    </div>
    </>
  )
}

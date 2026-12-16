import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, usd, type CarDetail } from '../api'
import { authFetch, useToken, type AppListItem, type Profile } from '../auth'
import { MurabahaFields, useMurabaha } from '../components/Murabaha'
import SiteBar from '../components/SiteBar'

type Kind = 'murabaha' | 'cash'
const CLOSED = ['closed', 'rejected', 'cancelled']

/** Оформление: авто, способ оплаты и условия (их можно поправить здесь же) → создание заявки. */
export default function Apply() {
  const { slug = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const token = useToken()

  const [kind, setKind] = useState<Kind>(params.get('kind') === 'cash' ? 'cash' : 'murabaha')
  const [car, setCar] = useState<CarDetail | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [existing, setExisting] = useState<AppListItem | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'no-car' | 'no-profile' | 'offline'>('loading')
  const [withNote, setWithNote] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const m = useMurabaha(car?.price_usd, { term: Number(params.get('term')), down: Number(params.get('down')) })

  const load = useCallback(async () => {
    setState('loading')
    try {
      const [me, apps] = await Promise.all([
        authFetch<{ profile: Profile | null }>('me/'),
        authFetch<AppListItem[]>('applications/'),
      ])
      if (!me.profile) return setState('no-profile')
      setProfile(me.profile)
      setExisting(apps.find((a) => a.car_slug === slug && !CLOSED.includes(a.status)) ?? null)
    } catch { return setState('offline') }
    try { setCar(await api.car(slug)); setState('ready') } catch { setState('no-car') }
  }, [slug])

  useEffect(() => {
    document.title = 'Оформление заявки — LeaderAuto'
    window.scrollTo(0, 0)
    if (token) load()
  }, [token, load])

  // Условия живут в адресе: не теряются при обновлении и возврате назад. С паузой, чтобы ползунок не писал каждый шаг
  const { cfg, term, down } = m
  useEffect(() => {
    if (!cfg) return
    const t = setTimeout(() => setParams(kind === 'cash' ? { kind, term: String(term), down: String(down) } : { term: String(term), down: String(down) }, { replace: true }), 400)
    return () => clearTimeout(t)
  }, [cfg, kind, term, down, setParams])

  if (!token || state === 'no-profile') {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  }

  const submit = async () => {
    setBusy(true); setError('')
    try {
      const body = { car_slug: slug, kind, note: withNote ? note : '', ...(kind === 'murabaha' ? { term_months: term, down_payment: down } : {}) }
      const r = await authFetch<{ id: number; existing?: boolean }>('applications/', { body })
      navigate(`/cabinet/${r.id}`, { state: { created: !r.existing } })
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  const photo = car?.photos[0]?.image
  return (
    <>
      <SiteBar />
      <main className="container narrow section apply">
        <Link to={`/cars/${slug}`} className="back">← К автомобилю</Link>
        <h1>Оформление заявки</h1>

        {state === 'loading' && <div className="panel"><div className="page-loader small-loader" /></div>}
        {state === 'offline' && (
          <div className="panel apply-stop">
            <h2>Нет связи с сервером</h2>
            <p className="muted">Проверьте интернет и попробуйте ещё раз. Выбранные условия сохранятся.</p>
            <button className="btn btn-gold" onClick={load}>Повторить</button>
          </div>
        )}
        {state === 'no-car' && (
          <div className="panel apply-stop">
            <h2>Не получилось открыть автомобиль</h2>
            <p className="muted">Возможно, его уже купили. Посмотрите похожие в каталоге.</p>
            <Link to="/#catalog" className="btn btn-gold">Открыть каталог</Link>
            <button className="back" onClick={load}>Попробовать ещё раз</button>
          </div>
        )}

        {state === 'ready' && car && (
          <>
            <div className="panel apply-car">
              {photo && <img src={photo} alt="" />}
              <div>
                <b>{car.title} {car.trim}</b>
                <p className="muted">{car.year} · {car.status_label}</p>
              </div>
              <p className="car-price">{usd(car.price_usd)}</p>
            </div>

            {existing ? (
              <div className="panel apply-stop">
                <h2>Заявка на этот автомобиль уже есть</h2>
                <p className="muted">№{existing.id} · {existing.kind_label} · {existing.status_label}. Чтобы изменить срок или взнос, напишите менеджеру: его контакты в заявке.</p>
                <Link to={`/cabinet/${existing.id}`} className="btn btn-gold">Открыть заявку</Link>
              </div>
            ) : (
              <div className="panel">
                <div className="pay-tabs" role="group" aria-label="Способ оплаты">
                  <button type="button" aria-pressed={kind === 'murabaha'} onClick={() => setKind('murabaha')}><b>В рассрочку</b><small>мурабаха, без процентов</small></button>
                  <button type="button" aria-pressed={kind === 'cash'} onClick={() => setKind('cash')}><b>Сразу</b><small>полная сумма в офисе</small></button>
                </div>

                {kind === 'murabaha' ? (
                  <div className="calc apply-calc">
                    <MurabahaFields price={car.price_usd} m={m} />
                    {m.err && <p className="error">{m.err}</p>}
                    {m.res && (
                      <dl className={`calc-result ${m.ready ? '' : 'stale'}`}>
                        <div><dt>Ежемесячно</dt><dd className="big">{usd(m.res.monthly)}</dd></div>
                        <div><dt>Наценка салона (фиксированная)</dt><dd>{usd(m.res.markup)}</dd></div>
                        <div><dt>Итоговая стоимость</dt><dd>{usd(m.res.total)}</dd></div>
                      </dl>
                    )}
                  </div>
                ) : (
                  <dl className="calc-result">
                    <div><dt>К оплате в офисе</dt><dd className="big">{usd(car.price_usd)}</dd></div>
                    <div><dt>Наценка за рассрочку</dt><dd>нет</dd></div>
                  </dl>
                )}

                {profile && (
                  <p className="apply-who"><span className="muted">Заявитель</span><b>{profile.full_name}</b><span className="muted">{profile.phone.replace(/^(\+996)(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4')}</span><Link to="/profile">Изменить</Link></p>
                )}

                {withNote ? (
                  <label className="field">Комментарий
                    <textarea rows={3} maxLength={1000} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Удобное время для звонка, вопросы…" />
                  </label>
                ) : <button type="button" className="apply-add" onClick={() => setWithNote(true)}>+ Добавить комментарий</button>}

                {error && <p className="error">{error}</p>}
                <button className="btn btn-gold wide" disabled={busy || (kind === 'murabaha' && !m.ready)} onClick={submit}>
                  {busy ? 'Отправляем…' : 'Отправить заявку'}
                </button>
                <p className="muted small apply-free">Заявка бесплатна. Сейчас ничего платить не нужно.</p>

                <ol className="apply-next">
                  <li><b>Документы</b><span>{kind === 'murabaha' ? 'загрузите фото в кабинете' : 'загрузите паспорт в кабинете'}</span></li>
                  <li><b>Договор</b><span>прочитаете и подтвердите онлайн</span></li>
                  <li><b>Оплата и ключи</b><span>только в офисе салона</span></li>
                </ol>
              </div>
            )}
          </>
        )}
      </main>
    </>
  )
}

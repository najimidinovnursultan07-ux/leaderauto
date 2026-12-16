import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { can, useMe, usePulse } from '../AdminApp'
import { dt, plural, useLoad, usd } from '../lib'
import { Badge, Card, Empty, Icon, PageHead, Spinner } from '../ui'
import { Idle, type AppRow } from './Applications'

type Dash = {
  applications?: {
    by_status: { status: string; label: string; count: number }[]
    open: number; attention: number; ready: number; closed_month: number; recent: AppRow[]
    new: number; review: number; approved: number; confirmed: number; unassigned: number
  }
  cars?: { total: number; published: number; drafts: number; no_photo: number; by_status: { status: string; label: string; count: number }[] }
  reels?: number
  site_todo?: string[]
  clients?: number
  managers?: number
}

function Kpi({ icon, label, value, to, tone = '' }: { icon: string; label: string; value: number | string; to?: string; tone?: string }) {
  const body = <><span className="a-kpi-ico"><Icon name={icon} /></span><span className="a-kpi-text"><b>{value}</b><small>{label}</small></span></>
  return to ? <Link to={to} className={`a-kpi ${tone}`}>{body}</Link> : <div className={`a-kpi ${tone}`}>{body}</div>
}

type Task = { key: string; icon: string; n?: number; title: string; text: string; to?: string; urgent?: boolean }

const SITE: Record<string, Omit<Task, 'key'>> = {
  sms: { icon: 'alert', title: 'Подключить SMS', text: 'Клиенты не получают коды входа. Нужны ключи Nikita в настройках Render', urgent: true },
  address: { icon: 'store', title: 'Указать точный адрес', text: 'Улица и дом салона для кнопки «Маршрут»', to: '/admin/salon' },
  gis: { icon: 'store', title: 'Добавить ссылку 2ГИС', text: 'Клиент откроет салон на карте в один клик', to: '/admin/salon' },
  social: { icon: 'user', title: 'Добавить Instagram или Telegram', text: 'Ссылки появятся в подвале сайта', to: '/admin/salon' },
  cover: { icon: 'upload', title: 'Загрузить обложку', text: 'Фото салона или машины в шапке главной', to: '/admin/salon' },
}

/** Что сделать сейчас: сначала срочное по клиентам, потом каталог и сайт. */
function tasksOf(data: Dash, admin: boolean): Task[] {
  const t: Task[] = []
  const a = data.applications, c = data.cars
  if (a) {
    if (a.new) t.push({ key: 'new', icon: 'apps', n: a.new, urgent: true, title: plural(a.new, 'Новая заявка', 'Новые заявки', 'Новые заявки'), text: 'Свяжитесь с клиентом', to: '/admin/applications?status=new' })
    if (a.review) t.push({ key: 'review', icon: 'doc', n: a.review, urgent: true, title: 'Проверить документы', text: 'Клиенты ждут решения', to: '/admin/applications?status=review' })
    if (a.approved) t.push({ key: 'approved', icon: 'file', n: a.approved, title: 'Сформировать договор', text: 'Заявки уже одобрены', to: '/admin/applications?status=approved' })
    if (a.ready) t.push({ key: 'ready', icon: 'check', n: a.ready, title: 'Принять оплату в офисе', text: 'Клиент подтвердил договор', to: '/admin/applications?status=ready' })
    if (admin && a.unassigned) t.push({ key: 'un', icon: 'users', n: a.unassigned, title: 'Назначить менеджера', text: 'У заявок нет ответственного', to: '/admin/applications?open=1' })
  }
  if (c) {
    if (c.no_photo) t.push({ key: 'photo', icon: 'upload', n: c.no_photo, title: 'Добавить фото машин', text: 'Сейчас клиент видит только название марки', to: '/admin/cars?no_photo=1' })
    if (c.drafts) t.push({ key: 'draft', icon: 'edit', n: c.drafts, title: 'Опубликовать черновики', text: 'Этих машин ещё нет на сайте', to: '/admin/cars?publish_state=draft' })
    if (data.reels === 0) t.push({ key: 'reels', icon: 'video', title: 'Добавить видео', text: 'На главной нет рилсов', to: '/admin/reels' })
  }
  for (const k of data.site_todo ?? []) if (SITE[k]) t.push({ key: k, ...SITE[k] })
  return t.sort((x, y) => Number(!!y.urgent) - Number(!!x.urgent))
}

const FLOW = ['new', 'assigned', 'collecting', 'review', 'approved', 'contract', 'ready']

export default function Dashboard() {
  const me = useMe()
  const { data, error, reload } = useLoad<Dash>('dashboard/')
  const pulse = usePulse()
  const stamp = pulse ? JSON.stringify(pulse) : ''
  const seen = useRef('')
  useEffect(() => { if (seen.current && stamp !== seen.current) reload(); seen.current = stamp }, [stamp]) // eslint-disable-line react-hooks/exhaustive-deps
  const tasks = data ? tasksOf(data, can(me, 'admin')) : []
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер'

  return (
    <>
      <PageHead title={`${hello}, ${me.full_name.split(' ')[0]}`} sub={new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}>
        {can(me, 'content') && <Link to="/admin/cars/new" className="a-btn primary"><Icon name="plus" size={18} /> Добавить авто</Link>}
      </PageHead>
      {error && <p className="a-form-error">{error}</p>}
      {!data ? <Spinner /> : (
        <>
          <div className="a-kpis">
            {data.applications && <>
              <Kpi icon="alert" label="Требуют внимания" value={data.applications.attention} to="/admin/applications?status=new,review" tone="hot" />
              <Kpi icon="apps" label="Открытых заявок" value={data.applications.open} to="/admin/applications?open=1" />
              <Kpi icon="check" label="Готовы к оплате" value={data.applications.ready} to="/admin/applications?status=ready" />
            </>}
            {data.cars && <>
              <Kpi icon="car" label="Авто в продаже" value={data.cars.published} to="/admin/cars?publish_state=published" />
              {!data.applications && <Kpi icon="edit" label="Черновиков" value={data.cars.drafts} to="/admin/cars?publish_state=draft" />}
            </>}
            {data.applications && <Kpi icon="tag" label="Продано в этом месяце" value={data.applications.closed_month} />}
          </div>

          <Card title="Что сделать сейчас" className="a-todo" pad={false}>
            {tasks.length === 0 ? <Empty icon="check" title="Всё сделано">Новых заявок и незаконченных дел нет.</Empty> : (
              <div className="a-todo-grid">
                {tasks.map((t) => {
                  const body = <>
                    <span className="a-kpi-ico"><Icon name={t.icon} /></span>
                    <span><b>{t.title}{t.n ? <i>{t.n}</i> : null}</b><small>{t.text}</small></span>
                  </>
                  const cls = `a-task ${t.urgent ? 'urgent' : ''}`
                  return t.to ? <Link key={t.key} to={t.to} className={cls}>{body}</Link> : <div key={t.key} className={cls}>{body}</div>
                })}
              </div>
            )}
          </Card>

          <div className="a-grid-2">
            {data.applications && (
              <Card title="Последние заявки" actions={<Link to="/admin/applications" className="a-link">Все заявки</Link>} pad={false}>
                {data.applications.recent.length === 0 ? <Empty icon="apps" title="Заявок пока нет">Они появятся, когда клиенты оформят мурабаху на сайте.</Empty> : (
                  <ul className="a-list">
                    {data.applications.recent.map((a) => (
                      <li key={a.id}>
                        <Link to={`/admin/applications/${a.id}`} className="a-list-row">
                          <span className="a-list-main">
                            <b>№{a.id} · {a.client_name || a.client_phone}</b>
                            <small>{a.car_title} · {a.kind === 'murabaha' ? `${usd(a.monthly)}/мес` : usd(a.total)}</small>
                          </span>
                          <span className="a-list-side">
                            <Badge status={a.status}>{a.status_label}</Badge>
                            <small>{dt(a.updated_at)}</small>
                            <Idle a={a} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}

            <div className="a-stack">
              {data.applications && (
                <Card title="Заявки по этапам">
                  <div className="a-funnel">
                    {data.applications.by_status.filter((s) => FLOW.includes(s.status)).map((s) => {
                      const max = Math.max(1, ...data.applications!.by_status.map((x) => x.count))
                      return (
                        <Link key={s.status} to={`/admin/applications?status=${s.status}`} className="a-funnel-row">
                          <span>{s.label}</span>
                          <span className="a-funnel-bar"><i style={{ width: `${(s.count / max) * 100}%` }} /></span>
                          <b>{s.count}</b>
                        </Link>
                      )
                    })}
                  </div>
                </Card>
              )}
              {data.cars && (
                <Card title="Автомобили" actions={<Link to="/admin/cars" className="a-link">Каталог</Link>}>
                  <div className="a-mini-stats">
                    {data.cars.by_status.filter((s) => s.status !== 'sold').map((s) => (
                      <Link key={s.status} to={`/admin/cars?status=${s.status}`}><b>{s.count}</b><small>{s.label}</small></Link>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}

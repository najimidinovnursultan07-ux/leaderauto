import { Link } from 'react-router-dom'
import { can, useMe } from '../AdminApp'
import { dt, useLoad, usd } from '../lib'
import { Badge, Card, Empty, Icon, PageHead, Spinner } from '../ui'
import type { AppRow } from './Applications'

type Dash = {
  applications?: {
    by_status: { status: string; label: string; count: number }[]
    open: number; attention: number; ready: number; closed_month: number; recent: AppRow[]
  }
  cars?: { total: number; published: number; drafts: number; no_photo: number; by_status: { status: string; label: string; count: number }[] }
  reels?: number
  clients?: number
  managers?: number
}

function Kpi({ icon, label, value, to, tone = '' }: { icon: string; label: string; value: number | string; to?: string; tone?: string }) {
  const body = <><span className="a-kpi-ico"><Icon name={icon} /></span><span className="a-kpi-text"><b>{value}</b><small>{label}</small></span></>
  return to ? <Link to={to} className={`a-kpi ${tone}`}>{body}</Link> : <div className={`a-kpi ${tone}`}>{body}</div>
}

const FLOW = ['new', 'assigned', 'collecting', 'review', 'approved', 'contract', 'ready']

export default function Dashboard() {
  const me = useMe()
  const { data, error } = useLoad<Dash>('dashboard/')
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
                <Card title="Воронка мурабахи">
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
                  {(data.cars.no_photo > 0 || data.cars.drafts > 0 || data.reels === 0) && (
                    <ul className="a-hints">
                      {data.cars.no_photo > 0 && <li><Icon name="alert" size={16} /> Без фото: {data.cars.no_photo} авто — <Link to="/admin/cars" className="a-link">добавить</Link></li>}
                      {data.cars.drafts > 0 && <li><Icon name="edit" size={16} /> Черновиков: {data.cars.drafts} — <Link to="/admin/cars?publish_state=draft" className="a-link">опубликовать</Link></li>}
                      {data.reels === 0 && <li><Icon name="video" size={16} /> На главной нет рилсов — <Link to="/admin/reels" className="a-link">добавить</Link></li>}
                    </ul>
                  )}
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}

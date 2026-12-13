import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { d, useLoad, type PageOf } from '../lib'
import { Card, Empty, Icon, PageHead, Pager, Spinner } from '../ui'

type ClientRow = { id: number; full_name: string; phone: string; inn: string; created_at: string; applications_count: number }

export default function Clients() {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => { const t = setTimeout(() => { setSearch(q); setPage(1) }, 300); return () => clearTimeout(t) }, [q])
  const { data, error } = useLoad<PageOf<ClientRow>>(`clients/?page=${page}&search=${encodeURIComponent(search)}`)

  return (
    <>
      <PageHead title="Клиенты" sub="Клиенты регистрируются сами — по номеру телефона и SMS-коду" />
      <Card pad={false}>
        <div className="a-toolbar">
          <label className="a-search"><Icon name="search" size={18} /><input placeholder="Имя, телефон или ИНН" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {data && <span className="a-muted a-toolbar-count">Всего: {data.count}</span>}
        </div>
        {error && <p className="a-form-error">{error}</p>}
        {!data ? <Spinner /> : data.results.length === 0 ? <Empty icon="user" title="Клиентов не найдено" /> : (
          <div className="a-table-wrap">
            <table className="a-table">
              <thead><tr><th>Клиент</th><th>Телефон</th><th>ИНН</th><th>Заявок</th><th>С нами с</th></tr></thead>
              <tbody>
                {data.results.map((c) => (
                  <tr key={c.id}>
                    <td><b>{c.full_name || '—'}</b></td>
                    <td><a href={`tel:${c.phone}`} className="a-link">{c.phone}</a></td>
                    <td>{c.inn || '—'}</td>
                    <td>{c.applications_count > 0 ? <Link className="a-link" to={`/admin/applications?search=${encodeURIComponent(c.phone)}`}>{c.applications_count}</Link> : 0}</td>
                    <td>{d(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={page} count={data.count} onPage={setPage} />}
      </Card>
    </>
  )
}
